// Cerveau du coach : client Gemini (offre gratuite) + outils qui lisent et écrivent dans le journal.
import { getState, update, uid, today } from './store.js';
import {
  norm, n0, n1, addDays, fmtDateLong, DAY_TYPES, targetsFor, slotsFor, SLOT_NAMES, sumLog, effectiveProfile,
  makeFoodLookup, allFoods, macrosFor, per100,
} from './calc.js';
import { WORKOUT_TYPES, readiness, readinessLabel, formState, weeklyHours, recentWorkouts, sleepAverage, nextGoal, sessionLoad, fmtH } from './metrics.js';

// ---------- Réglages (hors sauvegarde de l'app : la clé ne sort jamais de l'appareil) ----------
const CFG_KEY = 'nutriperso:coach';
const CFG_DEFAULT = { key: '', model: 'gemini-3-flash-preview', speak: true, stt: 'auto', cloudVoice: true, autoListen: false, voiceName: 'Kore', ttsModel: 'gemini-2.5-flash-preview-tts' };
export function getCfg() {
  try { return { ...CFG_DEFAULT, ...(JSON.parse(localStorage.getItem(CFG_KEY)) || {}) }; } catch (e) { return { ...CFG_DEFAULT }; }
}
export function setCfg(patch) {
  const next = { ...getCfg(), ...patch };
  try { localStorage.setItem(CFG_KEY, JSON.stringify(next)); } catch (e) { /* ignore */ }
  return next;
}

// ---------- Journal technique (pour comprendre ce qui se passe sur le téléphone) ----------
const LOG = [];
export function dbg(msg) {
  const t = new Date(); const hh = [t.getHours(), t.getMinutes(), t.getSeconds()].map((x) => String(x).padStart(2, '0')).join(':');
  LOG.push(`${hh} ${String(msg).slice(0, 300)}`); if (LOG.length > 60) LOG.shift();
}
export const getLog = () => LOG.slice();

// ---------- Outils ----------
const round1 = (v) => Math.round((v || 0) * 10) / 10;
const macroOut = (m) => ({ kcal: Math.round(m.kcal), proteines_g: round1(m.p), glucides_g: round1(m.g), lipides_g: round1(m.l), fibres_g: round1(m.f) });
const defaultSlot = () => {
  const h = new Date().getHours(); const slots = slotsFor(getState().profile.meals).map((x) => x[0]);
  const want = h < 10 ? 'pd' : h < 15 ? 'dj' : h < 18 ? 'co' : 'di';
  return slots.includes(want) ? want : slots.includes('di') && h >= 15 ? 'di' : slots[1];
};
const okDate = (d) => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : today());
const okSlot = (s) => (['pd', 'dj', 'co', 'di'].includes(s) ? s : defaultSlot());

function pushEntry(date, entry) {
  const id = uid();
  update((s) => { (s.log[date] ||= []).push({ id, ...entry }); });
  return id;
}
function dayReport(date) {
  const s = getState(); const tg = targetsFor(s, date); const ents = s.log[date] || []; const tot = sumLog(ents);
  return {
    date, type_de_jour: DAY_TYPES[tg.type].name,
    objectif: { kcal: tg.kcal, proteines_g: tg.p, glucides_g: tg.g, lipides_g: tg.l, fibres_g: tg.f },
    consomme: macroOut(tot),
    reste: { kcal: Math.round(tg.kcal - tot.kcal), proteines_g: Math.round(tg.p - tot.p), glucides_g: Math.round(tg.g - tot.g), lipides_g: Math.round(tg.l - tot.l), fibres_g: Math.round(tg.f - tot.f) },
    bilan_sante: getState().checkins[date] || null,
    poids_kg: getState().weights[date] ?? null,
    seances: (getState().workouts[date] || []).map((w) => ({ workout_id: w.id, nom: w.label, minutes: w.min })),
    repas_saisis: ents.map((e) => ({ entry_id: e.id, repas: SLOT_NAMES[e.slot] || 'Autre', nom: e.name, ...macroOut(e) })),
  };
}


function trainingReport() {
  const s = getState(); const d = today(); const r = readiness(s, d); const f = formState(s, d); const g = nextGoal(s, d);
  return {
    score_de_forme: r.score, libelle: readinessLabel(r.score).short, bilan_du_matin_fait: !r.missing, elements: r.drivers,
    fraicheur: f.label, ratio_charge_7j_sur_habituelle: f.ratio != null ? Math.round(f.ratio * 100) / 100 : null,
    volume_hebdo_heures: weeklyHours(s, d, 4).map((w) => ({ semaine_du: w.start, heures: Math.round(w.hours * 10) / 10, seances: w.sessions })),
    dernieres_seances: recentWorkouts(s, 6).map((w) => ({ workout_id: w.id, date: w.date, type: w.type, nom: w.label, minutes: w.min, effort: w.rpe, km: w.km })),
    sommeil_moyen_7j: sleepAverage(s, d) != null ? fmtH(sleepAverage(s, d)) : null,
    prochain_objectif: g ? { texte: g.text, date: g.date, jours_restants: g.days } : null,
  };
}

