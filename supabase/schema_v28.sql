-- v28 : ÉCRITURE D'ANNULATION des règlements de dette et des virements entre espaces protégés.
--  On ne supprime pas la ligne d'origine : on ajoute une ligne qui l'annule (colonne cancels), datée d'aujourd'hui.
--    • règlement : une ligne de montant NÉGATIF (les soldes et la dette reviennent comme avant, l'historique montre les deux) ;
--    • virement : le virement inverse (même montant, sens contraire, même nature : un salaire annulé redevient « pas de salaire »).
--  Une ligne ne peut être annulée qu'une fois. Une annulation reste modifiable / supprimable dans les 24 h (comme toute ligne).
--  Retour en arrière : supabase/rollback_v28.sql

alter table public.debt_payments drop constraint if exists debt_payments_amount_check;
alter table public.debt_payments add constraint debt_payments_amount_check check (amount <> 0);
alter table public.debt_payments add column if not exists cancels uuid unique references public.debt_payments(id);
alter table public.space_transfers add column if not exists cancels uuid unique references public.space_transfers(id);

create or replace function private.check_payment_cancel()
returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.debt_payments;
begin
  if new.cancels is null then
    if new.amount <= 0 then raise exception 'invalid_amount' using errcode = 'P0001'; end if;
    return new;
  end if;
  select * into o from public.debt_payments where id = new.cancels;
  if o.id is null or o.amount <= 0 or o.space_id <> new.space_id or o.debt_id <> new.debt_id
     or o.account_id <> new.account_id or o.direction <> new.direction or new.amount <> -o.amount then
    raise exception 'invalid_cancel' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function private.check_payment_cancel() from public, anon, authenticated;
drop trigger if exists check_payment_cancel on public.debt_payments;
create trigger check_payment_cancel before insert on public.debt_payments for each row execute function private.check_payment_cancel();

create or replace function private.check_transfer_cancel()
returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.space_transfers;
begin
  if new.cancels is null then return new; end if;
  select * into o from public.space_transfers where id = new.cancels;
  if o.id is null or o.cancels is not null
     or new.from_space_id <> o.to_space_id or new.to_space_id <> o.from_space_id
     or new.from_account_id <> o.to_account_id or new.to_account_id <> o.from_account_id
     or new.amount <> o.to_amount or new.to_amount <> o.amount or new.kind <> o.kind then
    raise exception 'invalid_cancel' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function private.check_transfer_cancel() from public, anon, authenticated;
drop trigger if exists check_transfer_cancel on public.space_transfers;
create trigger check_transfer_cancel before insert on public.space_transfers for each row execute function private.check_transfer_cancel();
