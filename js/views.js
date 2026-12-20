// Écrans de l'application et leurs actions.
import {
  n0, n1, n1f, clamp, norm, ymd, addDays, parseYmd, weekdayIndex, fmtDateLong, fmtDateShort, DAYS_SHORT, DAYS_LONG,
  DAY_TYPES, ACTIVITIES, DEFICITS, bmr, tdee, baseTarget, targetsFor, dayFactor, dayTypeOf, effectiveProfile, slotsFor, SLOT_NAMES,
  makeFoodLookup, allFoods, isExcluded, recipeBase, scaledMacros, scaleFor, recipeExcluded, niceGrams, generateDay, resolvePlan,
  shoppingList, fmtQty, sumLog, movingAverage, macrosFor, per100,
} from './calc.js';
import { CATS, convertGrams } from './foods.js';
import { RECIPES, RECIPE_BY_ID, PANTRY } from './recipes.js';
import { getState, update, uid, today, replaceState, resetAll, hasStorage } from './store.js';
import { esc, $, $$, num, IC, header, bar, tiles, tile, macroLine, seg, chips, openSheet, closeSheet, toast } from './ui.js';
import { startScan } from './scan.js';
import { VERSION } from './version.js';
import { viewHome, viewHealth, viewTraining, viewMemory } from './athlete.js';

const S = () => getState();
const getFood = (id) => makeFoodLookup(S())(id);
export const go = (h) => { if (location.hash === h) window.dispatchEvent(new Event('hashchange')); else location.hash = h; };

// État d'interface (non sauvegardé)
const U = {
  foodQuery: '', foodCat: 'all', foodSel: null, slot: null,
  planDate: null, mealsTab: 'plan', libFilter: 'all',
  quickMode: 'cal', quick: { name: '', kcal: '', p: '', g: '', l: '', f: '' },
  range: 14, metab: null, pickQuery: '',
};

const SLOT_TO = { pd: 'au petit-déjeuner', dj: 'au déjeuner', co: 'à la collation', di: 'au dîner' };
const slotTo = (s) => SLOT_TO[s] || 'au repas';
const defaultGrams = (f) => (f.unitG && ['œuf', 'banane', 'pomme', 'orange', 'avocat', 'c. à soupe'].includes(f.unit) ? f.unitG : f.kcal >= 700 ? 10 : f.kcal >= 450 ? 20 : 100);
const slotLabel = (s) => SLOT_NAMES[s] || 'Autre';
function nextSlot(date) {
  const s = S();
  const slots = slotsFor(s.profile.meals).map((x) => x[0]);
  const ents = s.log[date] || [];
  return slots.find((sl) => !ents.some((e) => e.slot === sl)) || slots[slots.length - 1];
}
const curSlot = (date = today()) => {
  const slots = slotsFor(S().profile.meals).map((x) => x[0]);
  return U.slot && slots.includes(U.slot) ? U.slot : nextSlot(date);
};
function slotChips(act, on) {
  return chips(slotsFor(S().profile.meals).map(([k, n]) => [k, n]), on, act);
}
function logEntry(date, entry) {
  update((s) => { (s.log[date] ||= []).push({ id: uid(), ...entry }); });
}
function ensurePlan(date) {
  const s = S();
  if (!s.plans[date] || s.plans[date].meals !== s.profile.meals) {
    const p = generateDay(s, date);
    update((st) => { st.plans[date] = p; }, { silent: true });
  }
  return resolvePlan(S(), date);
}
const dayTypeName = (type) => DAY_TYPES[type].name;
const pctBar = (parts) => `<div style="display:flex;height:12px;border-radius:6px;overflow:hidden;gap:3px">${parts.map(([f, c]) => `<span style="flex:${f};background:var(--${c})"></span>`).join('')}</div>`;

// =====================================================================
// AUJOURD'HUI
// =====================================================================
function viewToday() {
  const s = S(); const date = today(); const tg = targetsFor(s, date);
  const entries = s.log[date] || []; const tot = sumLog(entries);
  const remaining = tg.kcal - tot.kcal;
  const pct = clamp(tot.kcal / tg.kcal, 0, 1);
  const wd = weekdayIndex(date);
  const label = !s.overrides[date] && tg.type === 'muscu' ? ` · ${s.week[wd].label.split(' · ')[0]}` : '';
  const plan = ensurePlan(date);
  const slots = slotsFor(s.profile.meals);

  const rows = slots.map(([slot, name]) => {
    const ents = entries.filter((e) => e.slot === slot);
    if (ents.length) {
      const k = ents.reduce((a, e) => a + e.kcal, 0);
      return `<button class="row" data-act="slotsheet" data-slot="${slot}"><span class="check">${IC.check(16)}</span><span class="m"><div class="n">${name}</div><div class="d">${esc(ents.map((e) => e.name).join(', '))}</div></span><span class="k num">${n0(k)} <small>kcal</small></span></button>`;
    }
    const it = plan?.items.find((x) => x.slot === slot);
    return `<div class="row dash"><a class="m" href="#recipe/${it ? it.recipe.id : ''}/${date}/${slot}" style="text-decoration:none;color:inherit"><div class="n">${name}</div><div class="d">${it ? `Suggestion : ${esc(it.recipe.name)} · ${n0(Math.round(it.macros.kcal / 5) * 5)} kcal` : 'Aucun repas prévu'}</div></a><button class="round" data-act="logplan" data-slot="${slot}" aria-label="Ajouter ${name}">${IC.plus(18)}</button></div>`;
  }).join('');
  const orphans = entries.filter((e) => !slots.some((x) => x[0] === e.slot));
  const orphanRow = orphans.length ? `<button class="row" data-act="slotsheet" data-slot="other"><span class="check">${IC.check(16)}</span><span class="m"><div class="n">Autres</div><div class="d">${esc(orphans.map((e) => e.name).join(', '))}</div></span><span class="k num">${n0(orphans.reduce((a, e) => a + e.kcal, 0))} <small>kcal</small></span></button>` : '';

  return `<div class="view">
${header({ sub: fmtDateLong(date), title: 'Aujourd’hui' })}
<section class="hero herorow" aria-label="Calories du jour">
  <div class="ringbox"><svg width="124" height="124" viewBox="0 0 124 124" aria-hidden="true"><circle cx="62" cy="62" r="52" fill="none" stroke="var(--track)" stroke-width="12"/><circle cx="62" cy="62" r="52" fill="none" stroke="${remaining < 0 ? 'var(--p)' : 'var(--ring)'}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${(pct * 326.7).toFixed(1)} 327" transform="rotate(-90 62 62)"/></svg>
  <div class="mid"><div class="big num">${n0(Math.abs(remaining))}</div><div class="lab">${remaining >= 0 ? 'kcal restantes' : 'kcal en trop'}</div></div></div>
  <div class="herocol">
    <div class="l"><span>Objectif</span><b class="num">${n0(tg.kcal)} kcal</b></div>
    <div class="l"><span>Consommé</span><b class="num">${n0(tot.kcal)} kcal</b></div>
    <button class="pillbtn" data-act="daytype" aria-label="Changer le type de jour" style="align-self:flex-start">Jour ${DAY_TYPES[tg.type].short.toLowerCase()}${label}${IC.down(14)}</button>
  </div>
</section>
<section class="card" style="gap:10px;padding:14px 16px" aria-label="Macronutriments">
  ${bar('Protéines', tot.p, tg.p, 'p')}${bar('Glucides', tot.g, tg.g, 'g')}${bar('Lipides', tot.l, tg.l, 'l')}${bar('Fibres', tot.f, tg.f, 'f')}
</section>
<section class="list" aria-label="Repas du jour">
  <div class="sechd"><h2 class="sec">Repas du jour</h2><a class="linkbtn" href="#quick">${IC.plus(14, 2.6)}Ajout rapide</a></div>
  ${rows}${orphanRow}
</section>
</div>`;
}

function slotSheet(slot) {
  const date = today(); const s = S();
  const slots = slotsFor(s.profile.meals).map((x) => x[0]);
  const ents = (s.log[date] || []).filter((e) => (slot === 'other' ? !slots.includes(e.slot) : e.slot === slot));
  openSheet(`<h3>${slot === 'other' ? 'Autres' : slotLabel(slot)}</h3>
<div class="list">${ents.map((e) => `<div class="row"><span class="m"><div class="n">${esc(e.name)}</div><div class="d">${macroLine(e)}</div></span><span class="k num">${n0(e.kcal)} <small>kcal</small></span><button class="step" data-act="delentry" data-id="${e.id}" aria-label="Supprimer ${esc(e.name)}">${IC.trash(16)}</button></div>`).join('')}</div>
${slot !== 'other' ? `<button class="btn" data-act="addto" data-slot="${slot}">Ajouter un aliment</button><button class="btn ghost" data-act="quickto" data-slot="${slot}">Ajout rapide</button>` : ''}`);
}

