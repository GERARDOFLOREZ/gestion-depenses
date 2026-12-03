import { createContext, useState, useEffect, useCallback, useMemo } from 'react';
import { removeReceipt } from '../utils/receipts';
import { supabase } from '../lib/supabaseClient';
import { useAuth } from '../hooks/useAuth';
import { useSpace } from '../hooks/useSpace';

export const defaultExpenseFilters = {
  category: 'all',
  startDate: '',
  endDate: '',
  search: '',
};

export const ExpenseContext = createContext(null);

export function ExpenseProvider({ children }) {
  const { user } = useAuth();
  const { spaceId, ownerId } = useSpace();
  const [rows, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState(defaultExpenseFilters);

  // Les dépenses « prévues » ne comptent ni dans les soldes ni dans les budgets tant qu'elles ne sont pas payées.
  const expenses = useMemo(() => rows.filter((e) => e.status !== 'planned'), [rows]);
  const plannedExpenses = useMemo(() => rows.filter((e) => e.status === 'planned'), [rows]);

  const fetchExpenses = useCallback(async () => {
    if (!user || !spaceId) {
      setExpenses([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const { data, error } = await supabase
      .from('expenses')
      .select('*')
      .eq('space_id', spaceId)
      .order('date', { ascending: false });

    if (error) {
      console.error('Erreur lors du chargement des dépenses :', error);
    } else {
      setExpenses(data);
    }
    setLoading(false);
  }, [user, spaceId]);

  useEffect(() => {
    fetchExpenses();
  }, [fetchExpenses]);

  const addExpense = async (expense) => {
    const { data, error } = await supabase
      .from('expenses')
      .insert([{ ...expense, user_id: ownerId, space_id: spaceId }])
      .select();

    if (error) {
      console.error('Erreur lors de l\'ajout de la dépense :', error);
      return { error };
    }
    setExpenses((prev) => [data[0], ...prev]);
    return { data: data[0] };
  };

  const updateExpense = async (id, updates) => {
    const { data, error } = await supabase
      .from('expenses')
      .update(updates)
      .eq('id', id)
      .select();

    if (error) {
      console.error('Erreur lors de la modification de la dépense :', error);
      return { error };
    }
    setExpenses((prev) => prev.map((exp) => (exp.id === id ? data[0] : exp)));
    return { data: data[0] };
  };

  const deleteExpense = async (id) => {
    const receipt = expenses.find((exp) => exp.id === id)?.receipt_path;
    const { error } = await supabase.from('expenses').delete().eq('id', id);

    if (error) {
      console.error('Erreur lors de la suppression de la dépense :', error);
      return;
    }
    setExpenses((prev) => prev.filter((exp) => exp.id !== id));
    removeReceipt(receipt); // le justificatif part avec la dépense
  };

  return (
    <ExpenseContext.Provider
      value={{ expenses, plannedExpenses, loading, filters, setFilters, refetch: fetchExpenses, addExpense, updateExpense, deleteExpense }}
    >
      {children}
    </ExpenseContext.Provider>
  );
}