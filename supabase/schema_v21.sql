-- v21 : VIREMENT ENTRE ESPACES (niveau Plus et Entreprise).
--  • space_transfers : de l'argent passe d'un compte d'un espace à un compte d'un autre espace du MÊME propriétaire,
--    sans créer ni revenu ni dépense (les deux soldes bougent, le bénéfice non).
--  • kind : 'apport' (patron → activité), 'retrait' (activité → patron), 'salaire' (activité → patron, compté dans les charges),
--    'autre' (entre deux activités, perso ↔ CESAM…).
--  • Devises : même devise = même montant ; devises différentes = to_amount saisi (taux de change).
--  • Écriture : propriétaire des DEUX espaces, niveau Plus ou Entreprise. Lecture : ceux qui lisent l'un des deux espaces.
--  • Retour en arrière : supabase/rollback_v21.sql

create table if not exists public.space_transfers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  from_space_id uuid not null references public.spaces(id) on delete cascade,
  to_space_id uuid not null references public.spaces(id) on delete cascade,
  from_account_id uuid not null references public.accounts(id) on delete cascade,
  to_account_id uuid not null references public.accounts(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  to_amount numeric(14,2) not null check (to_amount > 0),
  date date not null,
  kind text not null default 'autre' check (kind in ('apport','retrait','salaire','autre')),
  note text check (note is null or length(note) <= 200),
  created_at timestamptz not null default now(),
  check (from_space_id <> to_space_id),
  check (from_account_id <> to_account_id)
);
create index if not exists space_transfers_from_idx on public.space_transfers (from_space_id, date);
create index if not exists space_transfers_to_idx on public.space_transfers (to_space_id, date);
alter table public.space_transfers enable row level security;

create policy space_transfers_select on public.space_transfers for select
  using (from_space_id in (select private.readable_space_ids()) or to_space_id in (select private.readable_space_ids()));

create policy space_transfers_insert on public.space_transfers for insert
  with check (
    user_id = (select auth.uid())
    and private.plan_of((select auth.uid())) in ('plus','entreprise')
    and from_space_id in (select private.owned_space_ids())
    and to_space_id in (select private.owned_space_ids())
    and exists (select 1 from public.accounts a where a.id = from_account_id and a.space_id = from_space_id)
    and exists (select 1 from public.accounts b where b.id = to_account_id and b.space_id = to_space_id)
    and (
      (select a.currency from public.accounts a where a.id = from_account_id) <> (select b.currency from public.accounts b where b.id = to_account_id)
      or amount = to_amount
    )
  );

create policy space_transfers_delete on public.space_transfers for delete
  using (user_id = (select auth.uid()));
-- pas de modification : on supprime et on recrée.
