import { useIncomes } from '../hooks/useIncomes';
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
    </li>
  );
}

export default IncomeItem;