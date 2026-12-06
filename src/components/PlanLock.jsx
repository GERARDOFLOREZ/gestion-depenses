import { useSpace } from '../hooks/useSpace';
import { PLAN_LABELS, minPlanFor } from '../data/plans';
import { t } from '../i18n';

/**
 * Entoure une fonction réservée à un niveau d'abonnement.
 * Si le compte a le droit : affiche son contenu. Sinon : un petit message 🔒 « Réservé à … ».
 */
function PlanLock({ feature, children }) {
  const { can } = useSpace();
  if (can(feature)) return children;
  return (
    <div className="expense-list-empty">
      <p>🔒 {t('Réservé à l’abonnement {plan} ou plus.', { plan: t(PLAN_LABELS[minPlanFor(feature)]) })}</p>
    </div>
  );
}

export default PlanLock;