function dayTypeSheet() {
  const date = today(); const s = S(); const cur = dayTypeOf(s, date);
  openSheet(`<h3>Type de jour</h3><p class="mut">Les calories et les glucides s’adaptent à ton entraînement.</p>
<div class="list">${Object.entries(DAY_TYPES).map(([k, v]) => {
    const kcal = Math.round((baseTarget(effectiveProfile(s)) * dayFactor(s, k)) / 10) * 10;
    return `<button class="row" data-act="setday" data-v="${k}" style="${k === cur ? 'outline:2px solid var(--acc)' : ''}"><span class="dot" style="background:var(--${v.color})"></span><span class="m"><div class="n">${v.name}</div></span><span class="k num">${n0(kcal)} <small>kcal</small></span></button>`;
  }).join('')}</div>
${s.overrides[date] ? '<button class="btn ghost" data-act="setday" data-v="">Revenir à ma semaine type</button>' : ''}`);
}

// =====================================================================
// ALIMENTS
// =====================================================================
function foodRows() {
  const s = S(); const q = norm(U.foodQuery);
  let list = allFoods(s).filter((f) => !isExcluded(s, f.name));
  if (U.foodCat !== 'all') list = list.filter((f) => (U.foodCat === 'custom' ? f.custom : f.cat === U.foodCat));
  if (q) list = list.filter((f) => norm(f.name).includes(q));
  if (!list.length) return `<div class="empty">Aucun aliment trouvé.<br>Scanne un produit ou crée-le toi-même.</div>`;
  return list.slice(0, 80).map((f) => {
    const m = per100(f, 'cru');
    return `<button class="row" data-act="pickfood" data-id="${f.id}" style="min-height:56px"><span class="m"><div class="n">${esc(f.name)} <span class="mut" style="font-weight:600;font-size:12px">${f.ratio ? 'cru · 100 g' : '100 g'}</span></div><div class="d">${macroLine(m)}</div></span><span class="k num">${n0(m.kcal)} <small>kcal</small></span></button>`;
  }).join('');
}

function foodLive() {
  const sel = U.foodSel; if (!sel) return '';
  const f = getFood(sel.id); if (!f) return '';
  const m = macrosFor(f, sel.g, sel.st);
  let eq = '';
  if (f.ratio) {
    const other = sel.st === 'cru' ? 'cuit' : 'cru';
    eq = `${n0(sel.g)} g ${sel.st} ≈ ${n0(convertGrams(f, sel.g, sel.st, other))} g ${other}`;
  } else if (f.unit && f.unitG) eq = `1 ${f.unit} ≈ ${f.unitG} g`;
  return `<div class="small bb mut" style="text-align:right">${eq}</div>${tiles(m)}`;
}

function foodCard() {
  const sel = U.foodSel; if (!sel) return '';
  const f = getFood(sel.id); if (!f) return '';
  const units = f.unit && f.unitG ? `<div class="chips">${[1, 2, 3].map((n) => `<button class="chip" data-act="funit" data-n="${n}">${n} ${f.unit}${n > 1 && f.unit === 'œuf' ? 's' : ''}</button>`).join('')}</div>` : '';
  return `<section class="card" aria-label="Aliment sélectionné">
<div class="sechd"><div><h2 style="font:700 20px var(--disp)">${esc(f.name)}</h2>${f.ratio ? `<div class="small bb mut">Cuisson : poids × ${n1(f.ratio)}</div>` : ''}</div><button class="step" data-act="funsel" aria-label="Fermer">${IC.close(16)}</button></div>
${f.ratio ? seg([['cru', 'Cru'], ['cuit', 'Cuit']], sel.st, 'fstate') : ''}
<div style="display:flex;align-items:center;justify-content:center;gap:14px"><button class="ibtn" data-act="fstep" data-v="-1" aria-label="Moins">${IC.minus(20)}</button><label style="display:flex;align-items:baseline;gap:6px"><input id="fgrams" class="numin" style="width:5ch;font-size:32px" type="number" inputmode="decimal" min="0" step="any" value="${Math.round(sel.g * 10) / 10}" data-input="fgrams" aria-label="Poids en grammes"><span class="b mut">g</span></label><button class="ibtn" data-act="fstep" data-v="1" aria-label="Plus">${IC.plus(20)}</button></div>
${units}
<div id="foodlive" style="display:flex;flex-direction:column;gap:8px">${foodLive()}</div>
<div class="lbl">Ajouter à</div>${slotChips('fslot', curSlot())}
<button class="btn" data-act="addfood">Ajouter ${slotTo(curSlot())}</button>
</section>`;
}

function viewFoods() {
  const cats = [['all', 'Tous'], ...CATS, ...(S().customFoods.length ? [['custom', 'Mes aliments']] : [])];
  return `<div class="view">
${header({ sub: 'Table nutritionnelle', title: 'Aliments' })}
<div style="display:flex;gap:8px"><label class="search">${IC.search(20)}<input id="fsearch" data-input="fsearch" type="search" placeholder="Rechercher un aliment" value="${esc(U.foodQuery)}" aria-label="Rechercher un aliment" autocomplete="off"></label><a class="ibtn" href="#scan" style="width:48px;height:48px;background:var(--acc);color:var(--onacc);border:0;border-radius:24px" aria-label="Scanner un code-barres">${IC.scan(22)}</a></div>
<div id="foodcard">${foodCard()}</div>
${chips(cats, U.foodCat, 'fcat', 'scroll')}
<div style="display:flex;gap:8px"><a class="btn ghost sm" href="#compose">Composer un plat</a><button class="btn ghost sm" data-act="newfood">+ Aliment perso</button></div>
<section class="list" id="foodlist" aria-label="Aliments">${foodRows()}</section>
<p class="small mut">Valeurs moyennes pour 100 g, proches des tables CIQUAL. Tu peux corriger ou ajouter tes propres produits.</p>
</div>`;
}

function customFoodSheet(prefill = {}) {
  openSheet(`<h3>${prefill.id ? 'Produit' : 'Nouvel aliment'}</h3><p class="mut">Valeurs pour 100 g, comme sur l’emballage.</p>
<div class="field"><label for="cf-name">Nom</label><input id="cf-name" class="input" value="${esc(prefill.name || '')}" placeholder="Ex. Skyr nature"></div>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
${[['kcal', 'Calories (kcal)'], ['p', 'Protéines (g)'], ['g', 'Glucides (g)'], ['l', 'Lipides (g)'], ['f', 'Fibres (g)']].map(([k, l]) => `<div class="field"><label for="cf-${k}">${l}</label><input id="cf-${k}" class="input" type="number" inputmode="decimal" step="any" min="0" value="${prefill[k] ?? ''}"></div>`).join('')}
</div>
<button class="btn" data-act="savefood" data-barcode="${esc(prefill.barcode || '')}" data-id="${esc(prefill.id || '')}">Enregistrer dans mes aliments</button>`);
}

// =====================================================================
// COMPOSEUR DE PLAT
// =====================================================================
function composerTotals() {
  const s = S(); const c = s.composer;
  const t = { kcal: 0, p: 0, g: 0, l: 0, f: 0 };
  c.items.forEach((it) => { const f = getFood(it.fid); if (!f) return; const m = macrosFor(f, it.g, it.st); for (const k in t) t[k] += m[k]; });
  return t;
}
function composerTotalsHtml() {
  const s = S(); const t = composerTotals(); const date = today(); const tg = targetsFor(s, date);
  const day = sumLog(s.log[date] || []);
  const leftK = tg.kcal - day.kcal - t.kcal; const protAfter = day.p + t.p;
  return `<div class="herorow" style="justify-content:space-between;gap:8px"><span class="bb mut" style="color:var(--hmuted)">Total du plat</span><b class="num" style="font:700 28px/1 var(--disp)">${n0(t.kcal)} <span style="font-size:14px">kcal</span></b></div>
<div class="num bb" style="display:flex;gap:14px;flex-wrap:wrap;font-size:13px"><span>P ${n0(t.p)} g</span><span>G ${n0(t.g)} g</span><span>L ${n0(t.l)} g</span><span>Fibres ${n0(t.f)} g</span></div>
<div class="small b" style="color:var(--hmuted)">Avec ce plat : ${n0(protAfter)} g de protéines sur ${n0(tg.p)} g, et ${leftK >= 0 ? `il te reste ${n0(leftK)} kcal` : `tu dépasses de ${n0(-leftK)} kcal`}.</div>`;
}
function composerRows() {
  const c = S().composer;
  if (!c.items.length) return `<div class="empty">Ajoute des ingrédients pour composer ton plat.</div>`;
  return c.items.map((it, i) => {
    const f = getFood(it.fid); if (!f) return '';
    const m = macrosFor(f, it.g, it.st);
    return `<div class="row" style="flex-wrap:wrap;gap:8px 10px;padding:10px 12px 10px 14px"><span class="m" style="flex:1 1 55%"><div class="n">${esc(f.name)}</div></span>
<span class="k num"><span id="ck-${i}">${n0(m.kcal)}</span> <small>kcal</small></span>
<button class="step" data-act="cdel" data-i="${i}" aria-label="Retirer ${esc(f.name)}" style="border-color:transparent">${IC.close(14)}</button>
<div style="flex-basis:100%;display:flex;align-items:center;gap:10px">${f.ratio ? `<button class="tag mut" data-act="cstate" data-i="${i}" aria-label="Changer cru ou cuit">${it.st} ⇄</button>` : '<span class="tag mut">tel quel</span>'}<span style="flex:1"></span>
<button class="step" data-act="cstep" data-i="${i}" data-v="-1" aria-label="Moins">${IC.minus(14)}</button>
<span style="display:flex;align-items:baseline;gap:3px"><input class="numin" style="width:4.6ch;font-size:19px" type="number" inputmode="decimal" step="any" min="0" value="${Math.round(it.g)}" data-input="cg" data-i="${i}" aria-label="Poids de ${esc(f.name)} en grammes"><span class="small bb mut">g</span></span>
<button class="step" data-act="cstep" data-i="${i}" data-v="1" aria-label="Plus">${IC.plus(14)}</button></div></div>`;
  }).join('');
}
function viewCompose() {
  const c = S().composer;
  return `<div class="view">
${header({ sub: 'Composeur de plat', title: 'Mon plat', back: '#foods', gear: false })}
<div class="field"><label for="cname">Nom du plat</label><input id="cname" class="input" data-change="cname" value="${esc(c.name)}"></div>
<section class="list" id="crows" aria-label="Ingrédients">${composerRows()}</section>
<button class="btn ghost sm" data-act="cadd">${IC.plus(16)} Ajouter un ingrédient</button>
<section class="hero" style="display:flex;flex-direction:column;gap:10px" id="ctotals">${composerTotalsHtml()}</section>
<div class="lbl">Ajouter à</div>${slotChips('cslot', curSlot())}
<button class="btn" data-act="csave" ${c.items.length ? '' : 'disabled'}>Enregistrer dans Aujourd’hui</button>
${c.items.length ? '<button class="btn danger sm" data-act="cclear">Vider le plat</button>' : ''}
</div>`;
}
function pickerSheet() {
  U.pickQuery = '';
  openSheet(`<h3>Ajouter un ingrédient</h3><label class="search">${IC.search(20)}<input id="psearch" data-input="psearch" type="search" placeholder="Rechercher" aria-label="Rechercher un aliment" autocomplete="off"></label><div class="list" id="plist">${pickerRows()}</div>`);
  setTimeout(() => $('#psearch')?.focus(), 50);
}
function pickerRows() {
  const s = S(); const q = norm(U.pickQuery);
  const list = allFoods(s).filter((f) => !isExcluded(s, f.name) && (!q || norm(f.name).includes(q))).slice(0, 40);
  return list.map((f) => `<button class="row" data-act="ppick" data-id="${f.id}"><span class="m"><div class="n">${esc(f.name)}</div></span><span class="k num">${n0(per100(f, 'cru').kcal)} <small>kcal/100 g</small></span></button>`).join('') || '<div class="empty">Aucun résultat</div>';
}

