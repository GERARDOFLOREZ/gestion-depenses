import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabaseClient';
import { MFA_ENFORCED } from '../data/plans';
import { MFA_CHANGED } from './MfaGate';
import MfaSetup from './MfaSetup';
import { t } from '../i18n';

/** Page « Sécurité » : état de la 2FA, nouveaux codes de secours, désactivation (si non obligatoire). */
function SecurityPage() {
  const [factor, setFactor] = useState(undefined); // undefined = chargement, null = aucune
  const [left, setLeft] = useState(0);
  const [setup, setSetup] = useState(false);
  const [newCodes, setNewCodes] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data } = await supabase.auth.mfa.listFactors();
    const f = data?.totp?.[0] ?? null;
    setFactor(f);
    if (f) {
      const { data: n } = await supabase.rpc('recovery_codes_left');
      setLeft(Number(n) || 0);
    }
  }, []);
  useEffect(() => { Promise.resolve().then(load); }, [load]);

  const regenerate = async () => {
    if (!window.confirm(t('Les anciens codes de secours seront annulés. Continuer ?'))) return;
    setError('');
    const { data, error: err } = await supabase.rpc('generate_recovery_codes');
    if (err) { setError(err.message); return; }
    setNewCodes(data ?? []);
    load();
  };

  const disable = async () => {
    if (!window.confirm(t('Désactiver la double sécurité ? Ton compte sera moins protégé.'))) return;
    setError('');
    const { error: err } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
    if (err) { setError(err.message); return; }
    await supabase.auth.refreshSession();
    window.dispatchEvent(new Event(MFA_CHANGED));
    load();
  };

  if (setup) {
    return (
      <MfaSetup
        onCancel={() => setSetup(false)}
        onDone={() => { setSetup(false); window.dispatchEvent(new Event(MFA_CHANGED)); load(); }}
      />
    );
  }
  if (factor === undefined) return <div className="auth-loading">{t('Chargement...')}</div>;

  return (
    <div className="mfa-box">
      <h2>🔐 {t('Sécurité')}</h2>
      {error && <p className="form-error">{error}</p>}
      {factor ? (
        <>
          <p>✅ {t("La double sécurité est active : un code de ton application est demandé à chaque connexion.")}</p>
          <p>{t('Codes de secours restants : {n}', { n: left })}</p>
          {newCodes && (
            <ul className="mfa-codes" data-testid="recovery-codes">
              {newCodes.map((c) => <li key={c}>{c}</li>)}
            </ul>
          )}
          <div className="mfa-actions">
            <button type="button" onClick={regenerate}>{t('Nouveaux codes de secours')}</button>
            {!MFA_ENFORCED && <button type="button" onClick={disable}>{t('Désactiver')}</button>}
          </div>
        </>
      ) : (
        <>
          <p>{t("Protège tes données financières avec un code temporaire généré par Google Authenticator (ou Authy). Même si quelqu'un trouve ton mot de passe, il ne pourra pas entrer.")}</p>
          <button type="button" onClick={() => setSetup(true)}>{t('Activer la double sécurité')}</button>
        </>
      )}
    </div>
  );
}

export default SecurityPage;
