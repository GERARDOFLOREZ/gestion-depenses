/** Lit toutes les lignes (la base rend 1000 lignes au maximum par requête). */
export async function fetchAll(build) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build().range(from, from + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

// Virements entre espaces qui touchent au moins un des espaces de `list` (même forme que `transfers`, plus kind / espaces).
export const fetchSpaceTransfers = (supabase, list, { kind, since } = {}) =>
  fetchAll(() => {
    let q = supabase
      .from('space_transfers')
      .select('id, from_space_id, to_space_id, from_account_id, to_account_id, amount, to_amount, date, kind, cancels')
      .or(`from_space_id.in.(${list.join(',')}),to_space_id.in.(${list.join(',')})`);
    if (kind) q = q.eq('kind', kind);
    if (since) q = q.gte('date', since);
    return q.order('id');
  });
