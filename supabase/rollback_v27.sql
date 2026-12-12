drop policy if exists receipts_delete on storage.objects;
create policy receipts_delete on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(objects.name))[1] in (select s::text from private.writable_space_ids() s));
drop function if exists private.receipt_locked(text);
do $$ declare t text; begin
  foreach t in array array['expenses','debt_payments','space_transfers'] loop
    execute format('drop trigger if exists stamp_protection_%1$s on public.%1$I', t);
    execute format('drop trigger if exists guard_protected_%1$s on public.%1$I', t);
  end loop; end $$;
drop function if exists private.guard_protected();
drop function if exists private.is_frozen(date, timestamptz);
drop function if exists private.stamp_protection();
alter table public.expenses drop column if exists protected_until;
alter table public.debt_payments drop column if exists protected_until;
alter table public.space_transfers drop column if exists protected_until;
alter table public.spaces drop column if exists retention_years;
alter table public.spaces drop column if exists protect_threshold;
