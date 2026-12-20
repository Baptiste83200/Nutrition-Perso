// Calculs d'athlète : charge d'entraînement, fraîcheur, score de forme, volume. Fonctions pures, sans écran.
import { addDays, parseYmd, ymd, weekdayIndex, clamp, DAY_TYPES, dayTypeOf, targetsFor, sumLog } from './calc.js';

export const WORKOUT_TYPES = {
  muscu: 'Musculation', course: 'Course', velo: 'Vélo', natation: 'Natation', marche: 'Marche', autre: 'Autre',
};
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const nums = (a) => a.filter((v) => typeof v === 'number' && Number.isFinite(v));

// ---------- Charge d'entraînement (durée × effort ressenti) ----------
export const sessionLoad = (w) => (Number(w.min) || 0) * (Number(w.rpe) || 5);
export const dayLoad = (state, d) => (state.workouts?.[d] || []).reduce((a, w) => a + sessionLoad(w), 0);

// Série sur N jours jusqu'à `end` : charge du jour, charge aiguë (moyenne 7 j) et chronique (moyenne 28 j).
// La moyenne chronique n'utilise que les jours depuis la première séance, pour ne pas fausser le début.
export function loadSeries(state, end, days = 84) {
  const start = addDays(end, -(days - 1));
  const first = Object.keys(state.workouts || {}).filter((d) => (state.workouts[d] || []).length).sort()[0] || '9999';
  const loads = Array.from({ length: days }, (_, i) => { const d = addDays(start, i); return { d, load: d < first ? 0 : dayLoad(state, d), live: d >= first }; });
  return loads.map((x, i) => {
    const win = (n) => loads.slice(Math.max(0, i - n + 1), i + 1).filter((y) => y.live);
    const a7 = win(7); const c28 = win(28);
    return { d: x.d, load: x.load, atl: a7.length ? a7.reduce((s2, y) => s2 + y.load, 0) / 7 : 0, ctl: c28.length ? c28.reduce((s2, y) => s2 + y.load, 0) / c28.length : 0, n: c28.length };
  });
}
// Rapport charge récente / charge habituelle : < 0,8 frais, 0,8 à 1,3 optimal, > 1,3 chargé.
export function formState(state, end) {
  const s = loadSeries(state, end, 84); const last = s[s.length - 1];
  if (last.n < 14 || last.ctl < 5) return { ratio: null, label: 'Pas assez de séances', tone: 'na', atl: last.atl, ctl: last.ctl };
  const ratio = last.atl / last.ctl;
  const label = ratio < 0.8 ? 'Frais' : ratio <= 1.3 ? 'Optimal' : ratio <= 1.5 ? 'Chargé' : 'Surcharge';
  const tone = ratio <= 1.3 ? 'good' : ratio <= 1.5 ? 'warn' : 'bad';
  return { ratio, label, tone, atl: last.atl, ctl: last.ctl };
}

// ---------- Bilans du matin ----------
export const checkinOf = (state, d) => state.checkins?.[d] || null;
function baseline(state, key, end, win = 28, minPts = 5) {
  const vals = []; for (let i = 1; i <= win; i++) { const v = state.checkins?.[addDays(end, -i)]?.[key]; if (typeof v === 'number') vals.push(v); }
  return vals.length >= minPts ? avg(vals) : null;
}

// Score de forme 0 à 100, avec les éléments qui le composent. Null s'il n'y a pas de bilan du jour.
export function readiness(state, d) {
  const c = checkinOf(state, d); if (!c) return { score: null, drivers: [], missing: true };
  const parts = []; const drivers = [];
  const add = (w, s) => { parts.push([w, clamp(s, 0, 100)]); };
  if (typeof c.sleepH === 'number') { add(0.30, ((c.sleepH - 4) / 4) * 100 + (typeof c.sleepQ === 'number' ? (c.sleepQ - 3) * 8 : 0)); }
  if (typeof c.energy === 'number') add(0.20, ((c.energy - 1) / 4) * 100);
  if (typeof c.soreness === 'number') add(0.15, ((5 - c.soreness) / 4) * 100);
  if (typeof c.stress === 'number') add(0.10, ((5 - c.stress) / 4) * 100);
  const hb = baseline(state, 'hrv', d);
  if (typeof c.hrv === 'number' && hb) add(0.15, 100 - Math.max(0, ((hb - c.hrv) / hb) * 100) * 4);
  const rb = baseline(state, 'rhr', d);
  if (typeof c.rhr === 'number' && rb) add(0.10, 100 - Math.max(0, c.rhr - rb) * 8);
  const f = formState(state, d);
  if (f.ratio != null) add(0.20, f.ratio < 0.8 ? 85 : f.ratio <= 1.3 ? 90 : f.ratio <= 1.5 ? 60 : 35);
  if (!parts.length) return { score: null, drivers: [], missing: true };
  const tw = parts.reduce((a, p) => a + p[0], 0);
  const score = Math.round(parts.reduce((a, p) => a + p[0] * p[1], 0) / tw);
  if (typeof c.hrv === 'number') drivers.push({ k: 'VFC', v: `${Math.round(c.hrv)} ms`, note: hb ? `${c.hrv >= hb ? '+' : '−'}${Math.abs(Math.round(c.hrv - hb))} vs habituel` : '' });
  if (typeof c.rhr === 'number') drivers.push({ k: 'FC repos', v: `${Math.round(c.rhr)} bpm`, note: rb ? `${c.rhr >= rb ? '+' : '−'}${Math.abs(Math.round(c.rhr - rb))}` : '' });
  if (typeof c.sleepH === 'number') drivers.push({ k: 'Sommeil', v: fmtH(c.sleepH), note: typeof c.sleepQ === 'number' ? `qualité ${c.sleepQ}/5` : '' });
  if (typeof c.energy === 'number') drivers.push({ k: 'Énergie', v: `${c.energy}/5`, note: '' });
  if (typeof c.soreness === 'number') drivers.push({ k: 'Courbatures', v: `${c.soreness}/5`, note: '' });
  drivers.push({ k: 'Forme (charge)', v: f.label, note: f.ratio != null ? `ratio ${f.ratio.toFixed(2).replace('.', ',')}` : '' });
  return { score, drivers, missing: false, form: f };
}
export function readinessLabel(score) {
  if (score == null) return { tone: 'na', short: 'En attente', headline: ['Dis-moi comment tu te sens.', 'Fais ton bilan du matin.'] };
  if (score >= 75) return { tone: 'good', short: 'Excellent', headline: ['Tu es prêt à performer.', `Forme : ${score}.`] };
  if (score >= 55) return { tone: 'good', short: 'Normal', headline: ['Ta récupération est sur la bonne voie.', `Forme : ${score}.`] };
  if (score >= 35) return { tone: 'warn', short: 'À surveiller', headline: ['Ton corps demande de l’attention.', `Forme : ${score}.`] };
  return { tone: 'bad', short: 'Repos', headline: ['Aujourd’hui, on récupère.', `Forme : ${score}.`] };
}
export function fmtH(h) { const t = Math.round(h * 60); return `${Math.floor(t / 60)} h ${String(t % 60).padStart(2, '0')}`; }

