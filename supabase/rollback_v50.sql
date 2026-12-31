-- rollback v50
drop trigger if exists stock_lots_ins on public.stock_moves;
drop trigger if exists stock_lots_del on public.stock_moves;
drop function if exists public.stock_lot_discard(uuid, numeric, text);
drop function if exists public.stock_set_tracking(uuid, boolean);
drop function if exists public.stock_in(uuid, numeric, numeric, date, text, date);
drop function if exists public.stock_produce(uuid, numeric, date, date);
drop function if exists private.stock_lots_trg();
drop function if exists private.stock_lot_add(public.stock_items, numeric, numeric, date, date);
drop table if exists public.stock_lots;
create or replace function public.stock_in(p_item uuid, p_qty numeric, p_unit_cost numeric, p_date date default current_date, p_note text default null) returns uuid
language plpgsql security definer set search_path = public, private as $$
declare it public.stock_items; v_new_avg numeric; v_id uuid;
begin
  it := private.stock_item_lock(p_item);
  if p_qty is null or p_qty <= 0 then raise exception 'bad_qty' using errcode = '22023'; end if;
  if p_unit_cost is null or p_unit_cost < 0 then raise exception 'bad_cost' using errcode = '22023'; end if;
  if it.qty > 0 then v_new_avg := (it.qty * it.avg_cost + p_qty * p_unit_cost) / (it.qty + p_qty); else v_new_avg := p_unit_cost; end if;
  update public.stock_items set qty = it.qty + p_qty, avg_cost = round(v_new_avg, 4) where id = it.id;
  insert into public.stock_moves (user_id, space_id, item_id, kind, qty, unit_cost, note, move_date)
    values (it.user_id, it.space_id, it.id, 'purchase', p_qty, p_unit_cost, left(p_note, 300), coalesce(p_date, current_date)) returning id into v_id;
  return v_id;
end $$;
create or replace function public.stock_produce(p_item uuid, p_batches numeric, p_date date default current_date) returns uuid
language plpgsql security definer set search_path = public, private as $$
declare it public.stock_items; r record; ing public.stock_items; v_cost numeric := 0; v_made numeric; v_unit numeric; v_new_avg numeric; v_id uuid; n int := 0;
begin
  it := private.stock_item_lock(p_item);
  if it.kind <> 'finished' then raise exception 'bad_kind' using errcode = '22023'; end if;
  if p_batches is null or p_batches <= 0 then raise exception 'bad_qty' using errcode = '22023'; end if;
  for r in select * from public.recipe_lines where finished_id = it.id order by id loop
    n := n + 1;
    select * into ing from public.stock_items where id = r.ingredient_id for update;
    if ing.currency <> it.currency then raise exception 'bad_currency' using errcode = '22023'; end if;
    if ing.qty < r.qty * p_batches then raise exception 'insufficient_ingredient' using errcode = '22023'; end if;
    v_cost := v_cost + r.qty * p_batches * ing.avg_cost;
    update public.stock_items set qty = qty - r.qty * p_batches where id = ing.id;
    insert into public.stock_moves (user_id, space_id, item_id, kind, qty, unit_cost, reason, move_date)
      values (it.user_id, it.space_id, ing.id, 'consume', -(r.qty * p_batches), ing.avg_cost, left('production ' || it.name, 60), coalesce(p_date, current_date));
  end loop;
  if n = 0 then raise exception 'no_recipe' using errcode = '22023'; end if;
  v_made := p_batches * it.portions;
  v_unit := v_cost / v_made;
  if it.qty > 0 then v_new_avg := (it.qty * it.avg_cost + v_made * v_unit) / (it.qty + v_made); else v_new_avg := v_unit; end if;
  update public.stock_items set qty = it.qty + v_made, avg_cost = round(v_new_avg, 4) where id = it.id;
  insert into public.stock_moves (user_id, space_id, item_id, kind, qty, unit_cost, move_date)
    values (it.user_id, it.space_id, it.id, 'production', v_made, round(v_unit, 4), coalesce(p_date, current_date)) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.stock_in(uuid, numeric, numeric, date, text), public.stock_produce(uuid, numeric, date) from public, anon;
grant execute on function public.stock_in(uuid, numeric, numeric, date, text), public.stock_produce(uuid, numeric, date) to authenticated;
alter table public.stock_moves drop column if exists expiry_date;
alter table public.stock_items drop column if exists track_lots;
alter table public.stock_settings drop column if exists expiry_alert_days;
revoke insert, update on public.stock_settings from authenticated;
grant insert (space_id, user_id, loss_alert_pct) on public.stock_settings to authenticated;
grant update (loss_alert_pct, updated_at) on public.stock_settings to authenticated;
