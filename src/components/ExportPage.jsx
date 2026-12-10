import { useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useSpace } from '../hooks/useSpace';
import { fetchAll } from '../utils/fetchAll';
import { t } from '../i18n';

const TABLES = [
  'accounts', 'expenses', 'incomes', 'transfers', 'budgets', 'goals', 'recurring', 'custom_categories', 'debts', 'debt_payments',
  'debt_installments', 'customers', 'suppliers', 'products', 'cash_closings', 'fixed_assets', 'provisions', 'profit_reserves', 'fund_rules',
];

/** Export des données de l'espace ouvert : un fichier de sauvegarde (JSON) avec toutes les tables. */
function ExportPage() {
  const { spaceId, currentSpace } = useSpace();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const run = async () => {
    setBusy(true); setError(''); setDone('');
    try {
      const tables = {};
      for (const name of TABLES) {
        tables[name] = await fetchAll(() => supabase.from(name).select('*').eq('space_id', spaceId).order('id'));
      }
      tables.space_transfers = await fetchAll(() => supabase.from('space_transfers').select('*')
        .or(`from_space_id.eq.${spaceId},to_space_id.eq.${spaceId}`).order('id'));
      const payload = { format: 'gestion-depenses-backup', version: 1, exported_at: new Date().toISOString(), space: { id: spaceId, name: currentSpace?.name ?? '' }, tables };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const safe = String(currentSpace?.name ?? 'espace').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'espace';
      const file = `sauvegarde-${safe}-${new Date().toISOString().slice(0, 10)}.json`;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = file;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      setDone(t('Sauvegarde téléchargée : {file}', { file }));
    } catch (e) {
      setError(e.message || String(e));
    }
    setBusy(false);
  };

  return (
    <div className="mfa-box">
      <h2>💾 {t('Export des données')}</h2>
      <p>{t("Télécharge une copie complète de cet espace (comptes, dépenses, revenus, budgets, dettes, clients…) dans un seul fichier. Garde-le en lieu sûr : c'est ta sauvegarde.")}</p>
      {error && <p className="form-error">{error}</p>}
      {done && <p className="form-info">{done}</p>}
      <button type="button" onClick={run} disabled={busy}>{busy ? t('Chargement...') : t('Télécharger la sauvegarde')}</button>
    </div>
  );
}

export default ExportPage;
