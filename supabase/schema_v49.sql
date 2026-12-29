-- v49 : stock lié aux LIGNES DE FACTURE (champ facultatif "pid" = id du produit sur chaque ligne).
-- • Émission d'une facture : le stock baisse (article lié en mode self, ou matières de la recette).
-- • Émission d'un avoir : le stock remonte de la quantité de l'avoir.
-- • Annulation d'une facture émise : le stock restant sorti (net des avoirs déjà émis) est remis.
-- Une facture payée ne crée PAS de revenu avec produit : pas de double sortie.
alter table public.stock_moves add column if not exists invoice_id uuid references public.invoices(id) on delete set null;
create index if not exists stock_moves_invoice on public.stock_moves (invoice_id) where invoice_id is not null;
alter table public.stock_moves drop constraint if exists stock_moves_kind_check;
alter table public.stock_moves add constraint stock_moves_kind_check check (kind in ('purchase','sale','loss','production','consume','adjust','return'));

create or replace function private.stock_apply_lines(p_space uuid, p_lines jsonb, p_sign int, p_invoice uuid, p_date date, p_label text) returns void
language plpgsql security definer set search_path = public, private as $$
declare ln jsonb; v_pid uuid; v_q numeric; it public.stock_items; r record; ing public.stock_items;
begin
  for ln in select * from jsonb_array_elements(p_lines) loop
    if coalesce((ln->>'neg')::boolean, false) or coalesce(ln->>'pid', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then continue; end if;
    v_pid := (ln->>'pid')::uuid;
    v_q := coalesce((ln->>'qty')::numeric, 0);
    if v_q <= 0 then continue; end if;
    for it in select * from public.stock_items where product_id = v_pid and space_id = p_space and not archived for update loop
      if it.deduct_mode = 'self' then
        update public.stock_items set qty = qty - p_sign * v_q where id = it.id;
        insert into public.stock_moves (user_id, space_id, item_id, kind, qty, unit_cost, reason, invoice_id, move_date)
          values (it.user_id, it.space_id, it.id, case when p_sign > 0 then 'sale' else 'return' end, -p_sign * v_q, it.avg_cost, left(p_label, 60), p_invoice, p_date);
      else
        for r in select * from public.recipe_lines where finished_id = it.id loop
          select * into ing from public.stock_items where id = r.ingredient_id for update;
          update public.stock_items set qty = qty - p_sign * r.qty * v_q / it.portions where id = ing.id;
          insert into public.stock_moves (user_id, space_id, item_id, kind, qty, unit_cost, reason, invoice_id, move_date)
            values (ing.user_id, ing.space_id, ing.id, case when p_sign > 0 then 'consume' else 'return' end, -p_sign * r.qty * v_q / it.portions, ing.avg_cost, left(p_label || ' ' || it.name, 60), p_invoice, p_date);
        end loop;
      end if;
    end loop;
  end loop;
end $$;

create or replace function private.stock_invoice_trg() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare m record;
begin
  if new.status is not distinct from old.status then return new; end if;
  if new.kind = 'invoice' and old.status = 'draft' and new.status = 'issued' then
    perform private.stock_apply_lines(new.space_id, new.lines, 1, new.id, coalesce(new.issue_date, current_date), 'facture ' || coalesce(new.number, ''));
  elsif new.kind = 'credit_note' and old.status = 'draft' and new.status = 'issued' then
    perform private.stock_apply_lines(new.space_id, new.lines, -1, new.id, coalesce(new.issue_date, current_date), 'avoir ' || coalesce(new.number, ''));
  elsif new.kind = 'invoice' and new.status = 'cancelled' and old.status <> 'cancelled' then
    for m in
      select item_id, user_id, space_id, sum(qty) as net, max(unit_cost) as uc from public.stock_moves
      where invoice_id = new.id or invoice_id in (select id from public.invoices where original_invoice_id = new.id and kind = 'credit_note' and status in ('issued','refunded'))
      group by item_id, user_id, space_id
    loop
      if m.net < 0 then
        update public.stock_items set qty = qty - m.net where id = m.item_id;
        insert into public.stock_moves (user_id, space_id, item_id, kind, qty, unit_cost, reason, invoice_id, move_date)
          values (m.user_id, m.space_id, m.item_id, 'return', -m.net, m.uc, left('annulation ' || coalesce(new.number, ''), 60), new.id, current_date);
      end if;
    end loop;
  end if;
  return new;
end $$;
revoke all on function private.stock_apply_lines(uuid, jsonb, int, uuid, date, text), private.stock_invoice_trg() from public, anon, authenticated;

drop trigger if exists stock_invoice_upd on public.invoices;
create trigger stock_invoice_upd after update of status on public.invoices for each row execute function private.stock_invoice_trg();
