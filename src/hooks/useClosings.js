import { useExtras } from './useExtras';
import { useSpace } from './useSpace';
import { supabase } from '../lib/supabaseClient';

const monthKey = (iso) => `${String(iso).slice(0, 7)}-01`;

/**
 * Clôture de mois (mode entreprise).
 * isClosed(date) : le mois de cette date est-il verrouillé ? (la base refuse de toute façon toute modification)
 * close(month) / reopen(month, motif) : réservés au propriétaire (vérifié aussi côté base).
 */
export function useClosings() {
  const { periodClosings, closingEvents } = useExtras();
  const { spaceId, business } = useSpace();
  const closed = new Set(periodClosings.rows.map((r) => String(r.month).slice(0, 7)));

  const isClosed = (iso) => business && Boolean(iso) && closed.has(String(iso).slice(0, 7));

  const reload = async () => { await Promise.all([periodClosings.refetch(), closingEvents.refetch()]); };

  const close = async (month) => {
    const { error } = await supabase.rpc('close_month', { p_space: spaceId, p_month: monthKey(month) });
    if (!error) await reload();
    return { error };
  };
  const reopen = async (month, reason) => {
    const { error } = await supabase.rpc('reopen_month', { p_space: spaceId, p_month: monthKey(month), p_reason: reason });
    if (!error) await reload();
    return { error };
  };

  return { isClosed, closedMonths: closed, events: closingEvents.rows, close, reopen };
}
