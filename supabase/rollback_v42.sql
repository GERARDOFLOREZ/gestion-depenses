-- annule v42 (le snapshot garde les clés existantes ; les logos déjà copiés dans invoices.issuer restent)
revoke update (logo) on public.invoice_settings from authenticated;
alter table public.invoice_settings drop constraint if exists invoice_settings_logo_check;
alter table public.invoice_settings drop column if exists logo;
create or replace function private.issuer_snapshot(st public.invoice_settings) returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'legal_name', st.legal_name, 'address', st.address, 'tax_id', st.tax_id, 'phone', st.phone,
    'legal_form', st.legal_form, 'capital', st.capital, 'rc', st.rc, 'patente', st.patente, 'cnss', st.cnss, 'rib', st.rib,
    'payment_terms', st.payment_terms, 'default_payment_mode', st.default_payment_mode, 'late_penalty', st.late_penalty,
    'early_discount', st.early_discount, 'footer', st.footer, 'extra_fields', st.extra_fields));
$$;
