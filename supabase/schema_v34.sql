-- v34 : factures simples, TVA facultative (étape F1). Propriétaire seul, mode entreprise.
-- Aucun taux de TVA n'est codé : le patron saisit le sien. Numéro attribué par le serveur (continu, sans trou, par année).
create table if not exists public.invoice_settings (
  space_id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  legal_name text check (legal_name is null or length(legal_name) <= 120),
  address text check (address is null or length(address) <= 300),
  tax_id text check (tax_id is null or length(tax_id) <= 60),
  phone text check (phone is null or length(phone) <= 40),
  vat_enabled boolean not null default false,
  vat_default_rate numeric(5,2) not null default 0 check (vat_default_rate >= 0 and vat_default_rate <= 100),
  prefix text not null default 'F' check (length(prefix) between 1 and 10),
  counter_year int not null default 0,
  next_number int not null default 1 check (next_number >= 1),
  payment_terms text check (payment_terms is null or length(payment_terms) <= 300),
  footer text check (footer is null or length(footer) <= 300),
  created_at timestamptz not null default now(),
  constraint invoice_settings_space_user_fkey foreign key (space_id, user_id) references public.spaces(id, user_id) on delete cascade
);
alter table public.invoice_settings enable row level security;
revoke all on public.invoice_settings from anon, authenticated;
grant select, insert, update on public.invoice_settings to authenticated;
create policy invoice_settings_select on public.invoice_settings for select using (space_id in (select private.owned_space_ids()));
create policy invoice_settings_insert on public.invoice_settings for insert
  with check (space_id in (select private.owned_space_ids()) and user_id = (select auth.uid()) and private.is_business(user_id) and counter_year = 0 and next_number = 1);
-- le compteur ne se modifie que par la fonction d'émission : l'écran ne peut pas le toucher
create policy invoice_settings_update on public.invoice_settings for update using (space_id in (select private.owned_space_ids()))
  with check (space_id in (select private.owned_space_ids()));
revoke update on public.invoice_settings from authenticated;
grant update (legal_name, address, tax_id, phone, vat_enabled, vat_default_rate, prefix, payment_terms, footer) on public.invoice_settings to authenticated;

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id uuid not null,
  customer_id uuid references public.customers(id) on delete set null,
  customer_name text not null default '' check (length(customer_name) <= 120),
  customer_details text check (customer_details is null or length(customer_details) <= 300),
  currency text not null check (length(currency) = 3),
  issue_date date,
  due_date date,
  status text not null default 'draft' check (status in ('draft','issued','paid','cancelled')),
  number text,
  lines jsonb not null default '[]'::jsonb,
  vat_enabled boolean not null default false,
  total_ht numeric(14,2) not null default 0,
  total_vat numeric(14,2) not null default 0,
  total_ttc numeric(14,2) not null default 0,
  note text check (note is null or length(note) <= 300),
  issued_at timestamptz,
  paid_on date,
  income_id uuid,
  cancelled_at timestamptz,
  cancel_reason text,
  created_at timestamptz not null default now(),
  constraint invoices_space_user_fkey foreign key (space_id, user_id) references public.spaces(id, user_id) on delete cascade
);
create unique index if not exists invoices_number_key on public.invoices (space_id, number) where number is not null;
create index if not exists invoices_space_idx on public.invoices (space_id, created_at desc);
alter table public.invoices enable row level security;
revoke all on public.invoices from anon, authenticated;
grant select, insert, update, delete on public.invoices to authenticated;
create policy invoices_select on public.invoices for select using (space_id in (select private.owned_space_ids()));
-- l'écran ne crée et ne modifie que des BROUILLONS ; tout le reste passe par les fonctions
create policy invoices_insert on public.invoices for insert
  with check (space_id in (select private.owned_space_ids()) and user_id = (select auth.uid()) and private.is_business(user_id)
    and status = 'draft' and number is null and income_id is null);
create policy invoices_update on public.invoices for update using (space_id in (select private.owned_space_ids()) and status = 'draft')
  with check (space_id in (select private.owned_space_ids()) and status = 'draft' and number is null and income_id is null);
create policy invoices_delete on public.invoices for delete using (space_id in (select private.owned_space_ids()) and status = 'draft');

-- calcul des totaux (ligne = quantité × prix HT ; TVA par ligne ; arrondi 2 décimales)
create or replace function private.invoice_totals(p_lines jsonb, p_vat boolean)
returns table (ht numeric, vat numeric, ttc numeric)
language plpgsql immutable set search_path = public, pg_temp as $$
declare ln jsonb; l numeric; v numeric; s_ht numeric := 0; s_vat numeric := 0;
begin
  for ln in select * from jsonb_array_elements(p_lines) loop
    l := round((ln->>'qty')::numeric * (ln->>'price')::numeric, 2);
    v := case when p_vat then round(l * coalesce((ln->>'vat')::numeric, 0) / 100, 2) else 0 end;
    s_ht := s_ht + l; s_vat := s_vat + v;
  end loop;
  return query select s_ht, s_vat, s_ht + s_vat;
