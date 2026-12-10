import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useSpace } from '../hooks/useSpace';
import { t } from '../i18n';

const NAMES = {
  expenses: 'Dépenses', incomes: 'Revenus', transfers: 'Transferts', debts: 'Dettes', debt_payments: 'Paiements de dette',
  debt_installments: 'Échéances', customers: 'Clients', suppliers: 'Fournisseurs', products: 'Produits', cash_closings: 'Caisse du jour',
  recurring: 'Récurrents', budgets: 'Budgets', goals: "Objectifs d'épargne", fixed_assets: 'Amortissements', provisions: 'Provisions',
  profit_reserves: 'Réserves', fund_rules: 'Règles de fonds de côté',
};

const clean = (v) => (v === null || v === undefined || v === '' ? null : String(v));
function describe(row) {
  const r = row.row_data || {};
  const name = clean(r.label) || clean(r.name) || clean(r.person) || clean(r.date) || '—';
  const amount = clean(r.amount) || clean(r.price) || clean(r.counted);
  return amount ? `${name} — ${amount}` : name;
}

/** Corbeille : ce qui a été supprimé reste 30 jours et peut être restauré. */
function TrashPage() {
  const { spaceId, canWrite, isOwner } = useSpace();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.rpc('list_trash', { p_space: spaceId });
    if (err) { setError(err.message); setRows([]); return; }
    setRows(data ?? []);
  }, [spaceId]);
  useEffect(() => { Promise.resolve().then(load); }, [load]);

  const restore = async (row) => {
    setError(''); setMessage('');
    const { error: err } = await supabase.rpc('restore_trash', { p_id: row.id });
    if (err) {
      setError(/linked_missing/.test(err.message)
        ? t("Impossible de restaurer : un élément lié (compte, client, fournisseur…) a lui aussi été supprimé. Restaure-le d'abord.")
        : /already_exists/.test(err.message) ? t('Cet élément existe déjà.') : err.message);
      return;
    }
    setMessage(t('Élément restauré ✓'));
    load();
  };

  const purge = async (row) => {
    const ask = row ? t('Supprimer définitivement cet élément ? Cette action est irréversible.') : t('Vider toute la corbeille ? Cette action est irréversible.');
    if (!window.confirm(ask)) return;
    setError(''); setMessage('');
    const { error: err } = await supabase.rpc('purge_trash', { p_space: spaceId, p_id: row ? row.id : null });
    if (err) { setError(err.message); return; }
    load();
  };

  if (rows === null) return <div className="auth-loading">{t('Chargement...')}</div>;

  return (
    <div className="mfa-box trash-box">
      <h2>🗑️ {t('Corbeille')}</h2>
      <p>{t('Ce que tu supprimes reste ici 30 jours. Tu peux le restaurer tant qu’il est dans la corbeille.')}</p>
      {error && <p className="form-error">{error}</p>}
      {message && <p className="form-info">{message}</p>}
      {rows.length === 0 ? (
        <p>{t('La corbeille est vide.')}</p>
      ) : (
        <ul className="trash-list">
          {rows.map((r) => (
            <li key={r.id} className="trash-item">
              <div>
                <strong>{t(NAMES[r.table_name] || r.table_name)}</strong>
                <div>{describe(r)}</div>
                <small>{new Date(r.deleted_at).toLocaleDateString()}</small>
              </div>
              <div className="mfa-actions">
                {canWrite && <button type="button" onClick={() => restore(r)}>{t('Restaurer')}</button>}
                {isOwner && <button type="button" onClick={() => purge(r)}>{t('Supprimer')}</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {isOwner && rows.length > 0 && <button type="button" onClick={() => purge(null)}>{t('Vider la corbeille')}</button>}
    </div>
  );
}

export default TrashPage;
