drop function if exists public.issue_invoice(uuid, date, date);
drop function if exists public.mark_invoice_paid(uuid, date, uuid);
drop function if exists public.cancel_invoice(uuid, text);
drop function if exists private.invoice_totals(jsonb, boolean);
drop table if exists public.invoices;
drop table if exists public.invoice_settings;
