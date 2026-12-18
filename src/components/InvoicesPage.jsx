import { useState } from 'react';
import InvoiceSettingsPanel from './InvoiceSettingsPanel';
import { t } from '../i18n';

/** Factures simples (mode entreprise, propriétaire). TVA facultative, numérotation automatique. */
function InvoicesPage() {
  const [view, setView] = useState('settings');
  return (
    <div className="expense-form">
      <h2>📄 {t('Factures')}</h2>
      <div className="segmented" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', marginBottom: 0 }}>
        {[['settings', '⚙️ ' + t('Réglages')]].map(([id, label]) => (
          <button key={id} type="button" className={view === id ? 'active' : ''} onClick={() => setView(id)}>{label}</button>
        ))}
      </div>
      {view === 'settings' && <InvoiceSettingsPanel />}
    </div>
  );
}

export default InvoicesPage;
