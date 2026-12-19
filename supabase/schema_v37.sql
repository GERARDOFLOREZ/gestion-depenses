-- v37 : remboursement du client pour un avoir émis sur une facture déjà PAYÉE (étape B2)
-- HT -> dépense « Remboursement client » (diminue le résultat) ; TVA -> dépense « tva_rendue » (n'est pas une charge : exclue des résultats côté appli)
create or replace function public.refund_credit_note(p_note uuid, p_date date, p_account uuid)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.invoices; o public.invoices; a public.accounts; v_exp uuid; v_vat uuid; v_label text;
begin
  select * into c from public.invoices where id = p_note;
  if c.id is null or c.space_id not in (select private.owned_space_ids()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not private.is_business(c.user_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if c.kind <> 'credit_note' or c.status <> 'issued' then raise exception 'not_issued' using errcode = '22023'; end if;
  select * into o from public.invoices where id = c.original_invoice_id and space_id = c.space_id;
  if o.id is null or o.status <> 'paid' then raise exception 'original_not_paid' using errcode = '22023'; end if;
  select * into a from public.accounts where id = p_account and space_id = c.space_id;
  if a.id is null then raise exception 'bad_account' using errcode = '22023'; end if;
  if a.currency <> c.currency then raise exception 'bad_currency' using errcode = '22023'; end if;
  if private.month_closed(c.space_id, p_date) then raise exception 'month_closed' using errcode = '22023'; end if;
  v_label := left('Avoir ' || c.number || ' — ' || c.customer_name, 100);
  insert into public.expenses (user_id, space_id, label, amount, category, date, account_id, status, date_mode)
    values (c.user_id, c.space_id, v_label, c.total_ht, 'remboursement_client', p_date, a.id, 'done', 'exact') returning id into v_exp;
  if c.total_vat > 0 then
    insert into public.expenses (user_id, space_id, label, amount, category, date, account_id, status, date_mode)
      values (c.user_id, c.space_id, left('TVA — ' || v_label, 100), c.total_vat, 'tva_rendue', p_date, a.id, 'done', 'exact') returning id into v_vat;
  end if;
  update public.invoices set status = 'refunded', refunded_on = p_date, refund_expense_id = v_exp, refund_vat_expense_id = v_vat where id = c.id;
  return v_exp;
end $$;
revoke all on function public.refund_credit_note(uuid, date, uuid) from public, anon;
grant execute on function public.refund_credit_note(uuid, date, uuid) to authenticated;
