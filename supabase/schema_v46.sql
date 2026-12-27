-- v46 : stock (matières premières, produits finis, marchandises), pertes, fiches recettes.
-- Réservé au propriétaire en mode entreprise. Quantités et coût moyen : modifiés UNIQUEMENT par les fonctions ci-dessous (atomiques).
create table if not exists public.stock_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id uuid not null references public.spaces(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  kind text not null check (kind in ('raw','finished','goods')),
  unit text not null default 'pièce' check (length(unit) between 1 and 20),
  currency text not null check (length(currency) = 3),
  qty numeric(14,3) not null default 0,
  avg_cost numeric(14,4) not null default 0 check (avg_cost >= 0),
  min_qty numeric(14,3) not null default 0 check (min_qty >= 0),
  product_id uuid references public.products(id) on delete set null,
  deduct_mode text not null default 'self' check (deduct_mode in ('self','recipe')),
  portions numeric(10,3) not null default 1 check (portions > 0),
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists stock_items_name_key on public.stock_items (space_id, lower(trim(name)));
create index if not exists stock_items_space on public.stock_items (space_id);
create index if not exists stock_items_product on public.stock_items (product_id) where product_id is not null;

create table if not exists public.stock_moves (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id uuid not null references public.spaces(id) on delete cascade,
  item_id uuid not null references public.stock_items(id) on delete cascade,
  kind text not null check (kind in ('purchase','sale','loss','production','consume','adjust')),
  qty numeric(14,3) not null check (qty <> 0),
  unit_cost numeric(14,4) not null default 0 check (unit_cost >= 0),
  reason text check (reason is null or length(reason) <= 60),
  note text check (note is null or length(note) <= 300),
  income_id uuid references public.incomes(id) on delete set null,
  move_date date not null default current_date,
  created_at timestamptz not null default now()
);
create index if not exists stock_moves_item on public.stock_moves (item_id, created_at desc);
create index if not exists stock_moves_space_date on public.stock_moves (space_id, move_date);
create index if not exists stock_moves_income on public.stock_moves (income_id) where income_id is not null;

create table if not exists public.recipe_lines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id uuid not null references public.spaces(id) on delete cascade,
  finished_id uuid not null references public.stock_items(id) on delete cascade,
  ingredient_id uuid not null references public.stock_items(id) on delete restrict,
  qty numeric(14,3) not null check (qty > 0),
  check (finished_id <> ingredient_id),
  unique (finished_id, ingredient_id)
);
create index if not exists recipe_lines_ingredient on public.recipe_lines (ingredient_id);

alter table public.stock_items enable row level security;
alter table public.stock_moves enable row level security;
alter table public.recipe_lines enable row level security;

create policy stock_items_select on public.stock_items for select to authenticated using (space_id in (select private.owned_space_ids()) and private.is_business((select auth.uid())));
create policy stock_items_insert on public.stock_items for insert to authenticated with check (user_id = (select auth.uid()) and space_id in (select private.owned_space_ids()) and private.is_business((select auth.uid())) and qty = 0 and avg_cost = 0);
create policy stock_items_update on public.stock_items for update to authenticated using (space_id in (select private.owned_space_ids()) and private.is_business((select auth.uid()))) with check (space_id in (select private.owned_space_ids()));
create policy stock_moves_select on public.stock_moves for select to authenticated using (space_id in (select private.owned_space_ids()) and private.is_business((select auth.uid())));
create policy recipe_lines_select on public.recipe_lines for select to authenticated using (space_id in (select private.owned_space_ids()) and private.is_business((select auth.uid())));
create policy recipe_lines_insert on public.recipe_lines for insert to authenticated with check (user_id = (select auth.uid()) and space_id in (select private.owned_space_ids()) and private.is_business((select auth.uid())));
create policy recipe_lines_update on public.recipe_lines for update to authenticated using (space_id in (select private.owned_space_ids())) with check (space_id in (select private.owned_space_ids()));
create policy recipe_lines_delete on public.recipe_lines for delete to authenticated using (space_id in (select private.owned_space_ids()));

