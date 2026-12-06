-- Remet invite_to_space tel qu'en v9 (réservé à business) puis retire le niveau.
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
drop function if exists private.plan_of(uuid);
alter table public.user_plans drop column if exists plan;
