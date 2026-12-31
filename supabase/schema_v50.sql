-- v50 : LOTS et DATES DE PÉREMPTION (facultatif, par article : colonne track_lots).
-- • Article suivi par lots : chaque entrée / production crée (ou complète) un lot avec sa date limite ; chaque sortie
--   (vente, facture, consommation, perte, inventaire en moins) prend dans le lot qui périme en premier (FEFO).
-- • Tout passe par un déclencheur sur stock_moves : les fonctions existantes (v46, v48, v49) n'ont pas à changer.
-- • Un lot périmé se déclare en perte « Périmé » d'un clic (stock_lot_discard).
alter table public.stock_items add column if not exists track_lots boolean not null default false;
alter table public.stock_moves add column if not exists expiry_date date;
alter table public.stock_settings add column if not exists expiry_alert_days int not null default 7 check (expiry_alert_days between 0 and 90);
grant insert (space_id, user_id, loss_alert_pct, expiry_alert_days) on public.stock_settings to authenticated;
grant update (loss_alert_pct, expiry_alert_days, updated_at) on public.stock_settings to authenticated;

create table if not exists public.stock_lots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id uuid not null references public.spaces(id) on delete cascade,
  item_id uuid not null references public.stock_items(id) on delete cascade,
  qty numeric(14,3) not null check (qty > 0),
  unit_cost numeric(14,4) not null default 0 check (unit_cost >= 0),
  expiry_date date,
  received_on date not null default current_date,
  created_at timestamptz not null default now()
);
create unique index if not exists stock_lots_key on public.stock_lots (item_id, (coalesce(expiry_date, 'infinity'::date)));
create index if not exists stock_lots_space on public.stock_lots (space_id);
alter table public.stock_lots enable row level security;
create policy stock_lots_select on public.stock_lots for select to authenticated using (space_id in (select private.owned_space_ids()) and private.is_business((select auth.uid())));
revoke all on public.stock_lots from anon, authenticated;
grant select on public.stock_lots to authenticated;

create or replace function private.stock_lot_add(p_item public.stock_items, p_qty numeric, p_cost numeric, p_expiry date, p_date date) returns void
language plpgsql security definer set search_path = public, private as $$
begin
  insert into public.stock_lots (user_id, space_id, item_id, qty, unit_cost, expiry_date, received_on)
    values (p_item.user_id, p_item.space_id, p_item.id, p_qty, p_cost, p_expiry, p_date)
  on conflict (item_id, (coalesce(expiry_date, 'infinity'::date))) do update
    set qty = public.stock_lots.qty + excluded.qty,
        unit_cost = round((public.stock_lots.qty * public.stock_lots.unit_cost + excluded.qty * excluded.unit_cost) / (public.stock_lots.qty + excluded.qty), 4);
end $$;

create or replace function private.stock_lots_trg() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare it public.stock_items; v_left numeric; v_take numeric; v_target uuid; l record;
begin
  if tg_op = 'DELETE' then
    select * into it from public.stock_items where id = old.item_id;
    if not found or not it.track_lots or old.qty >= 0 then return old; end if;
    perform private.stock_lot_add(it, -old.qty, old.unit_cost, null, old.move_date);   -- vente annulée : retour dans le lot « sans date »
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
      if v_take >= l.qty then delete from public.stock_lots where id = l.id; else update public.stock_lots set qty = qty - v_take where id = l.id; end if;
      v_left := v_left - v_take;
    end loop;
  end if;
  return new;
end $$;
revoke all on function private.stock_lot_add(public.stock_items, numeric, numeric, date, date), private.stock_lots_trg() from public, anon, authenticated;
drop trigger if exists stock_lots_ins on public.stock_moves;
drop trigger if exists stock_lots_del on public.stock_moves;
create trigger stock_lots_ins after insert on public.stock_moves for each row execute function private.stock_lots_trg();
create trigger stock_lots_del after delete on public.stock_moves for each row execute function private.stock_lots_trg();

