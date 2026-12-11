import { createContext } from 'react';
import { useSpaceTransfers } from '../hooks/useSpaceTransfers';
import { useSupabaseTable } from '../hooks/useSupabaseTable';

export const ExtrasContext = createContext(null);

export function ExtrasProvider({ children }) {
  const accounts = useSupabaseTable('accounts', { orderBy: 'created_at', ascending: true });
  const transfers = useSupabaseTable('transfers', { orderBy: 'date' });
  const goals = useSupabaseTable('goals');
  const recurring = useSupabaseTable('recurring');
  const customCategories = useSupabaseTable('custom_categories', {
    orderBy: 'created_at',
    ascending: true,
  });
  const debts = useSupabaseTable('debts');
  const debtPayments = useSupabaseTable('debt_payments', { orderBy: 'date' });
  const cashClosings = useSupabaseTable('cash_closings', { orderBy: 'date' });
  const products = useSupabaseTable('products', { orderBy: 'name', ascending: true });
  const suppliers = useSupabaseTable('suppliers', { orderBy: 'name', ascending: true });
  const customers = useSupabaseTable('customers', { orderBy: 'name', ascending: true });
  const fixedAssets = useSupabaseTable('fixed_assets', { orderBy: 'purchase_date', ascending: true });
  const provisions = useSupabaseTable('provisions', { orderBy: 'date', ascending: true });
  const profitReserves = useSupabaseTable('profit_reserves', { orderBy: 'date', ascending: true });
  const fundRules = useSupabaseTable('fund_rules', { orderBy: 'created_at', ascending: true });
  const periodClosings = useSupabaseTable('period_closings', { orderBy: 'month', ascending: true });
  const closingEvents = useSupabaseTable('closing_events', { orderBy: 'created_at' });
  const spaceTransfers = useSpaceTransfers();
  const installments = useSupabaseTable('debt_installments', { orderBy: 'due_date', ascending: true });

  return (
    <ExtrasContext.Provider
      value={{ accounts, transfers, goals, recurring, customCategories, debts, debtPayments, cashClosings, products, suppliers, customers, installments, fixedAssets, provisions, profitReserves, fundRules, spaceTransfers, periodClosings, closingEvents }}
    >
      {children}
    </ExtrasContext.Provider>
  );
}