// =====================================================================
// AJOUT RAPIDE
// =====================================================================
function quickCalc() {
  const q = U.quick;
  const p = num(q.p), g = num(q.g), l = num(q.l), f = num(q.f);
  return U.quickMode === 'mac' ? p * 4 + g * 4 + l * 9 : num(q.kcal);
}
function viewQuick() {
  const s = S(); const q = U.quick; const slot = curSlot();
  const recents = []; const seen = new Set();
  Object.keys(s.log).sort().reverse().slice(0, 30).forEach((d) => s.log[d].slice().reverse().forEach((e) => {
    if (e.src === 'quick' && !seen.has(e.name + e.kcal) && recents.length < 4) { seen.add(e.name + e.kcal); recents.push(e); }
  }));
  const mac = (k, lab, col) => `<div class="field" style="flex:1;min-width:0"><label for="q-${k}">${lab}</label><input id="q-${k}" class="input" style="padding:0 8px;text-align:center;height:44px" type="number" inputmode="decimal" step="any" min="0" data-input="qf" data-k="${k}" value="${esc(q[k])}" placeholder="0"></div>`;
  return `<div class="view">
${header({ sub: 'Sans pesée', title: 'Ajout rapide', back: '#today', gear: false })}
${seg([['cal', 'Calories'], ['mac', 'Macros']], U.quickMode, 'qmode')}
<section class="card">
<div class="field"><label for="q-name">Nom (facultatif)</label><input id="q-name" class="inline-in" data-input="qf" data-k="name" value="${esc(q.name)}" placeholder="Ex. Pain au chocolat"></div><div class="hr" style="margin:0"></div>
${U.quickMode === 'cal'
    ? `<div class="bignum"><input id="q-kcal" data-input="qf" data-k="kcal" type="number" inputmode="decimal" min="0" step="any" value="${esc(q.kcal)}" placeholder="0" aria-label="Calories"><span>kcal</span></div>`
    : `<div class="bignum"><b class="num" id="q-auto" style="font:700 52px/1 var(--disp);color:var(--acc)">${n0(quickCalc())}</b><span>kcal</span></div>`}
</section>
<div><div class="lbl" style="margin-bottom:6px">Macros ${U.quickMode === 'cal' ? '(facultatif)' : ''}</div><div style="display:flex;gap:6px">${mac('p', 'Prot. g')}${mac('g', 'Gluc. g')}${mac('l', 'Lip. g')}${mac('f', 'Fibres g')}</div></div>
<div><div class="lbl" style="margin-bottom:6px">Ajouter à</div>${slotChips('qslot', slot)}</div>
${recents.length ? `<section class="list"><h2 class="sec">Récents</h2>${recents.map((e) => `<button class="row" data-act="qrecent" data-id="${e.id}" style="min-height:44px"><span class="m"><div class="n">${esc(e.name)}</div></span><span class="k num">${n0(e.kcal)} <small>kcal</small></span>${IC.plus(18)}</button>`).join('')}</section>` : ''}
<button class="btn" data-act="qadd">Ajouter ${slotTo(slot)}</button>
</div>`;
}

// =====================================================================
// REPAS (plan du jour + bibliothèque)
// =====================================================================
function viewMeals() {
  const s = S(); const date = U.planDate || today(); U.planDate = date;
  const tg = targetsFor(s, date);
  const head = header({ sub: `Plan · ${DAY_TYPES[tg.type].short}`, title: 'Repas' });
  const tabs = seg([['plan', 'Plan du jour'], ['lib', 'Bibliothèque']], U.mealsTab, 'mtab');
  if (U.mealsTab === 'lib') return `<div class="view">${head}${tabs}${libraryHtml()}</div>`;
  const plan = ensurePlan(date);
  const slots = slotsFor(s.profile.meals);
  const colors = { pd: 'g', co: 'f', dj: 'p', di: 'l' };
  const nav = `<div style="display:flex;align-items:center;justify-content:space-between"><button class="ibtn" data-act="pday" data-v="-1" aria-label="Jour précédent">${IC.back(20)}</button><div class="b" style="text-align:center">${fmtDateLong(date)}<div class="small mut b">${n0(tg.kcal)} kcal · ${dayTypeName(tg.type)}</div></div><button class="ibtn" data-act="pday" data-v="1" aria-label="Jour suivant">${IC.chev(20)}</button></div>`;
  const bars = pctBar(slots.map(([k, , p]) => [p * 100, colors[k]]));
  const legend = `<div class="num small b mut" style="display:flex;justify-content:space-between">${slots.map(([, n, p]) => `<span>${n.replace('Petit-déjeuner', 'Petit-déj.')} ${Math.round(p * 100)} %</span>`).join('')}</div>`;
  const rows = plan.items.map((it) => {
    const tags = it.recipe.tags.includes('veille') ? 'Veille' : it.recipe.tags.includes('plaisir') ? 'Plaisir' : it.recipe.tags.includes('batch') ? 'Batch' : `${it.recipe.min} min`;
    return `<div class="row" style="min-height:76px;padding-left:12px"><span style="width:6px;height:46px;border-radius:3px;background:var(--${colors[it.slot]});flex:none"></span>
<a class="m" href="#recipe/${it.recipe.id}/${date}/${it.slot}" style="text-decoration:none;color:inherit"><div class="small b mut" style="letter-spacing:.03em">${it.name.toUpperCase()} · ${tags.toUpperCase()}</div><div class="n" style="white-space:normal">${esc(it.recipe.name)}</div><div class="d">${macroLine(it.macros)}</div></a>
<div style="text-align:right"><div class="bb num" style="font-size:15px">${n0(Math.round(it.macros.kcal / 5) * 5)}</div><div class="small b mut">kcal</div></div>
<button class="step" style="width:36px;height:36px" data-act="swap" data-slot="${it.slot}" aria-label="Changer ${it.name}">${IC.swap(18)}</button></div>`;
  }).join('');
  const tot = sumLog(plan.items.map((i) => i.macros));
  return `<div class="view">${head}${tabs}${nav}
${seg([[3, '3 repas'], [4, '4 repas']], s.profile.meals, 'mealsn')}
<div style="display:flex;flex-direction:column;gap:6px">${bars}${legend}</div>
<section class="list" aria-label="Repas du plan">${rows}</section>
<div class="hero num bb" style="display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-radius:calc(var(--r) - 6px);font-size:13px"><span>Total du plan</span><span>${n0(tot.kcal)} kcal · P ${n0(tot.p)} · G ${n0(tot.g)} · L ${n0(tot.l)} · F ${n0(tot.f)}</span></div>
<button class="btn ghost sm" data-act="regen">Régénérer le plan</button>
<p class="small mut">Les quantités sont ajustées pour atteindre tes calories de ce moment de la journée. Tu peux changer un repas avec les flèches.</p>
</div>`;
}
const LIB_FILTERS = [['all', 'Tout'], ['pd', 'Petit-déj'], ['co', 'Collation'], ['plat', 'Plats'], ['batch', 'Batch'], ['plaisir', 'Plaisir'], ['vege', 'Végé'], ['rapide', 'Rapide']];
function libraryHtml() {
  const s = S(); const gf = makeFoodLookup(s); const f = U.libFilter;
  const list = RECIPES.filter((r) => !recipeExcluded(s, r, gf)).filter((r) => f === 'all' || r.slot === f || r.tags.includes(f));
  return `${chips(LIB_FILTERS, f, 'lfilter', 'scroll')}<section class="list">${list.map((r) => {
    const b = recipeBase(r, gf);
    return `<a class="row" href="#recipe/${r.id}" style="text-decoration:none;color:inherit;min-height:60px"><span class="m"><div class="n" style="white-space:normal">${esc(r.name)}</div><div class="d">${r.tags.filter((t) => t !== 'rapide' || r.tags.length === 1).map((t) => ({ batch: 'Batch', veille: 'Veille', plaisir: 'Plaisir', vege: 'Végé', rapide: 'Rapide' }[t])).join(' · ')} · ${r.min} min</div></span><span class="k num">${n0(Math.round(b.kcal / 5) * 5)} <small>kcal</small><div class="small mut b">P ${n0(b.p)} g</div></span></a>`;
  }).join('')}</section><p class="small mut">${list.length} recettes. Les quantités affichées dans une recette sont ajustées à ton objectif.</p>`;
}

