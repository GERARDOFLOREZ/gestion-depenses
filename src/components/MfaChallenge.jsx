import { useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useAuth } from '../hooks/useAuth';
import { t } from '../i18n';

/** Deuxième étape de la connexion : code de l'application, ou code de secours si le téléphone est perdu. */
function MfaChallenge({ factorId, onDone }) {
  const { signOut } = useAuth();
  const [recover, setRecover] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    if (!recover) {
      const { data: ch, error: e1 } = await supabase.auth.mfa.challenge({ factorId });
      if (e1) { setBusy(false); setError(e1.message); return; }
      const { error: e2 } = await supabase.auth.mfa.verify({ factorId, challengeId: ch.id, code: code.trim() });
      setBusy(false);
      if (e2) { setError(t('Code incorrect. Vérifie le code affiché dans ton application et réessaie.')); return; }
      onDone();
      return;
    }
    const { error: e3 } = await supabase.functions.invoke('mfa-recover', { body: { code } });
    if (e3) { setBusy(false); setError(t('Code de secours incorrect ou déjà utilisé.')); return; }
    await supabase.auth.refreshSession();
    setBusy(false);
    onDone();
  };

  return (
    <div className="auth-page">
      <form className="auth-form" onSubmit={submit}>
        <h1>💰 {t('Gestion des finances')}</h1>
        <h2>🔐 {recover ? t('Code de secours') : t('Double sécurité')}</h2>
        <p>{recover
          ? t('Entre un de tes codes de secours (ex. ABCDE-12345). Il ne marchera qu’une fois, et la double sécurité sera à reconfigurer.')
          : t("Entre le code à 6 chiffres affiché par ton application d'authentification.")}</p>
        {error && <p className="form-error">{error}</p>}
        <div className="form-group">
          <label htmlFor="mfa-challenge-code">{recover ? t('Code de secours') : t('Code à 6 chiffres')}</label>
          <input
            id="mfa-challenge-code"
            inputMode={recover ? 'text' : 'numeric'}
            autoComplete="one-time-code"
            maxLength={recover ? 11 : 6}
            value={code}
            onChange={(e) => setCode(recover ? e.target.value : e.target.value.replace(/\D/g, ''))}
          />
        </div>
        <button type="submit" disabled={busy || (recover ? code.replace(/[^A-Za-z0-9]/g, '').length !== 10 : code.length !== 6)}>
          {busy ? t('Chargement...') : t('Valider')}
        </button>
        <p className="auth-switch">
          <button type="button" className="auth-switch-btn" onClick={() => { setRecover(!recover); setCode(''); setError(''); }}>
            {recover ? t("Utiliser mon application") : t("J'ai perdu mon téléphone : code de secours")}
          </button>
        </p>
        <p className="auth-switch">
          <button type="button" className="auth-switch-btn" onClick={signOut}>{t('Se déconnecter')}</button>
        </p>
      </form>
    </div>
  );
}

export default MfaChallenge;
