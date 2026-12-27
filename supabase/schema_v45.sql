-- v45 : lecture IA des factures reçues (quota mensuel). Une ligne = une lecture demandée.
-- La fonction serveur « read-invoice » appelle start_ai_read (qui contrôle le propriétaire, le mode entreprise et le quota),
-- puis cancel_ai_read si le service d'IA échoue (la lecture n'est alors pas comptée).
create table if not exists public.ai_reads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id uuid not null references public.spaces(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists ai_reads_user_month on public.ai_reads (user_id, created_at);
alter table public.ai_reads enable row level security;
create policy ai_reads_select on public.ai_reads for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.ai_reads from anon, authenticated;
grant select on public.ai_reads to authenticated;

-- Limite mensuelle par niveau d'abonnement (null = pas de lecture). Pour la changer : modifier cette fonction.
create or replace function private.ai_read_limit(p_user uuid) returns int
language sql stable security definer set search_path = public, private as $$
  select case when coalesce((select business from public.user_plans where user_id = p_user), false) then 50 else 0 end
$$;
revoke all on function private.ai_read_limit(uuid) from public, anon, authenticated;

create or replace function public.ai_reads_status(p_space uuid) returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
declare v_uid uuid := (select auth.uid()); v_used int; v_limit int;
begin
  if v_uid is null or p_space not in (select private.owned_space_ids()) or not private.is_business(v_uid) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select count(*) into v_used from public.ai_reads where user_id = v_uid and created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc';
  v_limit := private.ai_read_limit(v_uid);
  return jsonb_build_object('used', v_used, 'limit', v_limit);
end $$;

create or replace function public.start_ai_read(p_space uuid) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare v_uid uuid := (select auth.uid()); v_used int; v_limit int; v_id uuid;
begin
  if v_uid is null or p_space not in (select private.owned_space_ids()) or not private.is_business(v_uid) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai_reads:' || v_uid::text));
  v_limit := private.ai_read_limit(v_uid);
  select count(*) into v_used from public.ai_reads where user_id = v_uid and created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc';
  if v_used >= v_limit then raise exception 'limit_reached' using errcode = '22023'; end if;
  insert into public.ai_reads (user_id, space_id) values (v_uid, p_space) returning id into v_id;
  return jsonb_build_object('id', v_id, 'used', v_used + 1, 'limit', v_limit);
end $$;

create or replace function public.cancel_ai_read(p_id uuid) returns void
language plpgsql security definer set search_path = public, private as $$
begin
  delete from public.ai_reads where id = p_id and user_id = (select auth.uid()) and created_at > now() - interval '10 minutes';
end $$;

revoke all on function public.ai_reads_status(uuid), public.start_ai_read(uuid), public.cancel_ai_read(uuid) from public, anon;
grant execute on function public.ai_reads_status(uuid), public.start_ai_read(uuid), public.cancel_ai_read(uuid) to authenticated;
