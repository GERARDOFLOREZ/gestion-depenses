/** Montant en lettres (français, orthographe rectifiée non utilisée : « quatre-vingts », « cent »…). */
const U = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
const T = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante'];

function below100(n, final = true) {
  if (n < 20) return U[n];
  if (n < 70) { const d = Math.floor(n / 10), u = n % 10; return T[d] + (u === 1 ? ' et un' : u ? `-${U[u]}` : ''); }
  if (n < 80) { const r = n - 60; return 'soixante' + (r === 11 ? ' et onze' : `-${U[r]}`); }
  const r = n - 80; // 80..99
  return 'quatre-vingt' + (r === 0 ? (final ? 's' : '') : `-${U[r]}`);
}
function below1000(n, final) {
  const h = Math.floor(n / 100), r = n % 100;
  let s = '';
  if (h) s = (h === 1 ? 'cent' : `${U[h]} cent`) + (h > 1 && r === 0 && final ? 's' : '');
  if (r) s += (s ? ' ' : '') + below100(r, final);
  return s;
}
export function numberToFrench(n) {
  n = Math.floor(Math.abs(n));
  if (n === 0) return 'zéro';
  const parts = [];
  const bil = Math.floor(n / 1e9), mil = Math.floor((n % 1e9) / 1e6), mill = Math.floor((n % 1e6) / 1e3), rest = n % 1e3;
  if (bil) parts.push(`${below1000(bil, true)} milliard${bil > 1 ? 's' : ''}`);
  if (mil) parts.push(`${below1000(mil, true)} million${mil > 1 ? 's' : ''}`);
  if (mill) parts.push(mill === 1 ? 'mille' : `${below1000(mill, false)} mille`);
  if (rest) parts.push(below1000(rest, true));
  return parts.join(' ');
}
const NAMES = { MAD: ['dirham', 'dirhams', 'centime', 'centimes'], EUR: ['euro', 'euros', 'centime', 'centimes'], USD: ['dollar', 'dollars', 'cent', 'cents'], XOF: ['franc CFA', 'francs CFA', 'centime', 'centimes'], XAF: ['franc CFA', 'francs CFA', 'centime', 'centimes'], GBP: ['livre', 'livres', 'penny', 'pence'], CHF: ['franc', 'francs', 'centime', 'centimes'] };
export function amountInWords(value, code) {
  const v = Math.round(Math.abs(Number(value || 0)) * 100);
  const ent = Math.floor(v / 100), cts = v % 100;
  const [u1, up, c1, cp] = NAMES[code] || [code || '', code || '', 'centime', 'centimes'];
  let s = `${numberToFrench(ent)} ${ent > 1 ? up : u1}`.trim();
  if (cts) s += ` et ${numberToFrench(cts)} ${cts > 1 ? cp : c1}`;
  return s.charAt(0).toUpperCase() + s.slice(1);
}
