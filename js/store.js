// État de l'app, sauvegardé dans le stockage local de l'iPhone.
import { ymd } from './calc.js';

const KEY = 'nutriperso:v1';

export const defaultState = () => ({
  v: 1,
  profile: {
    setup: false, sex: 'H', age: 22, weight: 78, height: 180, bodyFat: null,
    activity: 1.55, deficit: 10, meals: 4, protKg: 2.0, fatKg: 0.9, fiber: 30, theme: 'mountain', skinV: 2, stepGoal: 8000,
  },
  week: [
    { type: 'muscu', label: 'Push · haut du corps' },
    { type: 'muscu', label: 'Pull · dos et biceps' },
    { type: 'course', label: 'Course 5 à 10 km' },
    { type: 'muscu', label: 'Legs · jambes' },
    { type: 'leger', label: 'Sport plaisir' },
    { type: 'course', label: 'Course 5 à 10 km' },
    { type: 'leger', label: 'Sport plaisir' },
  ],
  overrides: {},      // { 'YYYY-MM-DD': { type } }
  excluded: ['endives'],
  customFoods: [],    // aliments scannés ou créés
  log: {},            // { date: [ {id, slot, name, kcal, p, g, l, f, src} ] }
  weights: {},        // { date: kg }
  plans: {},          // { date: { meals, slots: [{slot, rid}] } }
  shopChecked: {},    // { 'foodId': true }
  shopExtra: [],      // [{ id, name, done }]
  composer: { name: 'Mon plat', items: [] },
  checkins: {},       // { date: { sleepH, sleepQ, energy, soreness, stress, rhr, hrv, steps, note } }
  workouts: {},       // { date: [ {id, type, label, min, rpe, km, notes} ] }
  goals: [],          // [ {id, kind, text, date, target} ]
  notes: [],          // [ {id, date, kind, text} ] : ce que le coach retient
});

function merge(base, saved) {
  if (!saved || typeof saved !== 'object') return base;
  const out = { ...base, ...saved };
  out.profile = { ...base.profile, ...(saved.profile || {}) };
  // Nouveau décor (version 2) : une seule fois, on passe les anciennes sauvegardes sur « Montagne ».
  if (!saved.profile || saved.profile.skinV !== 2) { out.profile.theme = 'mountain'; out.profile.skinV = 2; }
  return out;
}

let state = defaultState();
const listeners = new Set();
let storageOk = true;

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) state = merge(defaultState(), JSON.parse(raw));
  } catch (e) { storageOk = false; }
  return state;
}
export const getState = () => state;
export const hasStorage = () => storageOk;

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); storageOk = true; } catch (e) { storageOk = false; }
}
export function update(fn, { silent = false } = {}) {
  fn(state);
  save();
  if (!silent) listeners.forEach((l) => l(state));
}
export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

export function replaceState(next) {
  state = merge(defaultState(), next);
  save();
  listeners.forEach((l) => l(state));
}
export function resetAll() {
  state = defaultState();
  try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
  listeners.forEach((l) => l(state));
}

export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
export const today = () => ymd(new Date());
