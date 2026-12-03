alter table public.incomes drop column if exists quantity;
alter table public.incomes drop column if exists product_id;
drop table if exists public.products;
