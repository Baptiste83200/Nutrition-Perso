// Écran du coach : conversation vocale (ou écrite) avec l'agent.
import { getState, subscribe, today } from './store.js';
import { targetsFor, sumLog, n0 } from './calc.js';
import { esc, IC, openSheet, closeSheet, sheetEl, toast, $ } from './ui.js';
import { ask, getCfg, setCfg, resetConversation, transcribe, testKey, CoachError, dbg, getLog, synthesize, voiceAvailable, diagnose } from './agent.js';
import { VERSION } from './version.js';
import {
  hasRecognition, hasSynthesis, hasRecorder, listenNative, listenRecorded, stopListening, finishListening, speak, speakable, stopSpeaking, primeAudio, playPcm,
} from './voice.js';

let root = null;          // élément plein écran du coach
let mode = 'idle';        // idle | listening | thinking | speaking
let conv = false;         // mode conversation (écoute en boucle)
let run = 0;              // jeton : change quand on arrête, pour ignorer les réponses tardives
let unsub = null;
let fit = null;

const STATUS = {
  idle: 'Appuie sur le micro pour parler',
  listening: 'Je t’écoute… touche le micro quand tu as fini',
  thinking: 'Je réfléchis…',
  speaking: 'Je te réponds…',
};

// ---------- Rendu ----------
function summaryHtml() {
  const s = getState(); const d = today(); const tg = targetsFor(s, d); const t = sumLog(s.log[d] || []);
  const left = tg.kcal - t.kcal;
  const pct = Math.max(0, Math.min(100, Math.round((100 * t.kcal) / tg.kcal)));
  return `<div class="ch-sum-row"><span><b class="num">${n0(Math.abs(left))}</b> kcal ${left >= 0 ? 'restantes' : 'au-dessus'}</span><span class="mut num">P ${n0(t.p)} / ${n0(tg.p)} g</span></div><div class="tr"><div class="fl" style="width:${pct}%;background:var(--acc)"></div></div>`;
}
function refreshSummary() { const el = $('#ch-sum'); if (el) el.innerHTML = summaryHtml(); }

function setupHtml() {
  const cfg = getCfg();
  return `<div class="ch-setup"><h2 class="sec">Active ton coach (gratuit)</h2>
<ol class="b"><li>Ouvre <b>aistudio.google.com/apikey</b> et connecte-toi avec ton compte Google.</li><li>Touche « Créer une clé API » et copie-la.</li><li>Colle-la ici :</li></ol>
<input id="ch-key" class="input" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Clé API Gemini" value="${esc(cfg.key)}" aria-label="Clé API Gemini">
<button class="btn" id="ch-keysave">Enregistrer et tester</button>
<p class="small mut">La clé reste uniquement sur ton téléphone. L’offre gratuite de Google peut utiliser les échanges pour améliorer ses modèles : ne dis rien que tu ne voudrais pas partager.</p></div>`;
}

function addBubble(role, text, notes = []) {
  const box = $('#ch-msgs'); if (!box) return null;
  box.querySelector('.ch-empty')?.remove();
  const el = document.createElement('div');
  el.className = `msg ${role}`;
  el.innerHTML = `<div class="bub">${esc(text)}</div>${notes.map((n) => `<div class="note">${IC.check(14, 2.8)}<span>${esc(n)}</span></div>`).join('')}`;
  box.appendChild(el);
  box.scrollTop = box.scrollHeight;
  return el;
}
function emptyHtml() {
  const cfg = getCfg();
  if (!cfg.key) return setupHtml();
  return `<div class="ch-empty"><p class="b">Dis-moi ce que tu as mangé, ta séance, ton poids… ou demande ton bilan. Si une info manque, je te poserai la question.</p><p class="small mut">Ex. « Ce midi, j’ai mangé 150 g de riz cuit avec du poulet et deux œufs. »</p></div>`;
}
function setMode(m) {
  mode = m;
  const btn = $('#ch-mic'); const st = $('#ch-status');
  if (btn) { btn.dataset.mode = m; btn.style.transform = ''; btn.setAttribute('aria-label', m === 'listening' ? 'J’ai fini de parler' : conv ? 'Arrêter la conversation' : 'Parler au coach'); btn.innerHTML = m === 'listening' ? IC.send(30) : conv ? IC.stop(30) : IC.mic(30); }
  if (st) st.textContent = STATUS[m];
  const stop = $('#ch-stop'); if (stop) stop.hidden = !conv;
}
function say(msg) { const st = $('#ch-status'); if (st) st.textContent = msg; }

