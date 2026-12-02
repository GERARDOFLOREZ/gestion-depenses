-- v9 : « mode entreprise » par compte (base des futurs abonnements).
--  • user_plans.business = true  -> les fonctions d'entreprise (ex. partager un espace) sont ouvertes pour ce compte.
--  • Par défaut (aucune ligne) : appli simple, comme avant. Seul le propriétaire de la base (SQL / tableau de bord)
--    peut activer ou couper le mode entreprise : aucun utilisateur ne peut se l'accorder lui-même.
--  • Pour activer un client :  insert into public.user_plans (user_id, business) values ('<id>', true)
--                               on conflict (user_id) do update set business = true;
--  • Retour en arrière : supabase/rollback_v9.sql

create table if not exists public.user_plans (
  user_id uuid primary key references auth.users(id) on delete cascade,
  business boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.user_plans enable row level security;
create policy user_plans_select on public.user_plans for select using ((select auth.uid()) = user_id);
-- pas de policy d'insertion / modification / suppression : réservé au propriétaire de la base.

-- Inviter quelqu'un exige maintenant le mode entreprise.
create or replace function public.invite_to_space(p_space_id uuid, p_email text, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(trim(p_email));
  v_owner_email text;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.user_plans where user_id = (select auth.uid()) and business) then
    raise exception 'not_business';
  end if;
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
revoke all on function public.invite_to_space(uuid, text, text) from public, anon;
grant execute on function public.invite_to_space(uuid, text, text) to authenticated;
