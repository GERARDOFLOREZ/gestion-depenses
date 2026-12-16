-- v30 : EMPLOYÉS ET SALAIRES — catégories dédiées, rémunération du dirigeant, annulation professionnelle.
--  • Catégories « Salaires » et « Charges sociales » (id 'salaires' / 'charges_sociales', réservées au mode entreprise côté application).
--  • Dirigeant : une fiche employé peut être marquée « dirigeant » (le patron lui-même, une seule par espace).
--    Sa paie est versée sur un compte de l'un de SES autres espaces : le virement (type 'salaire') est créé avec la paie,
--    il est compté dans les charges de l'activité et n'est PAS une dépense (pas de double compte).
--  • Annulation d'une paie, motif obligatoire :
--      – dans les 24 h qui suivent la validation (et mois non clôturé) : correction d'une erreur de saisie, la paie et ses écritures sont retirées ;
--      – ensuite : écritures d'annulation (dépenses négatives liées à l'originale / virement inverse), la paie reste visible « annulée ».
--    Les avances déduites redeviennent « à déduire ». Un nouveau paiement du même mois est alors possible.
--  Retour en arrière : supabase/rollback_v30.sql

alter table public.employees add column if not exists is_owner boolean not null default false;
create unique index if not exists employees_one_owner_per_space on public.employees (space_id) where is_owner;

alter table public.payrolls add column if not exists transfer_id uuid references public.space_transfers(id) on delete set null;
alter table public.payrolls add column if not exists cancelled_at timestamptz;
alter table public.payrolls add column if not exists cancel_reason text check (cancel_reason is null or length(cancel_reason) <= 200);
alter table public.payrolls add column if not exists cancel_entries uuid[] not null default '{}';
alter table public.payrolls drop constraint if exists payrolls_employee_id_month_key;
create unique index if not exists payrolls_one_active_per_month on public.payrolls (employee_id, month) where cancelled_at is null;

drop function if exists public.validate_payroll(uuid, date, date, uuid, numeric, numeric, numeric, numeric, numeric, uuid[], text);
drop function if exists public.cancel_payroll(uuid);

