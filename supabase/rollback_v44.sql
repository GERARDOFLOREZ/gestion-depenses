drop function if exists public.set_supplier_invoice_receipt(uuid, text);
drop function if exists public.cancel_supplier_invoice(uuid, text);
drop function if exists public.record_supplier_invoice(uuid, text, date, date, text, jsonb, boolean, text, uuid, boolean, uuid, text);
drop table if exists public.supplier_invoices;
