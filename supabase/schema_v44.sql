-- v44 : factures fournisseurs (reçues). Une facture reçue = une dépense (TTC, TVA déductible) + (à crédit) une dette « À payer ».
create table if not exists public.supplier_invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id uuid not null references public.spaces(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  number text not null check (length(trim(number)) between 1 and 60),
  invoice_date date not null,
  due_date date,
  currency text not null,
  lines jsonb not null,
  vat_enabled boolean not null default false,
  total_ht numeric(14,2) not null,
  total_vat numeric(14,2) not null,
  total_ttc numeric(14,2) not null check (total_ttc > 0),
  category text not null,
  expense_id uuid references public.expenses(id) on delete set null,
  debt_id uuid references public.debts(id) on delete set null,
  debt_created boolean not null default false,
  receipt_path text check (receipt_path is null or (length(receipt_path) <= 300 and receipt_path like space_id::text || '/%')),
  note text check (note is null or length(note) <= 500),
  status text not null default 'recorded' check (status in ('recorded','cancelled')),
  cancel_reason text,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  check (due_date is null or due_date >= invoice_date)
);
create unique index if not exists supplier_invoices_number_uq on public.supplier_invoices (space_id, supplier_id, lower(trim(number))) where status = 'recorded';
create unique index if not exists supplier_invoices_debt_uq on public.supplier_invoices (debt_id) where status = 'recorded' and debt_id is not null;
create index if not exists supplier_invoices_space_idx on public.supplier_invoices (space_id, invoice_date desc);
alter table public.supplier_invoices enable row level security;
create policy supplier_invoices_select on public.supplier_invoices for select using (space_id in (select private.owned_space_ids()));
revoke all on public.supplier_invoices from anon, authenticated;
grant select on public.supplier_invoices to authenticated;

create or replace function public.record_supplier_invoice(
  p_supplier uuid, p_number text, p_date date, p_due date, p_currency text, p_lines jsonb, p_vat boolean,
  p_category text, p_account uuid, p_credit boolean, p_link_debt uuid default null, p_note text default null)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.suppliers; t record; a public.accounts; d public.debts; e public.expenses;
  v_debt uuid; v_exp uuid; v_id uuid; v_created boolean := false; v_rate numeric; v_label text; v_ttc numeric;