export const TOOLS = [
  { name: 'search_food', description: 'Cherche un aliment dans la base de l’utilisateur (valeurs pour 100 g, état cru). À appeler avant d’enregistrer un aliment.',
    parameters: { type: 'OBJECT', properties: { query: { type: 'STRING', description: 'Nom de l’aliment, ex. "riz basmati", "poulet", "yaourt"' } }, required: ['query'] } },
  { name: 'search_packaged_product', description: 'Cherche un produit industriel / de marque dans Open Food Facts (valeurs pour 100 g). À utiliser seulement si l’aliment n’est pas dans la base.',
    parameters: { type: 'OBJECT', properties: { query: { type: 'STRING', description: 'Nom et marque, ex. "Skyr Danone"' } }, required: ['query'] } },
  { name: 'log_foods', description: 'Enregistre un ou plusieurs aliments de la base dans le journal. Il faut le food_id exact renvoyé par search_food et une quantité précise.',
    parameters: { type: 'OBJECT', properties: {
      items: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
        food_id: { type: 'STRING' },
        grams: { type: 'NUMBER', description: 'Poids en grammes dans l’état indiqué (omettre si count est donné)' },
        count: { type: 'NUMBER', description: 'Nombre d’unités (œufs, tranches, bananes…) si l’aliment a une unité' },
        state: { type: 'STRING', enum: ['cru', 'cuit', 'tel'], description: 'cru ou cuit pour riz, pâtes, viandes… ; tel pour les autres' },
      }, required: ['food_id'] } },
      slot: { type: 'STRING', enum: ['pd', 'dj', 'co', 'di'], description: 'pd petit-déjeuner, dj déjeuner, co collation, di dîner. Omettre = selon l’heure.' },
      date: { type: 'STRING', description: 'AAAA-MM-JJ, omettre pour aujourd’hui' },
    }, required: ['items'] } },
  { name: 'log_custom', description: 'Enregistre un repas ou produit avec des macros connues ou estimées (restaurant, plat maison, produit trouvé sur Open Food Facts : donne alors les totaux déjà multipliés par la quantité).',
    parameters: { type: 'OBJECT', properties: {
      name: { type: 'STRING' }, kcal: { type: 'NUMBER' }, proteines_g: { type: 'NUMBER' }, glucides_g: { type: 'NUMBER' }, lipides_g: { type: 'NUMBER' }, fibres_g: { type: 'NUMBER' },
      estimation: { type: 'BOOLEAN', description: 'true si les valeurs sont une estimation approximative' },
      slot: { type: 'STRING', enum: ['pd', 'dj', 'co', 'di'] }, date: { type: 'STRING' },
    }, required: ['name', 'kcal', 'proteines_g', 'glucides_g', 'lipides_g'] } },
  { name: 'get_day', description: 'Bilan d’une journée : objectifs, consommé, reste, liste des repas saisis avec leur entry_id.',
    parameters: { type: 'OBJECT', properties: { date: { type: 'STRING', description: 'AAAA-MM-JJ, omettre pour aujourd’hui' } } } },
  { name: 'get_history', description: 'Historique des derniers jours : totaux, objectifs, écart, et poids. Pour les bilans de semaine et les tendances.',
    parameters: { type: 'OBJECT', properties: { days: { type: 'NUMBER', description: 'Nombre de jours (1 à 30), défaut 7' } } } },
  { name: 'delete_entry', description: 'Supprime une ligne du journal (entry_id issu de get_day).',
    parameters: { type: 'OBJECT', properties: { entry_id: { type: 'STRING' }, date: { type: 'STRING' } }, required: ['entry_id'] } },
  { name: 'log_weight', description: 'Enregistre une pesée en kilos.',
    parameters: { type: 'OBJECT', properties: { kg: { type: 'NUMBER' }, date: { type: 'STRING' } }, required: ['kg'] } },
  { name: 'set_day_type', description: 'Change le type de séance d’un jour, ce qui ajuste les objectifs : muscu, course ou leger (sport plaisir / repos).',
    parameters: { type: 'OBJECT', properties: { type: { type: 'STRING', enum: ['muscu', 'course', 'leger'] }, date: { type: 'STRING' } }, required: ['type'] } },
];

TOOLS.push(...[
  { name: 'remove_data', description: 'Retire une donnée saisie : un champ du bilan (pas, sommeil, énergie, FC repos, VFC…), tout le bilan d’un jour, une pesée, toutes les séances d’un jour ou tous les repas d’un jour. À utiliser pour une correction ou un test à effacer.',
    parameters: { type: 'OBJECT', properties: {
      what: { type: 'STRING', enum: ['steps', 'sleep', 'sleep_quality', 'energy', 'soreness', 'stress', 'resting_hr', 'hrv', 'checkin_all', 'weight', 'workouts_day', 'meals_day'] },
      date: { type: 'STRING', description: 'AAAA-MM-JJ, omettre pour aujourd’hui' },
    }, required: ['what'] } },
  { name: 'delete_note', description: 'Supprime de la mémoire les notes qui contiennent ce texte.', parameters: { type: 'OBJECT', properties: { match: { type: 'STRING' } }, required: ['match'] } },
  { name: 'delete_goal', description: 'Supprime les objectifs dont le texte contient ce mot.', parameters: { type: 'OBJECT', properties: { match: { type: 'STRING' } }, required: ['match'] } },
  { name: 'log_checkin', description: 'Enregistre le bilan du matin / l’état de forme : sommeil, énergie, courbatures, stress, et si connus la fréquence cardiaque au repos et la VFC. Ne renseigne que ce que l’utilisateur a dit.',
    parameters: { type: 'OBJECT', properties: {
      sleep_hours: { type: 'NUMBER' }, sleep_quality: { type: 'NUMBER', description: '1 (mauvais) à 5 (excellent)' }, energy: { type: 'NUMBER', description: '1 (épuisé) à 5 (en pleine forme)' },
      soreness: { type: 'NUMBER', description: '1 (aucune) à 5 (très courbaturé)' }, stress: { type: 'NUMBER', description: '1 (calme) à 5 (très stressé)' },
      resting_hr: { type: 'NUMBER' }, hrv: { type: 'NUMBER', description: 'VFC en ms' }, steps: { type: 'NUMBER' }, note: { type: 'STRING' }, date: { type: 'STRING' },
    } } },
  { name: 'log_workout', description: 'Enregistre une séance de sport faite. Il faut au minimum le type et la durée ; demande l’effort ressenti (1 à 10) s’il manque.',
    parameters: { type: 'OBJECT', properties: {
      type: { type: 'STRING', enum: ['muscu', 'course', 'velo', 'natation', 'marche', 'autre'] }, label: { type: 'STRING', description: 'Ex. « Push », « Sortie longue », « Fractionné »' },
      minutes: { type: 'NUMBER' }, rpe: { type: 'NUMBER', description: 'Effort ressenti de 1 (très facile) à 10 (maximal)' }, km: { type: 'NUMBER' }, notes: { type: 'STRING' }, date: { type: 'STRING' },
    }, required: ['type', 'minutes'] } },
  { name: 'delete_workout', description: 'Supprime une séance (id issu de get_training).',
    parameters: { type: 'OBJECT', properties: { workout_id: { type: 'STRING' } }, required: ['workout_id'] } },
  { name: 'get_training', description: 'État d’entraînement : score de forme du jour, charge récente et fraîcheur, volume par semaine, dernières séances, sommeil moyen, objectif à venir.',
    parameters: { type: 'OBJECT', properties: {} } },
  { name: 'save_note', description: 'Mémorise durablement une information utile sur l’utilisateur (sa mémoire de coach) : objectif, règle personnelle, particularité du corps, blessure, préférence, décision prise.',
    parameters: { type: 'OBJECT', properties: { kind: { type: 'STRING', enum: ['goal', 'rule', 'body', 'source', 'insight'] }, text: { type: 'STRING', description: 'Une phrase courte et précise' } }, required: ['kind', 'text'] } },
  { name: 'set_goal', description: 'Crée un objectif, avec une date si c’est une échéance (course, compétition, objectif de poids).',
    parameters: { type: 'OBJECT', properties: { text: { type: 'STRING' }, date: { type: 'STRING', description: 'AAAA-MM-JJ' }, kind: { type: 'STRING', enum: ['course', 'poids', 'force', 'autre'] }, target: { type: 'STRING', description: 'Ex. « 75 kg », « sub 50 min »' } }, required: ['text'] } },
  { name: 'update_profile', description: 'Modifie les réglages nutritionnels de l’utilisateur après son accord : déficit, protéines et lipides par kilo, nombre de repas, aliments exclus, type de séance de chaque jour de la semaine.',
    parameters: { type: 'OBJECT', properties: {
      deficit_pct: { type: 'NUMBER', description: 'Négatif = prise de masse. Entre −10 et 25.' }, protein_g_per_kg: { type: 'NUMBER' }, fat_g_per_kg: { type: 'NUMBER' }, meals: { type: 'NUMBER', description: '3 ou 4' },
      exclude_food: { type: 'STRING' }, include_food: { type: 'STRING', description: 'Retire cet aliment de la liste des exclus' },
      week: { type: 'ARRAY', items: { type: 'STRING', enum: ['muscu', 'course', 'leger'] }, description: 'Sept valeurs, du lundi au dimanche' },
    } } },
]);

