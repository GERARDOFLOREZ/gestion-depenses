-- v12 : produits des ventes en direct (mode entreprise).
--  • products : catalogue de l'espace (nom + prix). Lecture : membres ; écriture : propriétaire + « saisie »,
--    seulement si le propriétaire de l'espace a le mode entreprise.
--  • incomes.product_id / incomes.quantity : facultatifs (nuls pour tous les revenus existants).
--  • Retour en arrière : supabase/rollback_v12.sql

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id uuid not null default public.default_space_id(),
  name text not null check (length(trim(name)) between 1 and 80),
  price numeric not null check (price >= 0),
  created_at timestamptz not null default now(),
  constraint products_space_user_fkey foreign key (space_id, user_id) references public.spaces(id, user_id) on delete cascade
);
create unique index if not exists products_space_name_key on public.products (space_id, lower(trim(name)));
alter table public.products enable row level security;

create policy products_select on public.products for select
  using (space_id in (select private.readable_space_ids()));
create policy products_insert on public.products for insert
  with check (space_id in (select private.writable_space_ids()) and private.is_business(user_id));
create policy products_update on public.products for update
  using (space_id in (select private.writable_space_ids()))
  with check (space_id in (select private.writable_space_ids()) and private.is_business(user_id));
create policy products_delete on public.products for delete
  using (space_id in (select private.writable_space_ids()));

alter table public.incomes add column if not exists product_id uuid references public.products(id) on delete set null;
alter table public.incomes add column if not exists quantity numeric check (quantity > 0);
