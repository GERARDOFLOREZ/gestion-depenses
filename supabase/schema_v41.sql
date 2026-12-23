-- v41 : facture complète, étape C4 — acomptes / paiements partiels (comptabilité de caisse)
-- Chaque paiement crée ses recettes : ventes (HT) + TVA collectée, au prorata du net à payer (facture − avoirs). Le dernier paiement solde exactement.
-- Statut 'partial' = déjà un paiement, reste à payer. Un avoir ne peut être émis que sur une facture émise (aucun paiement) ou payée.
alter table public.invoices add column if not exists paid_amount numeric(14,2) not null default 0;
alter table public.invoices drop constraint if exists invoices_status_check;
alter table public.invoices add constraint invoices_status_check check (status in ('draft','issued','partial','paid','cancelled','refunded'));

create table if not exists public.invoice_payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id uuid not null references public.spaces(id) on delete cascade,
  paid_on date not null,
  account_id uuid references public.accounts(id) on delete set null,
  amount numeric(14,2) not null check (amount > 0),
  ht_part numeric(14,2) not null,
  vat_part numeric(14,2) not null,
  income_id uuid,
  vat_income_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists invoice_payments_invoice_idx on public.invoice_payments (invoice_id);
alter table public.invoice_payments enable row level security;
create policy invoice_payments_select on public.invoice_payments for select using (space_id in (select private.owned_space_ids()));
revoke all on public.invoice_payments from anon, authenticated;
grant select on public.invoice_payments to authenticated;

create or replace function public.record_invoice_payment(p_invoice uuid, p_amount numeric, p_paid_on date, p_account uuid)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare i public.invoices; a public.accounts; c_ht numeric; c_vat numeric; n_ht numeric; n_vat numeric; n_ttc numeric; due numeric;
  s_ht numeric; s_vat numeric; amt numeric := round(p_amount, 2); p_ht numeric; p_vat numeric; v_inc uuid; v_vat uuid; v_label text; final boolean;
begin
  select * into i from public.invoices where id = p_invoice for update;
  if i.id is null or i.space_id not in (select private.owned_space_ids()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not private.is_business(i.user_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if i.kind <> 'invoice' or i.status not in ('issued','partial') then raise exception 'not_issued' using errcode = '22023'; end if;
  select * into a from public.accounts where id = p_account and space_id = i.space_id;
  if a.id is null then raise exception 'bad_account' using errcode = '22023'; end if;
  if a.currency <> i.currency then raise exception 'bad_currency' using errcode = '22023'; end if;
  if private.month_closed(i.space_id, p_paid_on) then raise exception 'month_closed' using errcode = '22023'; end if;
  select coalesce(sum(total_ht), 0), coalesce(sum(total_vat), 0) into c_ht, c_vat from public.invoices where original_invoice_id = i.id and kind = 'credit_note' and status in ('issued','refunded');
  n_ht := i.total_ht - c_ht; n_vat := i.total_vat - c_vat; n_ttc := n_ht + n_vat;
  if n_ttc <= 0 then raise exception 'fully_credited' using errcode = '22023'; end if;
  due := round(n_ttc - i.paid_amount, 2);
  if amt is null or amt <= 0 then raise exception 'bad_amount' using errcode = '22023'; end if;
  if amt > due then raise exception 'exceeds_due' using errcode = '22023'; end if;
  final := (amt = due);
  select coalesce(sum(ht_part), 0), coalesce(sum(vat_part), 0) into s_ht, s_vat from public.invoice_payments where invoice_id = i.id;
  if final then p_ht := n_ht - s_ht; p_vat := n_vat - s_vat;
  else p_vat := round(amt * n_vat / n_ttc, 2); p_ht := amt - p_vat; end if;
  v_label := left((case when final and i.paid_amount > 0 then 'Solde facture ' when final then 'Facture ' else 'Acompte facture ' end) || i.number || ' — ' || i.customer_name, 100);
  if p_ht > 0 then
    insert into public.incomes (user_id, space_id, label, amount, category, date, account_id, customer_id)
      values (i.user_id, i.space_id, v_label, p_ht, 'ventes', p_paid_on, a.id, i.customer_id) returning id into v_inc;
  end if;
  if p_vat > 0 then
    insert into public.incomes (user_id, space_id, label, amount, category, date, account_id, customer_id)
      values (i.user_id, i.space_id, left('TVA — ' || v_label, 100), p_vat, 'tva_collectee', p_paid_on, a.id, i.customer_id) returning id into v_vat;
  end if;
  insert into public.invoice_payments (invoice_id, user_id, space_id, paid_on, account_id, amount, ht_part, vat_part, income_id, vat_income_id)
    values (i.id, i.user_id, i.space_id, p_paid_on, a.id, amt, p_ht, p_vat, v_inc, v_vat);
  update public.invoices set paid_amount = paid_amount + amt, status = case when final then 'paid' else 'partial' end,
         paid_on = case when final then p_paid_on else paid_on end,
         income_id = coalesce(v_inc, income_id), vat_income_id = coalesce(v_vat, vat_income_id) where id = i.id;
  return coalesce(v_inc, v_vat);
end $$;

-- « Marquer payée » = encaisser tout le reste à payer
create or replace function public.mark_invoice_paid(p_invoice uuid, p_paid_on date, p_account uuid)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare i public.invoices; c_ttc numeric; due numeric;
begin
  select * into i from public.invoices where id = p_invoice;
  if i.id is null or i.space_id not in (select private.owned_space_ids()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  select coalesce(sum(total_ttc), 0) into c_ttc from public.invoices where original_invoice_id = i.id and kind = 'credit_note' and status in ('issued','refunded');
  due := round(i.total_ttc - c_ttc - i.paid_amount, 2);
  if due <= 0 then raise exception 'fully_credited' using errcode = '22023'; end if;
  return public.record_invoice_payment(p_invoice, due, p_paid_on, p_account);
end $$;

revoke all on function public.record_invoice_payment(uuid, numeric, date, uuid) from public, anon;
grant execute on function public.record_invoice_payment(uuid, numeric, date, uuid) to authenticated;
