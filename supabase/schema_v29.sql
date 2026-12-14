-- v29 : EMPLOYÉS ET SALAIRES — temps 1 « Libre » (mode entreprise, propriétaire seul).
--  • employees : fiche (simple ou complète au choix du patron : les champs détaillés sont facultatifs).
--  • salary_advances : avances sur salaire (sortie d'argent immédiate, à déduire d'une paie ou à reporter).
--  • payrolls : une paie par employé et par mois ; les montants des cotisations sont saisis librement (aucun taux légal codé).
--  Tout passe par des fonctions (give_advance, validate_payroll, cancel_payroll) : la paie et ses dépenses sont créées d'un seul bloc.
--  Seul le propriétaire de l'espace voit et gère les salaires (RLS owner-only).
--  Retour en arrière : supabase/rollback_v29.sql

create table if not exists public.employees (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id uuid not null,
  name text not null check (length(trim(name)) between 1 and 80),
  job_title text check (job_title is null or length(job_title) <= 80),
  base_salary numeric(14,2) not null default 0 check (base_salary >= 0),
  hired_on date,
  left_on date,
  details boolean not null default false,
  phone text check (phone is null or length(phone) <= 40),
  national_id text check (national_id is null or length(national_id) <= 40),
  contract_type text check (contract_type is null or contract_type in ('cdi','cdd','stage','journalier','autre')),
  contract_end date,
  social_number text check (social_number is null or length(social_number) <= 40),
  note text check (note is null or length(note) <= 300),
  created_at timestamptz not null default now(),
  constraint employees_space_user_fkey foreign key (space_id, user_id) references public.spaces(id, user_id) on delete cascade
);
create index if not exists employees_space_idx on public.employees (space_id);

create table if not exists public.payrolls (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id uuid not null,
  employee_id uuid not null references public.employees(id) on delete restrict,
  month date not null check (month = date_trunc('month', month)::date),
  paid_on date not null,
  account_id uuid references public.accounts(id) on delete set null,
  base numeric(14,2) not null check (base >= 0),
  bonus numeric(14,2) not null default 0 check (bonus >= 0),
  deductions numeric(14,2) not null default 0 check (deductions >= 0),
  social_employee numeric(14,2) not null default 0 check (social_employee >= 0),
  social_employer numeric(14,2) not null default 0 check (social_employer >= 0),
  advances_deducted numeric(14,2) not null default 0 check (advances_deducted >= 0),
  net numeric(14,2) not null check (net >= 0),
  salary_expense_id uuid references public.expenses(id) on delete set null,
  social_expense_id uuid references public.expenses(id) on delete set null,
  note text check (note is null or length(note) <= 200),
  created_at timestamptz not null default now(),
  constraint payrolls_space_user_fkey foreign key (space_id, user_id) references public.spaces(id, user_id) on delete cascade,
  unique (employee_id, month)
);
create index if not exists payrolls_space_idx on public.payrolls (space_id, month desc);

