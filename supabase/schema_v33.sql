-- v33 : « autres motifs » dans la paie (lignes libres), motifs enregistrés, absence « Autre ».
alter table public.payrolls add column if not exists lines jsonb not null default '[]'::jsonb;

create table if not exists public.payroll_presets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id uuid not null,
  label text not null check (length(trim(label)) between 1 and 60),
  sign text not null check (sign in ('plus','minus')),
  amount numeric(14,2) check (amount is null or amount > 0),
  social boolean not null default true,
  position int not null default 0,
  created_at timestamptz not null default now(),
  constraint payroll_presets_space_user_fkey foreign key (space_id, user_id) references public.spaces(id, user_id) on delete cascade
);
create index if not exists payroll_presets_space_idx on public.payroll_presets (space_id, position);
alter table public.payroll_presets enable row level security;
revoke all on public.payroll_presets from anon, authenticated;
grant select, insert, update, delete on public.payroll_presets to authenticated;
create policy payroll_presets_select on public.payroll_presets for select using (space_id in (select private.owned_space_ids()));
create policy payroll_presets_insert on public.payroll_presets for insert
  with check (space_id in (select private.owned_space_ids()) and user_id = (select auth.uid()) and private.is_business(user_id));
create policy payroll_presets_update on public.payroll_presets for update using (space_id in (select private.owned_space_ids()))
  with check (space_id in (select private.owned_space_ids()));
create policy payroll_presets_delete on public.payroll_presets for delete using (space_id in (select private.owned_space_ids()));

-- absence « Autre » : motif libre, payée ou non
alter table public.employee_leaves drop constraint if exists employee_leaves_kind_check;
alter table public.employee_leaves add constraint employee_leaves_kind_check check (kind in ('paid','unpaid','sick','other'));
alter table public.employee_leaves add column if not exists label text check (label is null or length(label) <= 60);
alter table public.employee_leaves add column if not exists paid boolean;
alter table public.employee_leaves drop constraint if exists employee_leaves_other_check;
alter table public.employee_leaves add constraint employee_leaves_other_check
  check (kind <> 'other' or (length(trim(coalesce(label, ''))) > 0 and paid is not null));

drop function if exists public.validate_payroll(uuid, date, date, uuid, numeric, numeric, numeric, numeric, numeric, uuid[], text, uuid, numeric);

create or replace function public.validate_payroll(
  p_employee uuid, p_month date, p_paid_on date, p_account uuid,
  p_base numeric, p_bonus numeric, p_deductions numeric, p_social_employee numeric, p_social_employer numeric,
  p_advance_ids uuid[], p_note text, p_dest_account uuid default null, p_dest_amount numeric default null, p_lines jsonb default null)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare e public.employees; v_adv numeric := 0; v_net numeric; v_pid uuid; v_sal uuid; v_soc uuid; v_tr uuid; v_social numeric;
        src public.accounts; dst public.accounts; v_to numeric; ln jsonb; v_plus numeric := 0; v_minus numeric := 0;
begin
  select * into e from public.employees where id = p_employee;
  if e.id is null or e.space_id not in (select private.owned_space_ids()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not private.is_business(e.user_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_month <> date_trunc('month', p_month)::date then raise exception 'bad_month' using errcode = '22023'; end if;
  select * into src from public.accounts where id = p_account and space_id = e.space_id;
  if src.id is null then raise exception 'bad_account' using errcode = '22023'; end if;
  if least(p_base, p_bonus, p_deductions, p_social_employee, p_social_employer) < 0 then raise exception 'bad_amount' using errcode = '22023'; end if;
  if p_lines is not null then
    -- lignes libres : détail seulement ; les totaux restent dans p_bonus / p_deductions (qui doivent les contenir)
    if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) > 30 then raise exception 'bad_lines' using errcode = '22023'; end if;
    for ln in select * from jsonb_array_elements(p_lines) loop
      if length(trim(coalesce(ln->>'label', ''))) not between 1 and 60 or coalesce(ln->>'sign', '') not in ('plus', 'minus')
         or coalesce((ln->>'amount')::numeric, 0) <= 0 then raise exception 'bad_lines' using errcode = '22023'; end if;
      if ln->>'sign' = 'plus' then v_plus := v_plus + (ln->>'amount')::numeric; else v_minus := v_minus + (ln->>'amount')::numeric; end if;
    end loop;
    if p_bonus < v_plus or p_deductions < v_minus then raise exception 'bad_lines' using errcode = '22023'; end if;
  end if;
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
  insert into public.payrolls (user_id, space_id, employee_id, month, paid_on, account_id, base, bonus, deductions, social_employee, social_employer, advances_deducted, net, salary_expense_id, social_expense_id, transfer_id, note, lines)
    values (e.user_id, e.space_id, e.id, p_month, p_paid_on, p_account, p_base, p_bonus, p_deductions, p_social_employee, p_social_employer, v_adv, v_net, v_sal, v_soc, v_tr, nullif(left(coalesce(p_note, ''), 200), ''), coalesce(p_lines, '[]'::jsonb))
    returning id into v_pid;
  if not e.is_owner then
    update public.salary_advances set payroll_id = v_pid
      where employee_id = e.id and payroll_id is null and id = any (coalesce(p_advance_ids, '{}'));
    update public.salary_advances set carried = carried + 1
      where employee_id = e.id and payroll_id is null;
  end if;
  return v_pid;
end $$;

revoke all on function public.validate_payroll(uuid, date, date, uuid, numeric, numeric, numeric, numeric, numeric, uuid[], text, uuid, numeric, jsonb) from public, anon;
grant execute on function public.validate_payroll(uuid, date, date, uuid, numeric, numeric, numeric, numeric, numeric, uuid[], text, uuid, numeric, jsonb) to authenticated;
