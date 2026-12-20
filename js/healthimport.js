// Import des données Santé / montre : un raccourci iPhone copie un texte, l'app le lit.
// Format (une valeur par ligne, virgules ou points acceptés) :
//   date=2026-12-20
//   pas=8234
//   sommeil=7,2          (heures, ou minutes si > 24)
//   fc_repos=48
//   vfc=65
//   seance=Course à pied;45;8,2;7     (type ; durée ; distance km ; effort 1 à 10, facultatif)
// Un JSON équivalent est aussi accepté.
import { getState, update, uid, today } from './store.js';
import { norm, ymd } from './calc.js';

export function typeOf(raw) {
  const t = norm(String(raw || ''));
  if (/cour|run|jog|trail/.test(t)) return 'course';
  if (/muscu|strength|weight|force|fonction|crossfit|hiit|gym|renfo|pilates|yoga/.test(t)) return 'muscu';
  if (/velo|cycl|bike|spinning/.test(t)) return 'velo';
  if (/nata|swim|piscine/.test(t)) return 'natation';
  if (/march|walk|randon|hik/.test(t)) return 'marche';
  return 'autre';
}
const DEFAULT_RPE = { course: 6, muscu: 6, velo: 5, natation: 5, marche: 3, autre: 5 };
const toNum = (v) => { const x = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.').replace(/[^\d.\-]/g, '')); return Number.isFinite(x) ? x : null; };
function toMinutes(v) {
  const s = String(v ?? '').trim();
  if (/^\d+:\d{2}(:\d{2})?$/.test(s)) { const p = s.split(':').map(Number); return p.length === 3 ? p[0] * 60 + p[1] + p[2] / 60 : p[0] + p[1] / 60; }
  const n = toNum(s); if (n == null) return null;
  return /h\b|heure/i.test(s) && !/min/i.test(s) ? n * 60 : n;
}
const validDate = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? d : null);
function frDate(s) { const m = String(s).match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/); if (!m) return null; const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]); return `${y}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`; }

// Renvoie { days: { date: {...} }, workouts: [...], issues: [...] }.
export function parseHealthText(text) {
  const out = { days: {}, workouts: [], issues: [] }; const t = String(text || '').trim();
  if (!t) return out;
  const day = (d) => (out.days[d] ||= {});
  if (t.startsWith('{') || t.startsWith('[')) {
    try {
      const j = JSON.parse(t); const arr = Array.isArray(j) ? j : j.days || [j];
      arr.forEach((x) => { const d = validDate(x.date) || today(); put(day(d), 'steps', x.steps ?? x.pas); put(day(d), 'sleepH', sleepH(x.sleep ?? x.sommeil)); put(day(d), 'rhr', x.rhr ?? x.fc_repos); put(day(d), 'hrv', x.hrv ?? x.vfc); (x.workouts || x.seances || []).forEach((w) => addWorkout(d, w.type, w.minutes ?? w.min ?? w.duree, w.km ?? w.distance, w.rpe, w.label)); });
      return out;
    } catch (e) { out.issues.push('JSON illisible'); return out; }
  }
  let cur = today();
  t.split(/\r?\n/).forEach((line) => {
    const m = line.match(/^\s*([\p{L}_ ]+?)\s*[=:]\s*(.+?)\s*$/u); if (!m) return;
    const k = norm(m[1]).replace(/[^a-z]/g, ''); const v = m[2];
    if (k === 'date') { const d = validDate(v) || frDate(v); if (d) cur = d; else out.issues.push(`Date ignorée : ${v}`); }
    else if (k === 'pas' || k === 'steps') put(day(cur), 'steps', v);
    else if (k === 'sommeil' || k === 'sleep') put(day(cur), 'sleepH', sleepH(v));
    else if (k === 'fcrepos' || k === 'rhr' || k === 'frequencerepos') put(day(cur), 'rhr', v);
    else if (k === 'vfc' || k === 'hrv') put(day(cur), 'hrv', v);
    else if (k === 'seance' || k === 'workout' || k === 'entrainement') { const p = v.split(';').map((x) => x.trim()); addWorkout(cur, p[0], p[1], p[2], p[3], null); }
  });
  function addWorkout(d, type, dur, km, rpe, label) {
    const min = toMinutes(dur); if (!(min > 0)) { out.issues.push(`Séance ignorée (durée) : ${type}`); return; }
    let k = toNum(km); if (k != null && k > 200) k /= 1000; // mètres -> km
    const ty = typeOf(type); const r = toNum(rpe);
    out.workouts.push({ date: d, type: ty, min: Math.round(min), km: k > 0 ? Math.round(k * 10) / 10 : null, rpe: r >= 1 && r <= 10 ? r : DEFAULT_RPE[ty], rpeEst: !(r >= 1 && r <= 10), label: label || String(type || '').trim() || ty });
  }
  function put(o, k, v) { const n = typeof v === 'number' ? v : toNum(v); if (n != null && Number.isFinite(n)) o[k] = n; }
  function sleepH(v) { const n = typeof v === 'number' ? v : toNum(v); if (n == null) return null; return n > 24 ? Math.round((n / 60) * 100) / 100 : n; }
  // Nettoyage : valeurs absurdes écartées.
  Object.entries(out.days).forEach(([d, o]) => {
    if (o.steps != null && !(o.steps >= 0 && o.steps <= 80000)) { delete o.steps; out.issues.push(`Pas invalides le ${d}`); } else if (o.steps != null) o.steps = Math.round(o.steps);
    if (o.sleepH != null && !(o.sleepH > 0 && o.sleepH <= 16)) { delete o.sleepH; out.issues.push(`Sommeil invalide le ${d}`); }
    if (o.rhr != null && !(o.rhr >= 30 && o.rhr <= 120)) delete o.rhr;
    if (o.hrv != null && !(o.hrv >= 5 && o.hrv <= 300)) delete o.hrv;
    if (!Object.keys(o).length) delete out.days[d];
  });
  return out;
}

// Applique l'import sans écraser les réponses du bilan du matin (énergie, courbatures…).
export function applyHealth(parsed) {
  let nDays = 0; let nWork = 0; let nDup = 0;
  update((s) => {
    Object.entries(parsed.days).forEach(([d, o]) => { s.checkins[d] = { ...(s.checkins[d] || {}), ...o }; nDays++; });
    parsed.workouts.forEach((w) => {
      const id = `imp-${w.date}-${w.type}-${w.min}`;
      const list = (s.workouts[w.date] ||= []);
      if (list.some((x) => x.id === id || (x.type === w.type && Math.abs(x.min - w.min) <= 2))) { nDup++; return; }
      list.push({ id, type: w.type, label: w.label, min: w.min, rpe: w.rpe, rpeEst: w.rpeEst, km: w.km, notes: 'Importé depuis Santé / montre', src: 'import' });
      nWork++;
    });
  });
  return { nDays, nWork, nDup };
}
export const stepsOn = (state, d) => state.checkins?.[d]?.steps ?? null;
export const ymdToday = () => ymd(new Date());
