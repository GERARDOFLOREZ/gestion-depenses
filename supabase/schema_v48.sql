-- v48 : sortie de stock AUTOMATIQUE à chaque vente (revenu avec produit + quantité, ex. « Ventes en direct »).
-- • Article lié au produit en mode « self » : le stock de l'article baisse de la quantité vendue (mouvement « sale »).
-- • Article lié en mode « recipe » : les matières de la fiche recette baissent (quantité vendue / portions par lot × quantité par lot) (mouvements « consume »).
-- • Le stock peut devenir négatif (une vente n'est jamais bloquée) : l'appli affiche un avertissement.
-- • Modifier la quantité / le produit d'une vente, ou la supprimer, annule d'abord ses mouvements puis réapplique.
create or replace function private.stock_apply_sale(p_income public.incomes) returns void
language plpgsql security definer set search_path = public, private as $$
declare it public.stock_items; r record; ing public.stock_items; v_q numeric;
begin
  if p_income.product_id is null or p_income.quantity is null or p_income.quantity <= 0 or p_income.category <> 'ventes' then return; end if;
  for it in select * from public.stock_items where product_id = p_income.product_id and space_id = p_income.space_id and not archived for update loop
    if it.deduct_mode = 'self' then
      update public.stock_items set qty = qty - p_income.quantity where id = it.id;
      insert into public.stock_moves (user_id, space_id, item_id, kind, qty, unit_cost, income_id, move_date)
        values (it.user_id, it.space_id, it.id, 'sale', -p_income.quantity, it.avg_cost, p_income.id, p_income.date);
    else
      for r in select * from public.recipe_lines where finished_id = it.id loop
        select * into ing from public.stock_items where id = r.ingredient_id for update;
        v_q := r.qty * p_income.quantity / it.portions;
        update public.stock_items set qty = qty - v_q where id = ing.id;
        insert into public.stock_moves (user_id, space_id, item_id, kind, qty, unit_cost, reason, income_id, move_date)
          values (ing.user_id, ing.space_id, ing.id, 'consume', -v_q, ing.avg_cost, left('vente ' || it.name, 60), p_income.id, p_income.date);
      end loop;
    end if;
  end loop;
end $$;

create or replace function private.stock_reverse_sale(p_income uuid) returns void
language plpgsql security definer set search_path = public, private as $$
declare m record;
begin
  for m in select * from public.stock_moves where income_id = p_income and kind in ('sale','consume') loop
    update public.stock_items set qty = qty - m.qty where id = m.item_id;
    delete from public.stock_moves where id = m.id;
  end loop;
end $$;

create or replace function private.stock_income_trg() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  if tg_op = 'INSERT' then
    if new.product_id is not null then perform private.stock_apply_sale(new); end if;
  elsif tg_op = 'UPDATE' then
    if (new.product_id is distinct from old.product_id) or (new.quantity is distinct from old.quantity) or (new.category is distinct from old.category) or (new.space_id is distinct from old.space_id) or (new.date is distinct from old.date) then
      perform private.stock_reverse_sale(old.id);
      if new.product_id is not null then perform private.stock_apply_sale(new); end if;
    end if;
  elsif tg_op = 'DELETE' then
    perform private.stock_reverse_sale(old.id);
    return old;
  end if;
  return new;
end $$;
revoke all on function private.stock_apply_sale(public.incomes), private.stock_reverse_sale(uuid), private.stock_income_trg() from public, anon, authenticated;

drop trigger if exists stock_income_ins on public.incomes;
drop trigger if exists stock_income_upd on public.incomes;
drop trigger if exists stock_income_del on public.incomes;
create trigger stock_income_ins after insert on public.incomes for each row when (new.product_id is not null) execute function private.stock_income_trg();
create trigger stock_income_upd after update on public.incomes for each row when (old.product_id is not null or new.product_id is not null) execute function private.stock_income_trg();
create trigger stock_income_del before delete on public.incomes for each row when (old.product_id is not null) execute function private.stock_income_trg();
