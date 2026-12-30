import { useState, useEffect, useRef } from 'react';
import { useIncomes } from '../hooks/useIncomes';
import { useAccounts } from '../hooks/useAccounts';
import { useCategories } from '../hooks/useCategories';
import { useView } from '../hooks/useView';
import { INCOME_CATEGORIES } from '../data/incomeCategories';
import { getTodayISO } from '../utils/formatters';
import { t } from '../i18n';
import { emptyAmount, amountFromRow, amountPayload } from '../utils/amounts';
import AmountField from './AmountField';
import CreditFields from './CreditFields';
import { useCredit, emptyCredit } from '../hooks/useCredit';
import { useCurrency } from '../hooks/useCurrency';
import { useSpace } from '../hooks/useSpace';
import { useExtras } from '../hooks/useExtras';

const emptyForm = {
  label: '',
  ...emptyAmount,
  category: INCOME_CATEGORIES[0].id,
  date: getTodayISO(),
  account_id: '',
  product_id: '',
  quantity: '',
};

function IncomeForm({ editingIncome, onFinishEdit }) {
  const { addIncome, updateIncome } = useIncomes();
  const formRef = useRef(null);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const { accounts, getAccountCurrency } = useAccounts();
  const { business } = useSpace();
  const { products: productsTable } = useExtras();
  const productRows = productsTable.rows ?? [];
  const credit = useCredit();
  const { currencyCode } = useCurrency();
  const [creditForm, setCreditForm] = useState(emptyCredit);
  const { incomeCategories } = useCategories();
  const { accountId } = useView();
  const defaultAccountId = accountId !== 'all' ? accountId : accounts[0]?.id || '';
  const accountValue = form.account_id || defaultAccountId;
  const currency = getAccountCurrency(accountValue);

  const isEditing = Boolean(editingIncome);
  const isCreditRow = Boolean(editingIncome?.on_credit);
  const useCreditNow = business && !isEditing && creditForm.credit;

  useEffect(() => {
    if (editingIncome) {
      // Le formulaire est en haut de page : on y remonte pour que la modification soit visible.
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setForm({
        label: editingIncome.label,
        ...amountFromRow(editingIncome),
        category: editingIncome.category,
        date: editingIncome.date,
        account_id: editingIncome.account_id || '',
        product_id: editingIncome.product_id || '',
        quantity: editingIncome.quantity ? String(editingIncome.quantity) : '',
      });
    } else {
      setForm(emptyForm);
    }
    setCreditForm(emptyCredit);
    setError('');
  }, [editingIncome]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!form.label.trim()) {
      setError(t('Le libellé est obligatoire.'));
      return;
    }
    const { fields, error: amountError } = amountPayload(form, editingIncome);
    if (amountError) {
      setError(
        amountError === 'order'
          ? t('Le montant maximum doit être supérieur ou égal au minimum.')
          : t('Le montant doit être un nombre positif.')
      );
      return;
    }

    const withProduct = business && form.category === 'ventes' && form.product_id;
    if (withProduct && !(Number(form.quantity) > 0)) {
      setError(t('Indique la quantité vendue.'));
      return;
    }
    const payload = {
      label: form.label.trim(),
      ...(withProduct ? { product_id: form.product_id, quantity: Number(form.quantity) } : isEditing && editingIncome?.product_id ? { product_id: null, quantity: null } : {}),
      ...fields,
      category: form.category,
      date: form.date,
      ...(accountValue && !isCreditRow && !useCreditNow ? { account_id: accountValue } : {}),
    };

    if (isEditing) {
      if (isCreditRow && editingIncome.debt_id) {
        const adj = await credit.adjustDebt(editingIncome.debt_id, Number(fields.amount) - Number(editingIncome.amount));
        if (adj.error) {
          setError(adj.error === 'paid' ? t('Une partie est déjà encaissée : le montant ne peut pas passer sous ce qui est payé (voir « Dettes »).') : t('Impossible de mettre la dette à jour.'));
          return;
        }
      }
      updateIncome(editingIncome.id, payload);
      onFinishEdit();
    } else if (useCreditNow) {
      if (form.isRange) {
        setError(t('Une vente à crédit a un montant précis (pas de fourchette).'));
        return;
      }
      const person = await credit.ensurePerson('sale', creditForm.personId, creditForm.newName);
      if (person.error) {
        setError(person.error);
        return;
      }
      const cur = creditForm.currency || accounts[0]?.currency || currencyCode;
      const opened = await credit.openDebt({ side: 'sale', person, amount: fields.amount, currency: cur, dueDate: creditForm.due });
      if (opened.error) {
        setError(t("Impossible d'enregistrer la vente à crédit."));
        return;
      }
      const res = await addIncome({ ...payload, on_credit: true, credit_currency: cur, debt_id: opened.debt.id, customer_id: person.id });
      if (res?.error) {
        await credit.adjustDebt(opened.debt.id, -Number(fields.amount));
        setError(t("Impossible d'enregistrer le revenu."));
        return;
      }
    } else {
      addIncome(payload);
    }

    setForm(emptyForm);
    setCreditForm(emptyCredit);
    setError('');
  };

  const handleCancel = () => {
    onFinishEdit();
  };

  return (
    <form className="income-form" onSubmit={handleSubmit} ref={formRef}>
      <h2>{isEditing ? t('Modifier le revenu') : t('Ajouter un revenu')}</h2>

      {error && <p className="form-error">{error}</p>}

      <div className="form-group">
        <label htmlFor="income-label">{t('Libellé')}</label>
        <input
          type="text"
          id="income-label"
          name="label"
          value={form.label}
          onChange={handleChange}
          placeholder={t('Ex: Salaire, Freelance...')}
        />
      </div>

      <AmountField id="income-amount" form={form} setForm={setForm} onChange={handleChange} symbol={currency.symbol} />

      <div className="form-group">
        <label htmlFor="income-category">{t('Catégorie')}</label>
        <select
          id="income-category"
          name="category"
          value={form.category}
          onChange={handleChange}
        >
          {incomeCategories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.label}
            </option>
          ))}
        </select>
      </div>

      {business && form.category === 'ventes' && productRows.length > 0 && (
        <div className="form-group">
          <label htmlFor="income-product">{t('Produit vendu (facultatif)')}</label>
          <select
            id="income-product"
            name="product_id"
            value={form.product_id}
            onChange={(e) => {
              const pr = productRows.find((x) => x.id === e.target.value);
              setForm((prev) => ({ ...prev, product_id: e.target.value, quantity: pr && !prev.quantity ? '1' : prev.quantity, label: pr && !prev.label.trim() ? pr.name : prev.label, amount: pr && !prev.amount && !prev.isRange ? String(Math.round(Number(pr.price) * Number(prev.quantity || 1) * 100) / 100) : prev.amount }));
            }}
          >
            <option value="">{t('— Aucun (pas de mouvement de stock) —')}</option>
            {productRows.map((pr) => <option key={pr.id} value={pr.id}>{pr.name}</option>)}
          </select>
          {form.product_id && (
            <input
              type="text"
              inputMode="decimal"
              id="income-quantity"
              name="quantity"
              aria-label={t('Quantité vendue')}
              placeholder={t('Quantité vendue')}
              value={form.quantity}
              onChange={handleChange}
            />
          )}
          {form.product_id && <p className="hint">{t('Le stock du produit baisse de cette quantité (voir « Stock »).')}</p>}
        </div>
      )}

      {business && !isEditing && <CreditFields side="sale" idPrefix="inc-credit" value={creditForm} onChange={setCreditForm} />}
      {business && isCreditRow && <p className="hint">🕒 {t("Vente à crédit : elle est encaissée dans « Dettes ». Son montant met à jour la dette.")}</p>}

      {accounts.length > 0 && !isCreditRow && !useCreditNow && (
        <div className="form-group">
          <label htmlFor="income-account">{t('Compte')}</label>
          <select
            id="income-account"
            name="account_id"
            value={accountValue}
            onChange={handleChange}
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.currency})
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="form-group">
        <label htmlFor="income-date">{t('Date')}</label>
        <input
          type="date"
          id="income-date"
          name="date"
          value={form.date}
          onChange={handleChange}
        />
      </div>

      <div className="form-actions">
        <button type="submit">{isEditing ? t('Enregistrer') : t('Ajouter')}</button>
        {isEditing && (
          <button type="button" className="cancel-btn" onClick={handleCancel}>
            {t('Annuler')}
          </button>
        )}
      </div>
    </form>
  );
}

export default IncomeForm;