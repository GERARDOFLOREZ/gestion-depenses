drop trigger if exists stock_income_ins on public.incomes;
drop trigger if exists stock_income_upd on public.incomes;
drop trigger if exists stock_income_del on public.incomes;
drop function if exists private.stock_income_trg();
drop function if exists private.stock_reverse_sale(uuid);
drop function if exists private.stock_apply_sale(public.incomes);
