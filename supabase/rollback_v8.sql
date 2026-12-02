-- Retour en arrière de schema_v8.sql : remet les règles « chaque ligne appartient à son propriétaire »
-- (état d'avant le partage d'espaces). Les espaces et les données ne sont pas touchés.
-- Attention : les membres invités perdent l'accès ; les tables space_members / space_invites sont supprimées.

do $$
declare
  t text;
  p record;
begin
  foreach t in array array['accounts','budgets','custom_categories','debt_payments','debts','expenses','goals','incomes','recurring','transfers'] loop
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('create policy %I on public.%I for select using ((select auth.uid()) = user_id)', t || '_select', t);
    execute format('create policy %I on public.%I for insert with check ((select auth.uid()) = user_id)', t || '_insert', t);
    execute format('create policy %I on public.%I for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t || '_update', t);
    execute format('create policy %I on public.%I for delete using ((select auth.uid()) = user_id)', t || '_delete', t);
  end loop;
end $$;

drop policy if exists spaces_select on public.spaces;
create policy spaces_select on public.spaces for select using ((select auth.uid()) = user_id);

drop function if exists public.invite_to_space(uuid, text, text);
drop function if exists public.list_space_people(uuid);
drop function if exists public.accept_my_invites();
drop table if exists public.space_invites;
drop table if exists public.space_members;
drop function if exists private.owned_space_ids();
drop function if exists private.readable_space_ids();
drop function if exists private.writable_space_ids();
