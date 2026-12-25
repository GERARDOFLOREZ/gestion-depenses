-- v39 : facture complète, étape C2 — identité de l'émetteur (RC, patente, RIB…) + rubriques libres
-- L'identité est COPIÉE sur la facture à l'émission (invoices.issuer) : changer ses réglages plus tard ne modifie pas les factures déjà émises.
alter table public.invoice_settings
  add column if not exists legal_form text check (length(legal_form) <= 60),
  add column if not exists capital text check (length(capital) <= 60),
  add column if not exists rc text check (length(rc) <= 60),
  add column if not exists patente text check (length(patente) <= 60),
  add column if not exists cnss text check (length(cnss) <= 60),
  add column if not exists rib text check (length(rib) <= 80),
  add column if not exists default_payment_mode text check (length(default_payment_mode) <= 60),
  add column if not exists late_penalty text check (length(late_penalty) <= 300),
  add column if not exists early_discount text check (length(early_discount) <= 300),
  add column if not exists extra_fields jsonb not null default '[]'::jsonb check (jsonb_typeof(extra_fields) = 'array' and jsonb_array_length(extra_fields) <= 20);
grant update (legal_form, capital, rc, patente, cnss, rib, default_payment_mode, late_penalty, early_discount, extra_fields) on public.invoice_settings to authenticated;
alter table public.invoices add column if not exists issuer jsonb;

create or replace function private.issuer_snapshot(st public.invoice_settings) returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'legal_name', st.legal_name, 'address', st.address, 'tax_id', st.tax_id, 'phone', st.phone,
    'legal_form', st.legal_form, 'capital', st.capital, 'rc', st.rc, 'patente', st.patente, 'cnss', st.cnss, 'rib', st.rib,
    'payment_terms', st.payment_terms, 'default_payment_mode', st.default_payment_mode, 'late_penalty', st.late_penalty,
    'early_discount', st.early_discount, 'footer', st.footer, 'extra_fields', st.extra_fields));
$$;

create or replace function public.issue_invoice(p_invoice uuid, p_issue_date date default current_date, p_due_date date default null)
returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare i public.invoices; st public.invoice_settings; n int; t record; v_num text;
begin
  select * into i from public.invoices where id = p_invoice;
  if i.id is null or i.space_id not in (select private.owned_space_ids()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not private.is_business(i.user_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if i.status <> 'draft' then raise exception 'not_draft' using errcode = '22023'; end if;
  if length(trim(i.customer_name)) = 0 then raise exception 'customer_required' using errcode = '22023'; end if;
  perform private.invoice_check_lines(i.lines);
  if p_due_date is not null and p_due_date < p_issue_date then raise exception 'bad_due_date' using errcode = '22023'; end if;
  if private.month_closed(i.space_id, p_issue_date) then raise exception 'month_closed' using errcode = '22023'; end if;
  insert into public.invoice_settings (space_id, user_id) values (i.space_id, i.user_id) on conflict (space_id) do nothing;
  select * into st from public.invoice_settings where space_id = i.space_id for update;
  select * into t from private.invoice_totals(i.lines, st.vat_enabled, i.discount_pct);
  if t.ttc <= 0 then raise exception 'bad_total' using errcode = '22023'; end if;
  n := case when st.counter_year = extract(year from p_issue_date)::int then st.next_number else 1 end;
  v_num := st.prefix || '-' || extract(year from p_issue_date)::int || '-' || lpad(n::text, 4, '0');
  update public.invoice_settings set counter_year = extract(year from p_issue_date)::int, next_number = n + 1 where space_id = i.space_id;
  update public.invoices set status = 'issued', number = v_num, issue_date = p_issue_date, due_date = p_due_date, vat_enabled = st.vat_enabled,
         total_ht = t.ht, total_vat = t.vat, total_ttc = t.ttc, issued_at = now(), issuer = private.issuer_snapshot(st) where id = i.id;
  return v_num;
end $$;

create or replace function public.issue_credit_note(p_note uuid, p_issue_date date default current_date)
returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.invoices; o public.invoices; st public.invoice_settings; n int; t record; v_num text; v_done numeric;
begin
  select * into c from public.invoices where id = p_note;
  if c.id is null or c.space_id not in (select private.owned_space_ids()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not private.is_business(c.user_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if c.kind <> 'credit_note' then raise exception 'not_credit_note' using errcode = '22023'; end if;
  if c.status <> 'draft' then raise exception 'not_draft' using errcode = '22023'; end if;
  select * into o from public.invoices where id = c.original_invoice_id and space_id = c.space_id and kind = 'invoice';
  if o.id is null or o.status not in ('issued','paid') then raise exception 'bad_original' using errcode = '22023'; end if;
  if o.currency <> c.currency then raise exception 'bad_currency' using errcode = '22023'; end if;
  perform private.invoice_check_lines(c.lines);
  if private.month_closed(c.space_id, p_issue_date) then raise exception 'month_closed' using errcode = '22023'; end if;
  select * into t from private.invoice_totals(c.lines, o.vat_enabled, c.discount_pct);
  select coalesce(sum(total_ttc), 0) into v_done from public.invoices where original_invoice_id = o.id and kind = 'credit_note' and status in ('issued','refunded');
  if t.ttc <= 0 or v_done + t.ttc > o.total_ttc then raise exception 'exceeds_original' using errcode = '22023'; end if;
  insert into public.invoice_settings (space_id, user_id) values (c.space_id, c.user_id) on conflict (space_id) do nothing;
  select * into st from public.invoice_settings where space_id = c.space_id for update;
  n := case when st.credit_counter_year = extract(year from p_issue_date)::int then st.credit_next_number else 1 end;
  v_num := st.credit_prefix || '-' || extract(year from p_issue_date)::int || '-' || lpad(n::text, 4, '0');
  update public.invoice_settings set credit_counter_year = extract(year from p_issue_date)::int, credit_next_number = n + 1 where space_id = c.space_id;
  update public.invoices set status = 'issued', number = v_num, issue_date = p_issue_date, vat_enabled = o.vat_enabled,
         total_ht = t.ht, total_vat = t.vat, total_ttc = t.ttc, issued_at = now(), customer_id = o.customer_id, customer_name = o.customer_name, issuer = private.issuer_snapshot(st) where id = c.id;
  return v_num;
end $$;
