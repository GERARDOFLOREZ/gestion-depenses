-- v47 : réglage du seuil d'alerte des pertes de stock (en % des ventes du mois), par espace.
create table if not exists public.stock_settings (
  space_id uuid primary key references public.spaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  loss_alert_pct numeric(5,2) not null default 5 check (loss_alert_pct >= 0 and loss_alert_pct <= 100),
  updated_at timestamptz not null default now()
);
alter table public.stock_settings enable row level security;
create policy stock_settings_select on public.stock_settings for select to authenticated using (space_id in (select private.owned_space_ids()) and private.is_business((select auth.uid())));
create policy stock_settings_insert on public.stock_settings for insert to authenticated with check (user_id = (select auth.uid()) and space_id in (select private.owned_space_ids()) and private.is_business((select auth.uid())));
create policy stock_settings_update on public.stock_settings for update to authenticated using (space_id in (select private.owned_space_ids())) with check (space_id in (select private.owned_space_ids()) and user_id = (select auth.uid()));
revoke all on public.stock_settings from anon, authenticated;
grant select on public.stock_settings to authenticated;
grant insert (space_id, user_id, loss_alert_pct) on public.stock_settings to authenticated;
grant update (loss_alert_pct, updated_at) on public.stock_settings to authenticated;
