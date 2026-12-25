import { useState } from 'react';
import { useExpenses } from '../hooks/useExpenses';
import { useClosings } from '../hooks/useClosings';
import { isFrozen } from '../utils/protection';
import CorrectionForm from './CorrectionForm';
import { useAccounts } from '../hooks/useAccounts';
import { useCategories } from '../hooks/useCategories';
import { useSpace } from '../hooks/useSpace';
import { useExtras } from '../hooks/useExtras';
import { openReceipt } from '../utils/receipts';
import { formatAmountOrRange, formatAmount, formatDate } from '../utils/formatters';
import { useCredit } from '../hooks/useCredit';
import { t } from '../i18n';

function ExpenseItem({ expense, onEdit }) {
  const { deleteExpense } = useExpenses();
  const { getRowCurrency, getAccount } = useAccounts();
  const { getExpenseCategory } = useCategories();
  const { business } = useSpace();
  const { suppliers } = useExtras();
  const { isClosed } = useClosings();
  const locked = isClosed(expense.date) || isFrozen(expense);
  const [correcting, setCorrecting] = useState(false);
  const supplier = business && expense.supplier_id ? suppliers.rows.find((x) => x.id === expense.supplier_id) : null;
  const credit = useCredit();
  const st = credit.statusOf(expense);
  const currency = getRowCurrency(expense);
  const category = getExpenseCategory(expense.category);
  const account = getAccount(expense.account_id);

  const handleDelete = async () => {
    if (!window.confirm(t('Supprimer la dépense "{label}" ?', { label: expense.label }))) return;
    if (expense.on_credit && expense.debt_id) {
      const adj = await credit.adjustDebt(expense.debt_id, -Number(expense.amount));
      if (adj.error) return window.alert(adj.error === 'paid' ? t("Cet achat à crédit est déjà en partie payé. Annulez d'abord les paiements dans « Dettes ».") : t('Impossible de mettre la dette à jour.'));
    }
    deleteExpense(expense.id);
  };

  return (
    <>
    <li className="expense-item">
      <span
        className="expense-category-badge"
        style={{ backgroundColor: category.color }}
      >
        {category.label}
      </span>

      <div className="expense-info">
        <p className="expense-label">{expense.label}</p>
        <p className="expense-date">
          {formatDate(expense.date)}
          {account ? ` · ${account.name}` : ''}
          {supplier ? ` · 🏭 ${supplier.name}` : ''}
          {business && expense.vat_amount != null && Number(expense.vat_amount) > 0 ? ` · ${t('dont TVA')} ${formatAmount(expense.vat_amount, currency)}` : ''}
          {st ? (st.settled ? ` · ✅ ${t('Payée')}` : st.left !== null ? ` · 🕒 ${t('Reste à payer')} ${formatAmount(st.left, currency)}` : ` · 🕒 ${t('À crédit')}`) : ''}
        </p>
      </div>

      <span className="expense-amount">{formatAmountOrRange(expense, currency)}</span>

      {business && expense.receipt_path && (
        <button
          type="button"
          className="expense-edit-btn"
          onClick={() => openReceipt(expense.receipt_path)}
          aria-label={t('Voir le justificatif de {label}', { label: expense.label })}
        >
          📎
        </button>
      )}

      {locked ? (
        expense.account_id && !expense.on_credit ? (
          <button type="button" className="expense-edit-btn" onClick={() => setCorrecting(!correcting)} aria-label={t('Corriger {label}', { label: expense.label })} title={t('Mois clôturé : ajouter une correction')}>
            🔒✏️
          </button>
        ) : (
          <span className="expense-edit-btn" title={t('Mois clôturé')} aria-label={t('Mois clôturé')}>🔒</span>
        )
      ) : (
        <>
        <button
          className="expense-edit-btn"
          onClick={() => onEdit(expense)}
          aria-label={t('Modifier {label}', { label: expense.label })}
        >
          ✏️
        </button>

        <button
          className="expense-delete-btn"
          onClick={handleDelete}
          aria-label={t('Supprimer {label}', { label: expense.label })}
        >
          🗑️
        </button>
        </>
      )}
    </li>
    {correcting && <CorrectionForm kind="expense" row={expense} onClose={() => setCorrecting(false)} />}
    </>
  );
}

export default ExpenseItem;