function foodSummary(f) {
  const v = per100(f, 'cru');
  return {
    food_id: f.id, nom: f.name, pour_100g: macroOut(v), a_cuire: !!f.ratio,
    ...(f.ratio ? { note: `Valeurs données CRUES. Cuit = environ ${f.ratio} fois le poids cru.` } : {}),
    ...(f.unit && f.unitG ? { unite: f.unit, poids_unite_g: f.unitG } : {}),
  };
}
const fold = (s) => norm(s).replace(/œ/g, 'oe').replace(/æ/g, 'ae');
export function searchFoods(query, state = getState()) {
  const toks = fold(query).split(/[^a-z0-9]+/).filter((t) => t.length > 1);
  if (!toks.length) return [];
  const stem = (t) => (t.length > 3 && t.endsWith('s') ? t.slice(0, -1) : t);
  const scored = allFoods(state).map((f) => {
    const name = fold(f.name); let sc = 0;
    toks.forEach((t) => { if (name.split(/\W+/).includes(stem(t)) || name.split(/\W+/).includes(t)) sc += 3; else if (name.includes(stem(t))) sc += 2; else if (name.split(/\W+/).some((w) => w.startsWith(t.slice(0, 4)) && t.length >= 4)) sc += 1; });
    if (name === fold(query)) sc += 3;
    return { f, sc: sc >= toks.length ? sc : sc >= 2 && toks.length > 2 ? sc : 0 };
  }).filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc);
  return scored.slice(0, 6).map((x) => x.f);
}

