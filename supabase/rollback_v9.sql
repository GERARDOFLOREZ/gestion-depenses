-- Retour en arrière de schema_v9.sql : l'invitation n'exige plus le mode entreprise (recopier invite_to_space de schema_v8.sql), puis :
drop table if exists public.user_plans;
