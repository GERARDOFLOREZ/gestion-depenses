import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useAuth } from '../hooks/useAuth';
import { useSpace } from '../hooks/useSpace';
import { MFA_ENFORCED } from '../data/plans';
import MfaChallenge from './MfaChallenge';
import MfaSetup from './MfaSetup';
import { t } from '../i18n';

export const MFA_CHANGED = 'mfa-changed';

/**
 * Porte de la double sécurité.
 *  • Compte qui a une 2FA : après le mot de passe, on demande le code (niveau aal2).
 *  • Abonnement Plus / Entreprise, une fois les abonnements lancés (MFA_ENFORCED) : tant que la 2FA n'est pas
 *    configurée, rien d'autre n'est accessible — c'est l'étape qui suit directement le paiement.
 */
function MfaGate({ children }) {
  const { user } = useAuth();
  const { can } = useSpace();
  const [state, setState] = useState({ loading: true, needChallenge: false, factorId: null, hasFactor: false });

  const check = useCallback(async () => {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    const { data: list } = await supabase.auth.mfa.listFactors();
    const factor = list?.totp?.[0] ?? null;
    setState({
      loading: false,
      needChallenge: aal?.currentLevel === 'aal1' && aal?.nextLevel === 'aal2',
      factorId: factor?.id ?? null,
      hasFactor: Boolean(factor),
    });
  }, []);

  useEffect(() => {
    if (!user) return undefined;
    Promise.resolve().then(check);
    window.addEventListener(MFA_CHANGED, check);
    return () => window.removeEventListener(MFA_CHANGED, check);
  }, [user, check]);

  if (!user) return children;
  if (state.loading) return <div className="auth-loading">{t('Chargement...')}</div>;
  if (state.needChallenge) return <MfaChallenge factorId={state.factorId} onDone={check} />;
  if (MFA_ENFORCED && can('security') && !state.hasFactor) {
    return (
      <div className="auth-page">
        <MfaSetup forced onDone={check} />
      </div>
    );
  }
  return children;
}

export default MfaGate;
