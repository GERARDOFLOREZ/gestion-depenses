-- v36 : facture d'avoir (étape B1). Un avoir est une ligne de `invoices` de type 'credit_note' liée à la facture d'origine.
-- - avoir sur facture NON payée : réduit le montant à encaisser (mark_invoice_paid encaisse le net)
-- - avoir sur facture payée : remboursement du client (refund_credit_note, étape B2)
-- Numérotation AV-AAAA-0001 : compteur séparé de celui des factures.
alter table public.invoice_settings add column if not exists credit_prefix text not null default 'AV' check (length(credit_prefix) between 1 and 10);
alter table public.invoice_settings add column if not exists credit_counter_year int not null default 0;
alter table public.invoice_settings add column if not exists credit_next_number int not null default 1 check (credit_next_number >= 1);
grant update (credit_prefix) on public.invoice_settings to authenticated;
drop policy if exists invoice_settings_insert on public.invoice_settings;
create policy invoice_settings_insert on public.invoice_settings for insert
  with check (space_id in (select private.owned_space_ids()) and user_id = (select auth.uid()) and private.is_business(user_id)
    and counter_year = 0 and next_number = 1 and credit_counter_year = 0 and credit_next_number = 1);

alter table public.invoices add column if not exists kind text not null default 'invoice' check (kind in ('invoice','credit_note'));
alter table public.invoices add column if not exists original_invoice_id uuid references public.invoices(id) on delete restrict;
alter table public.invoices add column if not exists refunded_on date;
alter table public.invoices add column if not exists refund_expense_id uuid;
alter table public.invoices add column if not exists refund_vat_expense_id uuid;
alter table public.invoices drop constraint if exists invoices_status_check;
alter table public.invoices add constraint invoices_status_check check (status in ('draft','issued','paid','cancelled','refunded'));
alter table public.invoices add constraint invoices_kind_original_check check ((kind = 'credit_note') = (original_invoice_id is not null));
-- l'écran ne peut créer qu'un brouillon (facture ou avoir) sans numéro ni mouvement d'argent
drop policy if exists invoices_insert on public.invoices;
create policy invoices_insert on public.invoices for insert
  with check (space_id in (select private.owned_space_ids()) and user_id = (select auth.uid()) and private.is_business(user_id)
    and status = 'draft' and number is null and income_id is null and refund_expense_id is null and refund_vat_expense_id is null and refunded_on is null);

-- émission d'un avoir : même contrôles qu'une facture + plafond = montant de la facture d'origine
create or replace function public.issue_credit_note(p_note uuid, p_issue_date date default current_date)
returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.invoices; o public.invoices; st public.invoice_settings; ln jsonb; n int; t record; v_num text; v_done numeric;
begin
  select * into c from public.invoices where id = p_note;
  if c.id is null or c.space_id not in (select private.owned_space_ids()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not private.is_business(c.user_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if c.kind <> 'credit_note' then raise exception 'not_credit_note' using errcode = '22023'; end if;
  if c.status <> 'draft' then raise exception 'not_draft' using errcode = '22023'; end if;
  select * into o from public.invoices where id = c.original_invoice_id and space_id = c.space_id and kind = 'invoice';
  if o.id is null or o.status not in ('issued','paid') then raise exception 'bad_original' using errcode = '22023'; end if;
  if o.currency <> c.currency then raise exception 'bad_currency' using errcode = '22023'; end if;
  if jsonb_typeof(c.lines) <> 'array' or jsonb_array_length(c.lines) not between 1 and 50 then raise exception 'lines_required' using errcode = '22023'; end if;
  for ln in select * from jsonb_array_elements(c.lines) loop
    if length(trim(coalesce(ln->>'desc', ''))) not between 1 and 200 or coalesce((ln->>'qty')::numeric, 0) <= 0
       or coalesce((ln->>'price')::numeric, -1) < 0 or coalesce((ln->>'vat')::numeric, 0) not between 0 and 100 then
      raise exception 'bad_lines' using errcode = '22023';
    end if;
  end loop;
  if private.month_closed(c.space_id, p_issue_date) then raise exception 'month_closed' using errcode = '22023'; end if;
  select * into t from private.invoice_totals(c.lines, o.vat_enabled);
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

-- encaissement d'une facture : on encaisse le NET (facture − avoirs déjà émis)
create or replace function public.mark_invoice_paid(p_invoice uuid, p_paid_on date, p_account uuid)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare i public.invoices; a public.accounts; v_inc uuid; v_vat uuid; v_label text; c_ht numeric; c_vat numeric; n_ht numeric; n_vat numeric;
begin
  select * into i from public.invoices where id = p_invoice;
  if i.id is null or i.space_id not in (select private.owned_space_ids()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not private.is_business(i.user_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if i.kind <> 'invoice' or i.status <> 'issued' then raise exception 'not_issued' using errcode = '22023'; end if;
  select * into a from public.accounts where id = p_account and space_id = i.space_id;
  if a.id is null then raise exception 'bad_account' using errcode = '22023'; end if;
  if a.currency <> i.currency then raise exception 'bad_currency' using errcode = '22023'; end if;
  if private.month_closed(i.space_id, p_paid_on) then raise exception 'month_closed' using errcode = '22023'; end if;
  select coalesce(sum(total_ht), 0), coalesce(sum(total_vat), 0) into c_ht, c_vat from public.invoices where original_invoice_id = i.id and kind = 'credit_note' and status in ('issued','refunded');
  n_ht := i.total_ht - c_ht; n_vat := i.total_vat - c_vat;
  if n_ht + n_vat <= 0 then raise exception 'fully_credited' using errcode = '22023'; end if;
  v_label := left('Facture ' || i.number || ' — ' || i.customer_name, 100);
  insert into public.incomes (user_id, space_id, label, amount, category, date, account_id, customer_id)
    values (i.user_id, i.space_id, v_label, n_ht, 'ventes', p_paid_on, a.id, i.customer_id) returning id into v_inc;
  if n_vat > 0 then
    insert into public.incomes (user_id, space_id, label, amount, category, date, account_id, customer_id)
      values (i.user_id, i.space_id, left('TVA — ' || v_label, 100), n_vat, 'tva_collectee', p_paid_on, a.id, i.customer_id) returning id into v_vat;
  end if;
  update public.invoices set status = 'paid', paid_on = p_paid_on, income_id = v_inc, vat_income_id = v_vat where id = i.id;
  return v_inc;
end $$;

revoke all on function public.issue_credit_note(uuid, date) from public, anon;
grant execute on function public.issue_credit_note(uuid, date) to authenticated;
