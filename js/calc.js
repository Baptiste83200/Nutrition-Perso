// Calculs : métabolisme, objectifs du jour, recettes mises à l'échelle, plan de repas, courses.
import { FOODS, FOOD_BY_ID, macrosFor, per100 } from './foods.js';
import { RECIPES, RECIPE_BY_ID } from './recipes.js';

// ---------- Utilitaires ----------
export const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
export const pad2 = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
// 0 = lundi … 6 = dimanche
export const weekdayIndex = (s) => (parseYmd(s).getDay() + 6) % 7;
export const DAYS_LONG = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
export const DAYS_SHORT = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
export const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const fmtDateLong = (s) => { const d = parseYmd(s); return `${cap(DAYS_LONG[weekdayIndex(s)])} ${d.getDate()} ${MONTHS[d.getMonth()]}`; };
export const fmtDateShort = (s) => { const d = parseYmd(s); return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 4)}.`; };

const nf0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1, minimumFractionDigits: 0 });
const nf1f = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
export const n0 = (v) => nf0.format(Math.round(v || 0)).replace(/ /g, ' ');
export const n1 = (v) => nf1.format(Math.round((v || 0) * 10) / 10).replace(/ /g, ' ');
export const n1f = (v) => nf1f.format(v || 0);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const roundTo = (v, step) => Math.round(v / step) * step;

export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------- Types de jour ----------
export const DAY_TYPES = {
  muscu: { name: 'Musculation', short: 'Muscu', factor: 1.02, color: 'p' },
  course: { name: 'Course à pied', short: 'Course', factor: 1.045, color: 'l' },
  leger: { name: 'Sport plaisir', short: 'Plaisir', factor: 0.93, color: 'f' },
};
export const ACTIVITIES = [
  { v: 1.2, name: 'Sédentaire', desc: 'Peu ou pas de sport' },
  { v: 1.375, name: 'Légère', desc: '1 à 3 séances par semaine' },
  { v: 1.55, name: 'Modérée', desc: '3 à 5 séances par semaine' },
  { v: 1.725, name: 'Intense', desc: '6 à 7 séances par semaine' },
];
export const DEFICITS = [-5, 0, 5, 10, 15, 20]; // % ; négatif = surplus

// ---------- Métabolisme ----------
export function bmr(p) {
  if (p.bodyFat && p.bodyFat > 3 && p.bodyFat < 60) { // Katch-McArdle
    return 370 + 21.6 * p.weight * (1 - p.bodyFat / 100);
  }
  const base = 10 * p.weight + 6.25 * p.height - 5 * p.age;
  return base + (p.sex === 'H' ? 5 : -161);
}
export const tdee = (p) => bmr(p) * p.activity;
export const baseTarget = (p) => tdee(p) * (1 - p.deficit / 100);

// Facteur de chaque type de jour, normalisé pour que la moyenne de la semaine vaille 1.
export function dayFactor(state, type) {
  const w = state.week.map((d) => DAY_TYPES[d.type].factor);
  const mean = w.reduce((a, b) => a + b, 0) / w.length;
  return DAY_TYPES[type].factor / mean;
}
export function dayTypeOf(state, date) {
  return state.overrides[date]?.type || state.week[weekdayIndex(date)].type;
}
export function targetsFor(state, date) {
  const p = effectiveProfile(state);
  const type = dayTypeOf(state, date);
  const kcal = Math.round((baseTarget(p) * dayFactor(state, type)) / 10) * 10;
  const prot = Math.round(p.protKg * p.weight);
  const fat = Math.round(p.fatKg * p.weight);
  const carb = Math.max(0, Math.round((kcal - prot * 4 - fat * 9) / 4));
  return { type, kcal, p: prot, g: carb, l: fat, f: p.fiber };
}
// Le poids du profil suit la dernière pesée enregistrée.
export function effectiveProfile(state) {
  const p = { ...state.profile };
  const dates = Object.keys(state.weights).sort();
  if (dates.length) p.weight = state.weights[dates[dates.length - 1]];
  return p;
}

// ---------- Repas ----------
export function slotsFor(meals) {
  return meals === 3
    ? [['pd', 'Petit-déjeuner', 0.30], ['dj', 'Déjeuner', 0.40], ['di', 'Dîner', 0.30]]
    : [['pd', 'Petit-déjeuner', 0.25], ['dj', 'Déjeuner', 0.30], ['co', 'Collation', 0.15], ['di', 'Dîner', 0.30]];
}
export const SLOT_NAMES = { pd: 'Petit-déjeuner', dj: 'Déjeuner', co: 'Collation', di: 'Dîner' };

// ---------- Aliments (base + perso) ----------
export function makeFoodLookup(state) {
  const custom = Object.fromEntries((state.customFoods || []).map((f) => [f.id, f]));
  return (id) => custom[id] || FOOD_BY_ID[id];
}
export const allFoods = (state) => [...(state.customFoods || []), ...FOODS];

export function isExcluded(state, text) {
  const t = norm(text);
  return (state.excluded || []).some((e) => { const x = norm(e); return x && (t.includes(x) || (x.endsWith('s') && t.includes(x.slice(0, -1)))); });
}

// ---------- Recettes ----------
export function recipeBase(recipe, getFood) {
  const t = { kcal: 0, p: 0, g: 0, l: 0, f: 0 };
  for (const [fid, g] of recipe.ing) {
    const food = getFood(fid);
    if (!food) continue;
    const m = macrosFor(food, g, 'cru');
    t.kcal += m.kcal; t.p += m.p; t.g += m.g; t.l += m.l; t.f += m.f;
  }
  return t;
}
export function scaledMacros(base, k) { return { kcal: base.kcal * k, p: base.p * k, g: base.g * k, l: base.l * k, f: base.f * k }; }

export function scaleFor(recipe, base, targetKcal, slot) {
  const [lo, hi] = slot === 'co' ? [0.5, 1.7] : [0.6, 1.5];
  return clamp(targetKcal / base.kcal, lo, hi);
}

export function recipeExcluded(state, recipe, getFood) {
  if (isExcluded(state, recipe.name)) return true;
  return recipe.ing.some(([fid]) => { const f = getFood(fid); return f && isExcluded(state, f.name); });
}

// Poids affiché pour un ingrédient (arrondi pratique en cuisine).
export function niceGrams(food, g) {
  if (food && food.unit && food.unitG && ['œuf', 'banane', 'pomme', 'orange', 'avocat', 'wrap', 'pain', 'pot', 'galette', 'boîte', 'blanc'].includes(food.unit)) {
    const n = Math.max(0.5, Math.round((g / food.unitG) * 2) / 2);
    return { g: Math.round(n * food.unitG), label: `${n1(n)} ${food.unit}${n > 1 && !food.unit.endsWith('s') ? 's' : ''}` };
  }
  const step = g < 30 ? 1 : 5;
  const v = Math.max(step, roundTo(g, step));
  return { g: v, label: `${v} g` };
}

// ---------- Plan du jour ----------
function poolFor(slot, state, getFood) {
  let list;
  if (slot === 'pd') list = RECIPES.filter((r) => r.slot === 'pd');
  else if (slot === 'co') list = RECIPES.filter((r) => r.slot === 'co' || (r.slot === 'pd' && r.tags.includes('rapide')));
  else list = RECIPES.filter((r) => r.slot === 'plat');
  return list.filter((r) => !recipeExcluded(state, r, getFood));
}

export function generateDay(state, date, { salt = '', only = null, previous = null } = {}) {
  const getFood = makeFoodLookup(state);
  const tg = targetsFor(state, date);
  const slots = slotsFor(state.profile.meals);
  const wd = weekdayIndex(date);
  const weekend = wd >= 5;
  const rand = rng(hashStr(date + salt + state.profile.meals));
  const out = previous ? previous.map((x) => ({ ...x })) : [];
  const used = new Set(out.map((x) => x.rid));
  const recent = new Set(); const neighbours = [];
  for (const off of [-3, -2, -1, 1, 2, 3]) {
    const pl = state.plans[addDays(date, off)];
    if (pl) pl.slots.forEach((s) => { if (Math.abs(off) <= 2) recent.add(s.rid); neighbours.push(s.rid); });
  }
  const ratio = tg.p / tg.kcal;
  for (const [slot, , pct] of slots) {
    if (only && slot !== only) continue;
    const pool = poolFor(slot, state, getFood);
    const target = tg.kcal * pct;
    const scored = pool.map((r) => {
      const base = recipeBase(r, getFood);
      let s = Math.abs(base.p / base.kcal - ratio * 1.15) * 10;
      s += Math.abs(Math.log(target / base.kcal)) * 0.6;
      if (used.has(r.id)) s += 5;
      const reusable = r.tags.includes('batch') || r.tags.includes('veille');
      if (reusable) {
        // Cuisine en batch : on reprend volontiers un plat des jours voisins, sans dépasser 3 fois.
        const occ = neighbours.filter((x) => x === r.id).length;
        s += occ === 0 ? 0 : occ < 3 ? -1.3 : 1.5;
      } else if (recent.has(r.id)) s += 0.4;
      if (r.tags.includes('plaisir')) s += weekend && slot === 'di' ? -0.5 : 1.5;
      if (r.tags.includes('batch') && !weekend) s -= 0.2;
      return { r, s: s + rand() * 0.5 };
    }).sort((a, b) => a.s - b.s);
    const pick = scored[Math.floor(rand() * Math.min(3, scored.length))]?.r;
    if (!pick) continue;
    const idx = out.findIndex((x) => x.slot === slot);
    const entry = { slot, rid: pick.id };
    if (idx >= 0) out[idx] = entry; else out.push(entry);
    used.add(pick.id);
  }
  const order = slots.map((s) => s[0]);
  out.sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot));
  return { meals: state.profile.meals, slots: out };
}

// Renvoie le plan du jour avec calories/échelles recalculées sur l'objectif courant.
export function resolvePlan(state, date) {
  const getFood = makeFoodLookup(state);
  const tg = targetsFor(state, date);
  const slots = slotsFor(state.profile.meals);
  const plan = state.plans[date];
  if (!plan || plan.meals !== state.profile.meals) return null;
  const items = [];
  for (const [slot, name, pct] of slots) {
    const e = plan.slots.find((x) => x.slot === slot);
    const recipe = e && RECIPE_BY_ID[e.rid];
    if (!recipe) continue;
    const base = recipeBase(recipe, getFood);
    const k = scaleFor(recipe, base, tg.kcal * pct, slot);
    items.push({ slot, name, pct, recipe, base, k, macros: scaledMacros(base, k), target: tg.kcal * pct });
  }
  return { targets: tg, items };
}

// ---------- Courses ----------
export function shoppingList(state, from, days = 7) {
  const getFood = makeFoodLookup(state);
  const totals = {};
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i);
    const r = resolvePlan(state, date);
    if (!r) continue;
    for (const it of r.items) {
      for (const [fid, g] of it.recipe.ing) {
        totals[fid] = (totals[fid] || 0) + g * it.k;
      }
    }
  }
  return Object.entries(totals).map(([fid, g]) => ({ food: getFood(fid), grams: g })).filter((x) => x.food);
}
export function fmtQty(food, grams) {
  const countUnits = ['œuf', 'banane', 'pomme', 'orange', 'avocat', 'wrap', 'pain', 'pot', 'galette', 'boîte', 'blanc'];
  if (food.unit && food.unitG && countUnits.includes(food.unit)) {
    const n = Math.ceil(grams / food.unitG - 0.05);
    return `${n} ${food.unit}${n > 1 && !food.unit.endsWith('s') ? 's' : ''}`;
  }
  if (grams >= 1000) return `${n1(Math.ceil(grams / 50) * 50 / 1000)} kg`;
  return `${Math.ceil(grams / 10) * 10} g`;
}

// ---------- Journal ----------
export const sumLog = (entries) => entries.reduce((a, e) => ({ kcal: a.kcal + e.kcal, p: a.p + e.p, g: a.g + e.g, l: a.l + e.l, f: a.f + e.f }), { kcal: 0, p: 0, g: 0, l: 0, f: 0 });

export function movingAverage(points, win = 7) {
  return points.map((pt, i) => {
    const sl = points.slice(Math.max(0, i - win + 1), i + 1);
    return { ...pt, avg: sl.reduce((a, b) => a + b.v, 0) / sl.length };
  });
}

export { per100, macrosFor };
