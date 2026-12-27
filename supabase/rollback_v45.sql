drop function if exists public.cancel_ai_read(uuid);
drop function if exists public.start_ai_read(uuid);
drop function if exists public.ai_reads_status(uuid);
drop function if exists private.ai_read_limit(uuid);
drop table if exists public.ai_reads;
