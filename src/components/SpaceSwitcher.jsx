import { useState } from 'react';
import MembersPanel from './MembersPanel';
import { useSpace } from '../hooks/useSpace';
import { spaceLabel } from '../utils/spaces';
import { t } from '../i18n';

const NEW_SPACE = '__new__';
const RENAME_SPACE = '__rename__';
const DELETE_SPACE = '__delete__';
const SHARE_SPACE = '__share__';
const LEAVE_SPACE = '__leave__';

// Petit menu dans l'en-tête : choisir son espace, en créer, renommer ou supprimer un espace.
function SpaceSwitcher({ className = '' }) {
  const { spaces, spaceId, currentSpace, setSpaceId, createSpace, renameSpace, deleteSpace, leaveSpace, business, can, canCreateSpace, spaceLimit } = useSpace();
  const canShare = business || can('sharedSpaces');
  const [sharing, setSharing] = useState(false);
  // L'espace perso ne peut être ni renommé, ni supprimé, ni partagé ; un espace partagé avec moi, je peux le quitter.
  const isCustom = currentSpace?.kind === 'custom' && currentSpace?.role === 'owner';
  const isShared = currentSpace?.role && currentSpace.role !== 'owner';

  const handleChange = async (e) => {
    const value = e.target.value;

    if (value === NEW_SPACE) {
      if (!business && !canCreateSpace) {
        window.alert(t('Tu as atteint la limite de {count} espaces de ton abonnement. Passe à un niveau supérieur pour en créer d’autres.', { count: spaceLimit }));
        return;
      }
      const name = window.prompt(business ? t('Nom de la nouvelle activité (ex. Boulangerie Centre)') : t('Nom du nouvel espace'));
      if (!name || !name.trim()) return;
      const { error } = await createSpace(name, { activity: business });
      if (error) window.alert(business ? t("Impossible de créer l'activité.") : t("Impossible de créer l'espace."));
      return;
    }

    if (value === RENAME_SPACE) {
      const name = window.prompt(t("Nouveau nom de l'espace"), currentSpace.name);
      if (!name || !name.trim() || name.trim() === currentSpace.name) return;
      const { error } = await renameSpace(currentSpace.id, name);
      if (error) window.alert(t("Impossible de renommer l'espace."));
      return;
    }

    if (value === SHARE_SPACE) {
      setSharing(true);
      return;
    }

    if (value === LEAVE_SPACE) {
      if (!window.confirm(t('Quitter l\'espace "{name}" ?', { name: currentSpace.name }))) return;
      const { error } = await leaveSpace(currentSpace.id);
      if (error) window.alert(t("Impossible de quitter l'espace."));
      return;
    }

    if (value === DELETE_SPACE) {
      const ok = window.confirm(
        t('Supprimer l\'espace "{name}" ?\nTOUTES ses données (comptes, dépenses, revenus, budgets...) seront définitivement supprimées.', {
          name: currentSpace.name,
        })
      );
      if (!ok) return;
      const { error } = await deleteSpace(currentSpace.id);
      if (error) window.alert(t("Impossible de supprimer l'espace."));
      return;
    }

    setSpaceId(value);
  };

  return (
    <>
    <label className={`lang-select space-select ${className}`}>
      <span aria-hidden="true">🗂️</span>
      <select value={spaceId} onChange={handleChange} aria-label={t('Espace')}>
        {(business ? spaces.filter((s) => s.is_activity) : spaces).map((s) => (
          <option key={s.id} value={s.id}>{spaceLabel(s)}</option>
        ))}
        <option value={NEW_SPACE}>＋ {business ? t('Créer une activité') : t('Créer un espace')}</option>
        {isCustom && canShare && <option value={SHARE_SPACE}>👥 {t('Partager cet espace')}</option>}
        {isShared && <option value={LEAVE_SPACE}>↩ {t('Quitter cet espace')}</option>}
        {isCustom && <option value={RENAME_SPACE}>✎ {t('Renommer cet espace')}</option>}
        {isCustom && <option value={DELETE_SPACE}>🗑 {t('Supprimer cet espace')}</option>}
      </select>
    </label>
    {sharing && isCustom && canShare && <MembersPanel space={currentSpace} onClose={() => setSharing(false)} />}
    </>
  );
}

export default SpaceSwitcher;
