-- Retour à v37 pour mark_invoice_paid (schema_v36.sql) ; à n'utiliser que s'il n'existe aucun paiement partiel
drop function if exists public.record_invoice_payment(uuid, numeric, date, uuid);
-- ré-exécuter mark_invoice_paid de schema_v36.sql
drop table if exists public.invoice_payments;
alter table public.invoices drop constraint if exists invoices_status_check;
alter table public.invoices add constraint invoices_status_check check (status in ('draft','issued','paid','cancelled','refunded'));
alter table public.invoices drop column if exists paid_amount;
