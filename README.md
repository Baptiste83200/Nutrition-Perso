# Nutrition Perso

Application personnelle pour sportif, installable sur l'écran d'accueil de l'iPhone (PWA, sans App Store).

- Calcul du métabolisme de base (Mifflin-St Jeor, ou Katch-McArdle si le % de masse grasse est connu), dépense totale, déficit au choix
- Objectifs adaptés au jour : musculation, course, sport plaisir (moyenne de la semaine respectée)
- Aliments avec macros et fibres, conversion cru / cuit, composeur de plat
- Repas suggérés en 3 ou 4 repas par jour, portions ajustées aux objectifs, bibliothèque de recettes
- Journal du jour, ajout rapide de calories, liste de courses en poids crus, suivi du poids
- Scan de code-barres (Open Food Facts), les produits scannés sont enregistrés dans la base locale
- **Coach vocal (bêta)** : bouton micro flottant. Tu parles, l'agent (Gemini, offre gratuite) pose les questions qui manquent (cru ou cuit, quantité…), enregistre dans le journal, répond à voix haute et fait les bilans. Clé API gratuite à coller une fois (aistudio.google.com/apikey), stockée uniquement sur l'appareil
- Thème clair, sombre ou automatique, fonctionne hors ligne
- Données stockées uniquement sur l'appareil, avec export / import de sauvegarde

## Installer sur iPhone
1. Ouvrir l'adresse de l'application dans Safari.
2. Partager, puis « Sur l'écran d'accueil ».

## Développement
Aucun outil de build : ouvrir `index.html` via un serveur statique (`python3 -m http.server`).
Après une modification, incrémenter `CACHE` dans `sw.js` pour forcer la mise à jour du mode hors ligne.

Les valeurs nutritionnelles de `js/foods.js` sont des moyennes proches des tables CIQUAL, à titre indicatif.