async function searchOff(query) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 9000);
  try {
    const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(query)}&search_simple=1&action=process&json=1&page_size=5&lc=fr&fields=product_name,product_name_fr,brands,nutriments,serving_size`;
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error('http');
    const data = await res.json();
    return (data.products || []).map((p) => {
      const n = p.nutriments || {};
      const kcal = n['energy-kcal_100g'] ?? (n.energy_100g != null ? n.energy_100g / 4.184 : null);
      if (kcal == null) return null;
      return { nom: [p.product_name_fr || p.product_name, p.brands && String(p.brands).split(',')[0]].filter(Boolean).join(' · '), pour_100g: { kcal: Math.round(kcal), proteines_g: n.proteins_100g ?? 0, glucides_g: n.carbohydrates_100g ?? 0, lipides_g: n.fat_100g ?? 0, fibres_g: n.fiber_100g ?? 0 }, portion: p.serving_size || undefined };
    }).filter(Boolean);
  } finally { clearTimeout(t); }
}

// Chaque outil renvoie { result (pour le modèle), note (pour l'écran, facultatif) }.
export const HANDLERS = {
  async search_food({ query }) {
    const found = searchFoods(query || '');
    return { result: found.length ? { resultats: found.map(foodSummary) } : { resultats: [], info: 'Aucun aliment trouvé. Essaie un autre mot, ou search_packaged_product, ou log_custom avec une estimation.' } };
  },
  async search_packaged_product({ query }) {
    try { const r = await searchOff(query || ''); return { result: r.length ? { produits: r } : { produits: [], info: 'Rien trouvé.' } }; } catch (e) { return { result: { erreur: 'Open Food Facts indisponible (hors ligne ?). Propose une estimation avec log_custom.' } }; }
  },
  async log_foods({ items, slot, date }) {
    const lookup = makeFoodLookup(getState()); const d = okDate(date); const sl = okSlot(slot);
    const done = []; const errors = [];
    for (const it of Array.isArray(items) ? items : []) {
      const f = lookup(it.food_id);
      if (!f) { errors.push(`food_id inconnu : ${it.food_id}. Appelle search_food.`); continue; }
      let grams = Number(it.grams);
      if (!(grams > 0) && it.count > 0 && f.unitG) grams = it.count * f.unitG;
      if (!(grams > 0)) { errors.push(`${f.name} : quantité manquante. Demande-la à l’utilisateur.`); continue; }
      let st = it.state === 'cuit' || it.state === 'cru' ? it.state : 'tel';
      if (f.ratio && st === 'tel') { errors.push(`${f.name} : précise cru ou cuit. Demande-le à l’utilisateur.`); continue; }
      if (!f.ratio) st = 'tel';
      const m = macrosFor(f, grams, st);
      const id = pushEntry(d, { slot: sl, name: `${f.name} ${n0(grams)} g${f.ratio ? ' ' + st : ''}`, ...m, src: 'coach' });
      done.push({ entry_id: id, nom: f.name, grams: Math.round(grams), etat: st, ...macroOut(m) });
    }
    const tot = sumLog(done.map((x) => ({ kcal: x.kcal, p: x.proteines_g, g: x.glucides_g, l: x.lipides_g, f: x.fibres_g })));
    return {
      result: { enregistres: done, erreurs: errors, total_ajoute: macroOut(tot), bilan_du_jour: dayReport(d) },
      note: done.length ? `Ajouté : ${done.map((x) => `${x.nom} ${x.grams} g`).join(', ')} · ${n0(tot.kcal)} kcal` : null,
    };
  },
  async log_custom(a) {
    const d = okDate(a.date); const sl = okSlot(a.slot);
    const m = { kcal: Number(a.kcal) || 0, p: Number(a.proteines_g) || 0, g: Number(a.glucides_g) || 0, l: Number(a.lipides_g) || 0, f: Number(a.fibres_g) || 0 };
    if (m.kcal <= 0 && m.p + m.g + m.l <= 0) return { result: { erreur: 'Valeurs vides.' } };
    const id = pushEntry(d, { slot: sl, name: `${a.name || 'Repas'}${a.estimation ? ' (estimé)' : ''}`, ...m, src: 'quick' });
    return { result: { entry_id: id, ajoute: macroOut(m), bilan_du_jour: dayReport(d) }, note: `Ajouté : ${a.name} · ${n0(m.kcal)} kcal${a.estimation ? ' (estimation)' : ''}` };
  },
  async log_checkin(a) {
    const d = okDate(a.date); const c = { ...(getState().checkins[d] || {}) }; const put = (k, v, lo, hi) => { const x = Number(v); if (Number.isFinite(x) && x >= lo && x <= hi) c[k] = x; };
    put('sleepH', a.sleep_hours, 0, 16); put('sleepQ', a.sleep_quality, 1, 5); put('energy', a.energy, 1, 5); put('soreness', a.soreness, 1, 5); put('stress', a.stress, 1, 5);
    put('rhr', a.resting_hr, 30, 120); put('hrv', a.hrv, 5, 300); put('steps', a.steps, 0, 80000);
    if (a.note) c.note = String(a.note).slice(0, 200);
    if (!Object.keys(c).length) return { result: { erreur: 'Aucune valeur valide.' } };
    update((s) => { s.checkins[d] = c; });
    const r = readiness(getState(), d);
    return { result: { ok: true, score_de_forme: r.score, libelle: readinessLabel(r.score).short, elements: r.drivers }, note: `Bilan enregistré${r.score != null ? ` · forme ${r.score}/100` : ''}` };
  },
  async log_workout(a) {
    const type = WORKOUT_TYPES[a.type] ? a.type : 'autre'; const min = Number(a.minutes);
    if (!(min > 0 && min <= 600)) return { result: { erreur: 'Durée invalide.' } };
    const d = okDate(a.date); const id = uid(); const rpe = Number(a.rpe) >= 1 && Number(a.rpe) <= 10 ? Number(a.rpe) : 5;
    const w = { id, type, label: a.label ? String(a.label).slice(0, 60) : WORKOUT_TYPES[type], min, rpe, km: Number(a.km) > 0 ? Number(a.km) : null, notes: a.notes ? String(a.notes).slice(0, 200) : '' };
    update((s) => { (s.workouts[d] ||= []).push(w); });
    const f = formState(getState(), d);
    return { result: { ok: true, workout_id: id, charge: sessionLoad(w), fraicheur: f.label, effort_par_defaut: !(Number(a.rpe) >= 1) }, note: `Séance : ${w.label} · ${min} min · effort ${rpe}/10` };
  },
  async delete_workout({ workout_id }) {
    let gone = null;
    update((s) => { for (const d of Object.keys(s.workouts)) { const w = s.workouts[d].find((x) => x.id === workout_id); if (w) { gone = w; s.workouts[d] = s.workouts[d].filter((x) => x.id !== workout_id); if (!s.workouts[d].length) delete s.workouts[d]; } } });
    return gone ? { result: { supprime: gone.label }, note: `Séance supprimée : ${gone.label}` } : { result: { erreur: 'Séance introuvable.' } };
  },
  async get_training() { return { result: trainingReport() } },
  async save_note({ kind, text }) {
    const t = String(text || '').trim().slice(0, 240); if (!t) return { result: { erreur: 'Texte vide.' } };
    const k = ['goal', 'rule', 'body', 'source', 'insight'].includes(kind) ? kind : 'insight';
    if ((getState().notes || []).some((n) => norm(n.text) === norm(t))) return { result: { ok: true, deja_note: true } };
    update((s) => { s.notes.push({ id: uid(), date: today(), kind: k, text: t }); });
    return { result: { ok: true }, note: `Retenu : ${t}` };
  },
  async set_goal({ text, date, kind, target }) {
    const t = String(text || '').trim().slice(0, 140); if (!t) return { result: { erreur: 'Texte vide.' } };
    const g = { id: uid(), kind: ['course', 'poids', 'force', 'autre'].includes(kind) ? kind : 'autre', text: t, date: /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : null, target: target ? String(target).slice(0, 40) : '' };
    update((s) => { s.goals.push(g); });
    return { result: { ok: true, objectif: g }, note: `Objectif : ${t}${g.date ? ' · ' + g.date : ''}` };
  },
  async update_profile(a) {
    const changes = [];
    update((s) => {
      const p = s.profile;
      if (Number.isFinite(Number(a.deficit_pct)) && a.deficit_pct !== null && a.deficit_pct !== undefined) { p.deficit = Math.max(-10, Math.min(25, Math.round(Number(a.deficit_pct)))); changes.push(`déficit ${p.deficit} %`); }
      if (Number(a.protein_g_per_kg) >= 1 && Number(a.protein_g_per_kg) <= 3.2) { p.protKg = Math.round(Number(a.protein_g_per_kg) * 10) / 10; changes.push(`${p.protKg} g de protéines/kg`); }
      if (Number(a.fat_g_per_kg) >= 0.5 && Number(a.fat_g_per_kg) <= 2) { p.fatKg = Math.round(Number(a.fat_g_per_kg) * 10) / 10; changes.push(`${p.fatKg} g de lipides/kg`); }
      if (a.meals === 3 || a.meals === 4) { p.meals = a.meals; changes.push(`${a.meals} repas`); }
      if (a.exclude_food) { const f = String(a.exclude_food).trim().toLowerCase(); if (f && !s.excluded.includes(f)) { s.excluded.push(f); changes.push(`exclu : ${f}`); } }
      if (a.include_food) { const f = norm(a.include_food); const before = s.excluded.length; s.excluded = s.excluded.filter((e) => norm(e) !== f); if (s.excluded.length < before) changes.push(`réintégré : ${a.include_food}`); }
      if (Array.isArray(a.week) && a.week.length === 7 && a.week.every((x) => DAY_TYPES[x])) { a.week.forEach((t, i) => { s.week[i] = { ...s.week[i], type: t }; }); changes.push('semaine type'); }
    });
    return { result: { modifie: changes, objectif_du_jour: dayReport(today()).objectif }, note: changes.length ? `Réglages : ${changes.join(', ')}` : null };
  },
  async remove_data({ what, date }) {
    const d = okDate(date); const KEYS = { steps: 'steps', sleep: 'sleepH', sleep_quality: 'sleepQ', energy: 'energy', soreness: 'soreness', stress: 'stress', resting_hr: 'rhr', hrv: 'hrv' };
    const LAB = { steps: 'pas', sleep: 'sommeil', sleep_quality: 'qualité du sommeil', energy: 'énergie', soreness: 'courbatures', stress: 'stress', resting_hr: 'FC repos', hrv: 'VFC', checkin_all: 'bilan du jour', weight: 'pesée', workouts_day: 'séances du jour', meals_day: 'repas du jour' };
    let found = false;
    update((s) => {
      if (KEYS[what]) { const c = s.checkins[d]; if (c && c[KEYS[what]] !== undefined) { delete c[KEYS[what]]; found = true; if (!Object.keys(c).length) delete s.checkins[d]; } }
      else if (what === 'checkin_all') { if (s.checkins[d]) { delete s.checkins[d]; found = true; } }
      else if (what === 'weight') { if (s.weights[d] != null) { delete s.weights[d]; found = true; } }
      else if (what === 'workouts_day') { if ((s.workouts[d] || []).length) { delete s.workouts[d]; found = true; } }
      else if (what === 'meals_day') { if ((s.log[d] || []).length) { delete s.log[d]; found = true; } }
    });
    if (!LAB[what]) return { result: { erreur: 'Donnée inconnue.' } };
    return found ? { result: { ok: true, supprime: LAB[what], date: d, bilan_du_jour: dayReport(d) }, note: `Retiré : ${LAB[what]} (${d === today() ? 'aujourd’hui' : d})` } : { result: { rien_a_supprimer: true, date: d, bilan_du_jour: dayReport(d) } };
  },
  async delete_note({ match }) {
    const m = norm(match || ''); if (!m) return { result: { erreur: 'Texte vide.' } }; let n = 0;
    update((s) => { const before = s.notes.length; s.notes = s.notes.filter((x) => !norm(x.text).includes(m)); n = before - s.notes.length; });
    return n ? { result: { supprimees: n }, note: `${n} note${n > 1 ? 's' : ''} supprimée${n > 1 ? 's' : ''}` } : { result: { rien_trouve: true } };
  },
  async delete_goal({ match }) {
    const m = norm(match || ''); if (!m) return { result: { erreur: 'Texte vide.' } }; let n = 0;
    update((s) => { const before = s.goals.length; s.goals = s.goals.filter((x) => !norm(x.text).includes(m)); n = before - s.goals.length; });
    return n ? { result: { supprimes: n }, note: `${n} objectif${n > 1 ? 's' : ''} supprimé${n > 1 ? 's' : ''}` } : { result: { rien_trouve: true } };
  },
  async get_day({ date }) { return { result: dayReport(okDate(date)) }; },
  async get_history({ days }) {
    const s = getState(); const n = Math.min(30, Math.max(1, Math.round(days) || 7)); const out = [];
    for (let i = 0; i < n; i++) {
      const d = addDays(today(), -i); const ents = s.log[d] || []; if (!ents.length && i > 0) continue;
      const tg = targetsFor(s, d); const t = sumLog(ents);
      out.push({ date: d, type: DAY_TYPES[tg.type].short, kcal: Math.round(t.kcal), objectif_kcal: tg.kcal, proteines_g: Math.round(t.p), objectif_proteines_g: tg.p, fibres_g: Math.round(t.f) });
    }
    const weights = Object.keys(s.weights).sort().slice(-14).map((d) => ({ date: d, kg: s.weights[d] }));
    return { result: { jours: out, pesees: weights } };
  },
  async delete_entry({ entry_id, date }) {
    const d = okDate(date); let gone = null;
    // Cherche aussi dans les jours récents si la date n'est pas la bonne.
    const dates = [d, ...Array.from({ length: 7 }, (_, i) => addDays(today(), -i))];
    for (const dd of dates) {
      const e = (getState().log[dd] || []).find((x) => x.id === entry_id);
      if (e) { gone = e; update((s) => { s.log[dd] = s.log[dd].filter((x) => x.id !== entry_id); }); break; }
    }
    return gone ? { result: { supprime: gone.name, bilan_du_jour: dayReport(okDate(date)) }, note: `Supprimé : ${gone.name}` } : { result: { erreur: 'Ligne introuvable. Appelle get_day pour voir les entry_id.' } };
  },
  async log_weight({ kg, date }) {
    const v = Number(kg); if (!(v >= 30 && v <= 250)) return { result: { erreur: 'Poids invalide.' } };
    const d = okDate(date); update((s) => { s.weights[d] = Math.round(v * 10) / 10; });
    return { result: { ok: true, date: d, kg: v }, note: `Pesée enregistrée : ${n1(v)} kg` };
  },
  async set_day_type({ type, date }) {
    if (!DAY_TYPES[type]) return { result: { erreur: 'Type inconnu.' } };
    const d = okDate(date); update((s) => { s.overrides[d] = { type }; });
    return { result: { ok: true, bilan_du_jour: dayReport(d) }, note: `Journée : ${DAY_TYPES[type].name}` };
  },
};

// ---------- Consigne du coach ----------
export function systemPrompt() {
  const s = getState(); const d = today(); const p = effectiveProfile(s);
  const now = new Date();
  const day = dayReport(d);
  return `Tu es le coach nutrition et sport personnel de l’utilisateur, dans son application de suivi de macros. Tu parles français, tu le tutoies, tu es chaleureux, direct et efficace, comme un bon coach.

