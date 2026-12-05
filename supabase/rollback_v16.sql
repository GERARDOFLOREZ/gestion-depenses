alter table public.incomes drop constraint if exists incomes_credit_check;
alter table public.expenses drop constraint if exists expenses_credit_check;
alter table public.incomes drop column if exists customer_id, drop column if exists debt_id, drop column if exists credit_currency, drop column if exists on_credit;
alter table public.expenses drop column if exists debt_id, drop column if exists credit_currency, drop column if exists on_credit;
alter table public.debts drop column if exists supplier_id, drop column if exists customer_id;
drop table if exists public.customers;
