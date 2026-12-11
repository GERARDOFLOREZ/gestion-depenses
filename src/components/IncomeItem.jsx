import { useState } from 'react';
import { useIncomes } from '../hooks/useIncomes';
import { useClosings } from '../hooks/useClosings';
import CorrectionForm from './CorrectionForm';
import { useAccounts } from '../hooks/useAccounts';
import { useCategories } from '../hooks/useCategories';
import { formatAmountOrRange, formatAmount, formatDate } from '../utils/formatters';
import { useCredit } from '../hooks/useCredit';
import { t } from '../i18n';

function IncomeItem({ income, onEdit }) {
  const { deleteIncome } = useIncomes();
  const { getRowCurrency, getAccount } = useAccounts();
  const { getIncomeCategory } = useCategories();
  const credit = useCredit();
  const { isClosed } = useClosings();
  const locked = isClosed(income.date);
  const [correcting, setCorrecting] = useState(false);
  const st = credit.statusOf(income);
  const currency = getRowCurrency(income);
  const category = getIncomeCategory(income.category);
  const account = getAccount(income.account_id);

  const handleDelete = async () => {
    if (!window.confirm(t('Supprimer le revenu "{label}" ?', { label: income.label }))) return;
    if (income.on_credit && income.debt_id) {
      const adj = await credit.adjustDebt(income.debt_id, -Number(income.amount));
      if (adj.error) return window.alert(adj.error === 'paid' ? t("Cette vente à crédit est déjà en partie encaissée. Annulez d'abord les encaissements dans « Dettes ».") : t('Impossible de mettre la dette à jour.'));
    }
    deleteIncome(income.id);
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
        <p className="expense-label">{income.label}</p>
        <p className="expense-date">
          {formatDate(income.date)}
          {account ? ` · ${account.name}` : ''}
          {st ? (st.settled ? ` · ✅ ${t('Encaissée')}` : st.left !== null ? ` · 🕒 ${t('Reste à encaisser')} ${formatAmount(st.left, currency)}` : ` · 🕒 ${t('À crédit')}`) : ''}
        </p>
      </div>

      <span className="expense-amount income-amount">
        + {formatAmountOrRange(income, currency)}
      </span>

      {locked ? (
        income.account_id && !income.on_credit ? (
          <button type="button" className="expense-edit-btn" onClick={() => setCorrecting(!correcting)} aria-label={t('Corriger {label}', { label: income.label })} title={t('Mois clôturé : ajouter une correction')}>
            🔒✏️
          </button>
        ) : (
          <span className="expense-edit-btn" title={t('Mois clôturé')} aria-label={t('Mois clôturé')}>🔒</span>
        )
      ) : (
        <>
      <button
        className="expense-edit-btn"
        onClick={() => onEdit(income)}
        aria-label={t('Modifier {label}', { label: income.label })}
      >
        ✏️
      </button>

      <button
        className="expense-delete-btn"
        onClick={handleDelete}
        aria-label={t('Supprimer {label}', { label: income.label })}
      >
        🗑️
      </button>
        </>
      )}
    </li>
    {correcting && <CorrectionForm kind="income" row={income} onClose={() => setCorrecting(false)} />}
    </>
  );
}

export default IncomeItem;