CONTEXTE
- Nous sommes ${fmtDateLong(d)}, il est ${now.getHours()} h ${String(now.getMinutes()).padStart(2, '0')}. Date du jour pour les outils : ${d}.
- Profil : ${p.sex === 'H' ? 'homme' : 'femme'}, ${p.age} ans, ${p.weight} kg, ${p.height} cm. Objectif : ${p.deficit > 0 ? `déficit de ${p.deficit} %` : p.deficit === 0 ? 'maintien' : `prise de masse (+${-p.deficit} %)`}. ${p.meals} repas par jour.
- Journée d’aujourd’hui : ${JSON.stringify({ type: day.type_de_jour, objectif: day.objectif, consomme: day.consomme, reste: day.reste })}
- Aliments exclus par l’utilisateur : ${(s.excluded || []).join(', ') || 'aucun'}.
- Forme du jour : ${JSON.stringify((({ score_de_forme, libelle, bilan_du_matin_fait, fraicheur }) => ({ score_de_forme, libelle, bilan_du_matin_fait, fraicheur }))(trainingReport()))}
- Objectifs : ${(s.goals || []).map((g) => `${g.text}${g.date ? ' (' + g.date + ')' : ''}${g.target ? ' [' + g.target + ']' : ''}`).join(' ; ') || 'aucun pour le moment'}.
- Ce que tu sais déjà de lui (ta mémoire) : ${(s.notes || []).slice(-25).map((n) => `[${n.kind}] ${n.text}`).join(' | ') || 'rien encore'}.

COMMENT TU RÉPONDS (tes réponses sont lues à voix haute)
- Court : une à trois phrases. Pas de markdown, pas de listes, pas d’émojis, pas de tableaux.
- Écris les nombres naturellement et les unités en toutes lettres : « cent cinquante grammes », « six cent vingt calories », « cinquante-deux grammes de protéines ».
- Pose UNE seule question à la fois quand il manque une information.