end $$;

create or replace function public.issue_invoice(p_invoice uuid, p_issue_date date default current_date, p_due_date date default null)
returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare i public.invoices; st public.invoice_settings; ln jsonb; n int; t record; v_num text;
begin
  select * into i from public.invoices where id = p_invoice;
  if i.id is null or i.space_id not in (select private.owned_space_ids()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not private.is_business(i.user_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if i.status <> 'draft' then raise exception 'not_draft' using errcode = '22023'; end if;
  if length(trim(i.customer_name)) = 0 then raise exception 'customer_required' using errcode = '22023'; end if;
  if jsonb_typeof(i.lines) <> 'array' or jsonb_array_length(i.lines) not between 1 and 50 then raise exception 'lines_required' using errcode = '22023'; end if;
  for ln in select * from jsonb_array_elements(i.lines) loop
    if length(trim(coalesce(ln->>'desc', ''))) not between 1 and 200 or coalesce((ln->>'qty')::numeric, 0) <= 0
       or coalesce((ln->>'price')::numeric, -1) < 0 or coalesce((ln->>'vat')::numeric, 0) not between 0 and 100 then
      raise exception 'bad_lines' using errcode = '22023';
    end if;
  end loop;
  if p_due_date is not null and p_due_date < p_issue_date then raise exception 'bad_due_date' using errcode = '22023'; end if;
  if private.month_closed(i.space_id, p_issue_date) then raise exception 'month_closed' using errcode = '22023'; end if;
  insert into public.invoice_settings (space_id, user_id) values (i.space_id, i.user_id) on conflict (space_id) do nothing;
  select * into st from public.invoice_settings where space_id = i.space_id for update;
  n := case when st.counter_year = extract(year from p_issue_date)::int then st.next_number else 1 end;
  v_num := st.prefix || '-' || extract(year from p_issue_date)::int || '-' || lpad(n::text, 4, '0');
  update public.invoice_settings set counter_year = extract(year from p_issue_date)::int, next_number = n + 1 where space_id = i.space_id;
  select * into t from private.invoice_totals(i.lines, st.vat_enabled);
  update public.invoices set status = 'issued', number = v_num, issue_date = p_issue_date, due_date = p_due_date, vat_enabled = st.vat_enabled,
         total_ht = t.ht, total_vat = t.vat, total_ttc = t.ttc, issued_at = now() where id = i.id;
  return v_num;
end $$;

create or replace function public.mark_invoice_paid(p_invoice uuid, p_paid_on date, p_account uuid)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare i public.invoices; a public.accounts; v_inc uuid;
begin
  select * into i from public.invoices where id = p_invoice;
  if i.id is null or i.space_id not in (select private.owned_space_ids()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not private.is_business(i.user_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if i.status <> 'issued' then raise exception 'not_issued' using errcode = '22023'; end if;
  select * into a from public.accounts where id = p_account and space_id = i.space_id;
  if a.id is null then raise exception 'bad_account' using errcode = '22023'; end if;
  if a.currency <> i.currency then raise exception 'bad_currency' using errcode = '22023'; end if;
  if private.month_closed(i.space_id, p_paid_on) then raise exception 'month_closed' using errcode = '22023'; end if;
  insert into public.incomes (user_id, space_id, label, amount, category, date, account_id, customer_id)
    values (i.user_id, i.space_id, left('Facture ' || i.number || ' — ' || i.customer_name, 100), i.total_ttc, 'ventes', p_paid_on, a.id, i.customer_id)
    returning id into v_inc;
  update public.invoices set status = 'paid', paid_on = p_paid_on, income_id = v_inc where id = i.id;
  return v_inc;
end $$;

create or replace function public.cancel_invoice(p_invoice uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare i public.invoices; v_reason text := left(trim(coalesce(p_reason, '')), 200);
begin
  select * into i from public.invoices where id = p_invoice;
  if i.id is null or i.space_id not in (select private.owned_space_ids()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if i.status = 'paid' then raise exception 'paid_cannot_cancel' using errcode = '22023'; end if;
  if i.status <> 'issued' then raise exception 'not_issued' using errcode = '22023'; end if;
  if v_reason = '' then raise exception 'reason_required' using errcode = '22023'; end if;
  update public.invoices set status = 'cancelled', cancelled_at = now(), cancel_reason = v_reason where id = i.id;
end $$;

revoke all on function public.issue_invoice(uuid, date, date) from public, anon;
revoke all on function public.mark_invoice_paid(uuid, date, uuid) from public, anon;
revoke all on function public.cancel_invoice(uuid, text) from public, anon;
revoke all on function private.invoice_totals(jsonb, boolean) from public, anon;
grant execute on function public.issue_invoice(uuid, date, date) to authenticated;
grant execute on function public.mark_invoice_paid(uuid, date, uuid) to authenticated;
grant execute on function public.cancel_invoice(uuid, text) to authenticated;
grant execute on function private.invoice_totals(jsonb, boolean) to authenticated;
