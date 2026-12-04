-- v15 : « activité » = un espace qui est un commerce du patron (mode entreprise).
--  • spaces.is_activity : faux par défaut -> ne change rien pour les espaces existants (perso, CESAM...).
--  • Seules les activités sont comptées dans le tableau de bord du patron ; le perso et la CESAM n'y entrent jamais.
--  • Retour en arrière : supabase/rollback_v15.sql
alter table public.spaces add column if not exists is_activity boolean not null default false;
alter table public.spaces drop constraint if exists spaces_activity_not_perso;
alter table public.spaces add constraint spaces_activity_not_perso check (not (is_activity and kind = 'perso'));
