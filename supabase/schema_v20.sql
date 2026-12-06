-- v20 : NIVEAUX D'ABONNEMENT (gratuit / plus / entreprise).
--  • user_plans.plan : niveau du compte. Une ligne avec business = true est « entreprise » (rien à changer pour les comptes existants).
--  • private.plan_of(user) : niveau effectif ('gratuit' si aucune ligne).
--  • invite_to_space : réservé à plus et entreprise ; plus = 4 personnes (membres + invitations) par espace, entreprise = 50.
--  • Les limites d'espaces et les fonctions « plus » côté appli sont pilotées par src/data/plans.js (interrupteur PLAN_LIMITS_ENFORCED).
--  • Retour en arrière : supabase/rollback_v20.sql

alter table public.user_plans add column if not exists plan text not null default 'gratuit' check (plan in ('gratuit','plus','entreprise'));
update public.user_plans set plan = 'entreprise' where business and plan = 'gratuit';

create or replace function private.plan_of(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select case when business then 'entreprise' else plan end from public.user_plans where user_id = p_user), 'gratuit')
$$;
revoke all on function private.plan_of(uuid) from public, anon;
grant execute on function private.plan_of(uuid) to authenticated;

create or replace function public.invite_to_space(p_space_id uuid, p_email text, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(trim(p_email));
  v_owner_email text;
  v_plan text := private.plan_of((select auth.uid()));
  v_max int;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  if v_plan not in ('plus','entreprise') then raise exception 'not_business'; end if;
  v_max := case when v_plan = 'entreprise' then 50 else 4 end;
  if p_role not in ('editor', 'viewer') then raise exception 'invalid_role'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254 then raise exception 'invalid_email'; end if;
  if not exists (select 1 from public.spaces where id = p_space_id and user_id = (select auth.uid()) and kind = 'custom') then
    raise exception 'not_owner';
  end if;
  select lower(email) into v_owner_email from auth.users where id = (select auth.uid());
  if v_email = v_owner_email then raise exception 'is_owner'; end if;
  if (select count(*) from public.space_members where space_id = p_space_id)
   + (select count(*) from public.space_invites where space_id = p_space_id and email <> v_email) >= v_max then
    raise exception 'too_many';
  end if;
  insert into public.space_invites (space_id, email, role) values (p_space_id, v_email, p_role)
  on conflict (space_id, email) do update set role = excluded.role;
end $$;
