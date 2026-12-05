import { useState, useEffect, useRef } from 'react';
import { useExpenses } from '../hooks/useExpenses';
import { useAccounts } from '../hooks/useAccounts';
import { useCategories } from '../hooks/useCategories';
import { useView } from '../hooks/useView';
import { useSpace } from '../hooks/useSpace';
import { useExtras } from '../hooks/useExtras';
import { uploadReceipt, removeReceipt } from '../utils/receipts';
import { CATEGORIES } from '../data/categories';
import { getTodayISO } from '../utils/formatters';
import { emptyAmount, amountFromRow, amountPayload } from '../utils/amounts';
import AmountField from './AmountField';
import CreditFields from './CreditFields';
import { useCredit, emptyCredit } from '../hooks/useCredit';
import { useCurrency } from '../hooks/useCurrency';
import { t } from '../i18n';

function tomorrowISO() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return getTodayISO(d);
}

const emptyForm = {
  label: '',
  ...emptyAmount,
  status: 'done',
  date_mode: 'exact',
  category: CATEGORIES[0].id,
  date: getTodayISO(),
  account_id: '',
  supplier_id: '',
  new_supplier: '',
};

const NEW_SUPPLIER = '__new';

function ExpenseForm({ editingExpense, onFinishEdit }) {
  const { addExpense, updateExpense } = useExpenses();
  const formRef = useRef(null);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const { business, spaceId } = useSpace();
  const { suppliers } = useExtras();
  const credit = useCredit();
  const { currencyCode } = useCurrency();
  const [creditForm, setCreditForm] = useState(emptyCredit);
  const [file, setFile] = useState(null);
  const [dropReceipt, setDropReceipt] = useState(false);
  const [fileKey, setFileKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const { accounts, getAccountCurrency } = useAccounts();
  const { expenseCategories } = useCategories();
  const { accountId } = useView();
  const defaultAccountId = accountId !== 'all' ? accountId : accounts[0]?.id || '';
  const accountValue = form.account_id || defaultAccountId;
  const currency = getAccountCurrency(accountValue);

  const isEditing = Boolean(editingExpense);
  const isCreditRow = Boolean(editingExpense?.on_credit);
  const useCreditNow = business && !isEditing && creditForm.credit && form.status === 'done';

  useEffect(() => {
    if (editingExpense) {
      // Le formulaire est en haut de page : on y remonte pour que la modification soit visible.
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setForm({
        label: editingExpense.label,
        ...amountFromRow(editingExpense),
        status: editingExpense.status || 'done',
        date_mode: editingExpense.date_mode || 'exact',
        category: editingExpense.category,
        date: editingExpense.date,
        account_id: editingExpense.account_id || '',
        supplier_id: editingExpense.supplier_id || '',
        new_supplier: '',
      });
    } else {
      setForm(emptyForm);
    }
    setFile(null);
    setDropReceipt(false);
    setFileKey((k) => k + 1);
    setCreditForm(emptyCredit);
    setError('');
  }, [editingExpense]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const setStatus = (status) =>
    setForm((prev) => ({
      ...prev,
      status,
      date_mode: status === 'planned' ? prev.date_mode : 'exact',
      // Une dépense prévue part par défaut pour demain ; repasser à « faite » remet aujourd'hui.
      date: status === 'planned' && prev.date <= getTodayISO() ? tomorrowISO() : status === 'done' ? getTodayISO() : prev.date,
    }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;

    if (!form.label.trim()) {
      setError(t('Le libellé est obligatoire.'));
      return;
    }
    const { fields, error: amountError } = amountPayload(form, editingExpense);
    if (amountError) {
      setError(
        amountError === 'order'
          ? t('Le montant maximum doit être supérieur ou égal au minimum.')
          : t('Le montant doit être un nombre positif.')
      );
      return;
    }

    const payload = {
      label: form.label.trim(),
      ...fields,
      category: form.category,
      date: form.date,
      ...(accountValue && !isCreditRow && !useCreditNow ? { account_id: accountValue } : {}),
      // « status » n'est envoyé que s'il sert (prévue, ou modification d'une ligne qui en a un) : base ancienne compatible.
      ...(form.status === 'planned' || (isEditing && 'status' in editingExpense) ? { status: form.status } : {}),
      ...(form.status === 'planned' && form.date_mode === 'deadline' || (isEditing && 'date_mode' in editingExpense)
        ? { date_mode: form.status === 'planned' ? form.date_mode : 'exact' }
        : {}),
    };

    let warning = '';
    if (business && !useCreditNow) {
      // Fournisseur : existant, ou créé à la volée (même nom = même fournisseur)
      let supplierId = form.supplier_id;
      if (supplierId === NEW_SUPPLIER) {
        const name = form.new_supplier.trim();
        if (!name) {
          setError(t('Saisissez le nom du nouveau fournisseur.'));
          return;
        }
        const existing = suppliers.rows.find((x) => x.name.trim().toLowerCase() === name.toLowerCase());
        if (existing) supplierId = existing.id;
        else {
          const res = await suppliers.add({ name });
          if (res.error) {
            setError(t("Impossible d'enregistrer le fournisseur."));
            return;
          }
          supplierId = res.data.id;
        }
      }
      payload.supplier_id = supplierId || null;
    }

    // Achat à crédit : pas de compte ; une dette « À payer » est créée avec la dépense
    let creditDebtId = null;
    if (useCreditNow) {
      if (form.isRange) {
        setError(t("Un achat à crédit a un montant précis (pas de fourchette)."));
        return;
      }
      const person = await credit.ensurePerson('purchase', creditForm.personId, creditForm.newName);
      if (person.error) {
        setError(person.error);
        return;
      }
      const cur = creditForm.currency || accounts[0]?.currency || currencyCode;
      const opened = await credit.openDebt({ side: 'purchase', person, amount: fields.amount, currency: cur, dueDate: creditForm.due });
      if (opened.error) {
        setError(t("Impossible d'enregistrer l'achat à crédit."));
        return;
      }
      creditDebtId = opened.debt.id;
      Object.assign(payload, { on_credit: true, credit_currency: cur, debt_id: creditDebtId, supplier_id: person.id });
    }

    setSaving(true);
    // Modification d'une ligne à crédit : la dette suit le nouveau montant
    if (isEditing && isCreditRow && editingExpense.debt_id) {
      const adj = await credit.adjustDebt(editingExpense.debt_id, Number(fields.amount) - Number(editingExpense.amount));
      if (adj.error) {
        setSaving(false);
        setError(adj.error === 'paid' ? t('Une partie est déjà réglée : le montant ne peut pas passer sous ce qui est payé (voir « Dettes »).') : t('Impossible de mettre la dette à jour.'));
        return;
      }
    }
    const previousReceipt = isEditing ? editingExpense.receipt_path : null;
    let expenseId = editingExpense?.id;
    if (isEditing) {
      if (business && dropReceipt && !file) payload.receipt_path = null;
      if (business && file) {
        const up = await uploadReceipt(spaceId, expenseId, file);
        if (up.error) warning = up.error;
        else payload.receipt_path = up.path;
      }
      await updateExpense(expenseId, payload);
      if (business && (dropReceipt || (file && payload.receipt_path)) && previousReceipt) removeReceipt(previousReceipt);
      onFinishEdit();
    } else {
      const res = await addExpense(payload);
      if (res?.error && creditDebtId) {
        await credit.adjustDebt(creditDebtId, -Number(fields.amount)); // annule la dette créée pour rien
        setSaving(false);
        setError(t("Impossible d'enregistrer la dépense."));
        return;
      }
      expenseId = res?.data?.id;
      if (business && file && expenseId) {
        const up = await uploadReceipt(spaceId, expenseId, file);
        if (up.error) warning = up.error;
        else await updateExpense(expenseId, { receipt_path: up.path });
      }
    }
    setSaving(false);

    setForm(emptyForm);
    setCreditForm(emptyCredit);
    setFile(null);
    setDropReceipt(false);
    setFileKey((k) => k + 1);
    setError(
      warning === 'size' ? t("Dépense enregistrée, mais le justificatif dépasse 5 Mo.")
        : warning === 'type' ? t('Dépense enregistrée, mais le justificatif doit être une photo (JPG, PNG, WebP) ou un PDF.')
        : warning ? t("Dépense enregistrée, mais le justificatif n'a pas pu être envoyé. Modifiez la dépense pour réessayer.")
        : ''
    );
  };

  const handleCancel = () => {
    onFinishEdit();
  };

  return (
    <form className="expense-form" onSubmit={handleSubmit} ref={formRef}>
      <h2>{isEditing ? t('Modifier la dépense') : form.status === 'planned' ? t('Ajouter une dépense prévue') : t('Ajouter une dépense')}</h2>

      {error && <p className="form-error">{error}</p>}

      <div className="form-group">
        <label htmlFor="label">{t('Libellé')}</label>
        <input
          type="text"
          id="label"
          name="label"
          value={form.label}
          onChange={handleChange}
          placeholder={t('Ex: Courses, Essence...')}
        />
      </div>

      <AmountField id="amount" form={form} setForm={setForm} onChange={handleChange} symbol={currency.symbol} />

      <div className="form-group">
        <label htmlFor="category">{t('Catégorie')}</label>
        <select
          id="category"
          name="category"
          value={form.category}
          onChange={handleChange}
        >
          {expenseCategories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.label}
            </option>
          ))}
        </select>
      </div>

      <div className="form-group">
        <span className="field-label">{t('Cette dépense est…')}</span>
        <div className="segmented">
          <button type="button" className={form.status === 'done' ? 'on' : ''} onClick={() => setStatus('done')}>
            ✅ {t('Déjà faite')}
          </button>
          <button type="button" className={form.status === 'planned' ? 'on' : ''} onClick={() => setStatus('planned')}>
            🗓️ {t('Prévue (à venir)')}
          </button>
        </div>
        {form.status === 'planned' && (
          <div className="segmented segmented-small">
            <button type="button" className={form.date_mode === 'exact' ? 'on' : ''} onClick={() => setForm((p) => ({ ...p, date_mode: 'exact' }))}>
              📅 {t('Date précise')}
            </button>
            <button type="button" className={form.date_mode === 'deadline' ? 'on' : ''} onClick={() => setForm((p) => ({ ...p, date_mode: 'deadline' }))}>
              ⏳ {t('Au plus tard')}
            </button>
          </div>
        )}
        {form.status === 'planned' && (
          <p className="hint">
            {t("Une dépense prévue n'est comptée ni dans vos soldes ni dans vos budgets tant que vous ne l'avez pas marquée comme payée. Elle apparaît dans « À venir » et dans votre solde prévisionnel.")}
          </p>
        )}
      </div>

      {business && !isEditing && form.status === 'done' && <CreditFields side="purchase" idPrefix="exp-credit" value={creditForm} onChange={setCreditForm} />}
      {business && isCreditRow && <p className="hint">🕒 {t("Dépense à crédit : elle est réglée dans « Dettes ». Son montant met à jour la dette.")}</p>}

      {accounts.length > 0 && !isCreditRow && !useCreditNow && (
        <div className="form-group">
          <label htmlFor="expense-account">{t('Compte')}</label>
          <select
            id="expense-account"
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
        <label htmlFor="date">{form.status === 'planned' ? (form.date_mode === 'deadline' ? t('À payer au plus tard le') : t('Date prévue')) : t('Date')}</label>
        <input
          type="date"
          id="date"
          name="date"
          value={form.date}
          onChange={handleChange}
        />
      </div>

      {business && (
        <>
          {!useCreditNow && <div className="form-group">
            <label htmlFor="expense-supplier">{t('Fournisseur (facultatif)')}</label>
            <select id="expense-supplier" name="supplier_id" value={form.supplier_id} onChange={handleChange}>
              <option value="">{t('— Aucun —')}</option>
              {suppliers.rows.map((x) => (
                <option key={x.id} value={x.id}>{x.name}</option>
              ))}
              <option value={NEW_SUPPLIER}>{t('➕ Nouveau fournisseur…')}</option>
            </select>
            {form.supplier_id === NEW_SUPPLIER && (
              <input type="text" name="new_supplier" value={form.new_supplier} onChange={handleChange}
                maxLength={80} placeholder={t('Nom du fournisseur')} aria-label={t('Nom du fournisseur')} />
            )}
          </div>}

          <div className="form-group">
            <label htmlFor="expense-receipt">{t('Justificatif (photo ou PDF, facultatif)')}</label>
            {isEditing && editingExpense.receipt_path && !dropReceipt && !file && (
              <p className="hint">
                📎 {t('Un justificatif est déjà enregistré.')}{' '}
                <button type="button" className="link-btn" onClick={() => setDropReceipt(true)}>{t('Le retirer')}</button>
              </p>
            )}
            {dropReceipt && !file && <p className="hint">{t('Le justificatif sera retiré à l’enregistrement.')}</p>}
            <input key={fileKey} id="expense-receipt" type="file" accept="image/*,application/pdf"
              onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </div>
        </>
      )}

      <div className="form-actions">
        <button type="submit" disabled={saving}>{isEditing ? t('Enregistrer') : t('Ajouter')}</button>
        {isEditing && (
          <button type="button" className="cancel-btn" onClick={handleCancel}>
            {t('Annuler')}
          </button>
        )}
      </div>
    </form>
  );
}

export default ExpenseForm;