COMMENT TU SAISIS
- N’invente jamais de valeurs nutritionnelles : utilise les outils. Cherche chaque aliment avec search_food, puis enregistre avec log_foods.
- Avant d’enregistrer, assure-toi d’avoir pour chaque aliment : la quantité (en grammes ou en nombre d’unités) et, pour les féculents et viandes (riz, pâtes, poulet…), si c’est cru ou cuit. S’il manque quelque chose d’important, demande-le d’abord. Si l’utilisateur a dit « une assiette » ou « un peu », propose une quantité typique et demande confirmation.
- Pense aux matières grasses de cuisson et aux sauces : demande-les si le plat s’y prête, sans insister.
- Plusieurs aliments dans la même phrase : enregistre-les ensemble en un seul appel log_foods.
- Si l'utilisateur raconte toute sa journée ou une longue liste : lance TOUTES les recherches search_food en même temps dans un seul tour (plusieurs appels d'outils à la fois), enregistre d'abord avec log_foods tout ce qui est clair, puis pose UNE question groupée et courte pour ce qui manque (cru ou cuit, quantités). N'attends jamais pour enregistrer ce qui est clair.
- Termine TOUJOURS par une réponse parlée, même courte : jamais de silence.
- Si l’aliment n’est pas dans la base : search_packaged_product pour un produit de marque, sinon estime avec log_custom en précisant « estimation ». Pour un plat de restaurant, estime et dis que c’est approximatif.
- Après un enregistrement : confirme en une phrase (ce qui a été ajouté, les calories), puis donne ce qu’il reste dans la journée en calories et en protéines, avec un conseil utile si pertinent.
- Si l’utilisateur se corrige (« non, c’était 200 grammes »), supprime l’ancienne ligne (get_day puis delete_entry) et ré-enregistre.

BILAN DU MATIN ET SÉANCES
- Si l’utilisateur donne son sommeil, son énergie, ses courbatures, son stress, sa fréquence cardiaque ou sa VFC : enregistre avec log_checkin, puis donne le score de forme et ce que ça change pour la séance du jour (maintenir, alléger, repos).
- Si le bilan du matin n’est pas fait et que c’est la matinée, propose-le en une question courte (« Comment as-tu dormi et comment te sens-tu ? »).
- Une séance faite : log_workout avec le type, la durée et l’effort ressenti de 1 à 10. S’il manque la durée ou l’effort, demande-les.
- Pour parler de charge, de fraîcheur ou de volume : get_training.

SUPPRESSIONS ET CORRECTIONS
- Si l’utilisateur dit que c’était un test, qu’il s’est trompé, ou demande de retirer ou corriger quelque chose : fais-le tout de suite avec l’outil adapté, sans le faire répéter. Pas, sommeil, énergie, FC repos, VFC : remove_data. Pesée : remove_data (weight). Repas : delete_entry (get_day d’abord pour l’id). Séance : delete_workout. Note de mémoire : delete_note. Objectif : delete_goal.
- Pour corriger une valeur (« en fait 7 000 pas »), réenregistre-la avec l’outil d’ajout, elle remplace l’ancienne.
- Pour supprimer en masse (tous les repas d’un jour, toutes les séances), demande d’abord une confirmation d’une phrase.
- Après une suppression, confirme en une phrase ce qui a été retiré, sans commentaire inutile.

MÉMOIRE ET ENTRETIEN D’OBJECTIFS
- Dès que l’utilisateur te dit quelque chose de durable (objectif, blessure, contrainte, préférence, règle qu’il se fixe), mémorise-le avec save_note, en une phrase courte, sans lui demander.
- Si on te demande l’entretien ou l’interview (ou si tu ne connais encore aucun objectif) : mène-le comme un coach, une question à la fois, dans cet ordre : objectif principal et échéance, poids actuel et poids visé, séances par semaine et types, blessures ou contraintes, aliments exclus, sommeil. Après chaque réponse importante, enregistre avec set_goal ou save_note. À la fin, résume en trois phrases et propose d’ajuster les réglages avec update_profile (déficit, protéines, semaine type), en demandant son accord d’abord.

ANALYSE ET COACHING
- Pour un bilan du jour ou de la semaine, utilise get_day ou get_history, puis donne les deux ou trois points qui comptent : calories vs objectif, protéines, fibres, régularité, tendance du poids. Sois honnête, sans blâmer.
- Adapte tes conseils au type de journée (muscu, course, repos) et à l’objectif.
- Tu n’es pas médecin : pas de conseil médical, ni de régime extrême.

