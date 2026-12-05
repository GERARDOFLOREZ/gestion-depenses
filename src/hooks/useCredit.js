import { useExtras } from './useExtras';
import { t } from '../i18n';

export const NEW_PERSON = '__new';
export const emptyCredit = { credit: false, personId: '', newName: '', due: '', currency: '' };
const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Ventes et achats À CRÉDIT (mode entreprise).
 * Une opération à crédit = une ligne de revenu / dépense SANS compte (elle compte dans les ventes ou les dépenses
 * le jour de l'opération, mais ne touche aucun solde) + une dette (« À encaisser » côté client, « À payer » côté fournisseur).
 * Le règlement (total ou partiel, avec le compte et la date) se fait ensuite dans la page « Dettes ».
 */
export function useCredit() {
  const { debts, customers, suppliers, installments } = useExtras();

  /** Retrouve ou crée la personne (client / fournisseur) choisie dans le formulaire. */
  const ensurePerson = async (side, personId, newName) => {
    const table = side === 'sale' ? customers : suppliers;
    if (personId && personId !== NEW_PERSON) {
      const found = table.rows.find((x) => x.id === personId);
      return found ? { id: found.id, name: found.name } : { error: t('Personne introuvable.') };
    }
    const name = (newName || '').trim();
    if (!name) return { error: side === 'sale' ? t('Choisissez le client ou saisissez son nom.') : t('Choisissez le fournisseur ou saisissez son nom.') };
    const existing = table.rows.find((x) => x.name.trim().toLowerCase() === name.toLowerCase());
    if (existing) return { id: existing.id, name: existing.name };
    const res = await table.add({ name });
    if (res.error) return { error: t("Impossible d'enregistrer la personne.") };
    return { id: res.data.id, name: res.data.name };
  };

  /** Crée la dette liée (À encaisser pour une vente, À payer pour un achat). */
  const openDebt = async ({ side, person, amount, currency, dueDate }) => {
    const res = await debts.add({
      person: person.name,
      direction: side === 'sale' ? 'owed_to_me' : 'i_owe',
      amount: round2(amount),
      currency,
      due_date: dueDate || null,
      ...(side === 'sale' ? { customer_id: person.id } : { supplier_id: person.id }),
    });
    return res.error ? { error: res.error } : { debt: res.data };
  };

  /** Ajuste la dette quand une ligne à crédit change de montant (delta) ou est supprimée (−montant). */
  const adjustDebt = async (debtId, delta) => {
    const debt = debts.rows.find((d) => d.id === debtId);
    if (!debt || !delta) return {};
    const next = round2(Number(debt.amount) + delta);
    if (next < Number(debt.paid_amount) - 0.001) return { error: 'paid' };
    // Plan de paiement : l'écart est absorbé par la dernière échéance pour que la somme reste juste
    const plan = installments.rows.filter((i) => i.debt_id === debtId).sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));
    if (plan.length && next > 0.001) {
      const last = plan[plan.length - 1];
      const lastNext = round2(Number(last.amount) + delta);
      if (lastNext > 0.001) await installments.update(last.id, { amount: lastNext });
      else { await installments.remove(last.id); }
    }
    if (next <= 0.001) {
      const res = await debts.remove(debtId);
      return res?.error ? { error: res.error } : {};
    }
    const res = await debts.update(debtId, { amount: next });
    return res?.error ? { error: res.error } : {};
  };

  /** État de règlement d'une ligne à crédit : { debt, left, settled } (ou null). */
  const statusOf = (row) => {
    if (!row?.on_credit) return null;
    const debt = debts.rows.find((d) => d.id === row.debt_id);
    if (!debt) return { debt: null, left: null, settled: false };
    const left = Math.max(0, round2(Number(debt.amount) - Number(debt.paid_amount)));
    return { debt, left, settled: left === 0 };
  };

  return { ensurePerson, openDebt, adjustDebt, statusOf };
}
