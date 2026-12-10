do $$ declare t text; begin
  foreach t in array array['expenses','incomes','transfers','debts','debt_payments','debt_installments','customers','suppliers','products','cash_closings','recurring','budgets','goals','fixed_assets','provisions','profit_reserves','fund_rules']
  loop execute format('drop trigger if exists trash_%1$s on public.%1$I', t); end loop; end $$;
drop function if exists public.purge_trash(uuid, bigint);
drop function if exists public.restore_trash(bigint);
drop function if exists public.list_trash(uuid);
drop function if exists private.to_trash();
drop table if exists public.trash_items;
