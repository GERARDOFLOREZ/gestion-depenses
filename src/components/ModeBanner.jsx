import { useSpace } from '../hooks/useSpace';
import { t } from '../i18n';

/** Bandeau bien visible : « Mode entreprise » (vue patron) ou le NOM de l'activité ouverte. */
function ModeBanner() {
  const { inActivity, currentSpace, leaveActivity } = useSpace();
  if (inActivity) {
    return (
      <div className="mode-banner mode-banner-activity" role="status">
        <span className="mode-banner-text">🏪 {currentSpace.name}</span>
        <button type="button" className="mode-banner-back" onClick={leaveActivity}>← {t('Toutes les activités')}</button>
      </div>
    );
  }
  return (
    <div className="mode-banner" role="status">
      <span className="mode-banner-text">🏢 {t('Mode entreprise')}</span>
      <span className="mode-banner-sub">{t('Toutes vos activités')}</span>
    </div>
  );
}

export default ModeBanner;
