// Écrans « athlète » : Accueil (forme du jour), Santé, Sport, Mémoire du coach.
import { getState, update, uid, today } from './store.js';
import {
  n0, n1, addDays, parseYmd, weekdayIndex, fmtDateLong, fmtDateShort, DAYS_SHORT, DAY_TYPES, targetsFor, sumLog, effectiveProfile, movingAverage, hashStr, rng, clamp,
} from './calc.js';
import {
  WORKOUT_TYPES, readiness, readinessLabel, formState, loadSeries, weeklyHours, recentWorkouts, series, sleepAverage, nextGoal, rhythm, memoryCounts, fmtH, checkinOf, weekStart,
} from './metrics.js';
import { esc, $, IC, header, openSheet, closeSheet, sheetEl, toast } from './ui.js';
import { openCoach } from './coach.js';
import { parseHealthText, applyHealth } from './healthimport.js';

const S = () => getState();
const f1 = (v) => n1(v);

// ---------- Petits graphiques SVG ----------
function ring(pct, size = 132, stroke = 11, color = 'var(--acc)') {
  const r = (size - stroke) / 2; const c = 2 * Math.PI * r; const p = clamp(pct, 0, 1);
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="rgba(255,255,255,.16)" stroke-width="${stroke}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${(c * p).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>`;
}
function spark(vals, { color = 'var(--acc)', w = 160, h = 44, area = true } = {}) {
  const pts = vals.map((v, i) => ({ v, i })).filter((p) => p.v != null);
  if (pts.length < 2) return `<svg class="spark" viewBox="0 0 ${w} ${h}" aria-hidden="true"><line x1="0" y1="${h - 4}" x2="${w}" y2="${h - 4}" stroke="rgba(255,255,255,.18)" stroke-dasharray="3 4"/></svg>`;
  const lo = Math.min(...pts.map((p) => p.v)); const hi = Math.max(...pts.map((p) => p.v)); const span = hi - lo || 1;
  const X = (i) => (i / (vals.length - 1)) * (w - 6) + 3; const Y = (v) => h - 5 - ((v - lo) / span) * (h - 12);
  const line = pts.map((p, k) => `${k ? 'L' : 'M'}${X(p.i).toFixed(1)},${Y(p.v).toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">${area ? `<path d="${line} L${X(last.i).toFixed(1)},${h} L${X(pts[0].i).toFixed(1)},${h} Z" fill="${color}" opacity=".14"/>` : ''}<path d="${line}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${X(last.i).toFixed(1)}" cy="${Y(last.v).toFixed(1)}" r="3.2" fill="${color}"/></svg>`;
}
function bars(vals, onIdx = vals.length - 1) {
  const m = Math.max(...vals, 0.001);
  return `<div class="bars" aria-hidden="true">${vals.map((v, i) => `<span class="${i === onIdx ? 'on' : ''}" style="height:${Math.max(6, Math.round((v / m) * 100))}%"></span>`).join('')}</div>`;
}
function loadChart(state, end) {
  const ser = loadSeries(state, end, 42); const W = 320; const H = 96;
  const hi = Math.max(1, ...ser.map((x) => Math.max(x.atl, x.ctl)));
  const X = (i) => 4 + (i / (ser.length - 1)) * (W - 8); const Y = (v) => H - 6 - (v / hi) * (H - 14);
  const path = (k) => ser.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(p[k]).toFixed(1)}`).join(' ');
  const dots = ser.map((p, i) => (p.load > 0 ? `<rect x="${(X(i) - 1.5).toFixed(1)}" y="${Y(Math.min(hi, p.load / 6)).toFixed(1)}" width="3" height="${(H - 6 - Y(Math.min(hi, p.load / 6))).toFixed(1)}" rx="1.5" fill="rgba(255,255,255,.18)"/>` : '')).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Charge d’entraînement sur 6 semaines">${dots}<path d="${path('ctl')}" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="2" stroke-dasharray="4 4"/><path d="${path('atl')}" fill="none" stroke="var(--acc)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

const isoWeek = (d) => { const t = parseYmd(d); t.setDate(t.getDate() + 3 - ((t.getDay() + 6) % 7)); const w1 = new Date(t.getFullYear(), 0, 4); return 1 + Math.round(((t - w1) / 86400000 - 3 + ((w1.getDay() + 6) % 7)) / 7); };

function headlineHtml(score) {
  if (score == null) return `Dis-moi comment <em>tu te sens</em>.<br>Fais ton bilan du matin.`;
  if (score >= 75) return `Tu es <em>prêt à performer</em>.<br>Forme : ${score}.`;
  if (score >= 55) return `Ta récupération est <em>sur la bonne voie</em>.<br>Forme : ${score}.`;
  if (score >= 35) return `Ton corps demande <em>de l’attention</em>.<br>Forme : ${score}.`;
  return `Aujourd’hui, on <em>récupère</em>.<br>Forme : ${score}.`;
}
const toneTag = (tone, label) => `<span class="tone ${tone}">${esc(label)}</span>`;

// =====================================================================
// ACCUEIL
// =====================================================================
export function viewHome() {
  const s = S(); const d = today(); const tg = targetsFor(s, d); const tot = sumLog(s.log[d] || []);
  const rd = readiness(s, d); const lab = readinessLabel(rd.score); const form = formState(s, d);
  const wk = weeklyHours(s, d, 6); const thisWeek = wk[wk.length - 1];
  const last = recentWorkouts(s, 1)[0]; const goal = nextGoal(s, d); const rh = rhythm(s, d);
  const stats = [];
  const c = checkinOf(s, d);
  if (c?.hrv != null) stats.push(`VFC <b>${Math.round(c.hrv)} ms</b>`);
  if (c?.rhr != null) stats.push(`FC repos <b>${Math.round(c.rhr)}</b>`);
  if (c?.sleepH != null) stats.push(`Sommeil <b>${fmtH(c.sleepH)}</b>`);
  stats.push(`Charge <b>${form.label.toLowerCase()}</b>`);

  const rdyCard = `<section class="gc full" aria-label="Forme du jour">
<div class="gt"><span>Forme du jour</span>${toneTag(lab.tone, lab.short)}</div>
<div class="rdy"><div class="ring">${ring((rd.score || 0) / 100)}<div class="mid"><b>${rd.score ?? '–'}</b><span>SUR 100</span></div></div>
<div class="mrows">${rd.drivers.length ? rd.drivers.slice(0, 4).map((x) => `<div class="mrow"><span>${esc(x.k)}</span><b>${esc(x.v)}${x.note ? `<i>${esc(x.note)}</i>` : ''}</b></div>`).join('') : `<div class="sub" style="font-weight:600;font-size:13px;color:var(--muted)">Ton score se calcule à partir de ton sommeil, ton énergie, tes courbatures et ta charge d’entraînement.</div><button class="pillbtn pri" data-act="checkin">Faire mon bilan</button>`}</div></div>
<div class="sub">${rd.score != null ? 'Calculé à partir de ton bilan du matin et de ta charge récente.' : 'Ça prend 20 secondes, à la voix ou au toucher.'}</div></section>`;

  const volCard = `<section class="gc"><div class="gt"><span>Volume hebdo</span></div>
<div class="big">${f1(thisWeek.hours)}<small>h</small></div>${bars(wk.map((w) => w.hours))}<div class="sub">${thisWeek.sessions} séance${thisWeek.sessions > 1 ? 's' : ''} cette semaine</div></section>`;

  const lastCard = last ? `<section class="gc"><div class="gt"><span>Dernière séance</span></div>
<div class="big">${n0(last.min)}<small>min</small></div><div class="sub"><b style="color:var(--text)">${esc(last.label)}</b><br>${fmtDateShort(last.date)} · ${WORKOUT_TYPES[last.type] || ''}${last.km ? ` · ${f1(last.km)} km` : ''} · effort ${last.rpe}/10</div></section>`
    : `<section class="gc"><div class="gt"><span>Dernière séance</span></div><div class="sub" style="font-size:13px">Aucune séance enregistrée.</div><button class="pillbtn pri" data-act="addworkout">${IC.plus(14)} Ajouter</button></section>`;

  const goalCard = goal ? `<section class="gc"><div class="gt"><span>Objectif</span></div><div class="cd">${goal.days}<small style="font-size:14px;color:var(--muted);font-weight:700;margin-left:4px">jours</small></div><div class="sub">${esc(goal.text)}<br>${fmtDateShort(goal.date)}</div></section>`
    : `<section class="gc"><div class="gt"><span>Objectif</span></div><div class="sub" style="font-size:13px">Pas encore d’objectif daté.</div><button class="pillbtn pri" data-act="askcoach" data-q="Fais-moi passer l’entretien d’objectifs, une question à la fois.">Définir</button></section>`;

  const leftK = tg.kcal - tot.kcal; const pPct = Math.min(100, Math.round((100 * tot.p) / tg.p));
  const nutCard = `<a class="gc" href="#today" style="text-decoration:none;color:inherit"><div class="gt"><span>Nutrition</span>${tot.p >= tg.p ? toneTag('good', 'Atteint') : ''}</div>
<div class="big">${n0(tot.p)}<small>/ ${n0(tg.p)} g prot.</small></div><div class="bar"><div class="tr" style="height:6px;border-radius:3px;background:rgba(255,255,255,.16);overflow:hidden"><div style="width:${pPct}%;height:100%;background:var(--p)"></div></div></div>
<div class="sub">${leftK >= 0 ? `${n0(leftK)} kcal restantes` : `${n0(-leftK)} kcal au-dessus`} · ${DAY_TYPES[tg.type].short}</div></a>`;

  const rhythmCard = `<section class="gc full"><div class="gt"><span>Rythme du jour</span><span>${rh.filter((x) => x.done).length}/${rh.length}</span></div>
<ul class="rhy">${rh.map((x) => `<li class="${x.done ? 'done' : ''}" ${x.act ? `data-act="${x.act}"` : ''}><span class="ck">${x.done ? IC.check(12, 3.2) : ''}</span><span class="t">${esc(x.label)}</span>${x.detail ? `<span class="dt">${esc(x.detail)}</span>` : ''}</li>`).join('')}</ul></section>`;

  const loadCard = `<section class="gc full"><div class="gt"><span>Charge d’entraînement · 6 semaines</span>${toneTag(form.tone, form.label)}</div>${loadChart(s, d)}
<div class="legend"><span><i style="background:var(--acc)"></i>7 derniers jours</span><span><i style="background:rgba(255,255,255,.55)"></i>moyenne habituelle</span>${form.ratio != null ? `<span>ratio ${f1(form.ratio)}</span>` : ''}</div></section>`;

  return `<div class="view">
<div class="hdr" style="align-items:center"><div class="t"><div class="eyebrow">${fmtDateLong(d)} · Semaine ${isoWeek(d)}</div></div><a class="ibtn" href="#settings" aria-label="Réglages">${IC.gear(20)}</a></div>
<h1 class="headline">${headlineHtml(rd.score)}</h1>
<div class="statline">${stats.map((x) => `<span>${x}</span>`).join('')}</div>
<div class="actions"><button class="pillbtn pri" data-act="askcoach" data-q="">${IC.mic(15)} Demander au coach</button><button class="pillbtn" data-act="checkin">Bilan du matin</button><button class="pillbtn" data-act="addworkout">${IC.plus(14)} Séance</button></div>
${rdyCard}<div class="grid2">${volCard}${lastCard}${goalCard}${nutCard}</div>${rhythmCard}${loadCard}</div>`;
}

// =====================================================================
// SANTÉ
// =====================================================================
export function viewHealth() {
  const s = S(); const d = today(); const c = checkinOf(s, d);
  const sl = series(s, 'sleepH', d, 14); const hrv = series(s, 'hrv', d, 14); const rhr = series(s, 'rhr', d, 14);
  const en = series(s, 'energy', d, 14); const st = series(s, 'stress', d, 14); const so = series(s, 'soreness', d, 14);
  const sAvg = sleepAverage(s, d, 7);
  const wDates = Object.keys(s.weights).sort(); const wPts = wDates.map((x) => ({ d: x, v: s.weights[x] })); const wAvg = movingAverage(wPts, 7);
  const lastW = wAvg[wAvg.length - 1]; const wSpark = wAvg.slice(-14).map((p) => p.avg);
  const lastVal = (arr) => { for (let i = arr.length - 1; i >= 0; i--) if (arr[i].v != null) return arr[i].v; return null; };
  const stepSeries = series(s, 'steps', d, 7); const stepNow = c?.steps ?? null;
  const hv = lastVal(hrv); const rv = lastVal(rhr); const sv = lastVal(sl);
  const bubbles = st.map((p, i) => {
    if (p.v == null) return ''; const r = rng(hashStr(p.d)); const cx = 14 + (i / 13) * 132; const cy = 14 + ((5 - p.v) / 4) * 50 + (r() - .5) * 8;
    return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(4 + p.v * 1.5).toFixed(1)}" fill="${p.v >= 4 ? 'var(--p)' : p.v >= 3 ? 'var(--g)' : 'var(--acc)'}" opacity=".85"/>`;
  }).join('');
  const sleepH = sv ?? 0;
  return `<div class="view">
<div class="hdr" style="align-items:center"><div class="t"><div class="eyebrow">Santé · 14 derniers jours</div></div><a class="ibtn" href="#settings" aria-label="Réglages">${IC.gear(20)}</a></div>
<h1 class="headline">Ton corps <em>${Object.keys(s.checkins).length >= 5 ? 's’adapte' : 'a besoin de données'}</em>.</h1>
<div class="statline"><span>Sommeil moyen <b>${sAvg != null ? fmtH(sAvg) : '–'}</b></span><span>Bilans <b>${Object.keys(s.checkins).length}</b></span><span>Pesées <b>${wDates.length}</b></span></div>
<div class="actions"><button class="pillbtn pri" data-act="checkin">${c ? 'Modifier mon bilan' : 'Faire mon bilan du matin'}</button><button class="pillbtn" data-act="healthimport">Importer Santé / montre</button><button class="pillbtn" data-act="addweight">Pesée</button></div>
<div class="grid2">
<section class="gc full"><div class="gt"><span>Pas</span><span>objectif ${n0(s.profile.stepGoal || 8000)}</span></div><div class="rdy"><div class="ring" style="width:96px;height:96px">${ring((stepNow || 0) / (s.profile.stepGoal || 8000), 96, 9, 'var(--f)')}<div class="mid"><b style="font-size:20px">${stepNow != null ? n0(stepNow) : '–'}</b><span>AUJ.</span></div></div><div style="flex:1;min-width:0">${bars(stepSeries.map((x) => x.v || 0), 6)}<div class="sub">7 derniers jours${stepNow == null ? ' · dis tes pas au coach ou importe-les depuis Santé' : ''}</div></div></div></section>
<section class="gc"><div class="gt"><span>Sommeil</span><span>${sAvg != null ? 'moy. ' + fmtH(sAvg) : ''}</span></div><div class="rdy" style="justify-content:center"><div class="ring" style="width:104px;height:104px">${ring(sleepH / 8, 104, 9)}<div class="mid"><b style="font-size:24px">${sv != null ? fmtH(sv) : '–'}</b><span>OBJ. 8 H</span></div></div></div>${spark(sl.map((x) => x.v), { color: 'var(--acc)' })}</section>
<section class="gc"><div class="gt"><span>VFC</span></div><div class="big">${hv != null ? Math.round(hv) : '–'}<small>ms</small></div>${spark(hrv.map((x) => x.v), { color: 'var(--f)' })}<div class="sub">${hv != null ? 'Dernière valeur saisie' : 'Dis ta VFC au coach si ta montre la donne'}</div></section>
<section class="gc"><div class="gt"><span>Stress</span><span>${lastVal(st) != null ? lastVal(st) + '/5' : ''}</span></div><svg viewBox="0 0 160 78" width="100%" height="78" aria-hidden="true">${bubbles || '<line x1="0" y1="70" x2="160" y2="70" stroke="rgba(255,255,255,.18)" stroke-dasharray="3 4"/>'}</svg><div class="sub">1 = calme, 5 = très stressé</div></section>
<section class="gc"><div class="gt"><span>Énergie</span><span>${lastVal(en) != null ? lastVal(en) + '/5' : ''}</span></div>${bars(en.map((x) => x.v || 0), 13)}<div class="sub">Courbatures : ${lastVal(so) != null ? lastVal(so) + '/5' : '–'}</div></section>
<section class="gc"><div class="gt"><span>FC repos</span></div><div class="big">${rv != null ? Math.round(rv) : '–'}<small>bpm</small></div>${spark(rhr.map((x) => x.v), { color: 'var(--p)' })}</section>
<a class="gc" href="#track" style="text-decoration:none;color:inherit"><div class="gt"><span>Poids</span><span>tendance 7 j</span></div><div class="big">${lastW ? f1(lastW.avg) : '–'}<small>kg</small></div>${spark(wSpark, { color: 'var(--g)' })}</a>
</div>
<section class="gc full" style="grid-column:auto"><div class="gt"><span>Derniers bilans</span></div>${Object.keys(s.checkins).sort().reverse().slice(0, 5).map((x) => { const k = s.checkins[x]; const r = readiness(s, x); return `<div class="mrow"><span>${fmtDateShort(x)}</span><b>${r.score != null ? `forme ${r.score}` : '–'}${k.note ? `<i>${esc(k.note)}</i>` : ''}</b></div>`; }).join('') || '<div class="sub" style="font-size:13px">Aucun bilan pour l’instant.</div>'}</section>
</div>`;
}

