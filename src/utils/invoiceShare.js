// Envoi d'une facture : texte du message, liens WhatsApp / e-mail, partage du PDF.
// Fonctions pures (testables sans navigateur) + un petit appel au partage système.

/** Garde les chiffres (et un + initial) ; 00 → +. Renvoie '' si trop court. */
export function cleanPhone(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return '';
  const plus = s.startsWith('+') || s.startsWith('00');
  s = s.replace(/\D+/g, '');
  if (s.startsWith('00') && plus) s = s.slice(2);
  return s.length >= 6 ? (plus ? '+' : '') + s : '';
}

/** Nom de fichier PDF sans caractères interdits. */
export function pdfFileName(inv) {
  const kind = inv.kind === 'credit_note' ? 'Avoir' : 'Facture';
  return `${kind} ${inv.number ?? 'brouillon'} - ${inv.customer_name ?? ''}.pdf`.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Texte du message. `tr` = fonction de traduction (t), `amount` = montant déjà formaté,
 * `due` = reste à payer formaté (facultatif), `company` = nom de l'émetteur.
 */
export function buildMessage({ inv, amount, due, company, tr = (x) => x }) {
  const isCredit = inv.kind === 'credit_note';
  const lines = [];
  lines.push(`${tr('Bonjour')} ${inv.customer_name ?? ''},`.replace(/ ,$/, ','));
  lines.push('');
  lines.push(isCredit
    ? `${tr('Veuillez trouver ci-joint notre avoir n°')} ${inv.number} (${amount}).`
    : `${tr('Veuillez trouver ci-joint notre facture n°')} ${inv.number} (${amount}).`);
  if (!isCredit && due) lines.push(`${tr('Reste à payer')} : ${due}.`);
  lines.push('');
  lines.push(tr('Cordialement,'));
  if (company) lines.push(company);
  return lines.join('\n');
}

export function subjectOf(inv, company, tr = (x) => x) {
  const kind = inv.kind === 'credit_note' ? tr('Avoir') : tr('Facture');
  return `${kind} ${inv.number}${company ? ' — ' + company : ''}`;
}

/** Lien WhatsApp avec texte prêt ; sans téléphone valide, le contact se choisit dans l'appli. */
export function whatsappUrl(phone, text) {
  const p = cleanPhone(phone).replace('+', '');
  return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
}

export function mailtoUrl(email, subject, body) {
  return `mailto:${encodeURIComponent(String(email ?? '').trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function isEmail(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s ?? '').trim()); }

/** Vrai si le navigateur sait partager un fichier PDF (téléphones surtout). */
export function canShareFile(file, nav = typeof navigator !== 'undefined' ? navigator : undefined) {
  try { return !!(nav && typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [file] })); } catch { return false; }
}

/** Feuille de partage du système avec le PDF joint. Renvoie 'shared' | 'cancelled'. */
export async function shareFile(file, { title, text }, nav = navigator) {
  try { await nav.share({ files: [file], title, text }); return 'shared'; }
  catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; throw e; }
}