create or replace function public.give_advance(p_employee uuid, p_amount numeric, p_date date, p_account uuid, p_note text)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare e public.employees; v_exp uuid; v_id uuid;
begin
  select * into e from public.employees where id = p_employee;
  if e.id is null or e.space_id not in (select private.owned_space_ids()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not private.is_business(e.user_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if e.is_owner then raise exception 'owner_no_advance' using errcode = '22023'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'bad_amount' using errcode = '22023'; end if;
  if not exists (select 1 from public.accounts where id = p_account and space_id = e.space_id) then raise exception 'bad_account' using errcode = '22023'; end if;
  insert into public.expenses (user_id, space_id, label, amount, category, date, account_id, status, date_mode)
    values (e.user_id, e.space_id, left('Avance — ' || e.name, 100), p_amount, 'salaires', p_date, p_account, 'done', 'exact')
    returning id into v_exp;
  insert into public.salary_advances (user_id, space_id, employee_id, amount, date, account_id, note, expense_id)
    values (e.user_id, e.space_id, e.id, p_amount, p_date, p_account, nullif(left(coalesce(p_note, ''), 200), ''), v_exp)
    returning id into v_id;
  return v_id;
end $$;

create or replace function public.validate_payroll(
  p_employee uuid, p_month date, p_paid_on date, p_account uuid,
  p_base numeric, p_bonus numeric, p_deductions numeric, p_social_employee numeric, p_social_employer numeric,
  p_advance_ids uuid[], p_note text, p_dest_account uuid default null, p_dest_amount numeric default null)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare e public.employees; v_adv numeric := 0; v_net numeric; v_pid uuid; v_sal uuid; v_soc uuid; v_tr uuid; v_social numeric;
        src public.accounts; dst public.accounts; v_to numeric;
begin
  select * into e from public.employees where id = p_employee;
  if e.id is null or e.space_id not in (select private.owned_space_ids()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not private.is_business(e.user_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_month <> date_trunc('month', p_month)::date then raise exception 'bad_month' using errcode = '22023'; end if;
  select * into src from public.accounts where id = p_account and space_id = e.space_id;
  if src.id is null then raise exception 'bad_account' using errcode = '22023'; end if;
  if least(p_base, p_bonus, p_deductions, p_social_employee, p_social_employer) < 0 then raise exception 'bad_amount' using errcode = '22023'; end if;
  if exists (select 1 from public.payrolls where employee_id = e.id and month = p_month and cancelled_at is null) then raise exception 'payroll_exists' using errcode = '23505'; end if;
  if not e.is_owner then
    select coalesce(sum(amount), 0) into v_adv from public.salary_advances
      where employee_id = e.id and payroll_id is null and id = any (coalesce(p_advance_ids, '{}'));
  end if;
  v_net := p_base + p_bonus - p_deductions - p_social_employee - v_adv;
  if v_net < 0 then raise exception 'net_negative' using errcode = '22023'; end if;
  v_social := p_social_employee + p_social_employer;

  if e.is_owner then
    -- rémunération du dirigeant : virement « salaire » vers un compte d'un autre de ses espaces
    if v_net <= 0 then raise exception 'net_negative' using errcode = '22023'; end if;
    select a.* into dst from public.accounts a join public.spaces s on s.id = a.space_id
      where a.id = p_dest_account and s.user_id = e.user_id and a.space_id <> e.space_id;
    if dst.id is null then raise exception 'bad_destination' using errcode = '22023'; end if;
    v_to := case when dst.currency = src.currency then v_net else p_dest_amount end;
    if v_to is null or v_to <= 0 then raise exception 'bad_destination_amount' using errcode = '22023'; end if;
    insert into public.space_transfers (user_id, from_space_id, to_space_id, from_account_id, to_account_id, amount, to_amount, date, kind, note)
      values (e.user_id, e.space_id, dst.space_id, src.id, dst.id, v_net, v_to, p_paid_on, 'salaire', left('Salaire — ' || to_char(p_month, 'YYYY-MM'), 200))
      returning id into v_tr;
  elsif v_net > 0 then
    insert into public.expenses (user_id, space_id, label, amount, category, date, account_id, status, date_mode)
      values (e.user_id, e.space_id, left('Salaire — ' || e.name || ' — ' || to_char(p_month, 'YYYY-MM'), 100), v_net, 'salaires', p_paid_on, p_account, 'done', 'exact')
      returning id into v_sal;
  end if;
  if v_social > 0 then
    insert into public.expenses (user_id, space_id, label, amount, category, date, account_id, status, date_mode)
      values (e.user_id, e.space_id, left('Charges sociales — ' || e.name || ' — ' || to_char(p_month, 'YYYY-MM'), 100), v_social, 'charges_sociales', p_paid_on, p_account, 'done', 'exact')
      returning id into v_soc;
  end if;
  insert into public.payrolls (user_id, space_id, employee_id, month, paid_on, account_id, base, bonus, deductions, social_employee, social_employer, advances_deducted, net, salary_expense_id, social_expense_id, transfer_id, note)
    values (e.user_id, e.space_id, e.id, p_month, p_paid_on, p_account, p_base, p_bonus, p_deductions, p_social_employee, p_social_employer, v_adv, v_net, v_sal, v_soc, v_tr, nullif(left(coalesce(p_note, ''), 200), ''))
    returning id into v_pid;
  if not e.is_owner then
    update public.salary_advances set payroll_id = v_pid
      where employee_id = e.id and payroll_id is null and id = any (coalesce(p_advance_ids, '{}'));
    update public.salary_advances set carried = carried + 1
      where employee_id = e.id and payroll_id is null;
  end if;
  return v_pid;
end $$;

create or replace function public.cancel_payroll(p_payroll uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare p public.payrolls; x public.expenses; t public.space_transfers; v_new uuid; v_entries uuid[] := '{}';
        v_reason text := left(trim(coalesce(p_reason, '')), 200);
begin
  select * into p from public.payrolls where id = p_payroll;
  if p.id is null or p.space_id not in (select private.owned_space_ids()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p.cancelled_at is not null then raise exception 'already_cancelled' using errcode = '22023'; end if;
  if v_reason = '' then raise exception 'reason_required' using errcode = '22023'; end if;

  update public.salary_advances set payroll_id = null where payroll_id = p.id;

  if now() < p.created_at + interval '24 hours' and not private.month_closed(p.space_id, p.paid_on) then
    -- erreur de saisie corrigée dans le délai de grâce : la paie et ses écritures sont retirées
    delete from public.payrolls where id = p.id;
    delete from public.expenses where id in (p.salary_expense_id, p.social_expense_id);
    if p.transfer_id is not null then delete from public.space_transfers where id = p.transfer_id; end if;
    return;
  end if;

  -- sinon : écritures d'annulation, l'originale reste visible
  for x in select * from public.expenses where id in (p.salary_expense_id, p.social_expense_id) loop
    insert into public.expenses (user_id, space_id, label, amount, category, date, account_id, status, date_mode, correction_of)
      values (x.user_id, x.space_id, left('Annulation — ' || x.label, 100), -x.amount, x.category, current_date, x.account_id, 'done', 'exact', x.id)
      returning id into v_new;
    v_entries := v_entries || v_new;
  end loop;
  if p.transfer_id is not null then
    select * into t from public.space_transfers where id = p.transfer_id;
    insert into public.space_transfers (user_id, from_space_id, to_space_id, from_account_id, to_account_id, amount, to_amount, date, kind, note, cancels)
      values (t.user_id, t.to_space_id, t.from_space_id, t.to_account_id, t.from_account_id, t.to_amount, t.amount, current_date, t.kind, left('Annulation — ' || coalesce(t.note, ''), 200), t.id)
      returning id into v_new;
    v_entries := v_entries || v_new;
  end if;
  update public.payrolls set cancelled_at = now(), cancel_reason = v_reason, cancel_entries = v_entries where id = p.id;
end $$;

revoke all on function public.validate_payroll(uuid, date, date, uuid, numeric, numeric, numeric, numeric, numeric, uuid[], text, uuid, numeric) from public, anon;
revoke all on function public.cancel_payroll(uuid, text) from public, anon;
grant execute on function public.validate_payroll(uuid, date, date, uuid, numeric, numeric, numeric, numeric, numeric, uuid[], text, uuid, numeric) to authenticated;
grant execute on function public.cancel_payroll(uuid, text) to authenticated;
