-- Retour à v34 : recette au TTC (à n'utiliser que s'il n'existe aucune facture payée avec TVA)
create or replace function public.mark_invoice_paid(p_invoice uuid, p_paid_on date, p_account uuid)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare i public.invoices; a public.accounts; v_inc uuid;
begin
  select * into i from public.invoices where id = p_invoice;
  if i.id is null or i.space_id not in (select private.owned_space_ids()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not private.is_business(i.user_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if i.status <> 'issued' then raise exception 'not_issued' using errcode = '22023'; end if;
  select * into a from public.accounts where id = p_account and space_id = i.space_id;
  if a.id is null then raise exception 'bad_account' using errcode = '22023'; end if;
  if a.currency <> i.currency then raise exception 'bad_currency' using errcode = '22023'; end if;
  if private.month_closed(i.space_id, p_paid_on) then raise exception 'month_closed' using errcode = '22023'; end if;
  insert into public.incomes (user_id, space_id, label, amount, category, date, account_id, customer_id)
    values (i.user_id, i.space_id, left('Facture ' || i.number || ' — ' || i.customer_name, 100), i.total_ttc, 'ventes', p_paid_on, a.id, i.customer_id)
    returning id into v_inc;
  update public.invoices set status = 'paid', paid_on = p_paid_on, income_id = v_inc where id = i.id;
  return v_inc;
end $$;
alter table public.invoices drop column if exists vat_income_id;
