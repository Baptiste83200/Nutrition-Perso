// Base d'aliments : valeurs pour 100 g, à l'état indiqué.
// Les valeurs sont des moyennes proches des tables CIQUAL / USDA, arrondies.
// Pour les aliments qui changent de poids à la cuisson, les valeurs sont données CRUES
// et "ratio" = poids cuit / poids cru. Les valeurs cuites sont déduites (valeur crue / ratio).
// Colonnes : id, nom, catégorie, kcal, protéines, glucides, lipides, fibres, ratio (0 = pas de conversion), unité, poids de l'unité (g)

export const CATS = [
  ['fec', 'Féculents'],
  ['pro', 'Viandes, poissons, œufs'],
  ['lai', 'Produits laitiers'],
  ['leg', 'Légumes'],
  ['fru', 'Fruits'],
  ['gra', 'Graisses, noix, graines'],
  ['aut', 'Autres'],
];

const ROWS = [
  // Féculents (crus)
  ['riz-basmati', 'Riz basmati', 'fec', 350, 8.5, 77, 0.8, 1.3, 2.5],
  ['riz-complet', 'Riz complet', 'fec', 350, 7.5, 74, 2.7, 3.5, 2.4],
  ['creme-de-riz', 'Crème de riz (poudre)', 'fec', 360, 6.5, 80, 0.8, 1.0, 0],
  ['pates', 'Pâtes', 'fec', 355, 12.5, 72, 1.5, 3.0, 2.2],
  ['pates-completes', 'Pâtes complètes', 'fec', 340, 13, 63, 2.5, 8.0, 2.2],
  ['semoule', 'Semoule', 'fec', 360, 12, 73, 1.5, 3.5, 2.5],
  ['quinoa', 'Quinoa', 'fec', 368, 14, 64, 6, 7, 2.8],
  ['flocons-avoine', 'Flocons d’avoine', 'fec', 372, 13, 59, 7, 10, 0],
  ['pomme-de-terre', 'Pommes de terre', 'fec', 77, 2, 17, 0.1, 2, 1],
  ['patate-douce', 'Patate douce', 'fec', 86, 1.6, 20, 0.1, 3, 1],
  ['pain-complet', 'Pain complet', 'fec', 250, 9, 43, 3, 7, 0, 'tranche', 40],
  ['pain-blanc', 'Pain blanc', 'fec', 270, 9, 55, 1.5, 3, 0, 'tranche', 40],
  ['lentilles', 'Lentilles vertes', 'fec', 325, 24, 48, 1.5, 14, 2.8],
  ['pois-chiches', 'Pois chiches secs', 'fec', 364, 19, 61, 6, 17, 2.4],
  ['pois-chiches-conserve', 'Pois chiches en conserve (égouttés)', 'fec', 120, 7, 17, 2.5, 6, 0],
  ['haricots-rouges', 'Haricots rouges secs', 'fec', 330, 22, 50, 1.5, 15, 2.4],
  ['galette-riz', 'Galette de riz soufflé', 'fec', 387, 8, 82, 2.8, 2, 0, 'galette', 9],
  ['farine', 'Farine de blé', 'fec', 350, 10, 73, 1.2, 3.5, 0],
  ['tortilla', 'Tortilla de blé (wrap)', 'fec', 310, 8.5, 52, 7, 3, 0, 'wrap', 60],
  ['pain-burger', 'Pain à burger', 'fec', 270, 9, 48, 4, 2.5, 0, 'pain', 70],
  // Viandes, poissons, œufs
  ['poulet', 'Filet de poulet', 'pro', 118, 23.5, 0, 2.2, 0, 0.75],
  ['dinde', 'Escalope de dinde', 'pro', 105, 24, 0, 1, 0, 0.75],
  ['boeuf-5', 'Bœuf haché 5 % MG', 'pro', 125, 21, 0, 5, 0, 0.75],
  ['boeuf-15', 'Bœuf haché 15 % MG', 'pro', 215, 18, 0, 16, 0, 0.75],
  ['steak', 'Steak (rumsteck)', 'pro', 130, 22, 0, 4.5, 0, 0.75],
  ['porc', 'Filet mignon de porc', 'pro', 120, 22, 0, 3.5, 0, 0.75],
  ['jambon', 'Jambon blanc', 'pro', 110, 19, 1, 3, 0, 0, 'tranche', 35],
  ['saumon', 'Pavé de saumon', 'pro', 200, 20, 0, 13, 0, 0.8],
  ['cabillaud', 'Dos de cabillaud', 'pro', 80, 18, 0, 0.7, 0, 0.85],
  ['thon', 'Thon au naturel (égoutté)', 'pro', 110, 25, 0, 1, 0, 0, 'boîte', 110],
  ['sardines', 'Sardines à l’huile (égouttées)', 'pro', 200, 24, 0, 11, 0, 0],
  ['crevettes', 'Crevettes cuites', 'pro', 90, 19, 0, 1.2, 0, 0],
  ['oeuf', 'Œuf entier', 'pro', 143, 12.5, 0.7, 10, 0, 0, 'œuf', 55],
  ['blanc-oeuf', 'Blanc d’œuf', 'pro', 48, 10.5, 0.7, 0.2, 0, 0, 'blanc', 33],
  // Produits laitiers
  ['fromage-blanc-0', 'Fromage blanc 0 %', 'lai', 46, 7.5, 4, 0.2, 0, 0],
  ['skyr', 'Skyr nature', 'lai', 57, 10, 4, 0.2, 0, 0],
  ['yaourt', 'Yaourt nature', 'lai', 55, 4.5, 6, 1.5, 0, 0, 'pot', 125],
  ['lait', 'Lait demi-écrémé', 'lai', 46, 3.2, 4.8, 1.6, 0, 0],
  ['emmental', 'Emmental râpé', 'lai', 380, 28, 1, 29, 0, 0],
  ['mozzarella', 'Mozzarella', 'lai', 245, 18, 1, 18, 0, 0],
  ['cheddar', 'Cheddar (tranche)', 'lai', 350, 23, 1, 28, 0, 0, 'tranche', 20],
  ['parmesan', 'Parmesan', 'lai', 400, 36, 0, 28, 0, 0],
  ['whey', 'Whey (optionnelle)', 'lai', 380, 80, 6, 5, 0, 0, 'dose', 30],
  // Légumes
  ['brocoli', 'Brocolis', 'leg', 34, 2.8, 4, 0.4, 2.6, 0],
  ['haricots-verts', 'Haricots verts', 'leg', 31, 1.8, 5, 0.2, 3.4, 0],
  ['carotte', 'Carottes', 'leg', 36, 0.8, 7.5, 0.2, 2.8, 0],
  ['courgette', 'Courgettes', 'leg', 17, 1.2, 2, 0.3, 1, 0],
  ['tomate', 'Tomates', 'leg', 18, 0.9, 3, 0.2, 1.2, 0],
  ['tomates-concassees', 'Tomates concassées (conserve)', 'leg', 25, 1.3, 4, 0.2, 1.5, 0],
  ['epinards', 'Épinards', 'leg', 23, 2.9, 1.5, 0.4, 2.5, 0],
  ['poivron', 'Poivrons', 'leg', 30, 1, 5.5, 0.3, 2, 0],
  ['champignons', 'Champignons de Paris', 'leg', 22, 3, 1, 0.3, 2, 0],
  ['oignon', 'Oignons', 'leg', 40, 1.1, 8.5, 0.1, 1.7, 0],
  ['salade', 'Salade verte', 'leg', 15, 1.4, 1.5, 0.2, 1.5, 0],
  ['concombre', 'Concombre', 'leg', 12, 0.6, 2, 0.1, 0.7, 0],
  ['chou-fleur', 'Chou-fleur', 'leg', 25, 2, 3, 0.3, 2.5, 0],
  ['petits-pois', 'Petits pois surgelés', 'leg', 70, 5, 10, 0.4, 5, 0],
  ['legumes-surgeles', 'Légumes surgelés (mélange)', 'leg', 40, 2, 6, 0.4, 3, 0],
  // Fruits
  ['banane', 'Banane', 'fru', 90, 1.1, 20, 0.3, 2, 0, 'banane', 110],
  ['pomme', 'Pomme', 'fru', 52, 0.3, 12, 0.2, 2.4, 0, 'pomme', 150],
  ['orange', 'Orange', 'fru', 47, 0.9, 10, 0.2, 2.4, 0, 'orange', 150],
  ['fruits-rouges', 'Fruits rouges surgelés', 'fru', 45, 1, 8, 0.4, 4, 0],
  ['compote', 'Compote sans sucre ajouté', 'fru', 45, 0.3, 10, 0.2, 1.5, 0],
  ['avocat', 'Avocat', 'fru', 160, 2, 2, 15, 6.7, 0, 'avocat', 150],
  // Graisses, noix, graines
  ['huile-olive', 'Huile d’olive', 'gra', 900, 0, 0, 100, 0, 0, 'c. à soupe', 10],
  ['beurre', 'Beurre', 'gra', 740, 0.7, 0.5, 82, 0, 0],
  ['amandes', 'Amandes', 'gra', 620, 21, 6, 53, 10, 0],
  ['noix', 'Noix', 'gra', 690, 15, 7, 66, 6.5, 0],
  ['cacahuetes', 'Cacahuètes', 'gra', 590, 26, 8, 49, 8, 0],
  ['beurre-cacahuete', 'Beurre de cacahuète', 'gra', 600, 25, 12, 50, 6, 0, 'c. à soupe', 16],
  ['chia', 'Graines de chia', 'gra', 486, 17, 8, 31, 34, 0],
  // Autres
  ['cacao', 'Cacao en poudre non sucré', 'aut', 230, 20, 12, 14, 30, 0, 'c. à soupe', 8],
  ['chocolat-noir', 'Chocolat noir 70 %', 'aut', 570, 8, 36, 40, 11, 0, 'carré', 5],
  ['miel', 'Miel', 'aut', 320, 0.3, 80, 0, 0, 0, 'c. à soupe', 20],
  ['sucre', 'Sucre', 'aut', 400, 0, 100, 0, 0, 0],
];