// =====================================================================
// RECETTE
// =====================================================================
function viewRecipe(rid, date, slot) {
  const s = S(); const r = RECIPE_BY_ID[rid];
  if (!r) return `<div class="view">${header({ sub: 'Recette', title: 'Introuvable', back: '#meals', gear: false })}<div class="empty">Cette recette n’existe pas.</div></div>`;
  date = date || today();
  slot = slot || (r.slot === 'plat' ? 'dj' : r.slot);
  const gf = makeFoodLookup(s); const tg = targetsFor(s, date);
  const slotsDef = slotsFor(s.profile.meals);
  const pct = (slotsDef.find((x) => x[0] === slot) || [0, 0, slot === 'co' ? 0.15 : 0.3])[2];
  const base = recipeBase(r, gf); const k = scaleFor(r, base, tg.kcal * pct, slot); const m = scaledMacros(base, k);
  const tagsTxt = { batch: 'Batch', veille: 'Prêt la veille', plaisir: 'Plaisir', vege: 'Végé', rapide: 'Rapide' };
  const ings = r.ing.map(([fid, g]) => {
    const f = gf(fid); if (!f) return '';
    const raw = niceGrams(f, g * k);
    const cooked = f.ratio ? ` · ${niceGrams(f, g * k * f.ratio).g} g cuit` : '';
    const label = f.ratio ? `${raw.g} g cru` : raw.label;
    return `<div class="row" style="min-height:34px;padding:2px 0;background:none"><span class="m"><div class="n" style="font-weight:700">${esc(f.name)}</div></span><span class="k mut num" style="font-weight:600">${label}${cooked}</span></div>`;
  }).join('');
  return `<div class="view">
${header({ sub: `Recette · ${r.slot === 'plat' ? 'Plat' : r.slot === 'pd' ? 'Petit-déjeuner' : 'Collation'}`, title: r.name, back: '#meals', gear: false })}
<div class="chips">${r.tags.map((t) => `<span class="tag">${tagsTxt[t]}</span>`).join('')}<span class="tag">${r.min} min</span><span class="tag">${r.spices.length} épice${r.spices.length > 1 ? 's' : ''} de base</span></div>
<section class="hero" style="display:flex;flex-direction:column;gap:10px"><div class="herorow" style="justify-content:space-between"><span class="bb" style="color:var(--hmuted);font-size:13px">Portion ajustée · ${slotLabel(slot).toLowerCase()}</span><b class="num" style="font:700 26px/1 var(--disp)">${n0(Math.round(m.kcal / 5) * 5)} <span style="font-size:14px">kcal</span></b></div>
<div class="num bb" style="display:flex;gap:14px;flex-wrap:wrap;font-size:13px"><span>P ${n0(m.p)} g</span><span>G ${n0(m.g)} g</span><span>L ${n0(m.l)} g</span><span>Fibres ${n0(m.f)} g</span></div></section>
<section class="card" style="gap:4px"><h2 class="sec">Ingrédients <span class="mut" style="font:600 12px var(--body)">(pesées crues)</span></h2>${ings}${r.spices.length ? `<div class="small mut b" style="padding-top:6px">Épices : ${r.spices.join(', ')}</div>` : ''}</section>
<section class="card" style="gap:8px"><h2 class="sec">Préparation · ${r.min} min</h2><ol style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px;font-weight:600;font-size:14px">${r.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></section>
<button class="btn" data-act="logrecipe" data-rid="${r.id}" data-date="${date}" data-slot="${slot}" data-k="${k}">Ajouter à ${date === today() ? 'aujourd’hui' : fmtDateShort(date)}</button>
<button class="btn ghost" data-act="recipetoshop" data-rid="${r.id}" data-k="${k}">Ajouter aux courses</button>
</div>`;
}

// =====================================================================
// COURSES
// =====================================================================
function viewShop() {
  const s = S(); const from = today();
  for (let i = 0; i < 7; i++) ensurePlan(addDays(from, i));
  const list = shoppingList(S(), from, 7);
  const groups = CATS.map(([c, n]) => [n, list.filter((x) => x.food.cat === c).sort((a, b) => a.food.name.localeCompare(b.food.name, 'fr'))]).filter((g) => g[1].length);
  const custom = list.filter((x) => x.food.custom);
  if (custom.length) groups.push(['Mes aliments', custom]);
  const extras = S().shopExtra;
  const total = list.length + extras.length;
  const done = list.filter((x) => S().shopChecked[x.food.id]).length + extras.filter((e) => e.done).length;
  const rowHtml = (id, name, q, on, act, key) => `<button class="row" data-act="${act}" data-id="${esc(key)}" style="min-height:44px;background:none;padding:2px 0;${on ? 'opacity:.55;text-decoration:line-through' : ''}"><span style="width:24px;height:24px;border-radius:7px;flex:none;display:flex;align-items:center;justify-content:center;${on ? 'background:var(--acc);color:var(--onacc)' : 'border:2px solid var(--muted)'}">${on ? IC.check(16, 2.8) : ''}</span><span class="m"><div class="n" style="font-weight:700">${esc(name)}</div></span><span class="k mut num" style="font-weight:700;font-size:13px">${esc(q)}</span></button>`;
  const d1 = addDays(from, 6);
  return `<div class="view">
${header({ sub: `${fmtDateShort(from)} → ${fmtDateShort(d1)}`, title: 'Courses' })}
<div style="display:flex;flex-direction:column;gap:6px"><div class="sechd b" style="font-size:13px"><span>${done} sur ${total} articles</span><span class="mut">Poids crus · 7 jours</span></div><div style="height:8px;border-radius:4px;background:var(--line)"><div style="width:${total ? (100 * done) / total : 0}%;height:100%;border-radius:4px;background:var(--acc)"></div></div></div>
${groups.map(([n, items]) => `<section class="card sm" style="gap:0;padding:12px 16px"><div class="bb" style="font-size:12px;color:var(--acc);letter-spacing:.05em;margin-bottom:2px">${n.toUpperCase()}</div>${items.map((x) => rowHtml(x.food.id, x.food.name, fmtQty(x.food, x.grams), !!S().shopChecked[x.food.id], 'shopcheck', x.food.id)).join('')}</section>`).join('')}
${extras.length ? `<section class="card sm" style="gap:0;padding:12px 16px"><div class="bb" style="font-size:12px;color:var(--acc);letter-spacing:.05em;margin-bottom:2px">AJOUTS</div>${extras.map((e) => rowHtml(e.id, e.name, e.qty || '', e.done, 'extracheck', e.id)).join('')}</section>` : ''}
<button class="btn ghost sm" data-act="shopadd">Ajouter une ligne</button>
${done ? '<button class="btn ghost sm" data-act="shopreset">Tout décocher</button>' : ''}
<p class="small mut">La liste suit ton plan des 7 prochains jours. Épices de base à avoir : ${PANTRY.join(', ')}.</p>
</div>`;
}

