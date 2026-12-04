import { useEffect } from 'react';
import { MENU_GROUPS } from '../data/menu';
import { t } from '../i18n';

function NavTabs({ activeTab, onTabChange, open, onClose, onTour, tourPending, onLegal, mode }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <>
      <div className={`menu-overlay ${open ? 'open' : ''}`} onClick={onClose} aria-hidden="true" />
      <nav className={`side-menu ${open ? 'open' : ''}`} aria-label={t('Menu principal')}>
        <div className="side-menu-head">
          <span className="side-menu-brand">💰 {t('Mes finances')}</span>
          <button type="button" className="side-menu-close" onClick={onClose} aria-label={t('Fermer le menu')}>
            ✕
          </button>
        </div>

        {onTour && (
          <div className="side-tour">
            <button type="button" className="side-tour-btn" onClick={onTour}>
              <span className="side-link-icon">🧭</span>
              {t('Visite guidée')}
              {tourPending && <span className="tour-dot tour-dot-inline" aria-hidden="true" />}
            </button>
          </div>
        )}

        {mode?.visible && (
          <div className="side-mode">
            <button
              type="button"
              className="side-link"
              role="switch"
              aria-checked={mode.entitled ? mode.on : false}
              onClick={mode.onToggle}
            >
              <span className="side-link-icon">{mode.entitled ? '💼' : '🔒'}</span>
              <span className="side-mode-label">{t('Mode entreprise')}</span>
              <span className="side-mode-switch" aria-hidden="true" />
            </button>
          </div>
        )}

        {MENU_GROUPS.map((group) => (
          <div key={group.title} className="side-group">
            <p className="side-group-title">{t(group.title)}</p>
            {group.items.filter((item) => (!item.business || mode?.on) && (!item.owner || mode?.owner)).map((item) => (
              <button
                key={item.id}
                type="button"
                className={`side-link ${activeTab === item.id ? 'active' : ''}`}
                onClick={() => {
                  onTabChange(item.id);
                  onClose();
                }}
              >
                <span className="side-link-icon">{item.icon}</span>
                {t(item.label)}
              </button>
            ))}
          </div>
        ))}


        {onLegal && (
          <div className="side-legal">
            <button type="button" onClick={() => { onLegal('terms'); onClose(); }}>{t("Conditions d'utilisation")}</button>
            <button type="button" onClick={() => { onLegal('privacy'); onClose(); }}>{t('Confidentialité')}</button>
          </div>
        )}
      </nav>
    </>
  );
}

export default NavTabs;
