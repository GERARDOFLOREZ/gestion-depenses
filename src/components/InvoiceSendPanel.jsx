import { useState } from 'react';
import { useExtras } from '../hooks/useExtras';
import { formatAmount } from '../utils/formatters';
import { buildMessage, subjectOf, whatsappUrl, mailtoUrl, isEmail, pdfFileName, canShareFile, shareFile } from '../utils/invoiceShare';
import { t } from '../i18n';

/** Envoyer une facture / un avoir : WhatsApp, e-mail ou autre application (au choix). */
function InvoiceSendPanel({ invoice, due, company, buildPdf }) {
  const { customers } = useExtras();
  const customer = customers.rows.find((c) => c.id === invoice.customer_id);
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState(customer?.phone ?? '');
  const [email, setEmail] = useState('');
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const cur = { code: invoice.currency };
  const amount = formatAmount(Number(invoice.total_ttc), cur);
  const text = buildMessage({ inv: invoice, amount, due: due > 0 ? formatAmount(due, cur) : '', company, tr: t });
  const subject = subjectOf(invoice, company, t);

  const makeFile = async () => new File([await buildPdf()], pdfFileName(invoice), { type: 'application/pdf' });
  const download = (file) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = file.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const run = async (via) => {
    setError(''); setInfo(''); setBusy(true);
    try {
      const file = await makeFile();
      if (via === 'other') {
        if (canShareFile(file)) { const r = await shareFile(file, { title: subject, text }); if (r === 'shared') setInfo(t('Partagé.')); return; }
        download(file); setInfo(t("Ce navigateur ne sait pas partager : le PDF est téléchargé, joins-le toi-même."));
        return;
      }
      if (via === 'email' && !isEmail(email)) { setError(t("Saisis une adresse e-mail valide.")); return; }
      // Sur téléphone : feuille de partage avec le PDF directement joint ; sur PC : téléchargement puis ouverture du message.
      if (canShareFile(file)) { const r = await shareFile(file, { title: subject, text }); if (r === 'shared') setInfo(t('Partagé.')); return; }
      download(file);
      const url = via === 'whatsapp' ? whatsappUrl(phone, text) : mailtoUrl(email, subject, text);
      window.open(url, '_blank', 'noopener');
      setInfo(t("Le PDF est téléchargé : joins-le au message qui vient de s'ouvrir."));
    } catch (e) { setError(e.message || String(e)); } finally { setBusy(false); }
  };

  if (!open) return <button type="button" className="prod-action" data-send-open onClick={() => setOpen(true)}>📤 {t('Envoyer')}</button>;
  return (
    <div className="expense-form" data-send-panel>
      <label className="hint" htmlFor={`snd-ph-${invoice.id}`}>{t('Téléphone du client (WhatsApp)')}</label>
      <input id={`snd-ph-${invoice.id}`} className="form-input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+212 6…" inputMode="tel" />
      <label className="hint" htmlFor={`snd-em-${invoice.id}`}>{t('E-mail du client')}</label>
      <input id={`snd-em-${invoice.id}`} className="form-input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="client@exemple.com" inputMode="email" />
      <div className="prod-actions-row">
        <button type="button" className="prod-action" data-send="whatsapp" disabled={busy} onClick={() => run('whatsapp')}>💬 WhatsApp</button>
        <button type="button" className="prod-action" data-send="email" disabled={busy} onClick={() => run('email')}>✉️ {t('E-mail')}</button>
        <button type="button" className="prod-action" data-send="other" disabled={busy} onClick={() => run('other')}>📲 {t('Autre application')}</button>
        <button type="button" className="prod-action" onClick={() => setOpen(false)}>{t('Fermer')}</button>
      </div>
      {info && <p className="hint" data-send-info>{info}</p>}
      {error && <p className="form-error">{error}</p>}
    </div>
  );
}

export default InvoiceSendPanel;
