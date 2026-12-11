do $$ declare t text; begin
  foreach t in array array['expenses','incomes','transfers','debt_payments','cash_closings']
  loop execute format('drop trigger if exists guard_period_%1$s on public.%1$I', t); end loop; end $$;
drop function if exists public.reopen_month(uuid, date, text);
drop function if exists public.close_month(uuid, date);
drop function if exists private.guard_closed_period();
drop function if exists private.month_closed(uuid, date);
alter table public.expenses drop column if exists correction_of;
alter table public.incomes drop column if exists correction_of;
drop table if exists public.closing_events;
drop table if exists public.period_closings;