revoke all on public.stock_items, public.stock_moves, public.recipe_lines from anon, authenticated;
grant select on public.stock_items, public.stock_moves, public.recipe_lines to authenticated;
grant insert (user_id, space_id, name, kind, unit, currency, min_qty, product_id, deduct_mode, portions) on public.stock_items to authenticated;
grant update (name, unit, min_qty, product_id, deduct_mode, portions, archived) on public.stock_items to authenticated;
grant insert (user_id, space_id, finished_id, ingredient_id, qty) on public.recipe_lines to authenticated;
grant update (qty) on public.recipe_lines to authenticated;
grant delete on public.recipe_lines to authenticated;

-- Contrôle commun : propriétaire + mode entreprise ; renvoie la ligne d'article verrouillée.
create or replace function private.stock_item_lock(p_item uuid) returns public.stock_items
language plpgsql security definer set search_path = public, private as $$
declare v_uid uuid := (select auth.uid()); it public.stock_items;
begin
  if v_uid is null or not private.is_business(v_uid) then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into it from public.stock_items where id = p_item for update;
  if not found or it.space_id not in (select private.owned_space_ids()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if it.archived then raise exception 'archived' using errcode = '22023'; end if;
  return it;
end $$;
revoke all on function private.stock_item_lock(uuid) from public, anon, authenticated;

-- Entrée (achat) : quantité + coût unitaire → coût moyen pondéré.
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

-- Inventaire : on donne la quantité comptée, l'écart est enregistré.
create or replace function public.stock_adjust(p_item uuid, p_new_qty numeric, p_note text default null) returns uuid
language plpgsql security definer set search_path = public, private as $$
declare it public.stock_items; v_id uuid;
begin
  it := private.stock_item_lock(p_item);
  if p_new_qty is null or p_new_qty < 0 then raise exception 'bad_qty' using errcode = '22023'; end if;
  if p_new_qty = it.qty then raise exception 'no_change' using errcode = '22023'; end if;
  update public.stock_items set qty = p_new_qty where id = it.id;
  insert into public.stock_moves (user_id, space_id, item_id, kind, qty, unit_cost, reason, note)
    values (it.user_id, it.space_id, it.id, 'adjust', p_new_qty - it.qty, it.avg_cost, 'inventaire', left(p_note, 300)) returning id into v_id;
  return v_id;
end $$;

-- Perte : quantité + motif obligatoire ; valorisée au coût moyen.
create or replace function public.stock_loss(p_item uuid, p_qty numeric, p_reason text, p_date date default current_date, p_note text default null) returns uuid
language plpgsql security definer set search_path = public, private as $$
declare it public.stock_items; v_id uuid;
begin
  it := private.stock_item_lock(p_item);
  if p_qty is null or p_qty <= 0 then raise exception 'bad_qty' using errcode = '22023'; end if;
  if p_reason is null or length(trim(p_reason)) < 2 then raise exception 'reason_required' using errcode = '22023'; end if;
  if p_qty > it.qty then raise exception 'insufficient' using errcode = '22023'; end if;
  update public.stock_items set qty = it.qty - p_qty where id = it.id;
  insert into public.stock_moves (user_id, space_id, item_id, kind, qty, unit_cost, reason, note, move_date)
    values (it.user_id, it.space_id, it.id, 'loss', -p_qty, it.avg_cost, left(trim(p_reason), 60), left(p_note, 300), coalesce(p_date, current_date)) returning id into v_id;
  return v_id;
end $$;

-- Production en lots : consomme les matières de la fiche recette, crée le produit fini (coût moyen pondéré).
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

revoke all on function public.stock_in(uuid, numeric, numeric, date, text), public.stock_adjust(uuid, numeric, text),
  public.stock_loss(uuid, numeric, text, date, text), public.stock_produce(uuid, numeric, date) from public, anon;
grant execute on function public.stock_in(uuid, numeric, numeric, date, text), public.stock_adjust(uuid, numeric, text),
  public.stock_loss(uuid, numeric, text, date, text), public.stock_produce(uuid, numeric, date) to authenticated;
