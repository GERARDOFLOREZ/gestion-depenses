import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useLanguage } from '../hooks/useLanguage';
import { spaceLabel } from '../utils/spaces';
import { t } from '../i18n';

const ERRORS = {
  invalid_email: 'Email invalide.',
  is_owner: 'Vous ne pouvez pas vous inviter vous-même.',
  too_many: 'Limite de personnes atteinte pour ton abonnement.',
  not_business: 'Le partage est réservé aux abonnés (niveau Plus ou Entreprise).',
};

/**
 * Partage d'un espace : le propriétaire invite des personnes par email,
 * avec le rôle « Saisie » (ajoute / modifie) ou « Lecture seule » (consulte).
 */
function MembersPanel({ space, onClose }) {
  useLanguage();
  const closeRef = useRef(null);
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('editor');
  const [message, setMessage] = useState(null); // { ok, text }
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('list_space_people', { p_space_id: space.id });
    if (error) {
      console.error('Erreur de chargement des personnes :', error);
      setMessage({ ok: false, text: t('Impossible de charger la liste.') });
    } else {
      setPeople(data || []);
    }
    setLoading(false);
  }, [space.id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const invite = async (address, newRole) => {
    const { error } = await supabase.rpc('invite_to_space', { p_space_id: space.id, p_email: address, p_role: newRole });
    if (error) {
      const key = Object.keys(ERRORS).find((k) => (error.message || '').includes(k));
      setMessage({ ok: false, text: t(key ? ERRORS[key] : 'Impossible d\'inviter pour le moment.') });
      return false;
    }
    return true;
  };

  const handleInvite = async (e) => {
    e.preventDefault();
    if (!email.trim() || busy) return;
    setBusy(true);
    setMessage(null);
    if (await invite(email, role)) {
      setEmail('');
      setMessage({ ok: true, text: t('Invitation enregistrée.') });
      await load();
    }
    setBusy(false);
  };

  const changeRole = async (p, newRole) => {
    setMessage(null);
    const ok = p.pending
      ? await invite(p.email, newRole)
      : !(await supabase.from('space_members').update({ role: newRole }).eq('space_id', space.id).eq('user_id', p.user_id)).error;
    if (!ok) setMessage({ ok: false, text: t('Impossible de modifier pour le moment.') });
    await load();
  };

  const remove = async (p) => {
    if (!window.confirm(t('Retirer {email} de cet espace ?', { email: p.email }))) return;
    setMessage(null);
    const q = p.pending
      ? supabase.from('space_invites').delete().eq('space_id', space.id).eq('email', p.email)
      : supabase.from('space_members').delete().eq('space_id', space.id).eq('user_id', p.user_id);
    const { error } = await q;
    if (error) setMessage({ ok: false, text: t('Impossible de modifier pour le moment.') });
    await load();
  };

  return (
    <div className="legal-backdrop" onClick={onClose}>
      <article className="legal-panel" role="dialog" aria-modal="true" aria-labelledby="members-title" onClick={(e) => e.stopPropagation()}>
        <header className="legal-head">
          <div>
            <h2 id="members-title">👥 {t('Partager cet espace')}</h2>
            <p className="legal-updated">{spaceLabel(space)}</p>
          </div>
          <button type="button" ref={closeRef} className="legal-close" onClick={onClose} aria-label={t('Fermer')}>✕</button>
        </header>

        <div className="legal-body members-body">
          <form className="expense-form" onSubmit={handleInvite}>
            <div className="form-group">
              <label htmlFor="invite-email">{t('Adresse email de la personne')}</label>
              <input id="invite-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nom@exemple.com" autoComplete="off" />
            </div>
            <div className="form-group">
              <label htmlFor="invite-role">{t('Ce qu\'elle peut faire')}</label>
              <select id="invite-role" value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="editor">{t('Saisie : ajouter et modifier')}</option>
                <option value="viewer">{t('Lecture seule : consulter uniquement')}</option>
              </select>
            </div>
            <button type="submit" disabled={busy}>{t('Inviter')}</button>
          </form>
          <p className="hint">{t('Aucun email n\'est envoyé : prévenez la personne. Elle doit créer un compte ou se connecter avec cet email pour accéder à l\'espace.')}</p>
          {message && <p className={message.ok ? 'hint' : 'form-error'} role="status">{message.text}</p>}

          <h3>{t('Personnes ayant accès')}</h3>
          {loading ? (
            <p className="hint">{t('Chargement...')}</p>
          ) : people.length === 0 ? (
            <p className="hint">{t('Personne n\'a encore été invitée.')}</p>
          ) : (
            <ul className="members-list">
              {people.map((p) => (
                <li key={p.email} className="members-item">
                  <span className="members-email">
                    {p.email}
                    {p.pending && <em className="members-pending"> · {t('En attente')}</em>}
                  </span>
                  <select value={p.role} onChange={(e) => changeRole(p, e.target.value)} aria-label={t('Rôle de {email}', { email: p.email })}>
                    <option value="editor">{t('Saisie')}</option>
                    <option value="viewer">{t('Lecture seule')}</option>
                  </select>
                  <button type="button" className="expense-delete-btn" onClick={() => remove(p)} aria-label={t('Retirer {email}', { email: p.email })}>🗑️</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </article>
    </div>
  );
}

export default MembersPanel;
