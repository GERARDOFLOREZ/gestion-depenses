alter table public.spaces drop constraint if exists spaces_activity_not_perso;
alter table public.spaces drop column if exists is_activity;