-- Activer / désactiver le suivi par lots d'un article (à l'activation : le stock actuel devient un lot « sans date »).
create or replace function public.stock_set_tracking(p_item uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, private as $$
declare it public.stock_items;
begin
  it := private.stock_item_lock(p_item);
  delete from public.stock_lots where item_id = it.id;
  update public.stock_items set track_lots = coalesce(p_on, false) where id = it.id;
  if coalesce(p_on, false) and it.qty > 0 then
    insert into public.stock_lots (user_id, space_id, item_id, qty, unit_cost, expiry_date, received_on) values (it.user_id, it.space_id, it.id, it.qty, it.avg_cost, null, current_date);
  end if;
end $$;

-- Entrée avec date limite facultative (remplace stock_in v46).
drop function if exists public.stock_in(uuid, numeric, numeric, date, text);
create or replace function public.stock_in(p_item uuid, p_qty numeric, p_unit_cost numeric, p_date date default current_date, p_note text default null, p_expiry date default null) returns uuid
language plpgsql security definer set search_path = public, private as $$
declare it public.stock_items; v_new_avg numeric; v_id uuid;
begin
  it := private.stock_item_lock(p_item);
  if p_qty is null or p_qty <= 0 then raise exception 'bad_qty' using errcode = '22023'; end if;
  if p_unit_cost is null or p_unit_cost < 0 then raise exception 'bad_cost' using errcode = '22023'; end if;
  if p_expiry is not null and p_expiry < coalesce(p_date, current_date) then raise exception 'bad_expiry' using errcode = '22023'; end if;
  if it.qty > 0 then v_new_avg := (it.qty * it.avg_cost + p_qty * p_unit_cost) / (it.qty + p_qty); else v_new_avg := p_unit_cost; end if;
  update public.stock_items set qty = it.qty + p_qty, avg_cost = round(v_new_avg, 4) where id = it.id;
  insert into public.stock_moves (user_id, space_id, item_id, kind, qty, unit_cost, note, move_date, expiry_date)
    values (it.user_id, it.space_id, it.id, 'purchase', p_qty, p_unit_cost, left(p_note, 300), coalesce(p_date, current_date), case when it.track_lots then p_expiry end) returning id into v_id;
  return v_id;
end $$;

-- Production avec date limite facultative (remplace stock_produce v46) : corps identique + p_expiry.
drop function if exists public.stock_produce(uuid, numeric, date);
create or replace function public.stock_produce(p_item uuid, p_batches numeric, p_date date default current_date, p_expiry date default null) returns uuid
language plpgsql security definer set search_path = public, private as $$
declare it public.stock_items; r record; ing public.stock_items; v_cost numeric := 0; v_made numeric; v_unit numeric; v_new_avg numeric; v_id uuid; n int := 0;
begin
  it := private.stock_item_lock(p_item);
  if it.kind <> 'finished' then raise exception 'bad_kind' using errcode = '22023'; end if;
  if p_batches is null or p_batches <= 0 then raise exception 'bad_qty' using errcode = '22023'; end if;
  if p_expiry is not null and p_expiry < coalesce(p_date, current_date) then raise exception 'bad_expiry' using errcode = '22023'; end if;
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
  insert into public.stock_moves (user_id, space_id, item_id, kind, qty, unit_cost, move_date, expiry_date)
    values (it.user_id, it.space_id, it.id, 'production', v_made, round(v_unit, 4), coalesce(p_date, current_date), case when it.track_lots then p_expiry end) returning id into v_id;
  return v_id;
end $$;

-- Déclarer un lot (ou une partie) en perte, motif « Périmé » par défaut : la sortie vise CE lot.
create or replace function public.stock_lot_discard(p_lot uuid, p_qty numeric default null, p_reason text default 'Périmé') returns uuid
language plpgsql security definer set search_path = public, private as $$
declare l public.stock_lots; it public.stock_items; v_q numeric; v_id uuid;
begin
  select * into l from public.stock_lots where id = p_lot;
  if not found then raise exception 'not_allowed' using errcode = '42501'; end if;
  it := private.stock_item_lock(l.item_id);
  v_q := coalesce(p_qty, l.qty);
  if v_q <= 0 or v_q > l.qty then raise exception 'bad_qty' using errcode = '22023'; end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then raise exception 'reason_required' using errcode = '22023'; end if;
  perform set_config('stock.lot', l.id::text, true);
  update public.stock_items set qty = qty - v_q where id = it.id;
  insert into public.stock_moves (user_id, space_id, item_id, kind, qty, unit_cost, reason, move_date)
    values (it.user_id, it.space_id, it.id, 'loss', -v_q, l.unit_cost, left(trim(p_reason), 60), current_date) returning id into v_id;
  perform set_config('stock.lot', '', true);
  return v_id;
end $$;

revoke all on function public.stock_set_tracking(uuid, boolean), public.stock_in(uuid, numeric, numeric, date, text, date),
  public.stock_produce(uuid, numeric, date, date), public.stock_lot_discard(uuid, numeric, text) from public, anon;
grant execute on function public.stock_set_tracking(uuid, boolean), public.stock_in(uuid, numeric, numeric, date, text, date),
  public.stock_produce(uuid, numeric, date, date), public.stock_lot_discard(uuid, numeric, text) to authenticated;
