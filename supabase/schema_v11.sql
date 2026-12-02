-- v11 : ventes en direct — les revenus sont diffusés en temps réel (Supabase Realtime) aux appareils
-- connectés à l'espace. Les règles d'accès (RLS) s'appliquent : seuls les membres de l'espace reçoivent les changements.
-- Retour en arrière : supabase/rollback_v11.sql
alter publication supabase_realtime add table public.incomes;
