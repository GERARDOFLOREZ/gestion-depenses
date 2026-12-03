// Quand on change d'espace, tout l'arbre repart de zéro (voir SpaceGate). Ce petit relais
// permet de dire « ouvre l'onglet X dans le nouvel espace » sans rien garder des données de l'ancien.
let pending = null;
export const setPendingTab = (tab) => { pending = tab; };
export const takePendingTab = () => { const tab = pending; pending = null; return tab; };
