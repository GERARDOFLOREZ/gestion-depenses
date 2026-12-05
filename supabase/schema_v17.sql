-- v17 : PLAN DE PAIEMENT (échéancier) sur les dettes / créances (mode entreprise).
--  • debt_installments : lignes libres (montant + date) rattachées à une dette ; leur somme = montant de la dette.
--  • Le payé est réparti automatiquement dans l'ordre des dates (calculé côté appli, rien à stocker).
--  • Additif : aucun effet pour les dettes existantes. Retour en arrière : supabase/rollback_v17.sql

create table if not exists public.debt_installments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id uuid not null default public.default_space_id(),
  debt_id uuid not null references public.debts(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  due_date date not null,
  created_at timestamptz not null default now(),
  constraint debt_installments_space_user_fkey foreign key (space_id, user_id) references public.spaces(id, user_id) on delete cascade
);
create index if not exists debt_installments_debt_idx on public.debt_installments (debt_id, due_date);
alter table public.debt_installments enable row level security;

create policy debt_installments_select on public.debt_installments for select
  using (space_id in (select private.readable_space_ids()));
create policy debt_installments_insert on public.debt_installments for insert
  with check (space_id in (select private.writable_space_ids()) and private.is_business(user_id));
create policy debt_installments_update on public.debt_installments for update
  using (space_id in (select private.writable_space_ids()))
  with check (space_id in (select private.writable_space_ids()) and private.is_business(user_id));
create policy debt_installments_delete on public.debt_installments for delete
  using (space_id in (select private.writable_space_ids()));