// =====================================================================
// SPORT
// =====================================================================
export function viewTraining() {
  const s = S(); const d = today(); const form = formState(s, d); const wk = weeklyHours(s, d, 8); const cur = wk[wk.length - 1];
  const wd = weekdayIndex(d); const rec = recentWorkouts(s, 8); const goals = (s.goals || []).slice().sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  const dayChips = s.week.map((x, i) => {
    const ds = addDays(weekStart(d), i); const done = (s.workouts[ds] || []).length;
    return `<div class="gc" style="padding:8px 2px;align-items:center;gap:4px;${i === wd ? 'border-color:var(--acc)' : ''}"><div class="gt" style="font-size:10px">${DAYS_SHORT[i]}</div><div style="font-weight:800;font-size:11px;color:var(--${DAY_TYPES[x.type].color})">${DAY_TYPES[x.type].short}</div><div style="height:14px">${done ? `<span style="color:var(--acc)">${IC.check(14, 3)}</span>` : ''}</div></div>`;
  }).join('');
  return `<div class="view">
<div class="hdr" style="align-items:center"><div class="t"><div class="eyebrow">Sport · semaine ${isoWeek(d)}</div></div><a class="ibtn" href="#settings" aria-label="Réglages">${IC.gear(20)}</a></div>
<h1 class="headline">Ta charge est <em>${form.label.toLowerCase()}</em>.</h1>
<div class="statline"><span>Cette semaine <b>${f1(cur.hours)} h</b></span><span>Séances <b>${cur.sessions}</b></span>${form.ratio != null ? `<span>Ratio <b>${f1(form.ratio)}</b></span>` : ''}</div>
<div class="actions"><button class="pillbtn pri" data-act="addworkout">${IC.plus(14)} Ajouter une séance</button><button class="pillbtn" data-act="askcoach" data-q="Fais le point sur mon entraînement et ma récupération.">Demander au coach</button></div>
<section class="gc full"><div class="gt"><span>Volume par semaine</span><span>${f1(cur.hours)} h</span></div>${bars(wk.map((w) => w.hours))}<div class="legend">${wk.map((w) => `<span>${fmtDateShort(w.start).replace('.', '')}</span>`).join('')}</div></section>
<section class="gc full"><div class="gt"><span>Charge d’entraînement</span>${toneTag(form.tone, form.label)}</div>${loadChart(s, d)}<div class="legend"><span><i style="background:var(--acc)"></i>7 derniers jours</span><span><i style="background:rgba(255,255,255,.55)"></i>habituelle</span></div><div class="sub">La charge = durée × effort ressenti. Un ratio entre 0,8 et 1,3 est la zone idéale pour progresser.</div></section>
<section class="gc full"><div class="gt"><span>Semaine type</span><a href="#week" style="color:var(--acc);text-decoration:none">Modifier</a></div><div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px">${dayChips}</div></section>
<section class="gc full"><div class="gt"><span>Dernières séances</span></div>${rec.length ? rec.map((w) => `<div class="mrow" style="align-items:center"><span style="flex:1;min-width:0"><b style="color:var(--text)">${esc(w.label)}</b><br><span style="font-size:11.5px;font-weight:600">${fmtDateShort(w.date)} · ${WORKOUT_TYPES[w.type] || ''} · ${n0(w.min)} min${w.km ? ' · ' + f1(w.km) + ' km' : ''} · effort ${w.rpeEst ? '~' : ''}${w.rpe}/10</span></span><button class="step" data-act="delworkout" data-id="${w.id}" aria-label="Supprimer ${esc(w.label)}">${IC.trash(15)}</button></div>`).join('') : '<div class="sub" style="font-size:13px">Aucune séance pour l’instant. Dis « j’ai fait 45 minutes de course » au coach.</div>'}</section>
<section class="gc full"><div class="gt"><span>Objectifs</span><button style="color:var(--acc);font-weight:800;font-size:11px" data-act="addgoal">+ AJOUTER</button></div>${goals.length ? goals.map((g) => { const days = g.date ? Math.round((parseYmd(g.date) - parseYmd(d)) / 86400000) : null; return `<div class="mrow" style="align-items:center"><span style="flex:1;min-width:0"><b style="color:var(--text)">${esc(g.text)}</b>${g.target ? `<br><span style="font-size:11.5px">${esc(g.target)}</span>` : ''}</span><b>${days == null ? '' : days >= 0 ? `J−${days}` : 'passé'}</b><button class="step" data-act="delgoal" data-id="${g.id}" aria-label="Supprimer l’objectif">${IC.trash(15)}</button></div>`; }).join('') : '<div class="sub" style="font-size:13px">Aucun objectif. Le coach peut te les faire définir en quelques questions.</div>'}</section>
</div>`;
}

