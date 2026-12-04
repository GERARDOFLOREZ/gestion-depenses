drop function if exists public.list_audit(uuid, int, timestamptz);
drop trigger if exists audit_products on public.products;
drop trigger if exists audit_suppliers on public.suppliers;
drop trigger if exists audit_cash_closings on public.cash_closings;
drop trigger if exists audit_incomes on public.incomes;
drop trigger if exists audit_expenses on public.expenses;
drop function if exists private.audit_row();
drop table if exists public.audit_log;
