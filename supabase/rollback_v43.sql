alter table public.expenses drop constraint if exists expenses_vat_check;
alter table public.expenses drop column if exists vat_amount;
alter table public.expenses drop column if exists vat_rate;
