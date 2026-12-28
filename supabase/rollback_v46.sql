drop function if exists public.stock_produce(uuid, numeric, date);
drop function if exists public.stock_loss(uuid, numeric, text, date, text);
drop function if exists public.stock_adjust(uuid, numeric, text);
drop function if exists public.stock_in(uuid, numeric, numeric, date, text);
drop function if exists private.stock_item_lock(uuid);
drop table if exists public.recipe_lines;
drop table if exists public.stock_moves;
drop table if exists public.stock_items;