// =====================================================================
// SUIVI
// =====================================================================
function weightChart(points, range) {
  const end = today(); const start = addDays(end, -(range - 1));
  const all = movingAverage(points.map((p) => ({ d: p.d, v: p.v })), 7);
  const pts = all.filter((p) => p.d >= start);
  if (pts.length < 2) return null;
  const W = 340, H = 172, X0 = 38, X1 = 328, Y0 = 12, Y1 = 140;
  const vals = pts.flatMap((p) => [p.v, p.avg]);
  let vmin = Math.floor(Math.min(...vals) - 0.3), vmax = Math.ceil(Math.max(...vals) + 0.3);
  if (vmax - vmin < 2) vmax = vmin + 2;
  const step = vmax - vmin > 6 ? 2 : 1;
  const di = (d) => Math.round((parseYmd(d) - parseYmd(start)) / 86400000);
  const xs = (d) => X0 + (di(d) / Math.max(1, range - 1)) * (X1 - X0);
  const ys = (v) => Y0 + ((vmax - v) / (vmax - vmin)) * (Y1 - Y0);
  let grid = '';
  for (let v = vmin; v <= vmax; v += step) grid += `<line x1="${X0}" x2="${X1}" y1="${ys(v).toFixed(1)}" y2="${ys(v).toFixed(1)}" stroke="var(--line)"/><text x="${X0 - 6}" y="${(ys(v) + 4).toFixed(1)}" text-anchor="end" font-size="11" font-weight="700" fill="var(--muted)">${v}</text>`;
  const raw = pts.map((p) => `${xs(p.d).toFixed(1)},${ys(p.v).toFixed(1)}`).join(' ');
  const trend = pts.map((p) => `${xs(p.d).toFixed(1)},${ys(p.avg).toFixed(1)}`).join(' ');
  const dots = pts.map((p) => `<circle cx="${xs(p.d).toFixed(1)}" cy="${ys(p.v).toFixed(1)}" r="3" fill="var(--muted)"/>`).join('');
  const last = pts[pts.length - 1];
  return `<svg width="100%" viewBox="0 0 ${W} ${H}" role="img" aria-label="Courbe de poids sur ${range} jours">${grid}<polyline points="${raw}" fill="none" stroke="var(--muted)" stroke-opacity=".6" stroke-width="1.5"/>${dots}<polyline points="${trend}" fill="none" stroke="var(--acc)" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${xs(last.d).toFixed(1)}" cy="${ys(last.avg).toFixed(1)}" r="6" fill="var(--acc)" stroke="var(--card)" stroke-width="3"/><text x="${X0}" y="166" font-size="11" font-weight="700" fill="var(--muted)">${fmtDateShort(start)}</text><text x="${X1}" y="166" text-anchor="end" font-size="11" font-weight="700" fill="var(--muted)">aujourd’hui</text></svg>`;
}
function viewTrack() {
  const s = S();
  const pts = Object.keys(s.weights).sort().map((d) => ({ d, v: s.weights[d] }));
  const range = U.range;
  const withAvg = movingAverage(pts, 7);
  const last = withAvg[withAvg.length - 1];
  const chart = pts.length >= 2 ? weightChart(pts, range) : null;
  const inRange = withAvg.filter((p) => p.d >= addDays(today(), -(range - 1)));
  const delta = inRange.length >= 2 ? inRange[inRange.length - 1].v - inRange[0].v : null;
  const sgn = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + n1(Math.abs(v));
  const stat = (a, b, c) => `<div class="card sm" style="flex:1;gap:2px;padding:12px"><span class="small b mut">${a}</span><b class="num" style="font:700 22px var(--disp)">${b}</b><span class="small bb" style="color:var(--acc)">${c}</span></div>`;
  const days = Array.from({ length: 7 }, (_, i) => addDays(today(), -i)).filter((d) => (s.log[d] || []).length);
  const avgOf = (k) => (days.length ? days.reduce((a, d) => a + sumLog(s.log[d])[k], 0) / days.length : 0);
  const tgAvg = targetsFor(s, today());
  return `<div class="view">
${header({ sub: 'Poids et tendance', title: 'Suivi' })}
${seg([[7, '7 j'], [14, '14 j'], [30, '30 j'], [90, '90 j']], range, 'range')}
${last ? `<div style="display:flex;gap:8px">${stat('Poids', `${n1(last.v)} kg`, delta === null ? 'Dernière pesée' : `${sgn(delta)} kg en ${range} j`)}${stat('Tendance 7 j', `${n1(last.avg)} kg`, 'Moyenne lissée')}</div>` : ''}
${chart ? `<section class="card" style="padding:12px;gap:0">${chart}</section>` : `<section class="card"><div class="empty">${pts.length ? 'Il faut au moins 2 pesées dans la période pour tracer la courbe.' : 'Ajoute ta première pesée pour voir ta courbe.'}</div></section>`}
<section class="card sm" style="gap:8px"><h2 class="sec">Moyennes sur 7 jours</h2>${days.length ? `
<div class="sechd b"><span>Calories</span><span class="num">${n0(avgOf('kcal'))} kcal</span></div>
<div class="sechd b"><span>Protéines</span><span class="num">${n0(avgOf('p'))} g</span></div>
<div class="sechd b"><span>Fibres</span><span class="num">${n0(avgOf('f'))} g sur ${n0(tgAvg.f)} g</span></div>
<div class="small mut b">Calculé sur ${days.length} jour${days.length > 1 ? 's' : ''} avec des repas saisis.</div>` : '<div class="mut b">Saisis tes repas dans Aujourd’hui pour voir tes moyennes.</div>'}</section>
<button class="btn" data-act="addweight">Ajouter la pesée du jour</button>
${pts.length ? `<button class="btn ghost sm" data-act="weighthist">Historique des pesées</button>` : ''}
</div>`;
}
function weightSheet() {
  const s = S(); const d = today();
  const lastKey = Object.keys(s.weights).sort().pop();
  const v = s.weights[d] ?? (lastKey ? s.weights[lastKey] : effectiveProfile(s).weight);
  openSheet(`<h3>Pesée du jour</h3><p class="mut">Pèse-toi le matin, à jeun, pour comparer d’un jour à l’autre.</p>
<div class="bignum"><input id="w-val" type="number" inputmode="decimal" step="0.1" min="30" max="250" value="${v}" aria-label="Poids en kilos"><span>kg</span></div>
<button class="btn" data-act="saveweight">Enregistrer</button>`);
}
function weightHistSheet() {
  const s = S(); const ds = Object.keys(s.weights).sort().reverse().slice(0, 12);
  openSheet(`<h3>Historique</h3><div class="list">${ds.map((d) => `<div class="row"><span class="m"><div class="n">${fmtDateLong(d)}</div></span><span class="k num">${n1(s.weights[d])} kg</span><button class="step" data-act="delweight" data-d="${d}" aria-label="Supprimer la pesée du ${fmtDateShort(d)}">${IC.trash(16)}</button></div>`).join('')}</div>`);
}

// =====================================================================
// RÉGLAGES
// =====================================================================
function stepRow(label, text, act) {
  return `<div style="display:flex;align-items:center;gap:8px;min-height:50px;padding:0 4px"><span class="b" style="flex:1;font-size:15px">${label}</span><button class="step" data-act="${act}" data-v="-1" aria-label="Diminuer ${label}">${IC.minus(14)}</button><span class="bb num" style="min-width:76px;text-align:center">${text}</span><button class="step" data-act="${act}" data-v="1" aria-label="Augmenter ${label}">${IC.plus(14)}</button></div>`;
}
const navRow = (href, label, val) => `<a class="navrow" href="${href}" style="text-decoration:none;color:inherit"><span class="lb">${label}</span><span class="vl">${val}</span>${IC.chev(18)}</a>`;
function viewSettings() {
  const s = S(); const p = effectiveProfile(s);
  const wk = s.week.reduce((a, d) => { a[d.type] = (a[d.type] || 0) + 1; return a; }, {});
  return `<div class="view">
${header({ sub: 'Profil et préférences', title: 'Réglages', back: '#today', gear: false })}
<section class="card sm"><h2 class="sec">Apparence</h2>${chips([['mountain', 'Montagne'], ['dawn', 'Aube'], ['night', 'Nuit'], ['light', 'Clair'], ['auto', 'Auto']], s.profile.theme, 'theme')}</section>
<section class="card sm" style="gap:0;padding:8px 16px">
${navRow('#metab', 'Mon métabolisme', `${n0(tdee(p))} kcal/j`)}<div class="hr"></div>
${navRow('#metab2', 'Objectif', s.profile.deficit > 0 ? `Déficit −${s.profile.deficit} %` : s.profile.deficit === 0 ? 'Maintien' : `Surplus +${-s.profile.deficit} %`)}<div class="hr"></div>
${navRow('#week', 'Semaine type', `${wk.muscu || 0} muscu · ${wk.course || 0} course`)}
</section>
<section class="card sm" style="gap:0;padding:8px 16px"><h2 class="sec" style="padding:8px 4px 0">Repas et cibles</h2>
<div style="padding:8px 0">${seg([[3, '3 repas'], [4, '4 repas']], s.profile.meals, 'mealsn')}</div>
${stepRow('Protéines', `${n1(s.profile.protKg)} g/kg`, 'protkg')}<div class="hr"></div>${stepRow('Lipides', `${n1(s.profile.fatKg)} g/kg`, 'fatkg')}<div class="hr"></div>${stepRow('Fibres', `${s.profile.fiber} g/j`, 'fiber')}</section>
<section class="card sm"><h2 class="sec">Aliments exclus</h2>
<div class="chips">${s.excluded.map((e, i) => `<span class="chip">${esc(e)}<button data-act="exdel" data-i="${i}" aria-label="Retirer ${esc(e)}" style="display:flex">${IC.close(14)}</button></span>`).join('') || '<span class="mut b">Aucun</span>'}</div>
<div style="display:flex;gap:8px"><input id="exin" class="input" placeholder="Ex. champignons" aria-label="Aliment à exclure"><button class="btn sm" style="width:auto" data-act="exadd">Ajouter</button></div>
<p class="small mut">Les recettes qui en contiennent ne sont jamais proposées.</p></section>
<section class="card sm" style="gap:8px"><h2 class="sec">Mes données</h2>
<p class="small mut">Tout est enregistré sur cet appareil. Fais une sauvegarde de temps en temps, surtout avant de changer de téléphone.</p>
${hasStorage() ? '' : '<p class="small bb" style="color:var(--danger)">Le stockage de ce navigateur est bloqué : tes données ne seront pas conservées.</p>'}
<button class="btn ghost sm" data-act="export">Exporter une sauvegarde</button>
<button class="btn ghost sm" data-act="copybk">Copier la sauvegarde (presse-papiers)</button>
<button class="btn ghost sm" data-act="pastebk">Coller une sauvegarde</button>
<label class="btn ghost sm" style="cursor:pointer">Importer une sauvegarde<input type="file" accept="application/json,.json" data-change="import" style="display:none"></label>
<button class="btn danger sm" data-act="reset">Tout effacer</button></section>
<p class="small mut" style="text-align:center">Coach · version ${VERSION} · valeurs indicatives</p>
</div>`;
}

