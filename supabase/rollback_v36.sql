-- Retour à v35 (à n'utiliser que s'il n'existe aucun avoir)
drop function if exists public.issue_credit_note(uuid, date);
delete from public.invoices where kind = 'credit_note';
alter table public.invoices drop constraint if exists invoices_kind_original_check;
alter table public.invoices drop column if exists original_invoice_id, drop column if exists kind, drop column if exists refunded_on, drop column if exists refund_expense_id, drop column if exists refund_vat_expense_id;
alter table public.invoices drop constraint if exists invoices_status_check;
alter table public.invoices add constraint invoices_status_check check (status in ('draft','issued','paid','cancelled'));
alter table public.invoice_settings drop column if exists credit_prefix, drop column if exists credit_counter_year, drop column if exists credit_next_number;
-- puis ré-exécuter schema_v35.sql (mark_invoice_paid sans avoirs) et la politique invoices_insert / invoice_settings_insert de schema_v34.sql
