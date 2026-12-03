import { supabase } from '../lib/supabaseClient';

const BUCKET = 'receipts';
const MAX_BYTES = 5 * 1024 * 1024; // même limite que le stockage
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };

/** Réduit les grosses photos (téléphone) pour rester sous la limite ; les PDF sont gardés tels quels. */
async function shrinkImage(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
}

/** → { blob, type } ou { error: 'type' | 'size' } */
export async function prepareReceipt(file) {
  let blob = file;
  let type = file.type;
  if (type.startsWith('image/') && (file.size > 800 * 1024 || !ALLOWED.includes(type))) {
    try {
      blob = await shrinkImage(file);
      type = 'image/jpeg';
    } catch {
      return { error: 'type' };
    }
  }
  if (!blob || !ALLOWED.includes(type)) return { error: 'type' };
  if (blob.size > MAX_BYTES) return { error: 'size' };
  return { blob, type };
}

/** Envoie le justificatif sous « <espace>/<dépense>/<nom aléatoire> » ; renvoie le chemin enregistré. */
export async function uploadReceipt(spaceId, expenseId, file) {
  const prepared = await prepareReceipt(file);
  if (prepared.error) return { error: prepared.error };
  const path = `${spaceId}/${expenseId}/${crypto.randomUUID()}.${EXT[prepared.type]}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, prepared.blob, { contentType: prepared.type });
  return error ? { error: 'upload' } : { path };
}

export async function removeReceipt(path) {
  if (path) await supabase.storage.from(BUCKET).remove([path]);
}

/** Ouvre le justificatif dans un nouvel onglet (lien temporaire de 60 s : le fichier reste privé). */
export async function openReceipt(path) {
  const tab = window.open('', '_blank'); // ouvert tout de suite, sinon le navigateur bloque la fenêtre
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60);
  if (error || !data?.signedUrl) {
    tab?.close();
    return false;
  }
  if (tab) tab.location.href = data.signedUrl;
  else window.location.href = data.signedUrl;
  return true;
}