// =====================================================================
// MÉTABOLISME
// =====================================================================
function viewMetab1() {
  const s = S(); if (!U.metab) U.metab = { ...effectiveProfile(s) };
  const m = U.metab;
  const inp = (k, lab, unit, step = 1) => `<div class="field card sm" style="flex:1;padding:12px;gap:2px;min-width:0"><label for="mb-${k}">${lab}</label><div style="display:flex;align-items:baseline;gap:4px"><input id="mb-${k}" class="numin" style="width:100%;text-align:left;font-size:24px;border:0" type="number" inputmode="decimal" step="${step}" min="0" value="${m[k] ?? ''}" data-input="mb" data-k="${k}"><span class="small bb mut">${unit}</span></div></div>`;
  return `<div class="view">
${header({ sub: s.profile.setup ? 'Étape 1 sur 2' : 'Bienvenue · étape 1 sur 2', title: 'Mon profil', back: s.profile.setup ? '#settings' : null, gear: false })}
${s.profile.setup ? '' : '<p class="mut b">Quelques infos pour calculer ton métabolisme de base et tes objectifs. Tu pourras tout modifier ensuite.</p>'}
${seg([['H', 'Homme'], ['F', 'Femme']], m.sex, 'mbsex')}
<div style="display:flex;gap:8px">${inp('age', 'Âge', 'ans')}${inp('weight', 'Poids', 'kg', 0.1)}${inp('height', 'Taille', 'cm')}</div>
<h2 class="sec">Ton niveau d’activité</h2>
<div class="list">${ACTIVITIES.map((a) => `<button class="row" data-act="mbact" data-v="${a.v}" style="min-height:62px;border:2px solid ${a.v === m.activity ? 'var(--acc)' : 'transparent'}"><span style="width:22px;height:22px;border-radius:11px;flex:none;${a.v === m.activity ? 'border:7px solid var(--acc)' : 'border:2px solid var(--muted)'}"></span><span class="m"><div class="n">${a.name}</div><div class="d">${a.desc}</div></span><b>× ${String(a.v).replace('.', ',')}</b></button>`).join('')}</div>
<p class="small mut">Ex. 3 séances de musculation et 2 sorties de course : niveau modéré. Le % de masse grasse est facultatif, mais il améliore le calcul si tu le connais.</p>
<div class="field"><label for="mb-bodyFat">Masse grasse (facultatif)</label><input id="mb-bodyFat" class="input" type="number" inputmode="decimal" step="0.5" min="0" placeholder="%" value="${m.bodyFat ?? ''}" data-input="mb" data-k="bodyFat"></div>
<button class="btn" data-act="mbnext">Calculer mon métabolisme</button>
</div>`;
}
function viewMetab2() {
  const s = S(); const p = effectiveProfile(s);
  const B = bmr(p), T = tdee(p), base = baseTarget(p);
  const defLabel = (d) => (d > 0 ? `−${d} %` : d === 0 ? '0 %' : `+${-d} %`);
  const dayRows = Object.entries(DAY_TYPES).map(([k, v]) => {
    const cnt = s.week.filter((d) => d.type === k).length;
    const kcal = Math.round((base * dayFactor(s, k)) / 10) * 10;
    return `<div style="display:flex;align-items:center;gap:10px;min-height:40px"><span class="dot" style="background:var(--${v.color})"></span><span class="b" style="flex:1">${v.name} <span class="mut small">${cnt} jour${cnt > 1 ? 's' : ''}</span></span><b class="num">${n0(kcal)} kcal</b></div>`;
  }).join('');
  const tg = targetsFor(s, today());
  const warn = base < B ? `<p class="small bb" style="color:var(--danger)">Attention : cet objectif passe sous ton métabolisme de base. Réduis le déficit.</p>` : '';
  return `<div class="view">
${header({ sub: s.profile.setup ? 'Étape 2 sur 2' : 'Bienvenue · étape 2 sur 2', title: 'Mon objectif', back: '#metab', gear: false })}
<section class="hero" style="display:flex;flex-direction:column;gap:12px"><div style="display:flex;gap:12px"><div style="flex:1"><div class="small bb" style="color:var(--hmuted)">Métabolisme de base</div><b class="num" style="font:700 26px var(--disp)">${n0(B)}</b><span class="small bb" style="color:var(--hmuted)"> kcal</span></div><div style="flex:1"><div class="small bb" style="color:var(--hmuted)">Dépense totale</div><b class="num" style="font:700 26px var(--disp)">${n0(T)}</b><span class="small bb" style="color:var(--hmuted)"> kcal</span></div></div>
<div style="height:1px;background:var(--track)"></div><div class="herorow" style="justify-content:space-between"><span class="bb" style="color:var(--hmuted);font-size:13px">Objectif moyen par jour</span><b class="num" style="font:700 30px/1 var(--disp);color:var(--ring)">${n0(base)} kcal</b></div></section>
<section class="card sm"><h2 class="sec">Déficit calorique</h2>${chips(DEFICITS.map((d) => [d, defLabel(d)]), s.profile.deficit, 'mbdef')}<div class="small mut b">${s.profile.deficit >= 10 && s.profile.deficit <= 15 ? 'Un déficit modéré de 10 à 15 % convient à une recomposition : tu perds du gras sans freiner la prise de muscle.' : s.profile.deficit < 0 ? 'Un surplus favorise la prise de masse, avec un peu de gras en plus.' : s.profile.deficit === 0 ? 'Maintien : le poids reste stable, la recomposition est plus lente.' : s.profile.deficit < 10 ? 'Déficit léger : progression lente mais confortable.' : 'Déficit marqué : à tenir sur une courte période, avec des protéines hautes.'}</div>${warn}</section>
<section class="card sm" style="gap:2px"><h2 class="sec">Calories selon le jour</h2>${dayRows}<div class="small mut b" style="padding-top:6px">Plus de glucides les jours intenses, moins les jours calmes. La moyenne de la semaine reste à ${n0(base)} kcal.</div></section>
<section class="card sm" style="gap:10px"><h2 class="sec">Tes cibles aujourd’hui</h2>${bar('Protéines', tg.p, tg.p, 'p')}${bar('Glucides', tg.g, tg.g, 'g')}${bar('Lipides', tg.l, tg.l, 'l')}${bar('Fibres', tg.f, tg.f, 'f')}</section>
<button class="btn" data-act="mbsave">${s.profile.setup ? 'Enregistrer' : 'Commencer'}</button>
</div>`;
}

// =====================================================================
// SEMAINE TYPE
// =====================================================================
function viewWeek() {
  const s = S();
  const rows = s.week.map((d, i) => {
    const t = DAY_TYPES[d.type]; const kcal = Math.round((baseTarget(effectiveProfile(s)) * dayFactor(s, d.type)) / 10) * 10;
    return `<button class="row" data-act="weekedit" data-i="${i}" style="min-height:56px"><b style="width:34px">${DAYS_SHORT[i]}</b><span class="m"><div class="n" style="font-weight:700">${esc(d.label)}</div><div class="d" style="display:flex;align-items:center;gap:6px"><span class="dot" style="width:8px;height:8px;background:var(--${t.color})"></span>${t.name}</div></span><b class="num">${n0(kcal)}</b>${IC.chev(18)}</button>`;
  }).join('');
  const avg = Math.round(s.week.reduce((a, d) => a + (baseTarget(effectiveProfile(s)) * dayFactor(s, d.type)), 0) / 7);
  return `<div class="view">${header({ sub: 'Réglages', title: 'Semaine type', back: '#settings', gear: false })}
<p class="mut b">Chaque jour reprend son type automatiquement. Tu peux le changer ponctuellement depuis « Aujourd’hui ».</p>
<section class="list">${rows}</section>
<div class="hero bb num" style="display:flex;justify-content:space-between;padding:12px 16px;border-radius:calc(var(--r) - 6px);font-size:13px"><span>Moyenne de la semaine</span><span>${n0(avg)} kcal / jour</span></div></div>`;
}
function weekSheet(i) {
  const s = S(); const d = s.week[i];
  openSheet(`<h3>${cap(DAYS_LONG[i])}</h3>
<div class="list">${Object.entries(DAY_TYPES).map(([k, v]) => `<button class="row" data-act="weektype" data-i="${i}" data-v="${k}" style="${k === d.type ? 'outline:2px solid var(--acc)' : ''}"><span class="dot" style="background:var(--${v.color})"></span><span class="m"><div class="n">${v.name}</div></span></button>`).join('')}</div>
<div class="field"><label for="wk-label">Séance du jour</label><input id="wk-label" class="input" value="${esc(d.label)}" data-change="weeklabel" data-i="${i}"></div>
<button class="btn" data-act="closesheet">Terminé</button>`);
}
const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);