begin
  select * into s from public.suppliers where id = p_supplier;
  if s.id is null or s.space_id not in (select private.owned_space_ids()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not private.is_business(s.user_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if length(trim(coalesce(p_number, ''))) not between 1 and 60 then raise exception 'number_required' using errcode = '22023'; end if;
  if length(trim(coalesce(p_category, ''))) = 0 or length(p_category) > 60 then raise exception 'bad_category' using errcode = '22023'; end if;
  if length(coalesce(p_currency, '')) not between 2 and 6 then raise exception 'bad_currency' using errcode = '22023'; end if;
  perform private.invoice_check_lines(p_lines);
  if p_due is not null and p_due < p_date then raise exception 'bad_due_date' using errcode = '22023'; end if;
  if private.month_closed(s.space_id, p_date) then raise exception 'month_closed' using errcode = '22023'; end if;
  if exists (select 1 from public.supplier_invoices where space_id = s.space_id and supplier_id = s.id and lower(trim(number)) = lower(trim(p_number)) and status = 'recorded') then
    raise exception 'duplicate' using errcode = '22023';
  end if;
  select * into t from private.invoice_totals(p_lines, coalesce(p_vat, false), 0);
  if t.ttc <= 0 then raise exception 'bad_total' using errcode = '22023'; end if;
  v_ttc := t.ttc;
  select case when count(distinct (x->>'vat')) = 1 then max((x->>'vat')::numeric) end into v_rate from jsonb_array_elements(p_lines) x;
  v_label := left('Facture ' || trim(p_number) || ' — ' || s.name, 100);

  if p_credit then
    if p_account is not null then raise exception 'bad_mode' using errcode = '22023'; end if;
    if p_link_debt is not null then
      select * into d from public.debts where id = p_link_debt for update;
      if d.id is null or d.space_id <> s.space_id or d.direction <> 'i_owe' then raise exception 'bad_debt' using errcode = '22023'; end if;
      if d.supplier_id is not null and d.supplier_id <> s.id then raise exception 'bad_debt' using errcode = '22023'; end if;
      if d.currency <> p_currency then raise exception 'bad_currency' using errcode = '22023'; end if;
      if d.amount <> v_ttc then raise exception 'amount_mismatch' using errcode = '22023'; end if;
      if exists (select 1 from public.supplier_invoices where debt_id = d.id and status = 'recorded') then raise exception 'debt_already_linked' using errcode = '22023'; end if;
      v_debt := d.id;
      update public.debts set supplier_id = s.id, due_date = coalesce(due_date, p_due) where id = d.id;
      select * into e from public.expenses where debt_id = d.id limit 1;
      if e.id is not null then
        -- la dette venait d'un achat à crédit déjà saisi : on complète cette dépense (pas de doublon)
        update public.expenses set label = v_label, category = p_category, supplier_id = s.id, vat_rate = case when p_vat then v_rate end, vat_amount = case when p_vat then t.vat end where id = e.id;
        v_exp := e.id;
      end if;
    else
      insert into public.debts (user_id, space_id, person, direction, amount, currency, due_date, supplier_id, note)
        values (s.user_id, s.space_id, s.name, 'i_owe', v_ttc, p_currency, p_due, s.id, left('Facture ' || trim(p_number), 200)) returning id into v_debt;
      v_created := true;
    end if;
    if v_exp is null then
      insert into public.expenses (user_id, space_id, label, amount, category, date, status, date_mode, supplier_id, on_credit, credit_currency, debt_id, vat_rate, vat_amount)
        values (s.user_id, s.space_id, v_label, v_ttc, p_category, p_date, 'done', 'exact', s.id, true, p_currency, v_debt, case when p_vat then v_rate end, case when p_vat then t.vat end) returning id into v_exp;
    end if;
  else
    if p_link_debt is not null then raise exception 'bad_mode' using errcode = '22023'; end if;
    select * into a from public.accounts where id = p_account and space_id = s.space_id;
    if a.id is null then raise exception 'bad_account' using errcode = '22023'; end if;
    if a.currency <> p_currency then raise exception 'bad_currency' using errcode = '22023'; end if;
    insert into public.expenses (user_id, space_id, label, amount, category, date, status, date_mode, supplier_id, account_id, on_credit, vat_rate, vat_amount)
      values (s.user_id, s.space_id, v_label, v_ttc, p_category, p_date, 'done', 'exact', s.id, a.id, false, case when p_vat then v_rate end, case when p_vat then t.vat end) returning id into v_exp;
  end if;

  insert into public.supplier_invoices (user_id, space_id, supplier_id, number, invoice_date, due_date, currency, lines, vat_enabled, total_ht, total_vat, total_ttc, category, expense_id, debt_id, debt_created, note)
    values (s.user_id, s.space_id, s.id, trim(p_number), p_date, p_due, p_currency, p_lines, coalesce(p_vat, false), t.ht, t.vat, v_ttc, p_category, v_exp, v_debt, v_created, nullif(trim(coalesce(p_note, '')), ''))
    returning id into v_id;
  return v_id;
end $$;

create or replace function public.cancel_supplier_invoice(p_invoice uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare i public.supplier_invoices; d public.debts;
begin
  select * into i from public.supplier_invoices where id = p_invoice for update;
  if i.id is null or i.space_id not in (select private.owned_space_ids()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not private.is_business(i.user_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if i.status <> 'recorded' then raise exception 'not_recorded' using errcode = '22023'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required' using errcode = '22023'; end if;
  if private.month_closed(i.space_id, i.invoice_date) then raise exception 'month_closed' using errcode = '22023'; end if;
  if i.debt_id is not null then
    select * into d from public.debts where id = i.debt_id;
    if d.id is not null and (d.paid_amount > 0 or exists (select 1 from public.debt_payments where debt_id = d.id)) then raise exception 'has_payments' using errcode = '22023'; end if;
  end if;
  update public.supplier_invoices set status = 'cancelled', cancel_reason = trim(p_reason), cancelled_at = now() where id = i.id;
  if i.expense_id is not null then delete from public.expenses where id = i.expense_id; end if;
  if i.debt_id is not null and i.debt_created then
    delete from public.debt_installments where debt_id = i.debt_id;
    delete from public.debts where id = i.debt_id;
  end if;
end $$;

create or replace function public.set_supplier_invoice_receipt(p_invoice uuid, p_path text)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare i public.supplier_invoices;
begin
  select * into i from public.supplier_invoices where id = p_invoice for update;
  if i.id is null or i.space_id not in (select private.owned_space_ids()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_path is not null and (length(p_path) > 300 or p_path not like i.space_id::text || '/%') then raise exception 'bad_path' using errcode = '22023'; end if;
  update public.supplier_invoices set receipt_path = p_path where id = i.id;
  if i.expense_id is not null then update public.expenses set receipt_path = p_path where id = i.expense_id; end if;
end $$;

revoke all on function public.record_supplier_invoice(uuid, text, date, date, text, jsonb, boolean, text, uuid, boolean, uuid, text) from public, anon;
grant execute on function public.record_supplier_invoice(uuid, text, date, date, text, jsonb, boolean, text, uuid, boolean, uuid, text) to authenticated;
revoke all on function public.cancel_supplier_invoice(uuid, text) from public, anon;
grant execute on function public.cancel_supplier_invoice(uuid, text) to authenticated;
revoke all on function public.set_supplier_invoice_receipt(uuid, text) from public, anon;
grant execute on function public.set_supplier_invoice_receipt(uuid, text) to authenticated;
