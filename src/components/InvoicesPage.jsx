import { useState } from 'react';
import InvoiceSettingsPanel from './InvoiceSettingsPanel';
import InvoiceListPanel from './InvoiceListPanel';
import VatPanel from './VatPanel';
import SupplierInvoicePanel from './SupplierInvoicePanel';
import { t } from '../i18n';

/** Factures simples (mode entreprise, propriétaire). TVA facultative, numérotation automatique. */
function InvoicesPage({ attachDebt = null, onAttachDone, onDebts }) {
  const [view, setView] = useState(attachDebt ? 'received' : 'list');
  return (
    <div className="expense-form">
      <h2>📄 {t('Factures')}</h2>
      <div className="segmented" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', marginBottom: 0 }}>
        {[['list', '📄 ' + t('Factures')], ['received', '📥 ' + t('Factures reçues')], ['vat', '🏛️ ' + t('TVA')], ['settings', '⚙️ ' + t('Réglages')]].map(([id, label]) => (
          <button key={id} type="button" className={view === id ? 'active' : ''} onClick={() => setView(id)}>{label}</button>
        ))}
      </div>
      {view === 'list' && <InvoiceListPanel />}
      {view === 'received' && <SupplierInvoicePanel startWithDebt={attachDebt} onDone={onAttachDone} onDebts={onDebts} />}
      {view === 'vat' && <VatPanel />}
      {view === 'settings' && <InvoiceSettingsPanel />}
    </div>
  );
}

export default InvoicesPage;
