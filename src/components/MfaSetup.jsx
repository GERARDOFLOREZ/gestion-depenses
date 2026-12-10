import { useState, useEffect, useRef } from 'react';
import { supabase } from '../lib/supabaseClient';
import { t } from '../i18n';

/**
 * Mise en place de la 2FA (Google Authenticator, Authy, 1Password…) :
 * 1) on affiche le QR code (ou le code à taper à la main), 2) on vérifie un premier code,
 * 3) on donne 8 codes de secours à noter. `onDone` est appelé quand tout est terminé.
 */
function MfaSetup({ onDone, onCancel, forced = false }) {
  const [step, setStep] = useState('loading'); // loading | scan | codes
  const [factor, setFactor] = useState(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState([]);
  const [noted, setNoted] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      // On repart propre : un ancien essai non terminé est supprimé.
      const { data: list } = await supabase.auth.mfa.listFactors();
      for (const f of list?.all ?? []) {
        if (f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data, error: err } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Authenticator' });
      if (err) { setError(err.message); setStep('scan'); return; }
      setFactor(data);
      setStep('scan');
    })();
  }, []);

  const verify = async (e) => {
    e.preventDefault();
    if (!factor) return;
    setError('');
    setBusy(true);
    const { data: ch, error: e1 } = await supabase.auth.mfa.challenge({ factorId: factor.id });
    if (e1) { setBusy(false); setError(e1.message); return; }
    const { error: e2 } = await supabase.auth.mfa.verify({ factorId: factor.id, challengeId: ch.id, code: code.trim() });
    if (e2) { setBusy(false); setError(t('Code incorrect. Vérifie le code affiché dans ton application et réessaie.')); return; }
    const { data: list, error: e3 } = await supabase.rpc('generate_recovery_codes');
    setBusy(false);
    if (e3) { setError(e3.message); return; }
    setCodes(list ?? []);
    setStep('codes');
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(codes.join('\n')); setCopied(true); } catch { /* copie impossible : le code reste affiché */ }
  };

  if (step === 'loading') return <div className="auth-loading">{t('Chargement...')}</div>;

  if (step === 'codes') {
    return (
      <div className="mfa-box">
        <h2>🔑 {t('Tes codes de secours')}</h2>
        <p>{t("Si tu perds ton téléphone, chacun de ces codes te permet d'entrer UNE fois. Note-les dans un endroit sûr (papier, gestionnaire de mots de passe). Ils ne seront plus jamais affichés.")}</p>
        <ul className="mfa-codes" data-testid="recovery-codes">
          {codes.map((c) => <li key={c}>{c}</li>)}
        </ul>
        <div className="mfa-actions">
          <button type="button" onClick={copy}>{copied ? t('Copié ✓') : t('Copier')}</button>
          <button type="button" onClick={() => window.print()}>{t('Imprimer')}</button>
        </div>
        <label className="mfa-check">
          <input type="checkbox" checked={noted} onChange={(e) => setNoted(e.target.checked)} />
          {t("J'ai noté mes codes de secours")}
        </label>
        <button type="button" disabled={!noted} onClick={onDone}>{t('Terminer')}</button>
      </div>
    );
  }

  return (
    <form className="mfa-box" onSubmit={verify}>
      <h2>🔐 {t('Active la double sécurité')}</h2>
      {forced && <p>{t('Ton abonnement inclut la protection renforcée : elle est obligatoire pour protéger tes données financières.')}</p>}
      <ol className="mfa-steps">
        <li>{t("Installe Google Authenticator (ou Authy) sur ton téléphone.")}</li>
        <li>{t("Scanne ce QR code avec l'application, ou tape le code à la main.")}</li>
        <li>{t("Entre le code à 6 chiffres affiché par l'application.")}</li>
      </ol>
      {factor && (
        <>
          <img className="mfa-qr" src={factor.totp.qr_code} alt={t('QR code à scanner')} width="200" height="200" />
          <p className="mfa-secret-label">{t('Pas de caméra ? Tape ce code dans l’application :')}</p>
          <code className="mfa-secret" data-testid="mfa-secret">{factor.totp.secret}</code>
        </>
      )}
      {error && <p className="form-error">{error}</p>}
      <div className="form-group">
        <label htmlFor="mfa-code">{t('Code à 6 chiffres')}</label>
        <input id="mfa-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
      </div>
      <div className="mfa-actions">
        <button type="submit" disabled={busy || code.length !== 6 || !factor}>{busy ? t('Chargement...') : t('Vérifier et activer')}</button>
        {!forced && onCancel && <button type="button" onClick={onCancel}>{t('Annuler')}</button>}
      </div>
    </form>
  );
}

export default MfaSetup;
