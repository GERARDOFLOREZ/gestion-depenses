-- v38 : facture complète, étape C1 — lignes enrichies
-- Ligne : {desc, qty, price, vat, unit?, disc? (remise % 0-100), neg? (true = ligne « en moins » : reprise de consigne, remise exceptionnelle), kind? (libre : consigne, transport…)}
-- Remise globale : invoices.discount_pct (appliquée sur HT et TVA, avant arrondi final)
alter table public.invoices add column if not exists discount_pct numeric(5,2) not null default 0 check (discount_pct >= 0 and discount_pct <= 100);

drop function if exists private.invoice_totals(jsonb, boolean);
create or replace function private.invoice_totals(p_lines jsonb, p_vat boolean, p_discount numeric default 0)
returns table (ht numeric, vat numeric, ttc numeric)
language plpgsql immutable set search_path = public, pg_temp as $$
declare ln jsonb; l numeric; v numeric; sg numeric; s_ht numeric := 0; s_vat numeric := 0; d numeric := coalesce(p_discount, 0);
begin
  for ln in select * from jsonb_array_elements(p_lines) loop
    sg := case when coalesce((ln->>'neg')::boolean, false) then -1 else 1 end;
    l := sg * round((ln->>'qty')::numeric * (ln->>'price')::numeric * (1 - coalesce((ln->>'disc')::numeric, 0) / 100), 2);
    v := case when p_vat then round(l * coalesce((ln->>'vat')::numeric, 0) / 100, 2) else 0 end;
    s_ht := s_ht + l; s_vat := s_vat + v;
  end loop;
  if d > 0 then s_ht := round(s_ht * (1 - d / 100), 2); s_vat := round(s_vat * (1 - d / 100), 2); end if;
  return query select s_ht, s_vat, s_ht + s_vat;
end $$;

-- contrôle commun des lignes (lève bad_lines)
create or replace function private.invoice_check_lines(p_lines jsonb) returns void
language plpgsql immutable set search_path = public, pg_temp as $$
declare ln jsonb;
begin
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 50 then raise exception 'lines_required' using errcode = '22023'; end if;
  for ln in select * from jsonb_array_elements(p_lines) loop
    if length(trim(coalesce(ln->>'desc', ''))) not between 1 and 200 or coalesce((ln->>'qty')::numeric, 0) <= 0
       or coalesce((ln->>'price')::numeric, -1) < 0 or coalesce((ln->>'vat')::numeric, 0) not between 0 and 100
       or coalesce((ln->>'disc')::numeric, 0) not between 0 and 100 or length(coalesce(ln->>'unit', '')) > 20 or length(coalesce(ln->>'kind', '')) > 40 then
      raise exception 'bad_lines' using errcode = '22023';
    end if;
  end loop;
end $$;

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
         total_ht = t.ht, total_vat = t.vat, total_ttc = t.ttc, issued_at = now() where id = i.id;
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
         total_ht = t.ht, total_vat = t.vat, total_ttc = t.ttc, issued_at = now(), customer_id = o.customer_id, customer_name = o.customer_name where id = c.id;
  return v_num;
end $$;
