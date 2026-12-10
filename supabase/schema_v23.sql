-- v23 : codes de secours pour la double authentification (2FA).
--  • mfa_recovery_codes : empreintes (sha-256) de 8 codes à usage unique par compte. Aucun accès direct (ni lecture ni écriture) :
--    tout passe par generate_recovery_codes() / recovery_codes_left() ci-dessous et par la fonction serveur « mfa-recover ».
--  • generate_recovery_codes() : exige une session 2FA validée (aal2) ; remplace les anciens codes ; renvoie les 8 codes UNE seule fois.
--  • private.mfa_ok() : vrai si le compte n'a pas de 2FA, ou si la session est validée par 2FA (sert aux règles de la v24).
--  • Retour en arrière : supabase/rollback_v23.sql
create table if not exists public.mfa_recovery_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  code_hash text not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists mfa_recovery_codes_user_idx on public.mfa_recovery_codes (user_id);
alter table public.mfa_recovery_codes enable row level security;
revoke all on public.mfa_recovery_codes from anon, authenticated;

create or replace function public.generate_recovery_codes() returns setof text
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_code text;
  i int;
begin
  if v_user is null then raise exception 'not_authenticated'; end if;
  if coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then raise exception 'mfa_required'; end if;
  delete from public.mfa_recovery_codes where user_id = v_user;
  for i in 1..8 loop
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
    insert into public.mfa_recovery_codes (user_id, code_hash) values (v_user, encode(extensions.digest(v_code, 'sha256'), 'hex'));
    return next substr(v_code, 1, 5) || '-' || substr(v_code, 6, 5);
  end loop;
end $$;
revoke all on function public.generate_recovery_codes() from public, anon;
grant execute on function public.generate_recovery_codes() to authenticated;

create or replace function public.recovery_codes_left() returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.mfa_recovery_codes where user_id = (select auth.uid()) and used_at is null
$$;
revoke all on function public.recovery_codes_left() from public, anon;
grant execute on function public.recovery_codes_left() to authenticated;

create or replace function private.mfa_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
      or not exists (select 1 from auth.mfa_factors where user_id = (select auth.uid()) and status = 'verified')
$$;
revoke all on function private.mfa_ok() from public, anon;
grant execute on function private.mfa_ok() to authenticated;
