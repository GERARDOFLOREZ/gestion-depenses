import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useSpace } from '../hooks/useSpace';
import { useExtras } from '../hooks/useExtras';
import SupplierInvoiceEditor from './SupplierInvoiceEditor';
import { supplierMsg } from '../utils/supplierErrors';
import { openReceipt } from '../utils/receipts';
import { formatAmount, formatDate } from '../utils/formatters';
import { t } from '../i18n';

/** Factures reçues des fournisseurs : liste, ajout, annulation (motif obligatoire). */
function SupplierInvoicePanel({ startWithDebt = null, onDone, onDebts }) {
  const { spaceId } = useSpace();
  const { suppliers, debts } = useExtras();
  const [rows, setRows] = useState([]);
  const [editing, setEditing] = useState(startWithDebt ? 'new' : null);
  const [cancelling, setCancelling] = useState(null);
  const [reason, setReason] = useState('');
  const [tick, setTick] = useState(0);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    let off = false;
    (async () => {
      const { data } = await supabase.from('supplier_invoices').select('*').eq('space_id', spaceId).order('invoice_date', { ascending: false });
      if (!off) setRows(data ?? []);
    })();
    return () => { off = true; };
  }, [spaceId, tick]);

  const cancel = async (inv) => {
    setError('');
    const { error: err } = await supabase.rpc('cancel_supplier_invoice', { p_invoice: inv.id, p_reason: reason });
    if (err) return setError(supplierMsg(err));
    setCancelling(null); setReason(''); setTick((x) => x + 1); onDone?.();
  };

  if (editing) {
    return (
      <SupplierInvoiceEditor linkDebt={startWithDebt} onClose={(saved, message) => { setEditing(null); if (saved) { setTick((x) => x + 1); setInfo(message || ''); onDone?.(); } }} />
    );
  }

  return (
    <div>
      <button type="button" className="prod-action" id="sinv-new" onClick={() => { setInfo(''); setEditing('new'); }}>➕ {t('Nouvelle facture reçue')}</button>
      {info && <p className="hint">{info}</p>}
      {error && <p className="form-error">{error}</p>}
      {rows.length === 0 && <p className="hint">{t('Aucune facture reçue pour le moment.')}</p>}
      <ul className="expense-list">
        {rows.map((inv) => {
          const sup = suppliers.rows.find((s) => s.id === inv.supplier_id);
          const debt = inv.debt_id ? debts.rows.find((d) => d.id === inv.debt_id) : null;
          const left = debt ? Math.max(0, Number(debt.amount) - Number(debt.paid_amount)) : null;
          return (
            <li key={inv.id} className="expense-item" data-sinv={inv.id} style={inv.status === 'cancelled' ? { opacity: 0.55 } : undefined}>
              <div className="expense-info">
                <p className="expense-label">{inv.number} — {sup?.name ?? ''}{inv.status === 'cancelled' ? ` · 🚫 ${t('Annulée')}` : ''}</p>
                <p className="expense-date">
                  {formatDate(inv.invoice_date)}{inv.due_date ? ` · ${t('Échéance')} ${formatDate(inv.due_date)}` : ''}
                  {inv.status === 'recorded' && (debt
                    ? ` · ${left === 0 ? '✅ ' + t('Réglée') : '🕓 ' + t('Reste à payer') + ' ' + formatAmount(left, { code: inv.currency })}`
                    : ` · ✅ ${t('Payée')}`)}
                  {Number(inv.total_vat) > 0 ? ` · ${t('dont TVA')} ${formatAmount(inv.total_vat, { code: inv.currency })}` : ''}
                </p>
                {inv.status === 'cancelled' && inv.cancel_reason && <p className="hint">{t('Motif')} : {inv.cancel_reason}</p>}
                <div className="prod-actions-row">
                  {inv.receipt_path && <button type="button" className="prod-action" onClick={() => openReceipt(inv.receipt_path)}>📎 {t('Voir la facture')}</button>}
                  {inv.status === 'recorded' && debt && onDebts && <button type="button" className="prod-action" data-see-debt={inv.id} onClick={onDebts}>🤝 {t('Voir / régler la dette')}</button>}
                  {inv.status === 'recorded' && <button type="button" className="prod-action" data-cancel={inv.id} onClick={() => { setError(''); setCancelling(inv.id); }}>🚫 {t('Annuler')}</button>}
                </div>
                {cancelling === inv.id && (
                  <div className="form-group">
                    <label htmlFor="sinv-reason">{t("Motif de l'annulation")}</label>
                    <input id="sinv-reason" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
                    <div className="prod-actions-row">
                      <button type="button" id="sinv-cancel-ok" onClick={() => cancel(inv)}>{t("Confirmer l'annulation")}</button>
                      <button type="button" className="prod-action" onClick={() => setCancelling(null)}>{t('Retour')}</button>
                    </div>
                  </div>
                )}
              </div>
              <span className="expense-amount">{formatAmount(inv.total_ttc, { code: inv.currency })}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default SupplierInvoicePanel;
