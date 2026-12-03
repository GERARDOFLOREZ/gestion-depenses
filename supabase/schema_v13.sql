-- v13 : fournisseurs + justificatifs des dépenses (mode entreprise).
--  • suppliers : carnet de fournisseurs de l'espace (lecture : membres ; écriture : propriétaire + « saisie »,
--    seulement si le propriétaire de l'espace a le mode entreprise).
--  • expenses.supplier_id / expenses.receipt_path : facultatifs (nuls pour toutes les dépenses existantes).
--  • Stockage privé « receipts » : un fichier par justificatif, rangé sous « <space_id>/<dépense>/… ».
--    Lecture : membres de l'espace ; ajout : propriétaire + « saisie » avec mode entreprise ; suppression : idem sans le mode.
--  • Retour en arrière : supabase/rollback_v13.sql

create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id uuid not null default public.default_space_id(),
  name text not null check (length(trim(name)) between 1 and 80),
  phone text check (phone is null or length(phone) <= 40),
  note text check (note is null or length(note) <= 200),
  created_at timestamptz not null default now(),
  constraint suppliers_space_user_fkey foreign key (space_id, user_id) references public.spaces(id, user_id) on delete cascade
);
create unique index if not exists suppliers_space_name_key on public.suppliers (space_id, lower(trim(name)));
alter table public.suppliers enable row level security;

create policy suppliers_select on public.suppliers for select
  using (space_id in (select private.readable_space_ids()));
create policy suppliers_insert on public.suppliers for insert
  with check (space_id in (select private.writable_space_ids()) and private.is_business(user_id));
create policy suppliers_update on public.suppliers for update
  using (space_id in (select private.writable_space_ids()))
  with check (space_id in (select private.writable_space_ids()) and private.is_business(user_id));
create policy suppliers_delete on public.suppliers for delete
  using (space_id in (select private.writable_space_ids()));

alter table public.expenses add column if not exists supplier_id uuid references public.suppliers(id) on delete set null;
alter table public.expenses add column if not exists receipt_path text
  check (receipt_path is null or (length(receipt_path) <= 300 and receipt_path like space_id::text || '/%'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

-- NB : « objects.name » est qualifié exprès (dans le sous-select, « name » désignerait public.spaces.name).
create policy receipts_select on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(objects.name))[1] in (select s::text from private.readable_space_ids() s));
create policy receipts_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'receipts'
    and (storage.foldername(objects.name))[1] in (select s::text from private.writable_space_ids() s)
    and exists (select 1 from public.spaces sp where sp.id::text = (storage.foldername(objects.name))[1] and private.is_business(sp.user_id))
  );
create policy receipts_delete on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(objects.name))[1] in (select s::text from private.writable_space_ids() s));
