// Pièce protégée : la base la fige 24 h après la saisie, jusqu'à la date protected_until (voir schema_v27.sql).
const GRACE_MS = 24 * 60 * 60 * 1000;

export function isFrozen(row) {
  if (!row?.protected_until || !row.created_at) return false;
  const today = new Date().toISOString().slice(0, 10);
  return today <= row.protected_until && Date.now() > new Date(row.created_at).getTime() + GRACE_MS;
}
