-- v18 : RÉSERVES D'ENTREPRISE (mode entreprise) — amortissements, provisions, réserves sur bénéfice.
--  • fixed_assets : immobilisations (four, camion, matériel…) amorties en linéaire (calcul côté appli).
--  • provisions   : risques prévus (client douteux, stock, litige…), éventuellement liées à une dette (client).
--  • profit_reserves : réserves prises sur le bénéfice (légale, facultative, report à nouveau).
--  Additif : aucune donnée existante touchée. Retour en arrière : supabase/rollback_v18.sql

create table if not exists public.fixed_assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id uuid not null default public.default_space_id(),
  name text not null check (length(trim(name)) between 1 and 80),
  cost numeric(14,2) not null check (cost > 0),
  residual numeric(14,2) not null default 0 check (residual >= 0),
  currency text not null,
  purchase_date date not null,
  life_years numeric(5,2) not null check (life_years > 0 and life_years <= 100),
  note text check (note is null or length(note) <= 200),
  created_at timestamptz not null default now(),
  check (residual < cost),
  constraint fixed_assets_space_user_fkey foreign key (space_id, user_id) references public.spaces(id, user_id) on delete cascade
);

create table if not exists public.provisions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id uuid not null default public.default_space_id(),
  kind text not null check (kind in ('client','stock','litige','autre')),
  label text not null check (length(trim(label)) between 1 and 80),
  amount numeric(14,2) not null check (amount > 0),
  currency text not null,
  date date not null,
  debt_id uuid references public.debts(id) on delete set null,
  note text check (note is null or length(note) <= 200),
  created_at timestamptz not null default now(),
  constraint provisions_space_user_fkey foreign key (space_id, user_id) references public.spaces(id, user_id) on delete cascade
);

create table if not exists public.profit_reserves (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id uuid not null default public.default_space_id(),
  kind text not null check (kind in ('legale','facultative','report')),
  label text not null check (length(trim(label)) between 1 and 80),
  amount numeric(14,2) not null check (amount <> 0),
  currency text not null,
  date date not null,
  note text check (note is null or length(note) <= 200),
  created_at timestamptz not null default now(),
  constraint profit_reserves_space_user_fkey foreign key (space_id, user_id) references public.spaces(id, user_id) on delete cascade
);

do $$
declare t text;
begin
  foreach t in array array['fixed_assets','provisions','profit_reserves'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create index if not exists %I on public.%I (space_id)', t || '_space_idx', t);
    execute format('create policy %I on public.%I for select using (space_id in (select private.readable_space_ids()))', t || '_select', t);
    execute format('create policy %I on public.%I for insert with check (space_id in (select private.writable_space_ids()) and private.is_business(user_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update using (space_id in (select private.writable_space_ids())) with check (space_id in (select private.writable_space_ids()) and private.is_business(user_id))', t || '_update', t);
    execute format('create policy %I on public.%I for delete using (space_id in (select private.writable_space_ids()))', t || '_delete', t);
  end loop;
end $$;
