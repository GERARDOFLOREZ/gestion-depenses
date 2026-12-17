-- v31 : cotisations à taux paramétrables (salaires temps 2, étape S1).
-- Aucun taux légal n'est codé : le patron saisit ses propres lignes (nom, taux en %, plafond facultatif).
create table if not exists public.payroll_rates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id uuid not null,
  label text not null check (length(trim(label)) between 1 and 60),
  kind text not null check (kind in ('employee','employer')),
  rate numeric(7,4) not null check (rate >= 0 and rate <= 100),
  ceiling numeric(14,2) check (ceiling is null or ceiling > 0),
  position int not null default 0,
  created_at timestamptz not null default now(),
  constraint payroll_rates_space_user_fkey foreign key (space_id, user_id) references public.spaces(id, user_id) on delete cascade
);
create index if not exists payroll_rates_space_idx on public.payroll_rates (space_id, position);
alter table public.payroll_rates enable row level security;
revoke all on public.payroll_rates from anon, authenticated;
grant select, insert, update, delete on public.payroll_rates to authenticated;
create policy payroll_rates_select on public.payroll_rates for select using (space_id in (select private.owned_space_ids()));
create policy payroll_rates_insert on public.payroll_rates for insert
  with check (space_id in (select private.owned_space_ids()) and user_id = (select auth.uid()) and private.is_business(user_id));
create policy payroll_rates_update on public.payroll_rates for update using (space_id in (select private.owned_space_ids()))
  with check (space_id in (select private.owned_space_ids()));
create policy payroll_rates_delete on public.payroll_rates for delete using (space_id in (select private.owned_space_ids()));
