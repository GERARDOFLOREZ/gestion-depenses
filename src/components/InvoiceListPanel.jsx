import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useSpace } from '../hooks/useSpace';
import InvoiceEditor from './InvoiceEditor';
import InvoiceActions from './InvoiceActions';
import InvoiceSendPanel from './InvoiceSendPanel';
import { buildInvoicePdf } from '../utils/invoicePdf';
import { formatAmount, formatDate } from '../utils/formatters';
import { t } from '../i18n';

const STATUS = { draft: '📝 Brouillon', issued: '📤 Émise', paid: '✅ Payée', cancelled: '🚫 Annulée', partial: '🟡 Partiellement payée', refunded: '💸 Remboursé' };

/** Liste des factures de l'activité + création/modification des brouillons. */
function InvoiceListPanel() {
  const { spaceId, currentSpace } = useSpace();
  const [rows, setRows] = useState([]);
  const [settings, setSettings] = useState(null);
  const [editing, setEditing] = useState(null); // null | 'new' | invoice
  const [tick, setTick] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    let off = false;
    (async () => {
      const [inv, st] = await Promise.all([
        supabase.from('invoices').select('*').eq('space_id', spaceId).order('created_at', { ascending: false }),
        supabase.from('invoice_settings').select('*').eq('space_id', spaceId).maybeSingle(),
      ]);
      if (off) return;
      setRows(inv.data ?? []);
      setSettings(st.data ?? null);
    })();
    return () => { off = true; };
  }, [spaceId, tick]);

  const removeDraft = async (inv) => {
    setError('');
    if (!window.confirm(t('Supprimer ce brouillon ?'))) return;
    const { error: err } = await supabase.from('invoices').delete().eq('id', inv.id);
    if (err) return setError(t('Impossible de supprimer ce brouillon.'));
    setTick((x) => x + 1);
  };

  const pdfBytes = (inv) => buildInvoicePdf({ invoice: inv, settings, company: currentSpace?.name ?? '', originalNumber: rows.find((r) => r.id === inv.original_invoice_id)?.number, due: inv.kind !== 'credit_note' ? dueOf(inv) : undefined });
  const downloadPdf = async (inv) => {
    setError('');
    try {
      const bytes = await pdfBytes(inv);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      a.download = `${inv.kind === 'credit_note' ? 'Avoir' : 'Facture'} ${inv.number ?? 'brouillon'} - ${inv.customer_name}.pdf`.replace(/[\\/:*?"<>|]+/g, ' ');
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e) { setError(e.message || String(e)); }
  };

  const byId = (id) => rows.find((r) => r.id === id);
  const dueOf = (inv) => {
    const credits = rows.filter((r) => r.original_invoice_id === inv.id && (r.status === 'issued' || r.status === 'refunded')).reduce((s, r) => s + Number(r.total_ttc), 0);
    return Math.round((Number(inv.total_ttc) - credits - Number(inv.paid_amount ?? 0)) * 100) / 100;
  };
  if (editing) {
    const isNewCredit = editing !== 'new' && editing.credit;
    const editInv = editing === 'new' || isNewCredit ? null : editing;
    const origInv = isNewCredit ? editing.original : (editInv?.original_invoice_id ? byId(editInv.original_invoice_id) : undefined);
    return <InvoiceEditor invoice={editInv} original={origInv} settings={settings} onClose={(saved) => { setEditing(null); if (saved) setTick((x) => x + 1); }} />;
  }
  return (
    <div>
      {!settings && <p className="hint">{t("Astuce : renseigne d'abord l'onglet Réglages (nom de l'entreprise, TVA facultative).")}</p>}
      <button type="button" className="prod-action" onClick={() => setEditing('new')}>➕ {t('Nouvelle facture')}</button>
      {error && <p className="form-error">{error}</p>}
      {rows.length === 0 && <p className="hint">{t("Aucune facture pour l'instant.")}</p>}
      {rows.map((inv) => (
        <div key={inv.id} className="supplier-card expense-form" data-inv={inv.id}>
          {inv.kind === 'credit_note' && <span className="hint">🧾 {t('Avoir')} · </span>}<strong>{inv.number ?? t('Brouillon sans numéro')}</strong> — {inv.customer_name}
          {inv.kind === 'credit_note' && byId(inv.original_invoice_id) && <div className="hint">{t('Sur la facture')} {byId(inv.original_invoice_id).number}</div>}
          <div className="hint">{t(STATUS[inv.status] ?? inv.status)} · {inv.issue_date ? formatDate(inv.issue_date) : ''} · {formatAmount(Number(inv.total_ttc), { code: inv.currency })}</div>
          {inv.status === 'cancelled' && inv.cancel_reason && <div className="hint">{t('Motif')} : {inv.cancel_reason}</div>}
          <button type="button" className="prod-action" onClick={() => downloadPdf(inv)}>📄 {t('Télécharger le PDF')}</button>
          {inv.number && inv.status !== 'draft' && inv.status !== 'cancelled' && <InvoiceSendPanel invoice={inv} due={inv.kind !== 'credit_note' ? dueOf(inv) : 0} company={settings?.legal_name || currentSpace?.name || ''} buildPdf={() => pdfBytes(inv)} />}
          {inv.kind !== 'credit_note' && (inv.status === 'issued' || inv.status === 'partial') && Number(inv.paid_amount ?? 0) > 0 && <div className="hint">{t('Déjà versé')} : {formatAmount(Number(inv.paid_amount), { code: inv.currency })} · {t('Reste à payer')} : {formatAmount(dueOf(inv), { code: inv.currency })}</div>}
          {(inv.status === 'draft' || inv.status === 'issued' || inv.status === 'partial') && <InvoiceActions invoice={inv} due={inv.kind !== 'credit_note' ? dueOf(inv) : undefined} originalStatus={byId(inv.original_invoice_id)?.status} onDone={() => setTick((x) => x + 1)} />}
          {inv.kind !== 'credit_note' && (inv.status === 'issued' || inv.status === 'paid') && (
            <button type="button" className="prod-action" onClick={() => setEditing({ credit: true, original: inv })}>🧾 {t('Créer un avoir')}</button>
          )}
          {inv.status === 'draft' && (
            <div className="prod-actions-row">
              <button type="button" className="prod-action" onClick={() => setEditing(inv)}>✏️ {t('Modifier')}</button>
              <button type="button" className="prod-action" onClick={() => removeDraft(inv)}>🗑 {t('Supprimer')}</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export default InvoiceListPanel;
