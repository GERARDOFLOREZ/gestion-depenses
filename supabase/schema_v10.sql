-- v10 : caisse du jour (mode entreprise).
--  • Un enregistrement par compte espèces et par jour : montant attendu, montant compté, note.
--  • Lecture : propriétaire + membres de l'espace. Écriture : propriétaire + « saisie », et seulement si
--    le propriétaire de l'espace a le mode entreprise (user_plans.business). L'historique reste lisible sans abonnement.
--  • Retour en arrière : supabase/rollback_v10.sql

create or replace function private.is_business(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select business from public.user_plans where user_id = p_user), false)
$$;
revoke all on function private.is_business(uuid) from public, anon;
grant execute on function private.is_business(uuid) to authenticated;

create table if not exists public.cash_closings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id uuid not null default public.default_space_id(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  date date not null,
  expected numeric not null,
  counted numeric not null,
  note text,
  created_at timestamptz not null default now(),
  constraint cash_closings_space_user_fkey foreign key (space_id, user_id) references public.spaces(id, user_id) on delete cascade,
  constraint cash_closings_account_date_key unique (account_id, date)
);
create index if not exists idx_cash_closings_space_date on public.cash_closings (space_id, date desc);
alter table public.cash_closings enable row level security;

create policy cash_closings_select on public.cash_closings for select
  using (space_id in (select private.readable_space_ids()));
create policy cash_closings_insert on public.cash_closings for insert
  with check (space_id in (select private.writable_space_ids()) and private.is_business(user_id));
create policy cash_closings_update on public.cash_closings for update
  using (space_id in (select private.writable_space_ids()))
  with check (space_id in (select private.writable_space_ids()) and private.is_business(user_id));
create policy cash_closings_delete on public.cash_closings for delete
  using (space_id in (select private.writable_space_ids()));
