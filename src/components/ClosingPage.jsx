import { useMemo, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useClosings } from '../hooks/useClosings';
import { useSpace } from '../hooks/useSpace';
import { formatMonthLabel } from '../utils/formatters';
import { t } from '../i18n';

const pad = (n) => String(n).padStart(2, '0');

/** Les 12 derniers mois terminés, du plus récent au plus ancien : 'YYYY-MM'. */
function lastMonths() {
  const out = [];
  const d = new Date();
  d.setDate(1);
  for (let i = 0; i < 12; i += 1) {
    d.setMonth(d.getMonth() - 1);
    out.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`);
  }
  return out;
}

/** Clôture de mois : un mois clôturé est verrouillé (plus de modification ni de suppression). Correction = nouvelle ligne. */
function ClosingPage() {
  const { closedMonths, events, close, reopen } = useClosings();
  const { isOwner, currentSpace, reload } = useSpace();
  const [threshold, setThreshold] = useState(currentSpace?.protect_threshold ?? '');
  const [years, setYears] = useState(currentSpace?.retention_years ?? 3);
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');
  const months = useMemo(() => lastMonths(), []);

  const saveProtection = async () => {
    setError(''); setSaved('');
    const raw = String(threshold).replace(',', '.').trim();
    const value = raw === '' ? null : Number(raw);
    if (value !== null && !(value > 0)) { setError(t('Saisis un seuil supérieur à 0, ou laisse vide.')); return; }
    const { error: err } = await supabase.from('spaces').update({ protect_threshold: value, retention_years: Number(years) }).eq('id', currentSpace.id);
    if (err) { setError(err.message); return; }
    await reload();
    setSaved(t('Réglage enregistré ✓'));
  };

  const doClose = async (m) => {
    if (!window.confirm(t('Clôturer {month} ? Les opérations de ce mois ne pourront plus être modifiées ni supprimées. Pour corriger une erreur, tu ajouteras une écriture de correction (ou tu rouvriras le mois avec un motif).', { month: formatMonthLabel(m) }))) return;
    setError('');
    const { error: err } = await close(`${m}-01`);
    if (err) setError(err.message);
  };

  const doReopen = async (m) => {
    const reason = window.prompt(t('Pourquoi rouvrir {month} ? (motif obligatoire, il sera inscrit dans l’historique)', { month: formatMonthLabel(m) }));
    if (reason === null) return;
    if (reason.trim().length < 3) { setError(t('Le motif est obligatoire.')); return; }
    setError('');
    const { error: err } = await reopen(`${m}-01`, reason);
    if (err) setError(/reason_required/.test(err.message) ? t('Le motif est obligatoire.') : err.message);
  };

  return (
    <div className="mfa-box trash-box">
      <h2>🔒 {t('Clôture de mois')}</h2>
      <p>{t("Quand un mois est clôturé, ses opérations sont verrouillées : plus personne ne peut les modifier ni les supprimer. Une erreur se corrige par une écriture de correction, datée d'aujourd'hui.")}</p>
      {error && <p className="form-error">{error}</p>}
      <ul className="trash-list">
        {months.map((m) => {
          const isClosed = closedMonths.has(m);
          return (
            <li key={m} className="trash-item">
              <div>
                <strong>{formatMonthLabel(m)}</strong>
                <div>{isClosed ? `🔒 ${t('Clôturé')}` : t('Ouvert')}</div>
              </div>
              {isOwner && (
                <div className="mfa-actions">
                  {isClosed
                    ? <button type="button" onClick={() => doReopen(m)}>{t('Rouvrir')}</button>
                    : <button type="button" onClick={() => doClose(m)}>{t('Clôturer')}</button>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {isOwner && (
        <>
          <h3>🛡️ {t('Pièces protégées')}</h3>
          <p>{t("Les règlements, les virements (dont le salaire du patron) et les dépenses au-dessus du seuil ne peuvent plus être supprimés ni modifiés 24 h après leur saisie, pendant la durée choisie. Leur justificatif non plus. Le réglage ne change que les futures saisies.")}</p>
          <div className="form-group">
            <label htmlFor="protect-threshold">{t('Seuil des dépenses protégées (vide = aucun)')}</label>
            <input id="protect-threshold" inputMode="decimal" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
          </div>
          <div className="form-group">
            <label htmlFor="protect-years">{t('Durée de conservation')}</label>
            <select id="protect-years" value={years} onChange={(e) => setYears(e.target.value)}>
              {[1, 3, 5, 10].map((y) => <option key={y} value={y}>{t('{n} an(s)', { n: y })}</option>)}
            </select>
          </div>
          {saved && <p className="form-info">{saved}</p>}
          <button type="button" onClick={saveProtection}>{t('Enregistrer')}</button>
        </>
      )}
      {events.length > 0 && (
        <>
          <h3>{t('Journal')}</h3>
          <ul className="trash-list">
            {events.slice(0, 20).map((e) => (
              <li key={e.id} className="trash-item">
                <div>
                  <strong>{e.action === 'close' ? t('Clôture') : t('Réouverture')} — {formatMonthLabel(String(e.month).slice(0, 7))}</strong>
                  {e.reason && <div>{e.reason}</div>}
                  <small>{new Date(e.created_at).toLocaleString()}</small>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export default ClosingPage;
