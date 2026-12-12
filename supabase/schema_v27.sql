-- v27 : PIÈCES PROTÉGÉES (mode entreprise).
--  Dans un espace en mode entreprise, certaines écritures ne peuvent plus être supprimées ni changées après un délai de grâce de 24 h :
--    • tout règlement de dette (debt_payments) et tout virement entre espaces (space_transfers, dont le salaire du patron) ;
--    • toute dépense dont le montant atteint le seuil fixé par le patron (spaces.protect_threshold ; vide = pas de seuil).
--  La protection est « tamponnée » à la saisie (colonne protected_until = date du jour + durée de conservation de l'espace) :
--  changer le seuil ou la durée plus tard n'affecte pas les écritures déjà saisies.
--  Le justificatif d'une écriture protégée (ou d'un mois clôturé) ne peut plus être effacé du stockage.
--  Retour en arrière : supabase/rollback_v27.sql

alter table public.spaces add column if not exists protect_threshold numeric(14,2) check (protect_threshold is null or protect_threshold > 0);
alter table public.spaces add column if not exists retention_years smallint not null default 3 check (retention_years in (1, 3, 5, 10));
alter table public.expenses add column if not exists protected_until date;
alter table public.debt_payments add column if not exists protected_until date;
alter table public.space_transfers add column if not exists protected_until date;

-- À la saisie : le serveur décide seul (la valeur envoyée par l'application est ignorée).
create or replace function private.stamp_protection()
returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare sp public.spaces; v_space uuid; protect boolean := false;
begin
  new.protected_until := null;
  v_space := (case when tg_table_name = 'space_transfers' then to_jsonb(new)->>'from_space_id' else to_jsonb(new)->>'space_id' end)::uuid;
  select * into sp from public.spaces where id = v_space;
  if sp.id is null or not private.is_business(sp.user_id) then return new; end if;
  if tg_table_name in ('debt_payments', 'space_transfers') then
    protect := true;
  elsif tg_table_name = 'expenses' then
    protect := sp.protect_threshold is not null and new.amount >= sp.protect_threshold;
  end if;
  if protect then
    new.protected_until := (current_date + make_interval(years => sp.retention_years))::date;
  end if;
  return new;
end $$;
revoke all on function private.stamp_protection() from public, anon, authenticated;

-- Une ligne est « figée » quand elle est protégée, dans sa durée de conservation, et saisie il y a plus de 24 h.
create or replace function private.is_frozen(p_until date, p_created timestamptz)
returns boolean language sql stable as $$
  select p_until is not null and current_date <= p_until and now() > p_created + interval '24 hours';
$$;

create or replace function private.guard_protected()
returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_space uuid;
begin
  -- opérations d'administration (pas d'utilisateur connecté) et suppression d'espace : pas de blocage
  if (select auth.uid()) is null then return coalesce(new, old); end if;
  v_space := (case when tg_table_name = 'space_transfers' then to_jsonb(old)->>'from_space_id' else to_jsonb(old)->>'space_id' end)::uuid;
  if not exists (select 1 from public.spaces where id = v_space) then return coalesce(new, old); end if;
  if not private.is_frozen(old.protected_until, old.created_at) then
    if tg_op = 'UPDATE' then new.protected_until := old.protected_until; end if;
    return coalesce(new, old);
  end if;
  if tg_op = 'DELETE' then
    raise exception 'protected_record' using errcode = 'P0001';
  end if;
  -- modification : on refuse tout changement des champs qui font foi
  if tg_table_name = 'expenses' then
    if (new.amount, new.date, new.account_id, new.receipt_path, new.on_credit) is distinct from (old.amount, old.date, old.account_id, old.receipt_path, old.on_credit) then
      raise exception 'protected_record' using errcode = 'P0001';
    end if;
  elsif tg_table_name = 'debt_payments' then
    if (new.amount, new.date, new.account_id, new.debt_id) is distinct from (old.amount, old.date, old.account_id, old.debt_id) then
      raise exception 'protected_record' using errcode = 'P0001';
    end if;
  else
    if (new.amount, new.to_amount, new.date, new.from_account_id, new.to_account_id, new.kind) is distinct from (old.amount, old.to_amount, old.date, old.from_account_id, old.to_account_id, old.kind) then
      raise exception 'protected_record' using errcode = 'P0001';
    end if;
  end if;
  new.protected_until := old.protected_until;
  return new;
end $$;
revoke all on function private.guard_protected() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['expenses', 'debt_payments', 'space_transfers'] loop
    execute format('drop trigger if exists stamp_protection_%1$s on public.%1$I', t);
    execute format('create trigger stamp_protection_%1$s before insert on public.%1$I for each row execute function private.stamp_protection()', t);
    execute format('drop trigger if exists guard_protected_%1$s on public.%1$I', t);
    execute format('create trigger guard_protected_%1$s before update or delete on public.%1$I for each row execute function private.guard_protected()', t);
  end loop;
end $$;

-- Le fichier d'un justificatif ne s'efface plus s'il appartient à une écriture figée ou à un mois clôturé.
create or replace function private.receipt_locked(p_path text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.expenses e
    where e.receipt_path = p_path
      and (private.is_frozen(e.protected_until, e.created_at) or private.month_closed(e.space_id, e.date))
  );
$$;
revoke all on function private.receipt_locked(text) from public, anon;
grant execute on function private.receipt_locked(text) to authenticated;

drop policy if exists receipts_delete on storage.objects;
create policy receipts_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'receipts'
    and (storage.foldername(objects.name))[1] in (select s::text from private.writable_space_ids() s)
    and not private.receipt_locked(objects.name)
  );
