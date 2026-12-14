drop function if exists public.cancel_advance(uuid);
drop function if exists public.cancel_payroll(uuid);
drop function if exists public.validate_payroll(uuid, date, date, uuid, numeric, numeric, numeric, numeric, numeric, uuid[], text);
drop function if exists public.give_advance(uuid, numeric, date, uuid, text);
drop table if exists public.salary_advances;
drop table if exists public.payrolls;
drop table if exists public.employees;
