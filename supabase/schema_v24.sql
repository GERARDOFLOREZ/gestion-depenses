-- v24 : les virements entre espaces entrent dans l'HISTORIQUE (journal des modifications, mode entreprise).
--  Un virement touche deux espaces : il est inscrit dans le journal de chacun des deux (si son propriétaire est en mode entreprise).
--  Retour en arrière : supabase/rollback_v24.sql

create or replace function private.audit_transfer()
returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_row public.space_transfers;
  v_old jsonb;
  v_new jsonb;
  v_space uuid;
begin
  if tg_op = 'DELETE' then v_row := old; else v_row := new; end if;
  if not private.is_business(v_row.user_id) then
    return coalesce(new, old);
  end if;
  if tg_op <> 'INSERT' then v_old := to_jsonb(old) - 'user_id' - 'created_at'; end if;
  if tg_op <> 'DELETE' then v_new := to_jsonb(new) - 'user_id' - 'created_at'; end if;
  if tg_op = 'UPDATE' and v_old = v_new then return new; end if;
  for v_space in select unnest(array[v_row.from_space_id, v_row.to_space_id]) loop
    -- l'espace peut être en cours de suppression (cascade) : on ne journalise que s'il existe encore
    if exists (select 1 from public.spaces where id = v_space) then
      insert into public.audit_log (space_id, actor_id, table_name, row_id, action, old_row, new_row)
      values (v_space, (select auth.uid()), 'space_transfers', v_row.id, lower(tg_op), v_old, v_new);
    end if;
  end loop;
  return coalesce(new, old);
end $$;
revoke all on function private.audit_transfer() from public, anon, authenticated;

drop trigger if exists audit_space_transfers on public.space_transfers;
create trigger audit_space_transfers after insert or update or delete on public.space_transfers
  for each row execute function private.audit_transfer();
