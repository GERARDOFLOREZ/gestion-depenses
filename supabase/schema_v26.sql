-- v26 : CLÔTURE DE MOIS (mode entreprise).
--  • period_closings : un mois clôturé d'un espace. Tant qu'il existe, les lignes datées de ce mois sont VERROUILLÉES :
--    ni ajout, ni modification, ni suppression (la base refuse, même pour le propriétaire).
--  • closing_events : journal des clôtures / réouvertures (la réouverture exige un motif).
--  • Correction : une nouvelle ligne datée d'aujourd'hui, qui renvoie à la ligne d'origine (colonne correction_of).
--  • Seul le propriétaire de l'espace clôture / rouvre. Un mois ne se clôture qu'une fois terminé.
--  Retour en arrière : supabase/rollback_v26.sql

create table if not exists public.period_closings (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  month date not null check (month = date_trunc('month', month)::date),
  closed_by uuid not null,
  closed_at timestamptz not null default now(),
  unique (space_id, month)
);
create table if not exists public.closing_events (
  id bigint generated always as identity primary key,
  space_id uuid not null references public.spaces(id) on delete cascade,
  month date not null,
  action text not null check (action in ('close','reopen')),
  reason text check (reason is null or length(reason) <= 300),
  actor_id uuid not null,
  created_at timestamptz not null default now()
);
create index if not exists closing_events_space_idx on public.closing_events (space_id, created_at desc);
alter table public.period_closings enable row level security;
alter table public.closing_events enable row level security;
revoke all on public.period_closings, public.closing_events from anon, authenticated;
grant select on public.period_closings, public.closing_events to authenticated;

create policy period_closings_select on public.period_closings for select
  using (space_id in (select private.readable_space_ids()));
create policy closing_events_select on public.closing_events for select
  using (space_id in (select private.readable_space_ids()));

alter table public.expenses add column if not exists correction_of uuid;
alter table public.incomes add column if not exists correction_of uuid;

-- Le mois d'une date est-il clôturé dans cet espace ?
create or replace function private.month_closed(p_space uuid, p_date date)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.period_closings
                 where space_id = p_space and month = date_trunc('month', p_date)::date);
$$;
revoke all on function private.month_closed(uuid, date) from public, anon, authenticated;

create or replace function private.guard_closed_period()
returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op in ('UPDATE','DELETE') then
    if not exists (select 1 from public.spaces where id = old.space_id) then return coalesce(new, old); end if;
    if private.month_closed(old.space_id, old.date) then
      raise exception 'period_closed' using errcode = 'P0001';
    end if;
  end if;
  if tg_op in ('INSERT','UPDATE') then
    if private.month_closed(new.space_id, new.date) then
      raise exception 'period_closed' using errcode = 'P0001';
    end if;
  end if;
  return coalesce(new, old);
end $$;
revoke all on function private.guard_closed_period() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['expenses','incomes','transfers','debt_payments','cash_closings']
  loop
    execute format('drop trigger if exists guard_period_%1$s on public.%1$I', t);
    execute format('create trigger guard_period_%1$s before insert or update or delete on public.%1$I for each row execute function private.guard_closed_period()', t);
  end loop;
end $$;

-- Clôturer un mois terminé.
create or replace function public.close_month(p_space uuid, p_month date)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare m date := date_trunc('month', p_month)::date;
begin
  if p_space is null or p_space not in (select private.owned_space_ids()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not private.is_business((select auth.uid())) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if m >= date_trunc('month', current_date)::date then
    raise exception 'month_not_over' using errcode = 'P0001';
  end if;
  insert into public.period_closings (space_id, month, closed_by) values (p_space, m, (select auth.uid()))
  on conflict (space_id, month) do nothing;
  insert into public.closing_events (space_id, month, action, actor_id) values (p_space, m, 'close', (select auth.uid()));
end $$;
revoke all on function public.close_month(uuid, date) from public, anon;
grant execute on function public.close_month(uuid, date) to authenticated;

-- Rouvrir un mois (motif obligatoire).
create or replace function public.reopen_month(p_space uuid, p_month date, p_reason text)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare m date := date_trunc('month', p_month)::date;
begin
  if p_space is null or p_space not in (select private.owned_space_ids()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 3 then
    raise exception 'reason_required' using errcode = 'P0001';
  end if;
  delete from public.period_closings where space_id = p_space and month = m;
  insert into public.closing_events (space_id, month, action, reason, actor_id)
  values (p_space, m, 'reopen', left(btrim(p_reason), 300), (select auth.uid()));
end $$;
revoke all on function public.reopen_month(uuid, date, text) from public, anon;
grant execute on function public.reopen_month(uuid, date, text) to authenticated;
