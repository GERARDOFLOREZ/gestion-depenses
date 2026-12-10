-- v25 : CORBEILLE (niveaux Plus et Entreprise).
--  Quand une ligne est supprimée dans une table de l'appli, une copie complète est gardée 30 jours dans trash_items.
--  Elle peut être restaurée (même identifiant, mêmes valeurs) par ceux qui ont le droit d'écrire dans l'espace.
--  Aucune requête existante ne change : la copie est faite par un déclencheur APRÈS la suppression.
--  Retour en arrière : supabase/rollback_v25.sql

create table if not exists public.trash_items (
  id bigint generated always as identity primary key,
  space_id uuid not null references public.spaces(id) on delete cascade,
  table_name text not null,
  row_id uuid not null,
  row_data jsonb not null,
  deleted_by uuid,
  deleted_at timestamptz not null default now()
);
create index if not exists trash_items_space_idx on public.trash_items (space_id, deleted_at desc);
alter table public.trash_items enable row level security;
revoke all on public.trash_items from anon, authenticated;

create or replace function private.to_trash()
returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  -- espace en cours de suppression : rien à garder
  if not exists (select 1 from public.spaces where id = old.space_id) then return old; end if;
  if private.plan_of((select user_id from public.spaces where id = old.space_id)) not in ('plus','entreprise') then
    return old;
  end if;
  insert into public.trash_items (space_id, table_name, row_id, row_data, deleted_by)
  values (old.space_id, tg_table_name, old.id, to_jsonb(old), (select auth.uid()));
  return old;
end $$;
revoke all on function private.to_trash() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['expenses','incomes','transfers','debts','debt_payments','debt_installments','customers','suppliers','products',
                           'cash_closings','recurring','budgets','goals','fixed_assets','provisions','profit_reserves','fund_rules']
  loop
    execute format('drop trigger if exists trash_%1$s on public.%1$I', t);
    execute format('create trigger trash_%1$s after delete on public.%1$I for each row execute function private.to_trash()', t);
  end loop;
end $$;

-- Liste (30 derniers jours). Efface au passage ce qui a plus de 30 jours dans cet espace.
create or replace function public.list_trash(p_space uuid)
returns table (id bigint, table_name text, row_id uuid, row_data jsonb, deleted_at timestamptz, deleted_by_email text)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_space is null or p_space not in (select private.writable_space_ids()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.trash_items ti where ti.space_id = p_space and ti.deleted_at < now() - interval '30 days';
  return query
    select i.id, i.table_name, i.row_id, i.row_data, i.deleted_at, u.email::text
    from public.trash_items i left join auth.users u on u.id = i.deleted_by
    where i.space_id = p_space
    order by i.deleted_at desc, i.id desc
    limit 200;
end $$;
revoke all on function public.list_trash(uuid) from public, anon;
grant execute on function public.list_trash(uuid) to authenticated;

-- Restaurer un élément.
create or replace function public.restore_trash(p_id bigint)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare it public.trash_items;
begin
  select * into it from public.trash_items where id = p_id;
  if it.id is null or it.space_id not in (select private.writable_space_ids()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if it.table_name not in ('expenses','incomes','transfers','debts','debt_payments','debt_installments','customers','suppliers','products',
                           'cash_closings','recurring','budgets','goals','fixed_assets','provisions','profit_reserves','fund_rules') then
    raise exception 'invalid table';
  end if;
  begin
    execute format('insert into public.%I select * from jsonb_populate_record(null::public.%I, $1)', it.table_name, it.table_name) using it.row_data;
  exception when foreign_key_violation then
    raise exception 'linked_missing' using errcode = 'P0001';
  when unique_violation then
    raise exception 'already_exists' using errcode = 'P0001';
  end;
  delete from public.trash_items where id = p_id;
end $$;
revoke all on function public.restore_trash(bigint) from public, anon;
grant execute on function public.restore_trash(bigint) to authenticated;

-- Supprimer définitivement (propriétaire de l'espace) : un élément (p_id) ou toute la corbeille (p_id null).
create or replace function public.purge_trash(p_space uuid, p_id bigint default null)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_space is null or p_space not in (select private.owned_space_ids()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.trash_items where space_id = p_space and (p_id is null or id = p_id);
end $$;
revoke all on function public.purge_trash(uuid, bigint) from public, anon;
grant execute on function public.purge_trash(uuid, bigint) to authenticated;
