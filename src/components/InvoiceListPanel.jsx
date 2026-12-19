import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useSpace } from '../hooks/useSpace';
import InvoiceEditor from './InvoiceEditor';
import InvoiceActions from './InvoiceActions';
import { buildInvoicePdf } from '../utils/invoicePdf';
import { formatAmount, formatDate } from '../utils/formatters';
import { t } from '../i18n';

const STATUS = { draft: '📝 Brouillon', issued: '📤 Émise', paid: '✅ Payée', cancelled: '🚫 Annulée' };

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

  const downloadPdf = async (inv) => {
    setError('');
    try {
      const bytes = await buildInvoicePdf({ invoice: inv, settings, company: currentSpace?.name ?? '' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      a.download = `Facture ${inv.number ?? 'brouillon'} - ${inv.customer_name}.pdf`.replace(/[\\/:*?"<>|]+/g, ' ');
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e) { setError(e.message || String(e)); }
  };

  if (editing) {
    return <InvoiceEditor invoice={editing === 'new' ? null : editing} settings={settings} onClose={(saved) => { setEditing(null); if (saved) setTick((x) => x + 1); }} />;
  }
  return (
    <div>
      {!settings && <p className="hint">{t("Astuce : renseigne d'abord l'onglet Réglages (nom de l'entreprise, TVA facultative).")}</p>}
      <button type="button" className="prod-action" onClick={() => setEditing('new')}>➕ {t('Nouvelle facture')}</button>
      {error && <p className="form-error">{error}</p>}
      {rows.length === 0 && <p className="hint">{t("Aucune facture pour l'instant.")}</p>}
      {rows.map((inv) => (
        <div key={inv.id} className="supplier-card expense-form" data-inv={inv.id}>
          <strong>{inv.number ?? t('Brouillon sans numéro')}</strong> — {inv.customer_name}
          <div className="hint">{t(STATUS[inv.status] ?? inv.status)} · {inv.issue_date ? formatDate(inv.issue_date) : ''} · {formatAmount(Number(inv.total_ttc), inv.currency)}</div>
          {inv.status === 'cancelled' && inv.cancel_reason && <div className="hint">{t('Motif')} : {inv.cancel_reason}</div>}
          <button type="button" className="prod-action" onClick={() => downloadPdf(inv)}>📄 {t('Télécharger le PDF')}</button>
          {(inv.status === 'draft' || inv.status === 'issued') && <InvoiceActions invoice={inv} onDone={() => setTick((x) => x + 1)} />}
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
