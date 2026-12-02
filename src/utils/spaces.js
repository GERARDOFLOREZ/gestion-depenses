import { t } from '../i18n';

// Nom affiché d'un espace : l'espace perso est traduit, les autres gardent le nom choisi.
export function spaceLabel(space) {
  if (!space) return '';
  if (space.kind === 'perso') return t('Mon espace perso');
  // espace partagé avec moi par quelqu'un d'autre
  return space.role && space.role !== 'owner' ? `${space.name} 👥` : space.name;
}
