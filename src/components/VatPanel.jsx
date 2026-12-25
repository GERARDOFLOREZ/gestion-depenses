import { useMemo, useState } from 'react';
import { useExpenses } from '../hooks/useExpenses';
import { useIncomes } from '../hooks/useIncomes';
import { useAccounts } from '../hooks/useAccounts';
import { useVatSettings } from '../hooks/useVatSettings';
import { buildVatReport, periodBounds } from '../utils/vatReport';
import { formatAmount, formatDate, getTodayISO } from '../utils/formatters';
import { getCurrencyByCode } from '../data/currencies';
import { t } from '../i18n';

const KIND_LABEL = { collected: 'TVA collectée', returned: 'TVA rendue', deductible: 'TVA déductible' };

/** TVA à reverser : collectée − rendue − déductible, par période (mois / trimestre / année), une ligne par devise. */
function VatPanel() {
  const vat = useVatSettings();
  const { allExpenses } = useExpenses();
  const { allIncomes } = useIncomes();
  const { accounts } = useAccounts();
  const today = getTodayISO();
  const [kind, setKind] = useState('month');
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [month, setMonth] = useState(Number(today.slice(5, 7)));
  const [quarter, setQuarter] = useState(Math.ceil(Number(today.slice(5, 7)) / 3));
  const index = kind === 'month' ? month : quarter;
  const { start, end } = periodBounds({ kind, year, index });
  const report = useMemo(
    () => buildVatReport({ expenses: allExpenses, incomes: allIncomes, accounts, start, end }),
    [allExpenses, allIncomes, accounts, start, end],
  );
  const money = (v, code) => formatAmount(v, getCurrencyByCode(code) || { code });

  return (
    <div>
      {!vat.enabled && <p className="hint">{t("La TVA n'est pas activée : active-la dans les réglages de facturation pour la suivre ici.")}</p>}
      <div className="form-row">
        <div className="form-group">
          <label htmlFor="vat-kind">{t('Période')}</label>
          <select id="vat-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="month">{t('Mois')}</option>
            <option value="quarter">{t('Trimestre')}</option>
            <option value="year">{t('Année')}</option>
          </select>
        </div>
        {kind === 'month' && (
          <div className="form-group">
            <label htmlFor="vat-month">{t('Mois')}</label>
            <select id="vat-month" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
              {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{String(i + 1).padStart(2, '0')}</option>)}
            </select>
          </div>
        )}
        {kind === 'quarter' && (
          <div className="form-group">
            <label htmlFor="vat-quarter">{t('Trimestre')}</label>
            <select id="vat-quarter" value={quarter} onChange={(e) => setQuarter(Number(e.target.value))}>
              {[1, 2, 3, 4].map((q) => <option key={q} value={q}>T{q}</option>)}
            </select>
          </div>
        )}
        <div className="form-group">
          <label htmlFor="vat-year">{t('Année')}</label>
          <input id="vat-year" type="number" min="2000" max="2100" value={year} onChange={(e) => setYear(Number(e.target.value) || year)} />
        </div>
      </div>
      <p className="hint">{t('Du')} {formatDate(start)} {t('au')} {formatDate(end)}</p>

      {report.length === 0 && <p className="hint">{t('Aucune TVA enregistrée sur cette période.')}</p>}
      {report.map((r) => (
        <div key={r.currency} className="expense-form" data-vat-currency={r.currency}>
          <h3>{r.currency}</h3>
          <p>{t('TVA collectée')} : <strong data-vat="collected">{money(r.collected, r.currency)}</strong></p>
          <p>− {t('TVA rendue aux clients')} : <strong data-vat="returned">{money(r.returned, r.currency)}</strong></p>
          <p>− {t('TVA déductible')} : <strong data-vat="deductible">{money(r.deductible, r.currency)}</strong></p>
          <p style={{ fontSize: '1.1em' }} data-vat-result>
            {r.due >= 0 ? `🏛️ ${t('TVA à reverser')}` : `💚 ${t('Crédit de TVA')}`} : <strong data-vat="due">{money(Math.abs(r.due), r.currency)}</strong>
          </p>
          <details>
            <summary>{t('Détail')} ({r.lines.length})</summary>
            <ul className="expense-list">
              {r.lines.map((l, i) => (
                <li key={i} className="expense-item">
                  <div className="expense-info">
                    <p className="expense-label">{l.label}</p>
                    <p className="expense-date">{formatDate(l.date)} · {t(KIND_LABEL[l.kind])}</p>
                  </div>
                  <span className="expense-amount">{l.kind === 'collected' ? '' : '− '}{money(l.amount, r.currency)}</span>
                </li>
              ))}
            </ul>
          </details>
        </div>
      ))}
      <p className="hint">{t("Information de gestion : à faire valider par ton comptable avant toute déclaration. Les devises ne sont jamais additionnées.")}</p>
    </div>
  );
}

export default VatPanel;
