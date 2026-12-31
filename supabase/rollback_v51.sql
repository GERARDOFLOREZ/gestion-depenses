drop trigger if exists stock_lots_del on public.stock_moves;
drop table if exists public.stock_move_lots;
-- puis rejouer la fonction private.stock_lots_trg() de schema_v50.sql et recréer le déclencheur : create trigger stock_lots_del after delete on public.stock_moves for each row execute function private.stock_lots_trg();
