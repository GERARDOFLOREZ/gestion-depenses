import { useMemo } from 'react';
import { useExtras } from './useExtras';
import { useSpace } from './useSpace';
import { useLanguage } from './useLanguage';
import { t } from '../i18n';
import { CATEGORIES, SALARY_CATEGORY, SOCIAL_CATEGORY, getCategoryById } from '../data/categories';
import { INCOME_CATEGORIES, SALES_CATEGORY, BUSINESS_INCOME_CATEGORIES, CLIENT_REFUND_CATEGORY, VAT_COLLECTED_CATEGORY, VAT_RETURNED_CATEGORY, getIncomeCategoryById } from '../data/incomeCategories';

const translateLabel = (c) => ({ ...c, label: t(c.label) });

export function useCategories() {
  const { customCategories } = useExtras();
  const { locale } = useLanguage();
  const { business } = useSpace();

  return useMemo(() => {
    const custom = customCategories.rows.map((c) => ({
      id: `custom_${c.id}`,
      rowId: c.id,
      label: c.label,
      color: c.color,
      kind: c.kind,
      custom: true,
    }));

    // « Autre » reste toujours en dernière position, même avec des catégories personnalisées.
    const autreLast = (list) => [...list.filter((c) => c.id !== 'autre'), ...list.filter((c) => c.id === 'autre')];
    const expenseCategories = autreLast([...CATEGORIES.map(translateLabel), ...(business ? [translateLabel(CLIENT_REFUND_CATEGORY), translateLabel(SALARY_CATEGORY), translateLabel(SOCIAL_CATEGORY)] : []), ...custom.filter((c) => c.kind === 'expense')]);
    const incomeCategories = autreLast([
      ...INCOME_CATEGORIES.map(translateLabel),
      ...(business ? [translateLabel(SALES_CATEGORY), ...BUSINESS_INCOME_CATEGORIES.map(translateLabel)] : []),
      ...custom.filter((c) => c.kind === 'income'),
    ]);

    return {
      expenseCategories,
      incomeCategories,
      customList: custom,
      getExpenseCategory: (id) =>
        expenseCategories.find((c) => c.id === id) || (id === VAT_RETURNED_CATEGORY.id ? translateLabel(VAT_RETURNED_CATEGORY) : getCategoryById(id)),
      getIncomeCategory: (id) =>
        incomeCategories.find((c) => c.id === id) || (id === VAT_COLLECTED_CATEGORY.id ? translateLabel(VAT_COLLECTED_CATEGORY) : getIncomeCategoryById(id)),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customCategories.rows, locale, business]);
}
