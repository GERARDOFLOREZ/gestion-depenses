# Suivi — Stock, pertes, fiches recettes (branche `feature/stock`)
Décisions de Gérard (27 déc) : stock = produits finis + matières premières ; sorties AUTOMATIQUES à chaque vente ; pertes = quantité + valeur + motif, alerte au-delà d'un seuil, et ligne « Coût des pertes » à côté du résultat (indicateur séparé, PAS une dépense en plus : les achats sont déjà des dépenses, sinon double comptage ; le calcul comptable exact viendra avec la partie double) ; recettes = coût de revient + marge + prix conseillé.
Règles permanentes : design existant intact ; visible seulement en mode entreprise (propriétaire) ; aucune devise mélangée ; Perso/CESAM jamais concernés ; une étape = un commit + push + mise à jour de ce fichier ; préversion + captures puis ATTENDRE « publie ».
Modèle : `stock_items` (nom, type matière/produit fini/marchandise, unité, quantité en stock, coût moyen pondéré, seuil d'alerte, produit lié pour les ventes, mode de sortie : lui-même ou par recette) ; `stock_moves` (achat, vente, perte, production, consommation, ajustement : quantité signée + coût + motif) ; `recipe_lines` (produit fini ← matières, quantités pour un lot, portions par lot). Toutes les écritures par fonctions sécurisées (atomiques) ; le stock n'est jamais négatif sans avertissement.
- [ ] H1 SQL v46 : tables + fonctions (entrée/achat avec coût moyen, ajustement, perte, production) + dry-run + rollback
- [ ] H2 Page Stock : liste, ajout d'article, entrée d'achat, ajustement/inventaire, alerte stock bas
- [ ] H3 Pertes : saisie (quantité, motif), valeur, % des ventes, seuil d'alerte réglable, ligne « Coût des pertes »
- [ ] H4 Fiches recettes : lignes, coût par portion, marge %, prix conseillé
- [ ] H5 Sortie automatique à chaque vente (produit lié ; par recette si besoin) + production en lots
- [ ] H6 Valeur du stock, rapport pertes, export Excel
- [ ] H7 Tests, régression, advisors, préversion + captures
## Journal
