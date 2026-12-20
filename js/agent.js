// Cerveau du coach : client Gemini (offre gratuite) + outils qui lisent et écrivent dans le journal.
import { getState, update, uid, today } from './store.js';
import {
  norm, n0, n1, addDays, fmtDateLong, DAY_TYPES, targetsFor, slotsFor, SLOT_NAMES, sumLog, effectiveProfile,
  makeFoodLookup, allFoods, macrosFor, per100,
} from './calc.js';

// ---------- Réglages (hors sauvegarde de l'app : la clé ne sort jamais de l'appareil) ----------
const CFG_KEY = 'nutriperso:coach';
const CFG_DEFAULT = { key: '', model: 'gemini-flash-latest', speak: true, stt: 'auto' };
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
    repas_saisis: ents.map((e) => ({ entry_id: e.id, repas: SLOT_NAMES[e.slot] || 'Autre', nom: e.name, ...macroOut(e) })),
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

ANALYSE ET COACHING
- Pour un bilan du jour ou de la semaine, utilise get_day ou get_history, puis donne les deux ou trois points qui comptent : calories vs objectif, protéines, fibres, régularité, tendance du poids. Sois honnête, sans blâmer.
- Adapte tes conseils au type de journée (muscu, course, repos) et à l’objectif.
- Tu n’es pas médecin : pas de conseil médical, ni de régime extrême.

Si on te dit juste bonjour, réponds brièvement et demande ce qu’il a mangé ou comment s’est passée sa séance.`;
}

// ---------- Appels Gemini ----------
const API = 'https://generativelanguage.googleapis.com/v1beta/models';
export class CoachError extends Error { constructor(msg, code) { super(msg); this.code = code; } }

let thinkingOk = true; // passe à false si le modèle refuse de désactiver la réflexion
async function gemini(body, cfg, attempt = 0) {
  if (!cfg.key) throw new CoachError('Colle d’abord ta clé Gemini dans les réglages du coach.', 'nokey');
  const payload = thinkingOk ? { ...body, generationConfig: { ...body.generationConfig, thinkingConfig: { thinkingBudget: 0 } } } : body;
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 60000); const t0 = Date.now();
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
    if (/thinking/i.test(d)) { thinkingOk = false; dbg('réflexion non désactivable, nouvel essai'); return gemini(body, cfg, attempt); }
  }
  if ((res.status === 503 || res.status === 500) && attempt < 2) { await new Promise((r) => setTimeout(r, 1200 * (attempt + 1))); return gemini(body, cfg, attempt + 1); }
  if (res.status === 429 && attempt < 1) { await new Promise((r) => setTimeout(r, 4000)); return gemini(body, cfg, attempt + 1); }
  if (!res.ok) {
    let detail = ''; try { detail = (await res.json())?.error?.message || ''; } catch (e) { /* ignore */ }
    dbg(`erreur ${res.status} : ${detail}`);
    if (res.status === 400 && /API key/i.test(detail)) throw new CoachError('Clé Gemini refusée. Vérifie-la dans les réglages du coach.', 'badkey');
    if (res.status === 403) throw new CoachError('Clé Gemini non autorisée. Vérifie-la dans les réglages du coach.', 'badkey');
    if (res.status === 404) throw new CoachError(`Modèle « ${cfg.model} » introuvable. Change le modèle dans les réglages du coach.`, 'model');
    if (res.status === 429) throw new CoachError('Quota gratuit atteint pour le moment. Réessaie dans une minute.', 'quota');
    throw new CoachError(`Erreur du service (${res.status}). ${detail.slice(0, 120)}`, 'http');
  }
  return res.json();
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
      const data = await gemini({
        systemInstruction: { parts: [{ text: systemPrompt() }] },
        contents: trimmed(),
        tools: [{ functionDeclarations: TOOLS }],
        generationConfig: { temperature: 0.4, maxOutputTokens: 4096 },
      }, cfg);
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

export async function testKey(key, model) {
  const data = await gemini({ contents: [{ role: 'user', parts: [{ text: 'Réponds uniquement : OK' }] }], generationConfig: { maxOutputTokens: 256 } }, { ...getCfg(), key, model });
  return !!data.candidates?.length;
}