// =====================================================================
// MÉMOIRE
// =====================================================================
const CAT = { notes: ['Notes', '#8CC0FF'], goals: ['Objectifs', '#F6C560'], workouts: ['Séances', '#6FE3A4'], checkins: ['Bilans', '#A5B1FF'], meals: ['Repas', '#FF9274'], weights: ['Pesées', '#F2F2F2'] };
function graphSvg(s) {
  const items = [];
  (s.notes || []).forEach((n) => items.push(['notes', n.id]));
  (s.goals || []).forEach((g) => items.push(['goals', g.id]));
  Object.entries(s.workouts || {}).forEach(([d, a]) => a.forEach((w) => items.push(['workouts', w.id])));
  Object.keys(s.checkins || {}).forEach((d) => items.push(['checkins', 'c' + d]));
  Object.entries(s.log || {}).forEach(([d, a]) => a.forEach((e) => items.push(['meals', e.id])));
  Object.keys(s.weights || {}).forEach((d) => items.push(['weights', 'w' + d]));
  const keys = Object.keys(CAT); const centers = { notes: [130, 90], goals: [180, 60], workouts: [240, 120], checkins: [100, 150], meals: [200, 170], weights: [270, 60] };
  const sample = items.length > 260 ? items.filter((_, i) => i % Math.ceil(items.length / 260) === 0) : items;
  const nodes = sample.map(([k, id], i) => { const r = rng(hashStr(k + id)); const a = r() * 6.283; const rad = Math.sqrt(r()) * 52; const [cx, cy] = centers[k]; return { k, x: cx + Math.cos(a) * rad * 1.3, y: cy + Math.sin(a) * rad * 0.8, i }; });
  const links = []; const lastBy = {};
  nodes.forEach((n) => { if (lastBy[n.k]) links.push([lastBy[n.k], n]); lastBy[n.k] = n; });
  keys.forEach((k, i) => { const a = lastBy[k]; const b = lastBy[keys[(i + 1) % keys.length]]; if (a && b) links.push([a, b]); });
  return `<svg class="graph" viewBox="0 0 340 230" role="img" aria-label="Graphe de ce que le coach sait de toi">${links.map(([a, b]) => `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="rgba(255,255,255,.13)" stroke-width=".7"/>`).join('')}${nodes.map((n) => `<circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${n.k === 'notes' || n.k === 'goals' ? 3.4 : 2}" fill="${CAT[n.k][1]}" opacity=".9"/>`).join('')}</svg>`;
}
export function viewMemory() {
  const s = S(); const cnt = memoryCounts(s);
  const kinds = { goal: 'Objectif', rule: 'Règle', body: 'Corps', source: 'Sources', insight: 'À retenir' };
  const goalsAsNotes = (s.goals || []).map((g) => ({ id: g.id, kind: 'goal', text: `${g.text}${g.date ? ' · ' + fmtDateShort(g.date) : ''}`, isGoal: true }));
  const all = [...goalsAsNotes, ...(s.notes || []).slice().reverse()];
  return `<div class="view">
<div class="hdr" style="align-items:center"><div class="t"><div class="eyebrow">Mémoire · tout ce que le coach sait</div></div><a class="ibtn" href="#settings" aria-label="Réglages">${IC.gear(20)}</a></div>
<h1 class="headline">${n0(cnt.total)} <em>donnée${cnt.total > 1 ? 's' : ''}</em>.<br>Un athlète.</h1>
<div class="statline"><span><b>${cnt.workouts}</b> séances</span><span><b>${cnt.meals}</b> repas</span><span><b>${cnt.checkins}</b> bilans</span><span><b>${cnt.weights}</b> pesées</span></div>
<div class="actions"><button class="pillbtn pri" data-act="askcoach" data-q="Fais-moi passer l’entretien d’objectifs, une question à la fois.">Entretien d’objectifs</button><button class="pillbtn" data-act="addnote">${IC.plus(14)} Ajouter une note</button></div>
<section class="gc full"><div class="gt"><span>Graphe de connaissances</span><span>${cnt.total} nœuds</span></div>${graphSvg(s)}<div class="legend">${Object.entries(CAT).map(([k, [l, col]]) => `<span><i style="background:${col}"></i>${l}</span>`).join('')}</div></section>
<section class="gc full"><div class="gt"><span>Il se souvient</span></div>${all.length ? all.map((n) => `<div class="noterow" style="flex-direction:row;align-items:center;gap:10px"><div style="flex:1;min-width:0"><div class="k">${kinds[n.kind] || 'Note'}</div><div class="t">${esc(n.text)}</div></div><button class="step" data-act="${n.isGoal ? 'delgoal' : 'delnote'}" data-id="${n.id}" aria-label="Supprimer">${IC.trash(15)}</button></div>`).join('') : '<div class="sub" style="font-size:13px">Rien pour l’instant. Parle au coach : il retient tes objectifs, tes blessures et tes règles.</div>'}</section>
<section class="gc full"><div class="gt"><span>Sources de données</span></div>
<div class="mrow"><span>Journal des repas (voix, scan, saisie)</span><b>actif</b></div><div class="mrow"><span>Séances et bilans (voix, saisie)</span><b>actif</b></div><div class="mrow"><span>Pesées</span><b>actif</b></div>
<div class="mrow"><span>Garmin, Whoop, Oura, Apple Santé</span><b style="color:var(--muted)">indisponible</b></div>
<div class="sub">Ces montres n’ouvrent pas leurs données à une web-app sans serveur. Tu peux dire ou saisir ton sommeil, ta VFC et ta FC repos : le coach les utilise comme si elles venaient de la montre.</div></section>
</div>`;
}

