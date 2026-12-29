drop trigger if exists stock_invoice_upd on public.invoices;
drop function if exists private.stock_invoice_trg();
drop function if exists private.stock_apply_lines(uuid, jsonb, int, uuid, date, text);
delete from public.stock_moves where kind = 'return';
alter table public.stock_moves drop constraint if exists stock_moves_kind_check;
alter table public.stock_moves add constraint stock_moves_kind_check check (kind in ('purchase','sale','loss','production','consume','adjust'));
drop index if exists public.stock_moves_invoice;
alter table public.stock_moves drop column if exists invoice_id;
