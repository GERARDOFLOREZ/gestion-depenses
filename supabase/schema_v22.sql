-- v22 : un « autre virement » entre espaces doit avoir un motif (note obligatoire). Apport / retrait / salaire : note facultative.
alter table public.space_transfers add constraint space_transfers_motif_check check (kind <> 'autre' or (note is not null and length(trim(note)) > 0));
