-- Remet validate_payroll à la version v30 (13 paramètres) en rejouant supabase/schema_v30.sql (partie validate_payroll), puis :
alter table public.employee_leaves drop constraint if exists employee_leaves_other_check;
alter table public.employee_leaves drop column if exists paid, drop column if exists label;
delete from public.employee_leaves where kind = 'other';
alter table public.employee_leaves drop constraint if exists employee_leaves_kind_check;
alter table public.employee_leaves add constraint employee_leaves_kind_check check (kind in ('paid','unpaid','sick'));
drop table if exists public.payroll_presets;
alter table public.payrolls drop column if exists lines;
