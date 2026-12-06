import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useAuth } from './useAuth';
import { useSpace } from './useSpace';

/**
 * Virements entre espaces qui touchent l'espace actif (l'argent en sort ou y entre).
 * Retourne { rows, error, add, remove, refetch }. Pas de modification : on supprime et on recrée.
 */
export function useSpaceTransfers() {
  const { user } = useAuth();
  const { spaceId } = useSpace();
  const userId = user?.id;
  const [rows, setRows] = useState([]);
  const [error, setError] = useState(null);

  const refetch = useCallback(async () => {
    if (!userId || !spaceId) return;
    const { data, error: err } = await supabase
      .from('space_transfers')
      .select('*')
      .or(`from_space_id.eq.${spaceId},to_space_id.eq.${spaceId}`)
      .order('date', { ascending: false });
    if (err) { setError(err); setRows([]); } else { setError(null); setRows(data); }
  }, [userId, spaceId]);

  useEffect(() => {
    const timer = setTimeout(refetch, 0);
    return () => clearTimeout(timer);
  }, [refetch]);

  const add = async (row) => {
    const { data, error: err } = await supabase.from('space_transfers').insert([{ ...row, user_id: userId }]).select().single();
    if (err) { console.error("Erreur d'ajout (space_transfers) :", err); return { error: err }; }
    setRows((prev) => [data, ...prev]);
    return { data };
  };

  const remove = async (id) => {
    const { error: err } = await supabase.from('space_transfers').delete().eq('id', id);
    if (err) { console.error('Erreur de suppression (space_transfers) :', err); return { error: err }; }
    setRows((prev) => prev.filter((r) => r.id !== id));
    return {};
  };

  return { rows, error, add, remove, refetch };
}