// ---------- Volumes ----------
export const weekStart = (d) => addDays(d, -weekdayIndex(d));
export function weeklyHours(state, end, weeks = 6) {
  const ws = weekStart(end); const out = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const s = addDays(ws, -7 * w); let min = 0; let n = 0;
    for (let i = 0; i < 7; i++) (state.workouts?.[addDays(s, i)] || []).forEach((x) => { min += Number(x.min) || 0; n++; });
    out.push({ start: s, hours: min / 60, sessions: n });
  }
  return out;
}
export function recentWorkouts(state, limit = 8) {
  const out = [];
  Object.keys(state.workouts || {}).sort().reverse().forEach((d) => (state.workouts[d] || []).slice().reverse().forEach((w) => { if (out.length < limit) out.push({ ...w, date: d }); }));
  return out;
}
export function series(state, key, end, days = 14) {
  return Array.from({ length: days }, (_, i) => { const d = addDays(end, -(days - 1 - i)); const v = state.checkins?.[d]?.[key]; return { d, v: typeof v === 'number' ? v : null }; });
}
export function sleepAverage(state, end, days = 7) { return avg(nums(series(state, 'sleepH', end, days).map((x) => x.v))); }

// ---------- Objectifs ----------
export function nextGoal(state, today) {
  const g = (state.goals || []).filter((x) => x.date && x.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!g) return null;
  const days = Math.round((parseYmd(g.date) - parseYmd(today)) / 86400000);
  return { ...g, days };
}

// ---------- Rythme du jour (liste de choses à faire, cochées selon les données) ----------
export function rhythm(state, d) {
  const tg = targetsFor(state, d); const ents = state.log?.[d] || []; const tot = sumLog(ents);
  const planned = DAY_TYPES[tg.type].name;
  const done = (state.workouts?.[d] || []).length > 0;
  const items = [
    { k: 'checkin', label: 'Bilan du matin', done: !!checkinOf(state, d), act: 'checkin' },
    { k: 'workout', label: `Séance prévue : ${planned}`, done, act: 'addworkout' },
    { k: 'prot', label: `${Math.round(tg.p)} g de protéines`, done: tot.p >= tg.p * 0.95, detail: `${Math.round(tot.p)} g` },
    { k: 'kcal', label: `${tg.kcal} kcal`, done: tot.kcal >= tg.kcal * 0.9 && tot.kcal <= tg.kcal * 1.1, detail: `${Math.round(tot.kcal)} kcal` },
    { k: 'steps', label: `${(state.profile?.stepGoal || 8000).toLocaleString('fr-FR')} pas`, done: (state.checkins?.[d]?.steps ?? 0) >= (state.profile?.stepGoal || 8000), detail: state.checkins?.[d]?.steps != null ? `${Math.round(state.checkins[d].steps).toLocaleString('fr-FR')}` : '', act: 'healthimport' },
    { k: 'weight', label: 'Pesée du matin', done: state.weights?.[d] != null, act: 'addweight' },
  ];
  return items;
}

// ---------- Mémoire ----------
export function memoryCounts(state) {
  const workouts = Object.values(state.workouts || {}).reduce((a, x) => a + x.length, 0);
  const meals = Object.values(state.log || {}).reduce((a, x) => a + x.length, 0);
  const weights = Object.keys(state.weights || {}).length; const checkins = Object.keys(state.checkins || {}).length;
  const notes = (state.notes || []).length; const goals = (state.goals || []).length;
  return { workouts, meals, weights, checkins, notes, goals, total: workouts + meals + weights + checkins + notes + goals };
}
export const ymdOf = ymd;
