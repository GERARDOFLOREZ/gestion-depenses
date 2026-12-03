// Saisie vocale d'une vente : « deux baguettes et un croissant » -> [{ product: Baguette, qty: 2 }, { product: Croissant, qty: 1 }].
// Reconnaissance du texte faite par le navigateur ; ici on ne fait que comprendre la phrase (fr / en / es / ar).

const NUMBERS = {
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10,
  one: 1, two: 2, three: 3, four: 4, five: 5, seven: 7, eight: 8, nine: 9, ten: 10,
  uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  'واحد': 1, 'واحدة': 1, 'اثنان': 2, 'اثنين': 2, 'ثلاثة': 3, 'اربعة': 4, 'أربعة': 4, 'خمسة': 5, 'ستة': 6, 'سبعة': 7, 'ثمانية': 8, 'تسعة': 9, 'عشرة': 10,
};
const SEPARATORS = new Set(['et', 'and', 'y', 'plus', 'avec', 'with', 'con', 'و', 'ثم']);
const FILLERS = new Set(['de', 'du', 'des', 'la', 'le', 'les', "l", 'd', 'of', 'the', 'a', 'el', 'los', 'las', 'del', 'sil', 'vous', 'plait', 'please']);

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
    .normalize('NFD')
    .replace(/[̀-ًͯ-ٟ]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// « baguettes » -> « baguette » : on compare des mots sans le s final
const singular = (word) => (word.length > 3 && /[sx]$/.test(word) ? word.slice(0, -1) : word);
const stem = (text) => normalize(text).split(' ').filter(Boolean).map(singular).join(' ');

const numberOf = (token) => (/^\d+([.,]\d+)?$/.test(token) ? Number(token.replace(',', '.')) : NUMBERS[token] ?? null);

/** Découpe la phrase en segments { qty, phrase }. */
export function splitSegments(transcript) {
  const tokens = normalize(transcript).split(' ').filter(Boolean);
  const segments = [];
  let current = null;
  const flush = () => {
    if (current && current.words.length) segments.push({ qty: current.qty, phrase: current.words.join(' ') });
    current = null;
  };
  for (const token of tokens) {
    if (SEPARATORS.has(token)) { flush(); continue; }
    const n = numberOf(token);
    if (n !== null) {
      if (current && current.words.length) flush();
      if (current && !current.words.length) { current.qty = n; continue; }
      current = { qty: n, words: [] };
      continue;
    }
    if (FILLERS.has(token)) continue;
    current ||= { qty: 1, words: [] };
    current.words.push(token);
  }
  flush();
  return segments;
}

/** Associe chaque segment à un produit du catalogue. Retourne { lines, unknown }. */
export function parseVoiceSale(transcript, products) {
  const catalog = products.map((p) => ({ product: p, key: stem(p.name) })).filter((c) => c.key);
  const lines = [];
  const unknown = [];
  for (const { qty, phrase } of splitSegments(transcript)) {
    const key = stem(phrase);
    const hit = catalog
      .filter((c) => c.key === key || key.includes(c.key) || (key.length >= 3 && c.key.includes(key)))
      .sort((a, b) => b.key.length - a.key.length)[0];
    if (!hit) { unknown.push(phrase); continue; }
    const existing = lines.find((l) => l.product.id === hit.product.id);
    if (existing) existing.qty += qty;
    else lines.push({ product: hit.product, qty });
  }
  return { lines, unknown };
}

/** Langue de reconnaissance vocale selon la langue de l'appli. */
export const speechLang = (code) => ({ fr: 'fr-FR', en: 'en-US', es: 'es-ES', ar: 'ar-MA' }[code] || 'fr-FR');

export const getSpeechRecognition = () =>
  typeof window === 'undefined' ? null : window.SpeechRecognition || window.webkitSpeechRecognition || null;
