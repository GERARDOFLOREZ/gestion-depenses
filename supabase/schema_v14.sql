-- v14 : historique des modifications (mode entreprise).
--  • audit_log : qui a ajouté / modifié / supprimé quoi, quand. Rempli UNIQUEMENT par des déclencheurs (aucun utilisateur
--    ne peut y écrire, ni le lire directement) ; rien n'est enregistré pour un espace dont le propriétaire n'a pas le mode entreprise.
--  • list_audit(espace, limite, avant) : lecture réservée au PROPRIÉTAIRE de l'espace (avec l'e-mail de l'auteur).
--  • Tables suivies : expenses, incomes, cash_closings, suppliers, products.
--  • Retour en arrière : supabase/rollback_v14.sql

create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  space_id uuid not null,
  actor_id uuid,
  table_name text not null,
  row_id uuid,
  action text not null check (action in ('insert', 'update', 'delete')),
  old_row jsonb,
  new_row jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_log_space_created_idx on public.audit_log (space_id, created_at desc, id desc);
alter table public.audit_log enable row level security;
-- Volontairement aucune policy : ni lecture ni écriture directes (voir list_audit et le déclencheur).
revoke all on public.audit_log from anon, authenticated;

create or replace function private.audit_row() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_space uuid;
  v_owner uuid;
  v_old jsonb;
  v_new jsonb;
begin
  if tg_op = 'DELETE' then v_space := old.space_id; else v_space := new.space_id; end if;
  select user_id into v_owner from public.spaces where id = v_space;
  -- espace supprimé (cascade) ou sans mode entreprise : on ne journalise rien
  if v_owner is null or not private.is_business(v_owner) then
    return coalesce(new, old);
  end if;
  if tg_op <> 'INSERT' then v_old := to_jsonb(old) - 'user_id' - 'space_id' - 'created_at'; end if;
  if tg_op <> 'DELETE' then v_new := to_jsonb(new) - 'user_id' - 'space_id' - 'created_at'; end if;
  if tg_op = 'UPDATE' and v_old = v_new then
    return new;
  end if;
  insert into public.audit_log (space_id, actor_id, table_name, row_id, action, old_row, new_row)
  values (v_space, (select auth.uid()), tg_table_name, (coalesce(v_new, v_old)->>'id')::uuid, lower(tg_op), v_old, v_new);
  return coalesce(new, old);
end $$;
revoke all on function private.audit_row() from public, anon, authenticated;

drop trigger if exists audit_expenses on public.expenses;
create trigger audit_expenses after insert or update or delete on public.expenses for each row execute function private.audit_row();
drop trigger if exists audit_incomes on public.incomes;
create trigger audit_incomes after insert or update or delete on public.incomes for each row execute function private.audit_row();
drop trigger if exists audit_cash_closings on public.cash_closings;
create trigger audit_cash_closings after insert or update or delete on public.cash_closings for each row execute function private.audit_row();
drop trigger if exists audit_suppliers on public.suppliers;
create trigger audit_suppliers after insert or update or delete on public.suppliers for each row execute function private.audit_row();
drop trigger if exists audit_products on public.products;
create trigger audit_products after insert or update or delete on public.products for each row execute function private.audit_row();

create or replace function public.list_audit(p_space uuid, p_limit int default 50, p_before timestamptz default null)
returns table (id bigint, created_at timestamptz, actor_id uuid, actor_email text, table_name text, action text, old_row jsonb, new_row jsonb)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if p_space is null or p_space not in (select private.owned_space_ids()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select a.id, a.created_at, a.actor_id, u.email::text, a.table_name, a.action, a.old_row, a.new_row
    from public.audit_log a
    left join auth.users u on u.id = a.actor_id
    where a.space_id = p_space and (p_before is null or a.created_at < p_before)
    order by a.created_at desc, a.id desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;
revoke all on function public.list_audit(uuid, int, timestamptz) from public, anon;
grant execute on function public.list_audit(uuid, int, timestamptz) to authenticated;
