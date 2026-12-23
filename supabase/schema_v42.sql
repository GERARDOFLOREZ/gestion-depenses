-- v42 : logo de l'entreprise sur les factures (image réduite côté appli, stockée en data-URL, max ~150 Ko)
alter table public.invoice_settings add column if not exists logo text;
alter table public.invoice_settings drop constraint if exists invoice_settings_logo_check;
alter table public.invoice_settings add constraint invoice_settings_logo_check
  check (logo is null or (length(logo) <= 150000 and logo like 'data:image/%'));
grant update (logo) on public.invoice_settings to authenticated;

create or replace function private.issuer_snapshot(st public.invoice_settings) returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'legal_name', st.legal_name, 'address', st.address, 'tax_id', st.tax_id, 'phone', st.phone,
    'legal_form', st.legal_form, 'capital', st.capital, 'rc', st.rc, 'patente', st.patente, 'cnss', st.cnss, 'rib', st.rib,
    'payment_terms', st.payment_terms, 'default_payment_mode', st.default_payment_mode, 'late_penalty', st.late_penalty,
    'early_discount', st.early_discount, 'footer', st.footer, 'extra_fields', st.extra_fields, 'logo', st.logo));
$$;
