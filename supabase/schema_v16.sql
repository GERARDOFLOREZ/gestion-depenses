-- v16 : ventes et achats À CRÉDIT (mode entreprise).
--  • customers : carnet de clients de l'espace (mêmes droits que suppliers).
--  • incomes / expenses : on_credit (vrai = pas encore payé), credit_currency (devise de la ligne, car pas de compte),
--    debt_id (la dette « À encaisser » / « À payer » liée), incomes.customer_id.
--    Une ligne à crédit n'a PAS de compte : elle compte dans les ventes / dépenses le jour de l'opération,
--    mais ne touche aucun solde tant qu'elle n'est pas réglée (le règlement passe par debt_payments, déjà existant).
--  • debts : customer_id / supplier_id facultatifs.
--  • Tout est nul / faux pour les lignes existantes : rien ne change pour les anciens utilisateurs.
--  • Retour en arrière : supabase/rollback_v16.sql

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id uuid not null default public.default_space_id(),
  name text not null check (length(trim(name)) between 1 and 80),
  phone text check (phone is null or length(phone) <= 40),
  note text check (note is null or length(note) <= 200),
  created_at timestamptz not null default now(),
  constraint customers_space_user_fkey foreign key (space_id, user_id) references public.spaces(id, user_id) on delete cascade
);
create unique index if not exists customers_space_name_key on public.customers (space_id, lower(trim(name)));
alter table public.customers enable row level security;

create policy customers_select on public.customers for select
  using (space_id in (select private.readable_space_ids()));
create policy customers_insert on public.customers for insert
  with check (space_id in (select private.writable_space_ids()) and private.is_business(user_id));
create policy customers_update on public.customers for update
  using (space_id in (select private.writable_space_ids()))
  with check (space_id in (select private.writable_space_ids()) and private.is_business(user_id));
create policy customers_delete on public.customers for delete
  using (space_id in (select private.writable_space_ids()));

alter table public.debts add column if not exists customer_id uuid references public.customers(id) on delete set null;
alter table public.debts add column if not exists supplier_id uuid references public.suppliers(id) on delete set null;

alter table public.incomes add column if not exists on_credit boolean not null default false;
alter table public.incomes add column if not exists credit_currency text;
alter table public.incomes add column if not exists debt_id uuid references public.debts(id) on delete set null;
alter table public.incomes add column if not exists customer_id uuid references public.customers(id) on delete set null;
alter table public.expenses add column if not exists on_credit boolean not null default false;
alter table public.expenses add column if not exists credit_currency text;
alter table public.expenses add column if not exists debt_id uuid references public.debts(id) on delete set null;

alter table public.incomes drop constraint if exists incomes_credit_check;
alter table public.incomes add constraint incomes_credit_check
  check ((on_credit and account_id is null and credit_currency is not null) or (not on_credit and credit_currency is null));
alter table public.expenses drop constraint if exists expenses_credit_check;
alter table public.expenses add constraint expenses_credit_check
  check ((on_credit and account_id is null and credit_currency is not null) or (not on_credit and credit_currency is null));
