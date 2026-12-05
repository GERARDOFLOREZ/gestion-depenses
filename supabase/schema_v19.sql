-- v19 : règle automatique « X % des ventes va dans ce fonds » (mode entreprise).
--  • fund_rules : une règle par fonds (goals). Le montant est CALCULÉ côté appli (pourcentage des ventes
--    depuis la date de départ, dans la devise du fonds) : rien n'est dupliqué, donc rien ne peut se désynchroniser.
--  Retour en arrière : supabase/rollback_v19.sql
create table if not exists public.fund_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id uuid not null default public.default_space_id(),
  goal_id uuid not null unique references public.goals(id) on delete cascade,
  percent numeric(5,2) not null check (percent > 0 and percent <= 100),
  start_date date not null,
  created_at timestamptz not null default now(),
  constraint fund_rules_space_user_fkey foreign key (space_id, user_id) references public.spaces(id, user_id) on delete cascade
);
create index if not exists fund_rules_space_idx on public.fund_rules (space_id);
alter table public.fund_rules enable row level security;
create policy fund_rules_select on public.fund_rules for select using (space_id in (select private.readable_space_ids()));
create policy fund_rules_insert on public.fund_rules for insert with check (space_id in (select private.writable_space_ids()) and private.is_business(user_id));
create policy fund_rules_update on public.fund_rules for update using (space_id in (select private.writable_space_ids())) with check (space_id in (select private.writable_space_ids()) and private.is_business(user_id));
create policy fund_rules_delete on public.fund_rules for delete using (space_id in (select private.writable_space_ids()));
