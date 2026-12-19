-- v35 : encaissement d'une facture avec TVA = recette en HT + TVA collectée à part (le compte reçoit le TTC)
alter table public.invoices add column if not exists vat_income_id uuid references public.incomes(id) on delete set null;

create or replace function public.mark_invoice_paid(p_invoice uuid, p_paid_on date, p_account uuid)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare i public.invoices; a public.accounts; v_inc uuid; v_vat uuid; v_label text;
begin
  select * into i from public.invoices where id = p_invoice;
  if i.id is null or i.space_id not in (select private.owned_space_ids()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not private.is_business(i.user_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if i.status <> 'issued' then raise exception 'not_issued' using errcode = '22023'; end if;
  select * into a from public.accounts where id = p_account and space_id = i.space_id;
  if a.id is null then raise exception 'bad_account' using errcode = '22023'; end if;
  if a.currency <> i.currency then raise exception 'bad_currency' using errcode = '22023'; end if;
  if private.month_closed(i.space_id, p_paid_on) then raise exception 'month_closed' using errcode = '22023'; end if;
  v_label := left('Facture ' || i.number || ' — ' || i.customer_name, 100);
  -- chiffre d'affaires = HT (égal au TTC quand il n'y a pas de TVA)
  insert into public.incomes (user_id, space_id, label, amount, category, date, account_id, customer_id)
    values (i.user_id, i.space_id, v_label, i.total_ht, 'ventes', p_paid_on, a.id, i.customer_id)
    returning id into v_inc;
  if i.total_vat > 0 then
    insert into public.incomes (user_id, space_id, label, amount, category, date, account_id, customer_id)
      values (i.user_id, i.space_id, left('TVA — ' || v_label, 100), i.total_vat, 'tva_collectee', p_paid_on, a.id, i.customer_id)
      returning id into v_vat;
  end if;
  update public.invoices set status = 'paid', paid_on = p_paid_on, income_id = v_inc, vat_income_id = v_vat where id = i.id;
  return v_inc;
end $$;
