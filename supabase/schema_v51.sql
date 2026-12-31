-- v51 : une sortie de stock annulée (vente supprimée / modifiée) REND les quantités aux lots d'où elles sont sorties (avec leur date limite).
create table if not exists public.stock_move_lots (
  id uuid primary key default gen_random_uuid(),
  move_id uuid not null references public.stock_moves(id) on delete cascade,
  item_id uuid not null references public.stock_items(id) on delete cascade,
  expiry_date date,
  qty numeric(14,3) not null check (qty > 0),
  unit_cost numeric(14,4) not null default 0
);
create index if not exists stock_move_lots_move on public.stock_move_lots (move_id);
create index if not exists stock_move_lots_item on public.stock_move_lots (item_id);
alter table public.stock_move_lots enable row level security;
revoke all on public.stock_move_lots from anon, authenticated;

create or replace function private.stock_lots_trg() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare it public.stock_items; v_left numeric; v_take numeric; v_target uuid; l record; c record; v_n int := 0;
begin
  if tg_op = 'DELETE' then
    select * into it from public.stock_items where id = old.item_id;
    if not found or not it.track_lots or old.qty >= 0 then return old; end if;
    for c in select * from public.stock_move_lots where move_id = old.id loop
      perform private.stock_lot_add(it, c.qty, c.unit_cost, c.expiry_date, old.move_date); v_n := v_n + c.qty;
    end loop;
    if -old.qty > v_n then perform private.stock_lot_add(it, -old.qty - v_n, old.unit_cost, null, old.move_date); end if;
    return old;
  end if;
  select * into it from public.stock_items where id = new.item_id;
  if not found or not it.track_lots then return new; end if;
  if new.qty > 0 then
    perform private.stock_lot_add(it, new.qty, new.unit_cost, new.expiry_date, new.move_date);
  else
    v_left := -new.qty;
    v_target := nullif(current_setting('stock.lot', true), '')::uuid;
    for l in select * from public.stock_lots where item_id = it.id and (v_target is null or id = v_target)
             order by expiry_date nulls last, received_on, created_at for update loop
      exit when v_left <= 0;
      v_take := least(l.qty, v_left);
      insert into public.stock_move_lots (move_id, item_id, expiry_date, qty, unit_cost) values (new.id, it.id, l.expiry_date, v_take, l.unit_cost);
      if v_take >= l.qty then delete from public.stock_lots where id = l.id; else update public.stock_lots set qty = qty - v_take where id = l.id; end if;
      v_left := v_left - v_take;
    end loop;
  end if;
  return new;
end $$;
revoke all on function private.stock_lots_trg() from public, anon, authenticated;
-- la restitution doit lire les lignes enfants AVANT leur suppression en cascade : déclencheur AVANT suppression
drop trigger if exists stock_lots_del on public.stock_moves;
create trigger stock_lots_del before delete on public.stock_moves for each row execute function private.stock_lots_trg();
