import { useState } from 'react';
import { useSpace } from '../hooks/useSpace';
import { buildArchive } from '../utils/archive';
import { t } from '../i18n';

/** Archive d'exercice : un seul fichier ZIP à garder (données, récapitulatif PDF, photos de reçus, empreintes). */
function ArchivePage() {
  const { spaceId, currentSpace } = useSpace();
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear - 1);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const run = async () => {
    setBusy(true); setError(''); setDone('');
    try {
      const name = currentSpace?.name ?? 'activite';
      const { blob, counts } = await buildArchive({ spaceId, spaceName: name, year, onProgress: (key, params) => setStep({ key, params }) });
      const safeName = String(name).replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'activite';
      const file = `Archive ${year} - ${safeName}.zip`;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = file;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      setDone(t('Archive téléchargée : {file} ({e} dépenses, {i} revenus, {r} justificatifs)', { file, e: counts.expenses, i: counts.incomes, r: counts.receipts }));
    } catch (e) {
      setError(e.message || String(e));
    }
    setStep(null);
    setBusy(false);
  };

  return (
    <div className="mfa-box">
      <h2>🗄️ {t("Archive d'exercice")}</h2>
      <p>{t("Un seul fichier à garder en lieu sûr pour l'année choisie : les opérations (Excel), un récapitulatif PDF, les photos de reçus et la liste des empreintes qui prouve qu'ils n'ont pas été modifiés.")}</p>
      <div className="form-group">
        <label htmlFor="archive-year">{t('Exercice')}</label>
        <select id="archive-year" value={year} onChange={(e) => setYear(Number(e.target.value))} disabled={busy}>
          {Array.from({ length: 6 }, (_, i) => thisYear - i).map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </div>
      {error && <p className="form-error">{error}</p>}
      {busy && step && <p>{t(step.key, step.params)}</p>}
      {done && <p className="form-info">{done}</p>}
      <button type="button" onClick={run} disabled={busy}>{busy ? t('Chargement...') : t("Télécharger l'archive")}</button>
    </div>
  );
}

export default ArchivePage;
