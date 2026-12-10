// Règles des NOUVEAUX mots de passe (inscription, changement) : 8 caractères minimum, avec lettre, chiffre et symbole.
// La connexion n'est jamais bloquée par ces règles : les anciens mots de passe continuent de fonctionner.
export const PASSWORD_MIN = 8;
export function passwordProblem(pw) {
  if (pw.length < PASSWORD_MIN) return 'length';
  if (!/[A-Za-z]/.test(pw)) return 'weak';
  if (!/[0-9]/.test(pw)) return 'weak';
  if (!/[^A-Za-z0-9]/.test(pw)) return 'weak';
  return null;
}