export const FOODS = ROWS.map(([id, name, cat, kcal, p, g, l, f, ratio, unit, unitG]) => ({
  id, name, cat, kcal, p, g, l, f, ratio: ratio || 0, unit: unit || null, unitG: unitG || null, custom: false,
}));

export const FOOD_BY_ID = Object.fromEntries(FOODS.map((x) => [x.id, x]));

// Valeurs pour 100 g à l'état demandé ('cru' ou 'cuit'). 'tel' = pas de conversion.
export function per100(food, state) {
  if (!food.ratio || state !== 'cuit') return { kcal: food.kcal, p: food.p, g: food.g, l: food.l, f: food.f };
  const r = food.ratio;
  return { kcal: food.kcal / r, p: food.p / r, g: food.g / r, l: food.l / r, f: food.f / r };
}

// Macros pour une pesée donnée (grammes) dans l'état donné.
export function macrosFor(food, grams, state) {
  const v = per100(food, state);
  const k = grams / 100;
  return { kcal: v.kcal * k, p: v.p * k, g: v.g * k, l: v.l * k, f: v.f * k };
}

// Convertit un poids d'un état à l'autre.
export function convertGrams(food, grams, from, to) {
  if (!food.ratio || from === to) return grams;
  return from === 'cru' ? grams * food.ratio : grams / food.ratio;
}