// =====================================================================
// ROUTAGE
// =====================================================================
const NUTRI_LINKS = [['today', '#today', 'Journal'], ['foods', '#foods', 'Aliments'], ['meals', '#meals', 'Repas'], ['shop', '#shop', 'Courses'], ['track', '#track', 'Poids']];
const NUTRI_OF = { compose: 'foods', quick: 'today', recipe: 'meals', scan: 'foods' };
const nutriNav = (name) => `<nav class="subnav" aria-label="Nutrition">${NUTRI_LINKS.map(([k, h, l]) => `<a href="${h}" class="${(NUTRI_OF[name] || name) === k ? 'on' : ''}">${l}</a>`).join('')}</nav>`;
export function render(parts) {
  const [name, a, b, c] = parts;
  const s = S();
  if (!s.profile.setup && !['metab', 'metab2'].includes(name)) return { redirect: '#metab' };
  const nutri = (html, tab = '#today') => ({ html: html.replace('</header>', `</header>${nutriNav(name)}`), tab });
  switch (name) {
    case 'home': return { html: viewHome(), tab: '#home' };
    case 'health': return { html: viewHealth(), tab: '#health' };
    case 'training': return { html: viewTraining(), tab: '#training' };
    case 'memory': return { html: viewMemory(), tab: '#memory' };
    case 'foods': return nutri(viewFoods());
    case 'compose': return nutri(viewCompose());
    case 'quick': return nutri(viewQuick());
    case 'meals': return nutri(viewMeals());
    case 'recipe': return nutri(viewRecipe(a, b, c));
    case 'shop': return nutri(viewShop());
    case 'track': return nutri(viewTrack());
    case 'settings': return { html: viewSettings(), tab: null };
    case 'metab': return { html: viewMetab1(), tab: null };
    case 'metab2': return { html: viewMetab2(), tab: null };
    case 'week': return { html: viewWeek(), tab: null };
    case 'scan': return { html: '<div class="view"></div>', tab: '#today', after: () => startScan({ onClose: () => go('#foods'), onSave: (food) => { U.foodSel = { id: food.id, st: food.ratio ? 'cru' : 'tel', g: 100 }; U.foodQuery = ''; go('#foods'); } }) };
    case 'today': return nutri(viewToday());
    default: return { html: viewHome(), tab: '#home' };
  }
}

// =====================================================================
// ACTIONS (clics)
// =====================================================================
const val = (id) => $(id)?.value ?? '';
const curKeys = { H: 'H', F: 'F' };

