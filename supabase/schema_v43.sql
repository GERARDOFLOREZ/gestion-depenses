-- v43 : TVA déductible sur les dépenses (TVA incluse dans le montant ; facultative)
alter table public.expenses add column if not exists vat_rate numeric(5,2);
alter table public.expenses add column if not exists vat_amount numeric(14,2);
alter table public.expenses drop constraint if exists expenses_vat_check;
alter table public.expenses add constraint expenses_vat_check check (
  (vat_rate is null or (vat_rate >= 0 and vat_rate <= 100))
  and (vat_amount is null or (vat_amount >= 0 and vat_amount <= amount))
);