function open() {
  if (root) return;
  root = document.createElement('div');
  root.className = 'coach'; root.id = 'coach'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Coach');
  root.innerHTML = `<div class="ch-top"><button class="ibtn" id="ch-close" aria-label="Fermer le coach">${IC.down(20)}</button><div class="t"><div class="sub">Coach nutrition</div><h1>Parle-moi</h1></div><button class="ibtn" id="ch-spk" aria-label="Voix du coach">${getCfg().speak ? IC.vol(20) : IC.mute(20)}</button><button class="ibtn" id="ch-set" aria-label="Réglages du coach">${IC.gear(20)}</button></div>
<div class="ch-sum" id="ch-sum">${summaryHtml()}</div>
<div class="ch-msgs" id="ch-msgs" aria-live="polite">${emptyHtml()}</div>
<div class="ch-quick" id="ch-quick">${['Bilan du matin', 'Bilan du jour', 'Ma séance du jour', 'Que manger pour finir la journée ?', 'Entretien d’objectifs', 'Bilan de la semaine'].map((q) => `<button class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
<div class="ch-status" id="ch-status" role="status">${STATUS.idle}</div><button class="linkbtn" id="ch-stop" hidden style="align-self:center">Arrêter la conversation</button>
<div class="ch-bottom"><form id="ch-form" autocomplete="off"><input id="ch-text" class="input" placeholder="Ou écris ici…" aria-label="Message au coach" enterkeyhint="send"><button class="ibtn send" aria-label="Envoyer" type="submit">${IC.send(20)}</button></form>
<button class="orb" id="ch-mic" data-mode="idle" aria-label="Parler au coach">${IC.mic(30)}</button></div>`;
  document.body.appendChild(root);
  document.body.classList.add('coach-open');
  // Sur iPhone, le clavier réduit la zone visible : on cale l'écran dessus pour garder le champ de texte visible.
  const vv = window.visualViewport;
  if (vv) {
    fit = () => { if (!root) return; root.style.bottom = 'auto'; root.style.height = `${vv.height}px`; root.style.top = `${vv.offsetTop}px`; };
    vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); fit();
  }

  $('#ch-close', root).addEventListener('click', close);
  $('#ch-set', root).addEventListener('click', settingsSheet);
  $('#ch-spk', root).addEventListener('click', () => {
    const on = !getCfg().speak; setCfg({ speak: on }); $('#ch-spk').innerHTML = on ? IC.vol(20) : IC.mute(20);
    if (!on) stopSpeaking();
    toast(on ? (hasSynthesis ? 'Le coach te répond à voix haute' : 'Voix indisponible ici : réponses écrites') : 'Réponses écrites seulement');
  });
  $('#ch-mic', root).addEventListener('click', toggleConversation);
  $('#ch-stop', root).addEventListener('click', stopConversation);
  $('#ch-quick', root).addEventListener('click', (e) => { const q = e.target.closest('[data-q]')?.dataset.q; if (q) sendText(q); });
  $('#ch-form', root).addEventListener('submit', (e) => { e.preventDefault(); const i = $('#ch-text'); const t = i.value.trim(); if (t) { i.value = ''; sendText(t); } });
  bindSetup(root);
  unsub = subscribe(refreshSummary);
}
function close() {
  stopConversation();
  unsub?.(); unsub = null;
  if (fit && window.visualViewport) { window.visualViewport.removeEventListener('resize', fit); window.visualViewport.removeEventListener('scroll', fit); fit = null; }
  root?.remove(); root = null;
  document.body.classList.remove('coach-open');
}

function bindSetup(scope) {
  const save = $('#ch-keysave', scope); if (!save) return;
  save.addEventListener('click', async () => {
    const key = $('#ch-key', scope).value.trim();
    if (!key) { toast('Colle ta clé d’abord'); return; }
    save.disabled = true; save.textContent = 'Test en cours…';
    try {
      await testKey(key, getCfg().model);
      setCfg({ key }); toast('Clé enregistrée ✓');
      const box = $('#ch-msgs'); if (box) box.innerHTML = emptyHtml();
    } catch (e) { toast(e.message || 'Clé refusée'); save.disabled = false; save.textContent = 'Enregistrer et tester'; }
  });
}

// ---------- Conversation ----------
function toggleConversation() {
  if (conv) { if (mode === 'listening') finishListening(); else stopConversation(); return; }
  if (mode === 'thinking') return;
  if (!getCfg().key) { toast('Ajoute d’abord ta clé Gemini'); return; }
  primeAudio();
  conv = true; run++; loop(run);
}
function stopConversation() {
  conv = false; run++;
  stopListening(); stopSpeaking();
  if (root) setMode('idle');
}

async function listenOnce(my) {
  const interim = (t) => { if (my === run) say(`« ${t} »`); };
  const cfg = getCfg();
  if (hasRecognition && cfg.stt !== 'record') {
    try { return (await listenNative({ onInterim: interim })).text; } catch (e) {
      if (e.code === 'aborted') throw e;
      dbg(`écoute Safari : ${e.code}`);
      // La reconnaissance de Safari ne répond pas ici : on passe durablement sur l'enregistrement.
      setCfg({ stt: 'record' }); toast('Passage en mode enregistrement');
      if (!hasRecorder) throw { code: 'denied' };
    }
  }
  if (my === run) say('Je t’écoute… (enregistrement) touche le micro quand tu as fini');
  const btn = $('#ch-mic');
  const r = await listenRecorded({ onLevel: (v) => { if (btn && mode === 'listening') btn.style.transform = `scale(${1 + Math.min(0.35, v * 4)})`; } });
  if (btn) btn.style.transform = '';
  if (my !== run || !r.wav) return '';
  setMode('thinking'); say('Je transcris…');
  return transcribe(r.wav);
}

async function loop(my) {
  let empty = 0;
  while (conv && my === run && root) {
    setMode('listening');
    let text = '';
    try { text = await listenOnce(my); } catch (e) {
      if (my !== run) return;
      conv = false; setMode('idle');
      say(e.code === 'denied' ? 'Micro refusé : autorise-le dans Réglages > Safari, ou écris ton message.' : e.code === 'audio-dead' ? 'Le micro ne capte aucun son. Ferme et rouvre l’app, ou écris ton message.' : e instanceof CoachError ? e.message : 'Je n’arrive pas à t’écouter. Écris ton message.');
      return;
    }
    if (my !== run || !conv) return;
    if (!text.trim()) {
      if (++empty >= 2) { conv = false; setMode('idle'); say('Je ne t’entends pas. Touche le micro quand tu veux reprendre.'); return; }
      continue;
    }
    empty = 0;
    if (!(await exchange(text, my, true))) return;
    if (!getCfg().autoListen) { // iOS ne rend pas toujours le micro sans geste : un nouveau toucher relance proprement l'écoute
      conv = false; setMode('idle'); say('Touche le micro pour répondre.'); return;
    }
    await new Promise((r) => setTimeout(r, 350)); // laisse iOS rendre le micro après la voix
  }
}

// Lit la réponse : voix naturelle Gemini si possible, sinon voix de l'iPhone.
async function voiceReply(text, my) {
  const cfg = getCfg();
  if (cfg.cloudVoice && voiceAvailable() && text.length <= 600) {
    try {
      say('Je prépare ma voix…');
      const a = await synthesize(speakable(text));
      if (my !== run) return;
      setMode('speaking'); dbg('lecture : voix Gemini');
      await playPcm(a.data, a.rate);
      return;
    } catch (e) { dbg(`voix Gemini indisponible : ${e.message || e.code}`); }
  }
  if (my !== run) return;
  setMode('speaking'); dbg('lecture : voix iPhone');
  await speak(text);
}

async function exchange(text, my, speakIt) {
  addBubble('user', text);
  setMode('thinking'); say('Je réfléchis… (ça peut prendre quelques secondes)');
  dbg(`entendu : ${text.slice(0, 200)}`);
  let reply;
  try {
    reply = await ask(text, { onTool: (name, args) => {
      if (my !== run) return;
      say(name === 'search_food' || name === 'search_packaged_product' ? `Je cherche « ${args.query || ''} »…` : name.startsWith('log') ? 'J’enregistre…' : 'Je regarde ta journée…');
    } });
  } catch (e) {
    if (my !== run) return false;
    const msg = e instanceof CoachError ? e.message : 'Petit souci de connexion. Réessaie.';
    addBubble('assistant', msg);
    conv = false; setMode('idle'); say(msg);
    return false;
  }
  if (my !== run) return false;
  addBubble('assistant', reply.text || 'C’est noté.', reply.notes);
  if (getCfg().speak && hasSynthesis && reply.text) {
    await voiceReply(reply.text, my);
  }
  return true;
}

function sendText(text) {
  primeAudio();
  const wasConv = conv;
  stopListening(); stopSpeaking();
  const my = ++run;
  conv = false;
  (async () => {
    if (!getCfg().key) { toast('Ajoute d’abord ta clé Gemini'); return; }
    const ok = await exchange(text, my, wasConv);
    if (my === run && ok) { setMode('idle'); if (wasConv) { primeAudio(); conv = true; run++; loop(run); } }
  })();
}

// ---------- Réglages du coach ----------
function settingsSheet() {
  const cfg = getCfg();
  openSheet(`<h3>Réglages du coach</h3>
<div class="field"><label for="cs-key">Clé API Gemini (gratuite)</label><input id="cs-key" class="input" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(cfg.key)}" placeholder="Colle ta clé"></div>
<div class="field"><label for="cs-model">Modèle</label><input id="cs-model" class="input" autocapitalize="off" spellcheck="false" value="${esc(cfg.model)}"></div>
<label class="navrow" style="gap:12px"><span class="lb">Le coach répond à voix haute</span><input id="cs-speak" type="checkbox" ${cfg.speak ? 'checked' : ''} style="width:22px;height:22px"></label>
<label class="navrow" style="gap:12px"><span class="lb">Écoute automatique après chaque réponse<br><small class="mut">Désactivée : touche le micro à chaque message (plus fiable sur iPhone)</small></span><input id="cs-auto" type="checkbox" ${cfg.autoListen ? 'checked' : ''} style="width:22px;height:22px"></label>
<label class="navrow" style="gap:12px"><span class="lb">Voix naturelle Gemini<br><small class="mut">Sinon, voix de l’iPhone</small></span><input id="cs-cloud" type="checkbox" ${cfg.cloudVoice ? 'checked' : ''} style="width:22px;height:22px"></label>
<div class="field"><label>Timbre de la voix</label><div class="chips" id="cs-vn">${['Kore', 'Aoede', 'Puck', 'Charon'].map((v) => `<button class="chip ${cfg.voiceName === v ? 'on' : ''}" data-v="${v}">${v}</button>`).join('')}</div></div>
<label class="navrow" style="gap:12px"><span class="lb">Forcer l’écoute par enregistrement<br><small class="mut">À activer si le micro ne répond pas</small></span><input id="cs-rec" type="checkbox" ${cfg.stt === 'record' ? 'checked' : ''} style="width:22px;height:22px"></label>
<button class="btn" id="cs-save">Enregistrer et tester</button>
<button class="btn ghost sm" id="cs-voice">Tester la voix du coach</button>
<button class="btn ghost sm" id="cs-diag">Diagnostic complet</button>
<button class="btn ghost sm" id="cs-log">Voir le journal technique</button>
<button class="btn ghost sm" id="cs-reset">Nouvelle conversation</button>
<p class="small mut">Clé gratuite : aistudio.google.com/apikey. Elle reste sur cet appareil, et n’est pas incluse dans les sauvegardes. Écoute actuelle : ${hasRecognition && cfg.stt !== 'record' ? 'reconnaissance vocale de Safari' : 'enregistrement transcrit par Gemini'}.</p>`);
  const sh = sheetEl();
  $('#cs-save', sh).addEventListener('click', async (ev) => {
    const btn = ev.currentTarget; const key = $('#cs-key', sh).value.trim(); const model = $('#cs-model', sh).value.trim() || 'gemini-3-flash-preview';
    setCfg({ speak: $('#cs-speak', sh).checked, stt: $('#cs-rec', sh).checked ? 'record' : 'auto', cloudVoice: $('#cs-cloud', sh).checked, autoListen: $('#cs-auto', sh).checked });
    if (!key) { setCfg({ key: '', model }); closeSheet(); return; }
    btn.disabled = true; btn.textContent = 'Test en cours…';
    try { await testKey(key, model); setCfg({ key, model }); toast('Clé valide ✓'); closeSheet(); const box = $('#ch-msgs'); if (box && !box.querySelector('.msg')) box.innerHTML = emptyHtml(); } catch (e) { toast(e.message || 'Échec du test'); btn.disabled = false; btn.textContent = 'Enregistrer et tester'; }
  });
  $('#cs-vn', sh).addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (!b) return; setCfg({ voiceName: b.dataset.v }); sh.querySelectorAll('#cs-vn .chip').forEach((x) => x.classList.toggle('on', x === b)); });
  $('#cs-voice', sh).addEventListener('click', async () => {
    primeAudio(); setCfg({ cloudVoice: $('#cs-cloud', sh).checked }); toast('Je lis…');
    run++; await voiceReply('Bonjour, je suis ton coach. Tu m’entends bien ?', run);
  });
  $('#cs-diag', sh).addEventListener('click', async () => {
    const box = openSheet(`<h3>Diagnostic</h3><p class="mut">Je teste chaque étape. Fais une capture d’écran du résultat si quelque chose est rouge.</p><div id="dg" class="list"><div class="sub">Test en cours…</div></div>`);
    const draw = (res, running) => { $('#dg', box).innerHTML = res.map((r) => `<div class="noterow" style="flex-direction:row;gap:10px;align-items:flex-start"><span style="font-size:18px;line-height:1.1">${r.ok ? '✅' : '❌'}</span><div style="min-width:0"><div class="k" style="color:var(--text)">${esc(r.label)}</div><div class="t" style="word-break:break-word">${esc(r.detail)}</div></div></div>`).join('') + (running ? `<div class="sub">⏳ ${esc(running)}…</div>` : '<div class="sub">Terminé.</div>'); };
    try { draw(await diagnose(VERSION, draw), null); } catch (e) { $('#dg', box).innerHTML += `<div class="sub">Erreur : ${esc(e.message || e)}</div>`; }
  });
  $('#cs-log', sh).addEventListener('click', () => {
    openSheet(`<h3>Journal technique</h3><p class="small mut">Fais une capture d’écran de cette page si le coach ne répond pas.</p><pre style="white-space:pre-wrap;font-size:12px;line-height:1.4;margin:0;max-height:55vh;overflow:auto">${esc(getLog().join('\n') || 'Vide pour le moment.')}</pre>`);
  });
  $('#cs-reset', sh).addEventListener('click', () => {
    resetConversation(); stopConversation(); const box = $('#ch-msgs'); if (box) box.innerHTML = emptyHtml(); bindSetup(root); closeSheet(); toast('Nouvelle conversation');
  });
}

// Ouvre le coach, avec éventuellement un premier message déjà envoyé.
export function openCoach(prompt = '') {
  open();
  if (prompt && getCfg().key) sendText(prompt);
}

// ---------- Bouton flottant ----------
export function initCoach() {
  const fab = document.createElement('button');
  fab.className = 'coach-fab'; fab.setAttribute('aria-label', 'Parler au coach'); fab.innerHTML = IC.mic(26);
  fab.addEventListener('click', () => open());
  document.body.appendChild(fab);
  const sync = () => {
    const hash = location.hash.slice(1);
    fab.hidden = !getState().profile.setup || /^(scan|metab|metab2)/.test(hash);
  };
  window.addEventListener('hashchange', sync); subscribe(sync); sync();
}