// =====================================================================
// FENÊTRES DE SAISIE
// =====================================================================
const draft = { checkin: {}, workout: { type: 'course', rpe: 6 } };
const rate = (key, label, lo, hi, cur) => `<div class="field"><label>${label}</label><div class="rate" data-rate="${key}">${[1, 2, 3, 4, 5].map((v) => `<button type="button" class="${cur === v ? 'on' : ''}" data-act="rate" data-k="${key}" data-v="${v}">${v}</button>`).join('')}</div><div class="kv small"><span class="mut">${lo}</span><span class="mut">${hi}</span></div></div>`;
function checkinSheet() {
  const c = checkinOf(S(), today()) || {}; draft.checkin = { ...c };
  openSheet(`<h3>Bilan du matin</h3><p class="mut">Réponds à ce que tu sais. Tu peux aussi le dire au coach.</p>
<div style="display:flex;gap:8px"><div class="field" style="flex:1"><label for="ck-sleep">Sommeil (heures)</label><input id="ck-sleep" class="input" type="number" inputmode="decimal" step="0.25" min="0" max="16" value="${c.sleepH ?? ''}" placeholder="7,5"></div>
<div class="field" style="flex:1"><label for="ck-rhr">FC repos</label><input id="ck-rhr" class="input" type="number" inputmode="numeric" min="30" max="120" value="${c.rhr ?? ''}" placeholder="facultatif"></div>
<div class="field" style="flex:1"><label for="ck-hrv">VFC (ms)</label><input id="ck-hrv" class="input" type="number" inputmode="numeric" min="5" max="300" value="${c.hrv ?? ''}" placeholder="facultatif"></div></div>
<div class="field"><label for="ck-steps">Pas (hier ou aujourd’hui)</label><input id="ck-steps" class="input" type="number" inputmode="numeric" min="0" max="80000" value="${c.steps ?? ''}" placeholder="facultatif"></div>
${rate('sleepQ', 'Qualité du sommeil', 'mauvaise', 'excellente', c.sleepQ)}${rate('energy', 'Énergie', 'épuisé', 'en forme', c.energy)}${rate('soreness', 'Courbatures', 'aucune', 'très fortes', c.soreness)}${rate('stress', 'Stress', 'calme', 'très stressé', c.stress)}
<button class="btn" data-act="savecheckin">Enregistrer</button>${c && Object.keys(c).length ? '<button class="btn danger sm" data-act="delcheckin">Supprimer le bilan d’aujourd’hui</button>' : ''}`);
}
function workoutSheet() {
  draft.workout = { type: 'course', rpe: 6 };
  openSheet(`<h3>Ajouter une séance</h3>
<div class="chips" id="wk-types">${Object.entries(WORKOUT_TYPES).map(([k, l]) => `<button class="chip ${k === 'course' ? 'on' : ''}" data-act="wtype" data-v="${k}">${l}</button>`).join('')}</div>
<div class="field"><label for="wk-label">Nom (facultatif)</label><input id="wk-label" class="input" placeholder="Ex. Push, Sortie longue"></div>
<div style="display:flex;gap:8px"><div class="field" style="flex:1"><label for="wk-min">Durée (min)</label><input id="wk-min" class="input" type="number" inputmode="numeric" min="1" max="600" placeholder="45"></div><div class="field" style="flex:1"><label for="wk-km">Distance (km)</label><input id="wk-km" class="input" type="number" inputmode="decimal" step="0.1" min="0" placeholder="facultatif"></div></div>
<div class="field"><label for="wk-rpe">Effort ressenti : <b id="wk-rpe-v">6</b> / 10</label><input id="wk-rpe" class="slider" type="range" min="1" max="10" value="6" data-input="wkrpe"><div class="kv small"><span class="mut">très facile</span><span class="mut">maximal</span></div></div>
<button class="btn" data-act="saveworkout">Enregistrer la séance</button>`);
}
function goalSheet() {
  openSheet(`<h3>Nouvel objectif</h3><div class="field"><label for="gl-text">Objectif</label><input id="gl-text" class="input" placeholder="Ex. 10 km en moins de 50 min"></div>
<div style="display:flex;gap:8px"><div class="field" style="flex:1"><label for="gl-date">Date (facultatif)</label><input id="gl-date" class="input" type="date"></div><div class="field" style="flex:1"><label for="gl-target">Cible</label><input id="gl-target" class="input" placeholder="75 kg"></div></div>
<button class="btn" data-act="savegoal">Enregistrer</button>`);
}
function noteSheet() {
  openSheet(`<h3>Ajouter une note</h3><p class="mut">Le coach s’en souviendra dans toutes ses réponses.</p>
<div class="chips" id="nt-kinds">${[['insight', 'À retenir'], ['rule', 'Règle'], ['body', 'Corps'], ['goal', 'Objectif']].map(([k, l], i) => `<button class="chip ${i === 0 ? 'on' : ''}" data-act="ntkind" data-v="${k}">${l}</button>`).join('')}</div>
<div class="field"><label for="nt-text">Note</label><input id="nt-text" class="input" placeholder="Ex. Genou droit sensible en descente"></div><button class="btn" data-act="savenote">Enregistrer</button>`);
}
const SHORTCUT_TEXT = `date=[Date du jour AAAA-MM-JJ]
pas=[Pas]
sommeil=[Sommeil en heures]
fc_repos=[FC au repos]
vfc=[VFC]
[une ligne par entraînement :]
seance=[Type];[Durée en min];[Distance en km]`;
function importSheet() {
  openSheet(`<h3>Importer depuis Santé / ma montre</h3>
<p class="mut">Ton iPhone prépare un petit texte avec tes pas, ton sommeil, ta FC repos, ta VFC et tes entraînements (ceux de ta Garmin, via Santé). Colle-le ici.</p>
<textarea id="imp-text" class="input" style="height:150px;padding:12px;border-radius:18px;font-size:14px;font-family:ui-monospace,monospace" placeholder="date=2026-12-20&#10;pas=8234&#10;sommeil=7,2&#10;seance=Course;45;8,2" aria-label="Texte exporté" data-input="imptext"></textarea>
<div id="imp-prev" class="sub" style="min-height:18px"></div>
<div style="display:flex;gap:8px"><button class="btn ghost sm" data-act="readclip">Coller</button><button class="btn sm" data-act="runimport">Importer</button></div>
<button class="btn ghost sm" data-act="healthguide">Comment configurer le raccourci ?</button>`);
}
function guideSheet() {
  openSheet(`<h3>Brancher Santé et ta Garmin</h3>
<p class="mut">Les apps de montre ne s’ouvrent pas à une web-app. Mais ton iPhone peut tout lui passer, gratuitement, avec l’app Raccourcis.</p>
<div class="noterow"><div class="k">1 · Garmin vers Santé</div><div class="t">Dans Garmin Connect : Plus, Paramètres, Applications connectées, Apple Santé, puis active les pas, le sommeil, la FC et les activités. Tes courses et séances arrivent alors dans Santé.</div></div>
<div class="noterow"><div class="k">2 · Créer le raccourci</div><div class="t">Dans Raccourcis, crée « Export Nutrition » avec : « Rechercher des échantillons Santé » (Pas, aujourd’hui, puis Calculer la somme), pareil pour Sommeil, FC au repos et VFC (moyenne), puis « Rechercher des entraînements » d’aujourd’hui avec « Répéter avec chaque élément » qui écrit la ligne seance=Type;Durée;Distance.</div></div>
<div class="noterow"><div class="k">3 · Assembler le texte</div><div class="t">Action « Texte » avec les lignes ci-dessous (tes variables à la place des crochets), puis « Copier dans le presse-papiers ».</div></div>
<pre style="white-space:pre-wrap;font-size:12px;line-height:1.4;margin:0;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.07)">${esc(SHORTCUT_TEXT)}</pre>
<div class="noterow"><div class="k">4 · Automatiser</div><div class="t">Raccourcis, Automatisation, Heure de la journée (21 h), exécute « Export Nutrition » en choisissant « Exécuter immédiatement ». Ensuite, ouvre l’app, Santé, Importer, Coller, Importer.</div></div>
<p class="small mut">Plus simple, sans raccourci : dis au coach « j’ai fait 9 000 pas » ou « 45 minutes de course ».</p>`);
}
const num = (id) => { const v = parseFloat(String($(id, sheetEl())?.value || '').replace(',', '.')); return Number.isFinite(v) ? v : null; };