create table if not exists public.salary_advances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id uuid not null,
  employee_id uuid not null references public.employees(id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  date date not null,
  account_id uuid references public.accounts(id) on delete set null,
  note text check (note is null or length(note) <= 200),
  payroll_id uuid references public.payrolls(id) on delete set null,
  carried integer not null default 0,
  expense_id uuid references public.expenses(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint advances_space_user_fkey foreign key (space_id, user_id) references public.spaces(id, user_id) on delete cascade
);
create index if not exists advances_space_idx on public.salary_advances (space_id, employee_id);

alter table public.employees enable row level security;
alter table public.payrolls enable row level security;
alter table public.salary_advances enable row level security;
revoke all on public.employees, public.payrolls, public.salary_advances from anon, authenticated;
grant select on public.payrolls, public.salary_advances to authenticated;
grant select, insert, update, delete on public.employees to authenticated;

-- propriétaire seul
create policy employees_select on public.employees for select using (space_id in (select private.owned_space_ids()));
create policy employees_insert on public.employees for insert
  with check (space_id in (select private.owned_space_ids()) and user_id = (select auth.uid()) and private.is_business(user_id));
create policy employees_update on public.employees for update using (space_id in (select private.owned_space_ids()))
  with check (space_id in (select private.owned_space_ids()));
create policy employees_delete on public.employees for delete using (space_id in (select private.owned_space_ids()));
create policy payrolls_select on public.payrolls for select using (space_id in (select private.owned_space_ids()));
create policy advances_select on public.salary_advances for select using (space_id in (select private.owned_space_ids()));

-- Avance : dépense immédiate (sortie de compte) + ligne d'avance en attente.
create or replace function public.give_advance(p_employee uuid, p_amount numeric, p_date date, p_account uuid, p_note text)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare e public.employees; v_exp uuid; v_id uuid;
begin
  select * into e from public.employees where id = p_employee;
  if e.id is null or e.space_id not in (select private.owned_space_ids()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not private.is_business(e.user_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'bad_amount' using errcode = '22023'; end if;
  if not exists (select 1 from public.accounts where id = p_account and space_id = e.space_id) then raise exception 'bad_account' using errcode = '22023'; end if;
  insert into public.expenses (user_id, space_id, label, amount, category, date, account_id, status, date_mode)
    values (e.user_id, e.space_id, left('Avance — ' || e.name, 100), p_amount, 'autre', p_date, p_account, 'done', 'exact')
    returning id into v_exp;
  insert into public.salary_advances (user_id, space_id, employee_id, amount, date, account_id, note, expense_id)
    values (e.user_id, e.space_id, e.id, p_amount, p_date, p_account, nullif(left(coalesce(p_note, ''), 200), ''), v_exp)
    returning id into v_id;
  return v_id;
end $$;

-- Paie du mois : crée la paie + la dépense « salaire net » + la dépense « charges sociales » ; marque les avances déduites ;
-- les avances non cochées restent en attente (reportées, compteur +1).
create or replace function public.validate_payroll(
  p_employee uuid, p_month date, p_paid_on date, p_account uuid,
  p_base numeric, p_bonus numeric, p_deductions numeric, p_social_employee numeric, p_social_employer numeric,
  p_advance_ids uuid[], p_note text)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare e public.employees; v_adv numeric := 0; v_net numeric; v_pid uuid; v_sal uuid; v_soc uuid; v_social numeric;
begin
  select * into e from public.employees where id = p_employee;
  if e.id is null or e.space_id not in (select private.owned_space_ids()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not private.is_business(e.user_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_month <> date_trunc('month', p_month)::date then raise exception 'bad_month' using errcode = '22023'; end if;
  if not exists (select 1 from public.accounts where id = p_account and space_id = e.space_id) then raise exception 'bad_account' using errcode = '22023'; end if;
  if least(p_base, p_bonus, p_deductions, p_social_employee, p_social_employer) < 0 then raise exception 'bad_amount' using errcode = '22023'; end if;
  if exists (select 1 from public.payrolls where employee_id = e.id and month = p_month) then raise exception 'payroll_exists' using errcode = '23505'; end if;
  select coalesce(sum(amount), 0) into v_adv from public.salary_advances
    where employee_id = e.id and payroll_id is null and id = any (coalesce(p_advance_ids, '{}'));
  v_net := p_base + p_bonus - p_deductions - p_social_employee - v_adv;
  if v_net < 0 then raise exception 'net_negative' using errcode = '22023'; end if;
  v_social := p_social_employee + p_social_employer;

  if v_net > 0 then
    insert into public.expenses (user_id, space_id, label, amount, category, date, account_id, status, date_mode)
      values (e.user_id, e.space_id, left('Salaire — ' || e.name || ' — ' || to_char(p_month, 'YYYY-MM'), 100), v_net, 'autre', p_paid_on, p_account, 'done', 'exact')
      returning id into v_sal;
  end if;
  if v_social > 0 then
    insert into public.expenses (user_id, space_id, label, amount, category, date, account_id, status, date_mode)
      values (e.user_id, e.space_id, left('Charges sociales — ' || e.name || ' — ' || to_char(p_month, 'YYYY-MM'), 100), v_social, 'autre', p_paid_on, p_account, 'done', 'exact')
      returning id into v_soc;
  end if;
  insert into public.payrolls (user_id, space_id, employee_id, month, paid_on, account_id, base, bonus, deductions, social_employee, social_employer, advances_deducted, net, salary_expense_id, social_expense_id, note)
    values (e.user_id, e.space_id, e.id, p_month, p_paid_on, p_account, p_base, p_bonus, p_deductions, p_social_employee, p_social_employer, v_adv, v_net, v_sal, v_soc, nullif(left(coalesce(p_note, ''), 200), ''))
    returning id into v_pid;
  update public.salary_advances set payroll_id = v_pid
    where employee_id = e.id and payroll_id is null and id = any (coalesce(p_advance_ids, '{}'));
  update public.salary_advances set carried = carried + 1
    where employee_id = e.id and payroll_id is null;
  return v_pid;
end $$;

-- Annuler une paie : supprime la paie et ses dépenses (refusé si une dépense est protégée ou si le mois est clôturé) ;
-- les avances déduites redeviennent « en attente ».
create or replace function public.cancel_payroll(p_payroll uuid)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare p public.payrolls;
begin
  select * into p from public.payrolls where id = p_payroll;
  if p.id is null or p.space_id not in (select private.owned_space_ids()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  update public.salary_advances set payroll_id = null where payroll_id = p.id;
  delete from public.payrolls where id = p.id;
  delete from public.expenses where id in (p.salary_expense_id, p.social_expense_id);
end $$;

revoke all on function public.give_advance(uuid, numeric, date, uuid, text) from public, anon;
revoke all on function public.validate_payroll(uuid, date, date, uuid, numeric, numeric, numeric, numeric, numeric, uuid[], text) from public, anon;
revoke all on function public.cancel_payroll(uuid) from public, anon;
grant execute on function public.give_advance(uuid, numeric, date, uuid, text) to authenticated;
grant execute on function public.validate_payroll(uuid, date, date, uuid, numeric, numeric, numeric, numeric, numeric, uuid[], text) to authenticated;
grant execute on function public.cancel_payroll(uuid) to authenticated;

-- Annuler une avance non encore déduite : supprime l'avance et sa dépense (refusé si protégée / mois clôturé).
create or replace function public.cancel_advance(p_advance uuid)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.salary_advances;
begin
  select * into a from public.salary_advances where id = p_advance;
  if a.id is null or a.space_id not in (select private.owned_space_ids()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if a.payroll_id is not null then raise exception 'advance_deducted' using errcode = '22023'; end if;
  delete from public.salary_advances where id = a.id;
  delete from public.expenses where id = a.expense_id;
end $$;
revoke all on function public.cancel_advance(uuid) from public, anon;
grant execute on function public.cancel_advance(uuid) to authenticated;
