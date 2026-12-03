drop policy if exists receipts_delete on storage.objects;
drop policy if exists receipts_insert on storage.objects;
drop policy if exists receipts_select on storage.objects;
alter table public.expenses drop column if exists receipt_path;
alter table public.expenses drop column if exists supplier_id;
drop table if exists public.suppliers;
-- Le bucket « receipts » et ses fichiers ne se suppriment pas en SQL (protection de Supabase) :
-- Dashboard > Storage > receipts > vider puis supprimer le bucket.
