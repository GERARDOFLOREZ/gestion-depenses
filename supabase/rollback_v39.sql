-- Retour à v38 : ré-exécuter issue_invoice / issue_credit_note de schema_v38.sql, puis
drop function if exists private.issuer_snapshot(public.invoice_settings);
-- (les colonnes ajoutées sont inoffensives)
