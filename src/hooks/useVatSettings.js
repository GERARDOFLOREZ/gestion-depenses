import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useSpace } from './useSpace';

const OFF = { enabled: false, rate: 0 };

/** Réglages TVA de l'activité (propriétaire, mode entreprise) : { enabled, rate }. Ailleurs : désactivé. */
export function useVatSettings() {
  const { spaceId, business, isOwner } = useSpace();
  const [cfg, setCfg] = useState(OFF);
  useEffect(() => {
    let off = false;
    (async () => {
      if (!business || !isOwner || !spaceId) { if (!off) setCfg(OFF); return; }
      const { data } = await supabase.from('invoice_settings').select('vat_enabled, vat_default_rate').eq('space_id', spaceId).maybeSingle();
      if (!off) setCfg(data?.vat_enabled ? { enabled: true, rate: Number(data.vat_default_rate) || 0 } : OFF);
    })();
    return () => { off = true; };
  }, [spaceId, business, isOwner]);
  return cfg;
}

/** TVA contenue dans un montant TTC. */
export const vatIncluded = (ttc, rate) => {
  const a = Number(ttc), r = Number(rate);
  if (!(a > 0) || !(r > 0)) return 0;
  return Math.round((a * r) / (100 + r) * 100) / 100;
};