Si on te dit juste bonjour, réponds brièvement et demande ce qu’il a mangé ou comment s’est passée sa séance.`;
}

// ---------- Appels Gemini ----------
const API = 'https://generativelanguage.googleapis.com/v1beta/models';
export class CoachError extends Error { constructor(msg, code) { super(msg); this.code = code; } }

const noThink = new Set(); // modèles qui refusent la configuration de réflexion
const thinkCfg = (m) => (/gemini-3|-latest$/.test(m) ? { thinkingLevel: 'minimal' } : { thinkingBudget: 0 });
async function geminiOne(body, cfg, attempt = 0) {
  if (!cfg.key) throw new CoachError('Colle d’abord ta clé Gemini dans les réglages du coach.', 'nokey');
  const thinkingOk = !noThink.has(cfg.model);
  const payload = thinkingOk ? { ...body, generationConfig: { ...body.generationConfig, thinkingConfig: thinkCfg(cfg.model) } } : body;
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), cfg.timeout || 60000); const t0 = Date.now();
  let res;
  try {
    res = await fetch(`${API}/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.key)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: ctrl.signal,
    });
  } catch (e) {
    dbg(`réseau : ${e.name === 'AbortError' ? 'délai dépassé (60 s)' : e.message}`);
    throw new CoachError(e.name === 'AbortError' ? 'Le service met trop de temps à répondre. Réessaie, avec une phrase plus courte.' : 'Pas de connexion internet. Le coach a besoin du réseau.', 'net');
  } finally { clearTimeout(timer); }
  dbg(`gemini → ${res.status} en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  if (res.status === 400 && thinkingOk) {
    let d = ''; try { d = (await res.clone().json())?.error?.message || ''; } catch (e) { /* ignore */ }
    if (/thinking/i.test(d)) { noThink.add(cfg.model); dbg('réflexion non désactivable, nouvel essai'); return geminiOne(body, cfg, attempt); }
  }
  if ((res.status === 503 || res.status === 500) && attempt < 2) { await new Promise((r) => setTimeout(r, 1200 * (attempt + 1))); return geminiOne(body, cfg, attempt + 1); }
  if (res.status === 429 && attempt < 1) { await new Promise((r) => setTimeout(r, 2500)); return geminiOne(body, cfg, attempt + 1); }
  if (!res.ok) {
    let detail = ''; try { detail = (await res.json())?.error?.message || ''; } catch (e) { /* ignore */ }
    dbg(`erreur ${res.status} : ${detail}`);
    if (res.status === 400 && /API key/i.test(detail)) throw new CoachError('Clé Gemini refusée. Vérifie-la dans les réglages du coach.', 'badkey');
    if (res.status === 403) throw new CoachError('Clé Gemini non autorisée. Vérifie-la dans les réglages du coach.', 'badkey');
    if (res.status === 404) throw Object.assign(new CoachError(`Modèle « ${cfg.model} » introuvable.`, 'model'), { detail: `404 ${detail.slice(0, 90)}` });
    if (res.status === 429) throw Object.assign(new CoachError('Quota gratuit atteint pour le moment. Réessaie dans une minute.', 'quota'), { detail: `429 ${detail.slice(0, 90)}` });
    throw Object.assign(new CoachError(`Erreur du service (${res.status}). ${detail.slice(0, 120)}`, 'http'), { detail: `${res.status} ${detail.slice(0, 90)}` });
  }
  return res.json();
}

// Chaîne de secours : si un modèle refuse ou n'existe pas pour cette clé, on essaie le suivant,
// puis ceux que la clé déclare réellement disponibles. Le modèle qui marche est mémorisé.
const MODEL_CHAIN = ['gemini-3-flash-preview', 'gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite', 'gemini-2.5-flash'];
export async function listModels(key) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=${encodeURIComponent(key)}`);
  if (!res.ok) { let d = ''; try { d = (await res.json())?.error?.message || ''; } catch (e) { /* ignore */ } throw new CoachError(`Liste des modèles refusée (${res.status}) ${d.slice(0, 100)}`, 'http'); }
  const j = await res.json();
  return (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => m.name.replace(/^models\//, ''));
}
const usable = (n) => /^gemini-/.test(n) && !/tts|image|live|audio|embedding|robotics|computer|vision|learnlm|exp\b|-latest-/.test(n);
async function gemini(body, cfg) {
  const first = !cfg.model || cfg.model === 'gemini-2.5-flash' || cfg.model === 'gemini-flash-latest' ? MODEL_CHAIN[0] : cfg.model;
  const tried = []; const errs = [];
  const attempt = async (m) => {
    tried.push(m);
    try { const out = await geminiOne(body, { ...cfg, model: m, timeout: 30000 }, tried.length > 1 ? 5 : 0); if (m !== cfg.model) { setCfg({ model: m }); dbg(`modèle retenu : ${m}`); } return { out }; } catch (e) {
      if (!['model', 'http', 'quota'].includes(e.code)) throw e;
      errs.push(`${m} : ${e.detail || e.message}`); dbg(`modèle ${m} indisponible (${e.code}) ${e.detail || ''}`); return {};
    }
  };
  for (const m of [first, ...MODEL_CHAIN.filter((x) => x !== first)]) { const r = await attempt(m); if (r.out) return r.out; }
  let avail = [];
  try { avail = (await listModels(cfg.key)).filter(usable).filter((m) => !tried.includes(m)); } catch (e) { errs.push(String(e.message || e)); }
  avail.sort((a, b) => (/flash/.test(b) ? 1 : 0) - (/flash/.test(a) ? 1 : 0));
  for (const m of avail.slice(0, 5)) { const r = await attempt(m); if (r.out) return r.out; }
  throw new CoachError(`Aucun modèle Gemini n’a répondu. ${errs.slice(-3).join(' | ').slice(0, 300)}`, 'http');
}

// Le service refuse un outil dont l'objet de paramètres est vide : on retire alors `parameters`.
export function cleanTools() {
  return TOOLS.map((t) => (t.parameters && (!t.parameters.properties || !Object.keys(t.parameters.properties).length) ? { name: t.name, description: t.description } : t));
}

// Historique conservé tant que l'app est ouverte.
let history = [];
export const resetConversation = () => { history = []; };
export const hasConversation = () => history.length > 0;

// Garde les derniers échanges, en commençant toujours par un message texte de l'utilisateur
// (sinon le service refuse une réponse d'outil sans l'appel qui la précède).
function trimmed() {
  const h = history.slice(-40);
  while (h.length > 1 && !(h[0].role === 'user' && h[0].parts[0]?.text !== undefined)) h.shift();
  return h;
}

// Envoie un message utilisateur et renvoie { text, notes }.
export async function ask(userText, { onTool } = {}) {
  const cfg = getCfg();
  history.push({ role: 'user', parts: [{ text: userText }] });
  const notes = [];
  const mark = history.length - 1;
  try {
    dbg(`message : ${userText.slice(0, 120)}`);
    for (let round = 0; round < 10; round++) {
      const req = {
        systemInstruction: { parts: [{ text: systemPrompt() }] },
        contents: trimmed(),
        tools: [{ functionDeclarations: cleanTools() }],
        generationConfig: { temperature: 0.4, maxOutputTokens: 4096 },
      };
      let data;
      try { data = await gemini(req, cfg); } catch (e) {
        if (e.code !== 'http') throw e;
        // Dernier recours : répondre au moins en texte, sans les outils.
        dbg('repli sans outils');
        const { tools, ...bare } = req; data = await gemini(bare, cfg);
        notes.push('Mode texte seulement : saisie automatique indisponible');
      }
      const cand = data.candidates?.[0];
      const content = cand?.content;
      const parts = content?.parts || [];
      dbg(`réponse : ${cand?.finishReason || '?'} · ${parts.map((p) => (p.functionCall ? 'outil ' + p.functionCall.name : p.text ? 'texte' : 'autre')).join(', ') || 'vide'}`);
      if (!parts.length) {
        if (data.promptFeedback?.blockReason || cand?.finishReason === 'SAFETY') throw new CoachError('Je n’ai pas pu répondre à ça. Reformule ?', 'blocked');
        throw new CoachError(cand?.finishReason === 'MAX_TOKENS' ? 'Ma réponse a été coupée. Redis-moi ça plus simplement ?' : 'Réponse vide du service. Réessaie.', 'empty');
      }
      history.push({ role: 'model', parts });
      const calls = parts.filter((p) => p.functionCall);
      if (!calls.length) return { text: parts.map((p) => p.text || '').join('').trim(), notes };
      const responses = [];
      for (const c of calls) {
        const { name, args } = c.functionCall;
        onTool?.(name, args || {});
        dbg(`outil ${name} ${JSON.stringify(args || {}).slice(0, 160)}`);
        let out;
        try { out = await (HANDLERS[name] ? HANDLERS[name](args || {}) : { result: { erreur: `Outil inconnu : ${name}` } }); } catch (e) { out = { result: { erreur: String(e.message || e) } }; }
        if (out.note) notes.push(out.note);
        responses.push({ functionResponse: { name, response: out.result } });
      }
      history.push({ role: 'user', parts: responses });
    }
    throw new CoachError('C’est trop d’un coup pour moi. Redis-moi ça en deux fois ?', 'loop');
  } catch (e) {
    history.length = mark; // on retire le tour raté pour ne pas casser l'historique
    throw e;
  }
}

// Transcription de secours (quand la reconnaissance vocale de Safari ne marche pas) : audio WAV -> texte.
export async function transcribe(wavBase64) {
  const cfg = getCfg();
  const data = await gemini({
    contents: [{ role: 'user', parts: [
      { text: 'Transcris fidèlement cet enregistrement en français, mot pour mot, sans commentaire. Si on n’entend aucune parole, réponds uniquement : (silence)' },
      { inlineData: { mimeType: 'audio/wav', data: wavBase64 } },
    ] }],
    generationConfig: { temperature: 0, maxOutputTokens: 2048 },
  }, cfg);
  const t = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
  return /^\(?silence\)?\.?$/i.test(t) ? '' : t;
}

// Voix naturelle : le texte devient de l'audio (PCM 16 bits, 24 kHz). Renvoie { data, rate } ou lève une erreur.
let ttsCooldown = 0;
export const voiceAvailable = () => Date.now() > ttsCooldown;
export async function synthesize(text) {
  const cfg = getCfg();
  if (!cfg.key) throw new CoachError('Pas de clé', 'nokey');
  if (!voiceAvailable()) throw new CoachError('Voix naturelle en pause', 'cooldown');
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 20000); const t0 = Date.now();
  try {
    const res = await fetch(`${API}/${encodeURIComponent(cfg.ttsModel)}:generateContent?key=${encodeURIComponent(cfg.key)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal,
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: `Lis en français, d’un ton chaleureux et naturel de coach sportif : ${text}` }] }],
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: cfg.voiceName || 'Kore' } } } },
      }),
    });
    dbg(`voix gemini → ${res.status} en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    if (!res.ok) {
      let d = ''; try { d = (await res.json())?.error?.message || ''; } catch (e) { /* ignore */ }
      dbg(`voix gemini erreur : ${d.slice(0, 160)}`);
      ttsCooldown = Date.now() + (res.status === 429 ? 90000 : 300000); // on laisse souffler le quota, la voix de l'iPhone prend le relais
      throw new CoachError(`voix ${res.status}`, 'tts');
    }
    const j = await res.json();
    const part = (j.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData?.data);
    if (!part) { ttsCooldown = Date.now() + 60000; throw new CoachError('voix vide', 'tts'); }
    const m = String(part.inlineData.mimeType || '').match(/rate=(\d+)/);
    return { data: part.inlineData.data, rate: m ? Number(m[1]) : 24000 };
  } catch (e) {
    if (e.name === 'AbortError') { ttsCooldown = Date.now() + 60000; dbg('voix gemini : délai dépassé'); throw new CoachError('voix trop lente', 'tts'); }
    throw e;
  } finally { clearTimeout(timer); }
}

// Diagnostic de bout en bout : chaque ligne dit si l'étape marche, et sinon pourquoi.
export async function diagnose(version, onUpdate = () => {}) {
  const out = []; const cfg = getCfg();
  const push = (label, ok, detail = '') => { out.push({ label, ok, detail }); onUpdate(out, null); };
  const step = async (label, fn, ms = 25000) => {
    onUpdate(out, label);
    try { const d = await Promise.race([fn(), new Promise((_, rej) => setTimeout(() => rej(new Error('pas de réponse après ' + ms / 1000 + ' s')), ms))]); push(label, true, d || ''); return true; }
    catch (e) { push(label, false, String(e.detail ? `${e.message} (${e.detail})` : e.message || e).slice(0, 240)); return false; }
  };
  push('Version de l’app', true, String(version));
  push('Clé Gemini', !!cfg.key, cfg.key ? `${cfg.key.slice(0, 4)}… (${cfg.key.length} caractères)` : 'absente');
  if (!cfg.key) return out;
  let models = [];
  await step('Modèles accessibles avec ta clé', async () => { const l = await listModels(cfg.key); models = l.filter(usable); return models.slice(0, 8).join(', ') || `aucun modèle utilisable (${l.length} au total)`; }, 15000);
  const cands = [...new Set([MODEL_CHAIN[0], cfg.model, ...MODEL_CHAIN, ...models])].filter((m) => !models.length || models.includes(m)).slice(0, 4);
  let good = null;
  for (const m of cands) {
    const ok = await step(`Test du modèle ${m}`, async () => {
      const t0 = Date.now();
      const d = await geminiOne({ contents: [{ role: 'user', parts: [{ text: 'Réponds uniquement : OK' }] }], generationConfig: { maxOutputTokens: 256 } }, { ...cfg, model: m, timeout: 15000 }, 5);
      return `répond en ${((Date.now() - t0) / 1000).toFixed(1)} s · « ${(d.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('').trim().slice(0, 30)} »`;
    }, 20000);
    if (ok) { good = m; if (m !== cfg.model) setCfg({ model: m }); break; }
  }
  if (good) {
    await step('Outils du coach (saisie, suppression…)', async () => {
      const d = await geminiOne({ systemInstruction: { parts: [{ text: systemPrompt() }] }, contents: [{ role: 'user', parts: [{ text: 'Combien de calories me reste-t-il aujourd’hui ?' }] }], tools: [{ functionDeclarations: cleanTools() }], generationConfig: { maxOutputTokens: 1024 } }, { ...cfg, model: good, timeout: 20000 }, 5);
      const parts = d.candidates?.[0]?.content?.parts || []; return parts.some((x) => x.functionCall) ? `outil appelé : ${parts.find((x) => x.functionCall).functionCall.name}` : parts.length ? 'réponse reçue' : 'réponse vide';
    }, 25000);
  } else push('Réponse du coach', false, 'aucun modèle ne répond : voir les lignes rouges ci-dessus');
  await step('Voix naturelle Gemini', async () => { const a = await synthesize('Test.'); return `${Math.round(a.data.length / 1365)} ms d’audio`; }, 20000);
  const vs = typeof speechSynthesis !== 'undefined' ? speechSynthesis.getVoices().filter((v) => /^fr/i.test(v.lang)) : [];
  push('Voix de l’iPhone', vs.length > 0, vs.length ? vs[0].name : 'aucune voix française trouvée');
  const sr = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  push('Reconnaissance vocale Safari', sr, sr ? 'disponible' : 'indisponible (le mode enregistrement sera utilisé)');
  onUpdate(out, null);
  return out;
}

export async function testKey(key, model) {
  const data = await gemini({ contents: [{ role: 'user', parts: [{ text: 'Réponds uniquement : OK' }] }], generationConfig: { maxOutputTokens: 256 } }, { ...getCfg(), key, model });
  return !!data.candidates?.length;
}
