// Briques d'interface partagées par les écrans.
import { n0, n1 } from './calc.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const num = (v) => { const x = parseFloat(String(v).replace(',', '.')); return Number.isFinite(x) ? x : 0; };

const svg = (d, s = 22, sw = 1.8) => `<svg class="i" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const IC = {
  home: (s) => svg('<path d="M4 11l8-7 8 7v9H4z"/>', s),
  food: (s) => svg('<path d="M12 8c-3-3-8-1-8 4 0 5 4 9 6 9 1 0 1-.5 2-.5s1 .5 2 .5c2 0 6-4 6-9 0-5-5-7-8-4z"/><path d="M12 8c0-2 1-4 3-5"/>', s),
  meal: (s) => svg('<path d="M7 3v18M4 3v6a3 3 0 0 0 6 0V3M17 21V3c-2.5 1.5-3 5-3 8h3"/>', s),
  cart: (s) => svg('<path d="M3 4h3l2.5 11h10l2-8H7"/><circle cx="9" cy="19.5" r="1.2"/><circle cx="17" cy="19.5" r="1.2"/>', s),
  chart: (s) => svg('<path d="M4 19V5M4 19h16M8 15l4-4 3 3 5-6"/>', s),
  gear: (s) => svg('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>', s),
  back: (s) => svg('<path d="M15 5l-7 7 7 7"/>', s),
  chev: (s) => svg('<path d="M9 5l7 7-7 7"/>', s),
  down: (s) => svg('<path d="M6 9l6 6 6-6"/>', s),
  check: (s, sw) => svg('<path d="M5 12.5l4.5 4.5L19 7"/>', s, sw || 2.6),
  plus: (s, sw) => svg('<path d="M12 5v14M5 12h14"/>', s, sw || 2.4),
  minus: (s) => svg('<path d="M6 12h12"/>', s, 2.4),
  close: (s) => svg('<path d="M6 6l12 12M18 6L6 18"/>', s),
  scan: (s) => svg('<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 9v6M11 9v6M15 9v6"/>', s),
  search: (s) => svg('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>', s),
  swap: (s) => svg('<path d="M4 8h13l-3-3M20 16H7l3 3"/>', s),
  mic: (s) => svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>', s),
  send: (s) => svg('<path d="M4 12l16-8-6 16-3-7z"/>', s),
  stop: (s) => svg('<rect x="7" y="7" width="10" height="10" rx="2"/>', s),
  pulse: (s) => svg('<path d="M3 12h4l2.5-6 4 12 2.5-6H21"/>', s),
  run: (s) => svg('<circle cx="14" cy="4.5" r="1.8"/><path d="M8 21l3-5-3-3 2-4 4 2 2 3M7 11l3-4M12.5 16l3 5"/>', s),
  graph: (s) => svg('<circle cx="6" cy="7" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="12" cy="17" r="2.2"/><path d="M7.6 8.2l3 7M16.6 7.6l-3.4 7.6M8 7h8"/>', s),
  vol: (s) => svg('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>', s),
  mute: (s) => svg('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5"/>', s),
  trash: (s) => svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>', s),
};

export const TABS = [
  ['#home', 'Accueil', 'home'], ['#health', 'Santé', 'pulse'], ['#training', 'Sport', 'run'], ['#today', 'Nutrition', 'food'], ['#memory', 'Mémoire', 'graph'],
];
export function tabbar(active) {
  return `<nav class="tabbar" aria-label="Navigation principale">${TABS.map(([h, l, i]) => `<a href="${h}" class="${active === h ? 'on' : ''}" ${active === h ? 'aria-current="page"' : ''}>${IC[i](22)}<span>${l}</span></a>`).join('')}</nav>`;
}

export function header({ sub, title, back = null, gear = true }) {
  const left = back ? `<a class="ibtn" href="${back}" aria-label="Retour">${IC.back(20)}</a>` : '';
  const right = gear ? `<a class="ibtn" href="#settings" aria-label="Ouvrir les réglages">${IC.gear(20)}</a>` : '';
  return `<header class="hdr">${left}<div class="t"><div class="sub">${esc(sub)}</div><h1>${esc(title)}</h1></div>${right}</header>`;
}

export function bar(label, val, tot, color, unit = 'g') {
  const pct = Math.min(100, Math.round((100 * val) / Math.max(1, tot)));
  const over = val > tot * 1.05;
  return `<div class="bar ${over ? 'over' : ''}"><div class="tp"><span>${label}</span><span class="num"><b>${n0(val)}</b><span class="mut" style="font-weight:600"> / ${n0(tot)} ${unit}</span></span></div><div class="tr"><div class="fl" style="width:${pct}%;background:var(--${color})"></div></div></div>`;
}

export function tile(val, lab, color) {
  return `<div class="tile"><i style="background:var(--${color})"></i><b class="num">${val}</b><span>${lab}</span></div>`;
}
export function tiles(m) {
  return `<div class="tiles">${tile(n0(m.kcal), 'kcal', 'acc')}${tile(n1(m.p), 'Prot. g', 'p')}${tile(n1(m.g), 'Gluc. g', 'g')}${tile(n1(m.l), 'Lip. g', 'l')}${tile(n1(m.f), 'Fibres g', 'f')}</div>`;
}
export const macroLine = (m) => `<span class="num"><span style="color:var(--p)">●</span> P ${n0(m.p)} <span style="color:var(--g)">●</span> G ${n0(m.g)} <span style="color:var(--l)">●</span> L ${n0(m.l)} <span style="color:var(--f)">●</span> F ${n0(m.f)}</span>`;

export function seg(items, on, act, extra = '') {
  return `<div class="seg" role="group">${items.map(([v, l]) => `<button class="${String(v) === String(on) ? 'on' : ''}" data-act="${act}" data-v="${esc(v)}" ${extra} aria-pressed="${String(v) === String(on)}">${l}</button>`).join('')}</div>`;
}
export function chips(items, on, act, cls = '') {
  return `<div class="chips ${cls}">${items.map(([v, l]) => `<button class="chip ${String(v) === String(on) ? 'on' : ''}" data-act="${act}" data-v="${esc(v)}" aria-pressed="${String(v) === String(on)}">${l}</button>`).join('')}</div>`;
}

// ----- Fenêtre contextuelle -----
export function openSheet(html) {
  closeSheet();
  const el = document.createElement('div');
  el.className = 'overlay';
  el.id = 'sheet-overlay';
  el.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  el.addEventListener('click', (e) => { if (e.target === el) closeSheet(); });
  document.body.appendChild(el);
  return el;
}
export function closeSheet() { $('#sheet-overlay')?.remove(); }
export const sheetEl = () => $('#sheet-overlay .sheet');

let toastTimer;
export function toast(msg) {
  $('.toast')?.remove();
  const el = document.createElement('div');
  el.className = 'toast'; el.setAttribute('role', 'status'); el.textContent = msg;
  document.body.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 2200);
}