export const actions = {
  closesheet: () => closeSheet(),
  // Aujourd'hui
  slotsheet: (el) => slotSheet(el.dataset.slot),
  delentry: (el) => { const d = today(); update((s) => { s.log[d] = (s.log[d] || []).filter((e) => e.id !== el.dataset.id); }); closeSheet(); toast('Supprimé'); },
  addto: (el) => { U.slot = el.dataset.slot; closeSheet(); go('#foods'); },
  quickto: (el) => { U.slot = el.dataset.slot; closeSheet(); go('#quick'); },
  logplan: (el) => {
    const date = today(); const plan = ensurePlan(date); const it = plan?.items.find((x) => x.slot === el.dataset.slot); if (!it) return;
    logEntry(date, { slot: it.slot, name: it.recipe.name, kcal: it.macros.kcal, p: it.macros.p, g: it.macros.g, l: it.macros.l, f: it.macros.f, src: 'recipe' });
    toast(`${it.recipe.name} ajouté`);
  },
  daytype: () => dayTypeSheet(),
  setday: (el) => { const d = today(); update((s) => { if (el.dataset.v) s.overrides[d] = { type: el.dataset.v }; else delete s.overrides[d]; }); closeSheet(); },
  // Aliments
  fcat: (el) => { U.foodCat = el.dataset.v; rerender(); },
  pickfood: (el) => { const f = getFood(el.dataset.id); U.foodSel = { id: f.id, st: f.ratio ? 'cru' : 'tel', g: defaultGrams(f) }; rerender(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
  funsel: () => { U.foodSel = null; rerender(); },
  fstate: (el) => {
    const sel = U.foodSel; const f = getFood(sel.id); const to = el.dataset.v; if (to === sel.st) return;
    sel.g = Math.round(convertGrams(f, sel.g, sel.st, to)); sel.st = to; rerender();
  },
  fstep: (el) => { const sel = U.foodSel; const st = sel.g < 50 ? 5 : 10; sel.g = Math.max(0, sel.g + st * Number(el.dataset.v)); $('#fgrams').value = sel.g; $('#foodlive').innerHTML = foodLive(); },
  funit: (el) => { const f = getFood(U.foodSel.id); U.foodSel.g = f.unitG * Number(el.dataset.n); $('#fgrams').value = U.foodSel.g; $('#foodlive').innerHTML = foodLive(); },
  fslot: (el) => { U.slot = el.dataset.v; rerender(); },
  addfood: () => {
    const sel = U.foodSel; const f = getFood(sel.id); const m = macrosFor(f, sel.g, sel.st); const slot = curSlot();
    logEntry(today(), { slot, name: `${f.name} ${n0(sel.g)} g${f.ratio ? ' ' + sel.st : ''}`, ...m, src: 'food' });
    toast(`Ajouté ${slotTo(slot)}`); U.slot = null;
  },
  newfood: () => customFoodSheet(),
  savefood: (el) => {
    const name = val('#cf-name').trim(); const kcal = num(val('#cf-kcal'));
    if (!name) { toast('Donne un nom à l’aliment'); return; }
    if (!(kcal >= 0) || val('#cf-kcal') === '') { toast('Indique les calories pour 100 g'); return; }
    const food = { id: el.dataset.id || 'c-' + uid(), name, cat: 'aut', kcal, p: num(val('#cf-p')), g: num(val('#cf-g')), l: num(val('#cf-l')), f: num(val('#cf-f')), ratio: 0, unit: null, unitG: null, custom: true, barcode: el.dataset.barcode || null };
    update((s) => { const i = s.customFoods.findIndex((x) => x.id === food.id); if (i >= 0) s.customFoods[i] = food; else s.customFoods.unshift(food); });
    closeSheet(); U.foodSel = { id: food.id, st: 'tel', g: 100 }; U.foodQuery = ''; rerender(); toast('Enregistré dans tes aliments');
  },
  // Composeur
  cadd: () => pickerSheet(),
  ppick: (el) => {
    const f = getFood(el.dataset.id);
    update((s) => { s.composer.items.push({ fid: f.id, st: f.ratio ? 'cru' : 'tel', g: defaultGrams(f) }); });
    closeSheet();
  },
  cstate: (el) => { const i = Number(el.dataset.i); update((s) => { const it = s.composer.items[i]; const f = getFood(it.fid); const to = it.st === 'cru' ? 'cuit' : 'cru'; it.g = Math.round(convertGrams(f, it.g, it.st, to)); it.st = to; }); },
  cstep: (el) => { const i = Number(el.dataset.i); update((s) => { const it = s.composer.items[i]; it.g = Math.max(0, it.g + (it.g < 50 ? 5 : 10) * Number(el.dataset.v)); }); },
  cdel: (el) => update((s) => { s.composer.items.splice(Number(el.dataset.i), 1); }),
  cclear: () => update((s) => { s.composer.items = []; }),
  cslot: (el) => { U.slot = el.dataset.v; rerender(); },
  csave: () => {
    const s = S(); const t = composerTotals(); const slot = curSlot();
    logEntry(today(), { slot, name: s.composer.name || 'Mon plat', ...t, src: 'compose' });
    update((st) => { st.composer.items = []; }); U.slot = null; toast('Plat ajouté à Aujourd’hui'); go('#today');
  },
  // Ajout rapide
  qmode: (el) => { U.quickMode = el.dataset.v; rerender(); },
  qslot: (el) => { U.slot = el.dataset.v; rerender(); },
  qrecent: (el) => {
    const s = S(); let found = null; Object.values(s.log).forEach((arr) => arr.forEach((e) => { if (e.id === el.dataset.id) found = e; }));
    if (!found) return; const { id, slot, ...rest } = found; logEntry(today(), { ...rest, slot: curSlot() }); toast('Ajouté'); go('#today');
  },
  qadd: () => {
    const q = U.quick; const kcal = quickCalc();
    if (!(kcal > 0)) { toast('Indique les calories'); return; }
    const slot = curSlot();
    logEntry(today(), { slot, name: q.name.trim() || 'Ajout rapide', kcal, p: num(q.p), g: num(q.g), l: num(q.l), f: num(q.f), src: 'quick' });
    U.quick = { name: '', kcal: '', p: '', g: '', l: '', f: '' }; U.slot = null; toast('Ajouté'); go('#today');
  },
  // Repas
  mtab: (el) => { U.mealsTab = el.dataset.v; rerender(); },
  lfilter: (el) => { U.libFilter = el.dataset.v; rerender(); },
  pday: (el) => { U.planDate = addDays(U.planDate || today(), Number(el.dataset.v)); rerender(); },
  mealsn: (el) => { update((s) => { s.profile.meals = Number(el.dataset.v); }); },
  swap: (el) => {
    const date = U.planDate || today(); const s = S();
    const np = generateDay(s, date, { only: el.dataset.slot, previous: s.plans[date].slots, salt: uid() });
    update((st) => { st.plans[date] = np; });
  },
  regen: () => { const date = U.planDate || today(); const np = generateDay(S(), date, { salt: uid() }); update((s) => { s.plans[date] = np; }); toast('Nouveau plan'); },
  logrecipe: (el) => {
    const s = S(); const r = RECIPE_BY_ID[el.dataset.rid]; const m = scaledMacros(recipeBase(r, makeFoodLookup(s)), Number(el.dataset.k));
    logEntry(el.dataset.date, { slot: el.dataset.slot, name: r.name, ...m, src: 'recipe' }); toast('Ajouté au journal'); go('#today');
  },
  recipetoshop: (el) => {
    const s = S(); const r = RECIPE_BY_ID[el.dataset.rid]; const gf = makeFoodLookup(s); const k = Number(el.dataset.k);
    update((st) => { r.ing.forEach(([fid, g]) => { const f = gf(fid); if (f) st.shopExtra.push({ id: uid(), name: f.name, qty: fmtQty(f, g * k), done: false }); }); });
    toast('Ingrédients ajoutés aux courses');
  },
  // Courses
  shopcheck: (el) => update((s) => { s.shopChecked[el.dataset.id] = !s.shopChecked[el.dataset.id]; }),
  extracheck: (el) => update((s) => { const e = s.shopExtra.find((x) => x.id === el.dataset.id); if (e) e.done = !e.done; }),
  shopreset: () => update((s) => { s.shopChecked = {}; s.shopExtra.forEach((e) => { e.done = false; }); }),
  shopadd: () => openSheet(`<h3>Ajouter une ligne</h3><div class="field"><label for="sa-name">Article</label><input id="sa-name" class="input" placeholder="Ex. Café"></div><div class="field"><label for="sa-qty">Quantité (facultatif)</label><input id="sa-qty" class="input" placeholder="Ex. 1 paquet"></div><button class="btn" data-act="shopsave">Ajouter</button>`),
  shopsave: () => { const n = val('#sa-name').trim(); if (!n) return; update((s) => { s.shopExtra.push({ id: uid(), name: n, qty: val('#sa-qty').trim(), done: false }); }); closeSheet(); },
  // Suivi
  range: (el) => { U.range = Number(el.dataset.v); rerender(); },
  addweight: () => weightSheet(),
  saveweight: () => {
    const v = num(val('#w-val')); if (v < 30 || v > 250) { toast('Poids invalide'); return; }
    update((s) => { s.weights[today()] = Math.round(v * 10) / 10; }); closeSheet(); toast('Pesée enregistrée');
  },
  weighthist: () => weightHistSheet(),
  delweight: (el) => { update((s) => { delete s.weights[el.dataset.d]; }); weightHistSheet(); },
  // Réglages
  theme: (el) => update((s) => { s.profile.theme = el.dataset.v; }),
  protkg: (el) => update((s) => { s.profile.protKg = clamp(Math.round((s.profile.protKg + 0.1 * Number(el.dataset.v)) * 10) / 10, 1.2, 3); }),
  fatkg: (el) => update((s) => { s.profile.fatKg = clamp(Math.round((s.profile.fatKg + 0.1 * Number(el.dataset.v)) * 10) / 10, 0.5, 1.6); }),
  fiber: (el) => update((s) => { s.profile.fiber = clamp(s.profile.fiber + Number(el.dataset.v), 15, 60); }),
  exadd: () => { const v = val('#exin').trim(); if (!v) return; update((s) => { if (!s.excluded.some((x) => norm(x) === norm(v))) s.excluded.push(v); s.plans = {}; }); },
  exdel: (el) => update((s) => { s.excluded.splice(Number(el.dataset.i), 1); s.plans = {}; }),
  export: async () => {
    const json = JSON.stringify(S(), null, 1); const name = `nutrition-perso-${today()}.json`;
    try {
      const file = new File([json], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Sauvegarde Nutrition Perso' }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    toast('Sauvegarde exportée');
  },
  copybk: async () => {
    const json = JSON.stringify(S());
    try { await navigator.clipboard.writeText(json); toast('Sauvegarde copiée. Colle-la dans Notes pour la garder.'); }
    catch (e) { openSheet(`<h3>Sauvegarde</h3><p class="small mut">Sélectionne tout le texte, copie-le, puis colle-le dans Notes.</p><textarea class="input" id="bktxt" rows="8" readonly style="font-size:12px">${esc(json)}</textarea>`); setTimeout(() => document.getElementById('bktxt')?.select(), 50); }
  },
  pastebk: () => openSheet(`<h3>Coller une sauvegarde</h3><p class="small mut">Colle ici le texte de ta sauvegarde (copié depuis Notes), puis appuie sur Restaurer.</p><textarea class="input" id="bkin" rows="8" placeholder="Colle ici" style="font-size:12px"></textarea><button class="btn" data-act="runpaste">Restaurer</button>`),
  runpaste: () => { try { const d = JSON.parse(val('#bkin')); if (!d || !d.profile) throw new Error('bad'); closeSheet(); replaceState(d); toast('Sauvegarde restaurée'); } catch (e) { toast('Texte non reconnu'); } },
  reset: () => openSheet(`<h3>Tout effacer ?</h3><p class="mut">Ton profil, ton journal, tes pesées et tes aliments scannés seront supprimés de cet appareil. Pense à exporter une sauvegarde avant.</p><button class="btn danger" data-act="reset2">Oui, tout effacer</button><button class="btn ghost" data-act="closesheet">Annuler</button>`),
  reset2: () => { closeSheet(); resetAll(); U.metab = null; go('#metab'); },
  // Métabolisme
  mbsex: (el) => { U.metab.sex = el.dataset.v; rerender(); },
  mbact: (el) => { U.metab.activity = Number(el.dataset.v); rerender(); },
  mbnext: () => {
    const m = U.metab;
    if (!(m.age >= 14 && m.age <= 90) || !(m.weight >= 30 && m.weight <= 250) || !(m.height >= 120 && m.height <= 230)) { toast('Vérifie ton âge, ton poids et ta taille'); return; }
    update((s) => {
      Object.assign(s.profile, { sex: m.sex, age: m.age, height: m.height, activity: m.activity, bodyFat: m.bodyFat || null, weight: m.weight });
      if (Math.abs((effectiveProfile(s).weight) - m.weight) > 0.05 || !Object.keys(s.weights).length) s.weights[today()] = m.weight;
      s.plans = {};
    });
    go('#metab2');
  },
  mbdef: (el) => update((s) => { s.profile.deficit = Number(el.dataset.v); s.plans = {}; }),
  mbsave: () => { update((s) => { s.profile.setup = true; }); U.metab = null; toast('Profil enregistré'); go('#today'); },
  // Semaine
  weekedit: (el) => weekSheet(Number(el.dataset.i)),
  weektype: (el) => { update((s) => { s.week[Number(el.dataset.i)].type = el.dataset.v; s.plans = {}; }, { silent: true }); weekSheet(Number(el.dataset.i)); rerender(); },
};

export const inputs = {
  fsearch: (el) => { U.foodQuery = el.value; $('#foodlist').innerHTML = foodRows(); },
  fgrams: (el) => { U.foodSel.g = num(el.value); $('#foodlive').innerHTML = foodLive(); },
  psearch: (el) => { U.pickQuery = el.value; $('#plist').innerHTML = pickerRows(); },
  cg: (el) => {
    const i = Number(el.dataset.i);
    update((s) => { s.composer.items[i].g = num(el.value); }, { silent: true });
    const it = S().composer.items[i]; const f = getFood(it.fid);
    $(`#ck-${i}`).textContent = n0(macrosFor(f, it.g, it.st).kcal); $('#ctotals').innerHTML = composerTotalsHtml();
  },
  qf: (el) => {
    U.quick[el.dataset.k] = el.value;
    if (U.quickMode === 'mac' && $('#q-auto')) $('#q-auto').textContent = n0(quickCalc());
  },
  mb: (el) => { const k = el.dataset.k; const v = el.value === '' ? null : num(el.value); U.metab[k] = v; },
};
export const changes = {
  cname: (el) => update((s) => { s.composer.name = el.value.trim() || 'Mon plat'; }, { silent: true }),
  weeklabel: (el) => update((s) => { s.week[Number(el.dataset.i)].label = el.value.trim() || 'Séance'; }, { silent: true }),
  import: (el) => {
    const f = el.files?.[0]; if (!f) return;
    const r = new FileReader();
    r.onload = () => { try { const d = JSON.parse(r.result); if (!d || !d.profile) throw new Error('bad'); replaceState(d); toast('Sauvegarde importée'); } catch (e) { toast('Fichier non reconnu'); } };
    r.readAsText(f);
  },
};

let rerender = () => {};
export const setRerender = (fn) => { rerender = fn; };