// =====================================================================
// ACTIONS
// =====================================================================
export const athleteActions = {
  healthimport: () => importSheet(),
  healthguide: () => guideSheet(),
  readclip: async () => {
    try { const t = await navigator.clipboard.readText(); const box = $('#imp-text', sheetEl()); box.value = t; previewImport(); } catch (e) { toast('Colle le texte à la main dans la case'); }
  },
  runimport: () => {
    const p = parseHealthText($('#imp-text', sheetEl()).value);
    if (!Object.keys(p.days).length && !p.workouts.length) { toast('Rien à importer dans ce texte'); return; }
    const r = applyHealth(p); closeSheet();
    toast(`Importé : ${r.nDays} jour${r.nDays > 1 ? 's' : ''}, ${r.nWork} séance${r.nWork > 1 ? 's' : ''}${r.nDup ? ` (${r.nDup} déjà là)` : ''}`);
  },
  askcoach: (el) => openCoach(el.dataset.q || ''),
  checkin: () => checkinSheet(),
  rate: (el) => { const k = el.dataset.k; const v = Number(el.dataset.v); draft.checkin[k] = v; el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el)); },
  savecheckin: () => {
    const c = { ...draft.checkin }; const set = (k, v) => { if (v != null) c[k] = v; else delete c[k]; };
    set('sleepH', num('#ck-sleep')); set('rhr', num('#ck-rhr')); set('hrv', num('#ck-hrv')); set('steps', num('#ck-steps'));
    if (!Object.keys(c).filter((k) => k !== 'note').length) { toast('Renseigne au moins une valeur'); return; }
    update((s) => { s.checkins[today()] = c; }); closeSheet(); toast('Bilan enregistré');
  },
  delcheckin: () => { update((s) => { delete s.checkins[today()]; }); closeSheet(); toast('Bilan supprimé'); },
  addworkout: () => workoutSheet(),
  wtype: (el) => { draft.workout.type = el.dataset.v; $('#wk-types', sheetEl()).querySelectorAll('.chip').forEach((b) => b.classList.toggle('on', b === el)); },
  saveworkout: () => {
    const min = num('#wk-min'); if (!min || min <= 0) { toast('Indique la durée'); return; }
    const type = draft.workout.type; const km = num('#wk-km'); const rpe = Number($('#wk-rpe', sheetEl()).value) || 6;
    const label = ($('#wk-label', sheetEl()).value || '').trim() || WORKOUT_TYPES[type];
    update((s) => { (s.workouts[today()] ||= []).push({ id: uid(), type, label, min, rpe, km: km > 0 ? km : null, notes: '' }); });
    closeSheet(); toast('Séance enregistrée');
  },
  delworkout: (el) => update((s) => { for (const d of Object.keys(s.workouts)) { s.workouts[d] = s.workouts[d].filter((w) => w.id !== el.dataset.id); if (!s.workouts[d].length) delete s.workouts[d]; } }),
  addgoal: () => goalSheet(),
  savegoal: () => {
    const text = ($('#gl-text', sheetEl()).value || '').trim(); if (!text) { toast('Écris ton objectif'); return; }
    const date = $('#gl-date', sheetEl()).value || null; const target = ($('#gl-target', sheetEl()).value || '').trim();
    update((s) => { s.goals.push({ id: uid(), kind: 'autre', text, date, target }); }); closeSheet(); toast('Objectif ajouté');
  },
  delgoal: (el) => update((s) => { s.goals = s.goals.filter((g) => g.id !== el.dataset.id); }),
  addnote: () => noteSheet(),
  ntkind: (el) => { draft.noteKind = el.dataset.v; $('#nt-kinds', sheetEl()).querySelectorAll('.chip').forEach((b) => b.classList.toggle('on', b === el)); },
  savenote: () => {
    const text = ($('#nt-text', sheetEl()).value || '').trim(); if (!text) { toast('Écris ta note'); return; }
    update((s) => { s.notes.push({ id: uid(), date: today(), kind: draft.noteKind || 'insight', text }); draft.noteKind = null; }); closeSheet(); toast('Retenu');
  },
  delnote: (el) => update((s) => { s.notes = s.notes.filter((n) => n.id !== el.dataset.id); }),
};
function previewImport() {
  const p = parseHealthText($('#imp-text', sheetEl()).value); const el = $('#imp-prev', sheetEl()); if (!el) return;
  const d = Object.entries(p.days).map(([k, o]) => `${fmtDateShort(k)} : ${[o.steps != null ? o.steps + ' pas' : '', o.sleepH != null ? fmtH(o.sleepH) + ' de sommeil' : '', o.rhr != null ? 'FC repos ' + o.rhr : '', o.hrv != null ? 'VFC ' + o.hrv : ''].filter(Boolean).join(', ')}`);
  el.textContent = [...d, ...p.workouts.map((w) => `${fmtDateShort(w.date)} : ${w.label} ${w.min} min${w.km ? ' · ' + w.km + ' km' : ''}`), ...p.issues].join('\n') || '';
  el.style.whiteSpace = 'pre-line';
}
export const athleteInputs = {
  imptext: () => previewImport(),
  wkrpe: (el) => { const v = $('#wk-rpe-v', sheetEl()); if (v) v.textContent = el.value; },
};
