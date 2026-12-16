-- (les fonctions v29 sont à recréer depuis schema_v29.sql si besoin)
drop function if exists public.validate_payroll(uuid, date, date, uuid, numeric, numeric, numeric, numeric, numeric, uuid[], text, uuid, numeric);
drop function if exists public.cancel_payroll(uuid, text);
drop index if exists public.payrolls_one_active_per_month;
alter table public.payrolls drop column if exists cancel_entries, drop column if exists cancel_reason, drop column if exists cancelled_at, drop column if exists transfer_id;
drop index if exists public.employees_one_owner_per_space;
alter table public.employees drop column if exists is_owner;
