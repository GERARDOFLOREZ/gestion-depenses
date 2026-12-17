-- v32 : absences et congés des employés (salaires temps 2, étape S4). Propriétaire seul.
create table if not exists public.employee_leaves (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id uuid not null,
  employee_id uuid not null references public.employees(id) on delete cascade,
  kind text not null check (kind in ('paid','unpaid','sick')),
  start_date date not null,
  end_date date not null,
  days numeric(5,2) not null check (days > 0 and days <= 366),
  note text check (note is null or length(note) <= 200),
  created_at timestamptz not null default now(),
  check (end_date >= start_date),
  constraint employee_leaves_space_user_fkey foreign key (space_id, user_id) references public.spaces(id, user_id) on delete cascade
);
create index if not exists employee_leaves_space_idx on public.employee_leaves (space_id, start_date desc);
alter table public.employee_leaves enable row level security;
revoke all on public.employee_leaves from anon, authenticated;
grant select, insert, update, delete on public.employee_leaves to authenticated;
create policy employee_leaves_select on public.employee_leaves for select using (space_id in (select private.owned_space_ids()));
create policy employee_leaves_insert on public.employee_leaves for insert
  with check (space_id in (select private.owned_space_ids()) and user_id = (select auth.uid()) and private.is_business(user_id)
    and exists (select 1 from public.employees e where e.id = employee_id and e.space_id = employee_leaves.space_id));
create policy employee_leaves_update on public.employee_leaves for update using (space_id in (select private.owned_space_ids()))
  with check (space_id in (select private.owned_space_ids()));
create policy employee_leaves_delete on public.employee_leaves for delete using (space_id in (select private.owned_space_ids()));
