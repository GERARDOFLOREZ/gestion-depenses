-- v8 : espaces partagés avec rôles (propriétaire / saisie / lecture).
--
--  • Le propriétaire d'un espace (spaces.user_id) invite des personnes par email :
--    rôle 'editor' (saisie) ou 'viewer' (lecture seule).
--  • L'invitation est enregistrée même si la personne n'a pas encore de compte ;
--    elle s'active à sa connexion (accept_my_invites), si son email est confirmé.
--  • Les données restent au nom du propriétaire (user_id = propriétaire de l'espace) :
--    la clé étrangère composite (space_id, user_id) -> spaces(id, user_id) reste valable.
--  • Ne change rien pour les propriétaires actuels : « propriétaire » est inclus
--    dans les nouvelles règles. L'espace perso ne peut pas être partagé.
--  • Retour en arrière : supabase/rollback_v8.sql

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- ===== 1. Membres et invitations =====
create table if not exists public.space_members (
  space_id uuid not null references public.spaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('editor', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (space_id, user_id)
);
create index if not exists idx_space_members_user_id on public.space_members (user_id);

create table if not exists public.space_invites (
  space_id uuid not null references public.spaces(id) on delete cascade,
  email text not null check (email = lower(email) and length(email) <= 254),
  role text not null check (role in ('editor', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (space_id, email)
);

alter table public.space_members enable row level security;
alter table public.space_invites enable row level security;

-- ===== 2. Fonctions d'aide (schéma privé, non exposé par l'API) =====
create or replace function private.owned_space_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select id from public.spaces where user_id = (select auth.uid())
$$;

create or replace function private.readable_space_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select id from public.spaces where user_id = (select auth.uid())
  union
  select space_id from public.space_members where user_id = (select auth.uid())
$$;

create or replace function private.writable_space_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select id from public.spaces where user_id = (select auth.uid())
  union
  select space_id from public.space_members where user_id = (select auth.uid()) and role = 'editor'
$$;

revoke all on function private.owned_space_ids(), private.readable_space_ids(), private.writable_space_ids() from public, anon;
grant execute on function private.owned_space_ids(), private.readable_space_ids(), private.writable_space_ids() to authenticated;

-- ===== 3. Règles d'accès des 10 tables de données =====
-- lecture : propriétaire + tous les membres ; écriture : propriétaire + « saisie ».
do $$
declare
  t text;
  p record;
begin
  foreach t in array array['accounts','budgets','custom_categories','debt_payments','debts','expenses','goals','incomes','recurring','transfers'] loop
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('create policy %I on public.%I for select using (space_id in (select private.readable_space_ids()))', t || '_select', t);
    execute format('create policy %I on public.%I for insert with check (space_id in (select private.writable_space_ids()))', t || '_insert', t);
    execute format('create policy %I on public.%I for update using (space_id in (select private.writable_space_ids())) with check (space_id in (select private.writable_space_ids()))', t || '_update', t);
    execute format('create policy %I on public.%I for delete using (space_id in (select private.writable_space_ids()))', t || '_delete', t);
  end loop;
end $$;

-- ===== 4. Règles des espaces, membres et invitations =====
drop policy if exists spaces_select on public.spaces;
-- (le propriétaire est testé directement : sinon « insert ... returning » ne verrait pas la ligne qu'il vient de créer)
create policy spaces_select on public.spaces for select
  using ((select auth.uid()) = user_id or id in (select private.readable_space_ids()));
-- (insert / update / delete des espaces : inchangés, réservés au propriétaire)

create policy space_members_select on public.space_members for select
  using (user_id = (select auth.uid()) or space_id in (select private.owned_space_ids()));
create policy space_members_update on public.space_members for update
  using (space_id in (select private.owned_space_ids())) with check (space_id in (select private.owned_space_ids()));
-- le propriétaire retire quelqu'un ; chacun peut quitter un espace
create policy space_members_delete on public.space_members for delete
  using (user_id = (select auth.uid()) or space_id in (select private.owned_space_ids()));
-- pas de policy d'insertion : on n'ajoute un membre que via accept_my_invites()

create policy space_invites_select on public.space_invites for select
  using (space_id in (select private.owned_space_ids()));
create policy space_invites_update on public.space_invites for update
  using (space_id in (select private.owned_space_ids())) with check (space_id in (select private.owned_space_ids()));
create policy space_invites_delete on public.space_invites for delete
  using (space_id in (select private.owned_space_ids()));
-- pas de policy d'insertion : on invite via invite_to_space()

-- ===== 5. Fonctions appelables par l'appli =====
-- Inviter quelqu'un (propriétaire d'un espace non perso uniquement).
create or replace function public.invite_to_space(p_space_id uuid, p_email text, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(trim(p_email));
  v_owner_email text;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  if p_role not in ('editor', 'viewer') then raise exception 'invalid_role'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254 then raise exception 'invalid_email'; end if;
  if not exists (select 1 from public.spaces where id = p_space_id and user_id = (select auth.uid()) and kind = 'custom') then
    raise exception 'not_owner';
  end if;
  select lower(email) into v_owner_email from auth.users where id = (select auth.uid());
  if v_email = v_owner_email then raise exception 'is_owner'; end if;
  if (select count(*) from public.space_members where space_id = p_space_id)
   + (select count(*) from public.space_invites where space_id = p_space_id) >= 50 then
    raise exception 'too_many';
  end if;
  insert into public.space_invites (space_id, email, role) values (p_space_id, v_email, p_role)
  on conflict (space_id, email) do update set role = excluded.role;
end $$;

-- Liste des personnes de l'espace (membres + invitations en attente), pour le propriétaire.
create or replace function public.list_space_people(p_space_id uuid)
returns table (user_id uuid, email text, role text, pending boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.spaces s where s.id = p_space_id and s.user_id = (select auth.uid())) then
    raise exception 'not_owner';
  end if;
  return query
    select m.user_id, u.email::text, m.role, false from public.space_members m
      join auth.users u on u.id = m.user_id where m.space_id = p_space_id
    union all
    select null::uuid, i.email, i.role, true from public.space_invites i where i.space_id = p_space_id
    order by 4, 2;
end $$;

-- Active les invitations destinées à l'utilisateur connecté (email confirmé requis).
create or replace function public.accept_my_invites()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_email text;
  v_count integer;
begin
  select lower(email) into v_email from auth.users
   where id = (select auth.uid()) and email_confirmed_at is not null;
  if v_email is null then return 0; end if;

  with moved as (
    delete from public.space_invites where email = v_email returning space_id, role
  ), ins as (
    insert into public.space_members (space_id, user_id, role)
    select space_id, (select auth.uid()), role from moved
    on conflict (space_id, user_id) do update set role = excluded.role
    returning 1
  )
  select count(*) into v_count from ins;
  return coalesce(v_count, 0);
end $$;

revoke all on function public.invite_to_space(uuid, text, text), public.list_space_people(uuid), public.accept_my_invites() from public, anon;
grant execute on function public.invite_to_space(uuid, text, text), public.list_space_people(uuid), public.accept_my_invites() to authenticated;
