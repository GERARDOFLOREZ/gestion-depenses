-- Retour à v37 : ré-exécuter private.invoice_totals(2 paramètres), issue_invoice (schema_v34), issue_credit_note (schema_v36), puis :
drop function if exists private.invoice_check_lines(jsonb);
-- (laisser invoices.discount_pct : colonne inoffensive) ; la fonction à 3 paramètres peut rester, les anciennes lignes n'ont ni remise ni signe.
