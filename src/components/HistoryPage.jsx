import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useAuth } from '../hooks/useAuth';
import { useSpace } from '../hooks/useSpace';
import { useLanguage } from '../hooks/useLanguage';
import { t } from '../i18n';

const PAGE = 50;
const TABLES = {
  expenses: 'Dépenses', incomes: 'Revenus', cash_closings: 'Caisse du jour', suppliers: 'Fournisseurs', products: 'Produits', space_transfers: 'Virements entre espaces',
};
const FIELDS = {
  label: 'Libellé', amount: 'Montant', date: 'Date', category: 'Catégorie', status: 'Statut', name: 'Nom', price: 'Prix',
  phone: 'Téléphone', note: 'Note', counted: 'Compté', expected: 'Attendu', receipt_path: 'Justificatif',
  supplier_id: 'Fournisseur', account_id: 'Compte', quantity: 'Quantité', product_id: 'Produit',
  amount_min: 'Montant min.', amount_max: 'Montant max.', date_mode: 'Type de date', kind: 'Type', to_amount: 'Montant reçu',
};
const ID_FIELDS = ['supplier_id', 'account_id', 'product_id', 'receipt_path', 'from_space_id', 'to_space_id', 'from_account_id', 'to_account_id'];
const ACTIONS = { insert: '➕', update: '✏️', delete: '🗑️' };

const clean = (v) => (v === null || v === undefined || v === '' ? '—' : String(v));

/** Résumé court d'une ligne (nouvelle valeur, ou ancienne pour une suppression). */
function summary(row) {
  const r = row.new_row || row.old_row || {};
  if (row.table_name === 'cash_closings') return `${r.date} — ${t('compté')} ${clean(r.counted)} / ${t('attendu')} ${clean(r.expected)}`;
  if (row.table_name === 'suppliers') return clean(r.name);
  if (row.table_name === 'space_transfers') return `${clean(r.date)} — ${clean(r.amount)}${r.note ? ` — ${r.note}` : ''}`;
  if (row.table_name === 'products') return `${clean(r.name)} — ${clean(r.price)}`;
  return `${clean(r.label)} — ${clean(r.amount)}`;
}

/** Changements d'une modification : « Montant : 100 → 150 ». */
function changes(row) {
  if (row.action !== 'update') return [];
  const keys = Object.keys({ ...row.old_row, ...row.new_row }).filter((k) => k !== 'id' && row.old_row?.[k] !== row.new_row?.[k]);
  return keys.map((k) => (ID_FIELDS.includes(k)
    ? `${t(FIELDS[k] || k)} : ${t('modifié')}`
    : `${t(FIELDS[k] || k)} : ${clean(row.old_row?.[k])} → ${clean(row.new_row?.[k])}`));
}

/** Historique des modifications (mode entreprise) : réservé au propriétaire de l'espace. */
function HistoryPage() {
  const { user } = useAuth();
  const { spaceId, isOwner } = useSpace();
  const { locale } = useLanguage();
  const [rows, setRows] = useState(null);
  const [more, setMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState('all');

  const load = useCallback(async (before) => {
    const { data, error } = await supabase.rpc('list_audit', { p_space: spaceId, p_limit: PAGE, p_before: before || null });
    if (error) return setFailed(true);
    setFailed(false);
    setMore((data || []).length === PAGE);
    setRows((prev) => (before ? [...(prev || []), ...data] : data));
  }, [spaceId]);

  useEffect(() => {
    if (!isOwner) return undefined;
    let off = false;
    // chargement initial (après await : pas de setState synchrone dans l'effet)
    supabase.rpc('list_audit', { p_space: spaceId, p_limit: PAGE, p_before: null }).then(({ data, error }) => {
      if (off) return;
      if (error) return setFailed(true);
      setMore((data || []).length === PAGE);
      setRows(data || []);
    });
    return () => { off = true; };
  }, [spaceId, isOwner]);

  if (!isOwner) {
    return (
      <section className="summary">
        <h2>{t('Historique des modifications')}</h2>
        <p className="hint">{t("Seul le propriétaire de l'espace peut voir l'historique.")}</p>
      </section>
    );
  }

  const shown = (rows || []).filter((r) => filter === 'all' || r.table_name === filter);
  const when = (iso) => new Date(iso).toLocaleString(locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

  return (
    <>
      <section className="summary">
        <h2>{t('Historique des modifications')}</h2>
        <p className="hint">{t("Qui a ajouté, modifié ou supprimé quoi, et quand. Visible par vous seul, propriétaire de cet espace.")}</p>
        <div className="form-group">
          <label htmlFor="hist-filter">{t('Afficher')}</label>
          <select id="hist-filter" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">{t('Tout')}</option>
            {Object.entries(TABLES).map(([k, label]) => <option key={k} value={k}>{t(label)}</option>)}
          </select>
        </div>
      </section>

      {failed && <p className="form-error">{t("Impossible de charger l'historique. Réessayez dans un instant.")}</p>}
      {rows && shown.length === 0 && !failed && <p className="hint">{t('Aucune modification enregistrée pour le moment.')}</p>}

      <ul className="history-list">
        {shown.map((r) => (
          <li key={r.id} className="history-item">
            <span className="history-icon" aria-hidden="true">{ACTIONS[r.action]}</span>
            <div className="history-body">
              <p className="history-title">
                <strong>{r.action === 'insert' ? t('Ajouté') : r.action === 'update' ? t('Modifié') : t('Supprimé')}</strong>
                {' · '}{t(TABLES[r.table_name] || r.table_name)} — {summary(r)}
              </p>
              {changes(r).map((c) => <p key={c} className="hint history-change">{c}</p>)}
              <p className="hint">{when(r.created_at)} · {r.actor_id === user?.id ? t('Vous') : r.actor_email || t('Inconnu')}</p>
            </div>
          </li>
        ))}
      </ul>

      {more && (
        <button type="button" className="history-more" onClick={() => load(rows[rows.length - 1].created_at)}>
          {t('Voir plus')}
        </button>
      )}
    </>
  );
}

export default HistoryPage;
