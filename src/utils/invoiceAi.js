// Lecture IA d'une facture reçue : appel de la fonction serveur + conversion du résultat en champs du formulaire.
import { supabase } from '../lib/supabaseClient';
import { prepareReceipt } from './receipts';

export const AI_ERRORS = {
  not_configured: "La lecture IA n'est pas encore activée.",
  limit_reached: 'Tu as atteint la limite de lectures IA de ce mois.',
  not_allowed: "La lecture IA n'est pas disponible pour cet espace.",
  unreadable: "Impossible de lire cette facture. Essaie une photo plus nette, bien cadrée et bien éclairée.",
  provider_error: "Le service de lecture ne répond pas pour l'instant. Cette lecture n'est pas comptée : réessaie plus tard.",
  type: 'Format non accepté : choisis une photo (JPG, PNG, WebP) ou un PDF.',
  size: 'Fichier trop lourd (5 Mo maximum).',
};

function toBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** → { data, used, limit, file } ou { error: clé de AI_ERRORS }. `file` = fichier prêt à joindre comme justificatif. */
export async function readInvoiceFile(spaceId, file) {
  const prepared = await prepareReceipt(file);
  if (prepared.error) return { error: prepared.error };
  const image = await toBase64(prepared.blob);
  const { data, error } = await supabase.functions.invoke('read-invoice', { body: { space_id: spaceId, image, media_type: prepared.type } });
  if (error || !data || data.error) {
    let code = data?.error;
    if (!code && error?.context && typeof error.context.json === 'function') { try { code = (await error.context.json())?.error; } catch { /* corps illisible */ } }
    return { error: AI_ERRORS[code] ? code : 'provider_error' };
  }
  const named = prepared.blob instanceof File ? prepared.blob : new File([prepared.blob], file.name || 'facture', { type: prepared.type });
  return { data: data.data, used: data.used, limit: data.limit, file: named };
}

const str = (v) => (v === null || v === undefined ? '' : String(v));

/**
 * Résultat de l'IA → valeurs du formulaire (tout reste modifiable).
 * `suppliers` = [{id,name}], `currencies` = devises des comptes, `vatOn` = TVA activée, `newId` = valeur « nouveau fournisseur ».
 */
export function aiToForm(d, { suppliers, currencies, vatOn, newId }) {
  const name = (d.supplier_name ?? '').trim();
  const match = name ? suppliers.find((s) => s.name.trim().toLowerCase() === name.toLowerCase()) : null;
  return {
    supplierId: match ? match.id : name ? newId : '',
    newName: match ? '' : name,
    number: d.number ?? '',
    date: d.invoice_date ?? '',
    due: d.due_date ?? '',
    currency: d.currency && currencies.includes(d.currency) ? d.currency : null,
    currencyUnknown: d.currency && !currencies.includes(d.currency) ? d.currency : null,
    lines: d.lines.map((l, i) => ({
      id: i + 1, desc: l.desc ?? '', qty: str(l.qty ?? 1), price: str(l.price ?? ''), unit: '',
      vat: vatOn ? str(l.vat) : '', disc: l.discount ? str(l.discount) : '', neg: false,
    })),
    read: { ht: d.total_ht ?? null, vat: d.total_vat ?? null, ttc: d.total_ttc ?? null },
  };
}

/** Écarts entre les totaux imprimés sur la facture (lus) et ceux du formulaire : tolérance 5 centimes. */
export function totalsGaps(read, totals, vatOn) {
  if (!read) return [];
  const gaps = [];
  const diff = (a, b) => a !== null && a !== undefined && Math.abs(Number(a) - Number(b)) > 0.05;
  if (diff(read.ttc, totals.ttc)) gaps.push({ key: 'ttc', read: read.ttc, calc: totals.ttc });
  if (vatOn && diff(read.vat, totals.vat)) gaps.push({ key: 'vat', read: read.vat, calc: totals.vat });
  return gaps;
}
