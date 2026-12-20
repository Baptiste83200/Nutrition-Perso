// Couche d'animation et d'interaction : entrée des cartes, compteurs, anneaux, courbes, inclinaison 3D,
// infobulles sur les graphiques et nuage 3D de la mémoire. Respecte prefers-reduced-motion.
const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const SOURCES = [
  [/sommeil|vfc|fc repos|stress|énergie|pas\b|bilans/i, 'Bilans du jour'],
  [/poids/i, 'Pesées'],
  [/nutrition|repas/i, 'Journal alimentaire'],
  [/volume|séance|charge|semaine/i, 'Séances enregistrées'],
  [/objectif/i, 'Objectifs du coach'],
  [/forme|rythme/i, 'Calculé à partir de tes données'],
];
let tip = null; let raf = 0; let lastRoute = null;

function tipEl() {
  if (!tip || !tip.isConnected) { tip = document.createElement('div'); tip.className = 'fx-tip'; tip.setAttribute('role', 'tooltip'); document.body.appendChild(tip); }
  return tip;
}
function showTip(x, y, html) {
  const t = tipEl(); t.innerHTML = html; t.classList.add('on');
  const w = t.offsetWidth; const left = Math.min(window.innerWidth - w - 8, Math.max(8, x - w / 2));
  t.style.transform = `translate(${left}px, ${Math.max(8, y - 44)}px)`;
}
const hideTip = () => tip?.classList.remove('on');

// ---------- Compteurs ----------
function countUp(el) {
  const raw = el.firstChild && el.firstChild.nodeType === 3 ? el.firstChild.nodeValue : null;
  if (raw == null) return;
  const m = raw.match(/^(\D*)(-?\d[\d\s\u202f.,]*)(.*)$/s);
  if (!m) return;
  const txt = m[2].replace(/[\s\u202f]/g, ''); const dec = (txt.split(/[.,]/)[1] || '').length;
  const to = parseFloat(txt.replace(',', '.')); if (!isFinite(to)) return;
  const t0 = performance.now(); const dur = 800;
  const fmt = (v) => (dec ? v.toFixed(dec).replace('.', ',') : Math.round(v).toLocaleString('fr-FR'));
  const step = (now) => {
    const k = Math.min(1, (now - t0) / dur); const e = 1 - Math.pow(1 - k, 3);
    el.firstChild.nodeValue = m[1] + fmt(to * e) + m[3];
    if (k < 1) requestAnimationFrame(step); else el.firstChild.nodeValue = raw;
  };
  el.firstChild.nodeValue = m[1] + fmt(0) + m[3];
  requestAnimationFrame(step);
}

// ---------- Entrée ----------
function enter(root) {
  const cards = [...root.querySelectorAll('.gc')];
  cards.forEach((c, i) => { c.style.setProperty('--i', i); c.classList.add('fx-in'); });
  root.querySelectorAll('.gc .big, .gc .cd, .gc .ring .mid b').forEach(countUp);
  root.querySelectorAll('.ring circle.rv').forEach((c) => {
    const [a, b] = c.getAttribute('stroke-dasharray').split(' ');
    c.style.strokeDasharray = `0 ${b}`; c.getBoundingClientRect();
    c.style.transition = 'stroke-dasharray 1s cubic-bezier(.2,.7,.2,1) .15s'; c.style.strokeDasharray = `${a} ${b}`;
  });
  root.querySelectorAll('svg.spark path[stroke], svg[aria-label*="Charge"] path[stroke]').forEach((p) => {
    if (!p.getTotalLength) return;
    const L = p.getTotalLength(); const dash = p.getAttribute('stroke-dasharray');
    if (dash) return; // courbe pointillée : on ne la redessine pas
    p.style.strokeDasharray = `${L} ${L}`; p.style.strokeDashoffset = L; p.getBoundingClientRect();
    p.style.transition = 'stroke-dashoffset 1.1s cubic-bezier(.2,.7,.2,1) .2s'; p.style.strokeDashoffset = 0;
  });
}

// ---------- Pied de carte ----------
function footers(root) {
  root.querySelectorAll('.gc').forEach((c) => {
    if (c.querySelector('.gf') || c.querySelector('.rhy,.noterow,button.pillbtn')) return;
    const title = c.querySelector('.gt span')?.textContent || '';
    const src = SOURCES.find(([re]) => re.test(title)); if (!src) return;
    const f = document.createElement('div'); f.className = 'gf'; f.innerHTML = `<i></i>${src[1]}`; c.appendChild(f);
  });
}

// ---------- Inclinaison 3D + halo ----------
function tilt(root) {
  root.querySelectorAll('.gc').forEach((c) => {
    c.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || reduce()) return;
      const r = c.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width; const y = (e.clientY - r.top) / r.height;
      c.style.setProperty('--mx', `${x * 100}%`); c.style.setProperty('--my', `${y * 100}%`);
      c.style.setProperty('--rx', `${((0.5 - y) * 6).toFixed(2)}deg`); c.style.setProperty('--ry', `${((x - 0.5) * 6).toFixed(2)}deg`);
      c.classList.add('hov');
    });
    c.addEventListener('pointerleave', () => { c.classList.remove('hov'); c.style.setProperty('--rx', '0deg'); c.style.setProperty('--ry', '0deg'); });
  });
}

// ---------- Infobulles ----------
function tips(root) {
  root.querySelectorAll('[data-tip]').forEach((el) => {
    const on = (e) => { const r = el.getBoundingClientRect(); showTip(r.left + r.width / 2, r.top, esc(el.dataset.tip)); };
    el.addEventListener('pointerenter', on); el.addEventListener('pointerleave', hideTip);
    el.addEventListener('pointerdown', on);
  });
  root.querySelectorAll('svg.spark[data-spark]').forEach((svg) => {
    let d; try { d = JSON.parse(svg.dataset.spark); } catch { return; }
    const idx = d.v.map((v, i) => (v != null ? i : -1)).filter((i) => i >= 0); if (idx.length < 2) return;
    const lo = Math.min(...idx.map((i) => d.v[i])); const hi = Math.max(...idx.map((i) => d.v[i])); const span = hi - lo || 1;
    const NS = 'http://www.w3.org/2000/svg'; const vb = svg.viewBox.baseVal;
    const line = document.createElementNS(NS, 'line'); line.setAttribute('class', 'xh'); line.setAttribute('y1', 0); line.setAttribute('y2', vb.height);
    const dot = document.createElementNS(NS, 'circle'); dot.setAttribute('r', 3.2); dot.setAttribute('class', 'xd');
    svg.append(line, dot);
    const move = (e) => {
      const r = svg.getBoundingClientRect(); const fx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      const i = Math.round(fx * (d.v.length - 1)); let best = idx.reduce((a, b) => (Math.abs(b - i) < Math.abs(a - i) ? b : a));
      const x = (best / (d.v.length - 1)) * (vb.width - 6) + 3; const y = vb.height - 5 - ((d.v[best] - lo) / span) * (vb.height - 12);
      line.setAttribute('x1', x); line.setAttribute('x2', x); dot.setAttribute('cx', x); dot.setAttribute('cy', y); svg.classList.add('hot');
      showTip(r.left + (x / vb.width) * r.width, r.top + (y / vb.height) * r.height, `${d.l && d.l[best] ? esc(d.l[best]) + ' · ' : ''}<b>${Math.round(d.v[best] * 10) / 10}${esc(d.u || '')}</b>`);
    };
    svg.style.pointerEvents = 'auto'; svg.style.touchAction = 'pan-y';
    svg.addEventListener('pointermove', move); svg.addEventListener('pointerdown', move);
    svg.addEventListener('pointerleave', () => { svg.classList.remove('hot'); hideTip(); });
  });
}
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- Nuage 3D ----------
function cloud(root) {
  cancelAnimationFrame(raf);
  const cv = root.querySelector('canvas.cloud'); if (!cv) return;
  let data = []; try { data = JSON.parse(cv.dataset.cloud); } catch { /* vide */ }
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const size = () => { const w = cv.clientWidth || 320; const h = 260; cv.width = w * dpr; cv.height = h * dpr; return [w, h]; };
  let [W, H] = size(); const ctx = cv.getContext('2d');
  const kinds = [...new Set(data.map((p) => p.k))];
  const pts = data.map((p, i) => { // sphère de Fibonacci, rayon légèrement aléatoire
    const n = data.length; const y = 1 - (i / Math.max(1, n - 1)) * 2; const r = Math.sqrt(1 - y * y); const th = i * 2.399963;
    const k = 0.78 + 0.22 * (((i * 9301 + 49297) % 233280) / 233280);
    return { ...p, x: Math.cos(th) * r * k, y: y * k, z: Math.sin(th) * r * k };
  });
  const links = []; const lastBy = {};
  pts.forEach((p, i) => { if (lastBy[p.k] != null) links.push([lastBy[p.k], i]); lastBy[p.k] = i; });
  kinds.forEach((k, i) => { const a = lastBy[k]; const b = lastBy[kinds[(i + 1) % kinds.length]]; if (a != null && b != null && a !== b) links.push([a, b]); });
  let ang = 0; let hover = -1; let mouse = null; let speed = 1;
  const proj = pts.map(() => ({ x: 0, y: 0, s: 1, z: 0 }));
  const R = () => Math.min(W, H) * 0.4;
  const draw = (still) => {
    if (!cv.isConnected) return;
    if (Math.abs(cv.clientWidth - W) > 2) [W, H] = size();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    if (!still) ang += 0.004 * speed;
    const ca = Math.cos(ang); const sa = Math.sin(ang); const tilt = 0.35; const ct = Math.cos(tilt); const st = Math.sin(tilt);
    pts.forEach((p, i) => {
      const x1 = p.x * ca + p.z * sa; const z1 = -p.x * sa + p.z * ca; const y2 = p.y * ct - z1 * st; const z2 = p.y * st + z1 * ct;
      const s = 1 / (1.9 - z2 * 0.6); proj[i] = { x: W / 2 + x1 * R() * s * 1.9, y: H / 2 + y2 * R() * s * 1.9, s, z: z2 };
    });
    hover = -1;
    if (mouse) { let bd = 18 * 18; proj.forEach((q, i) => { const d = (q.x - mouse.x) ** 2 + (q.y - mouse.y) ** 2; if (d < bd) { bd = d; hover = i; } }); }
    speed = hover >= 0 ? 0.12 : 1;
    links.forEach(([a, b]) => {
      const A = proj[a]; const B = proj[b]; const lit = hover >= 0 && (a === hover || b === hover);
      ctx.strokeStyle = lit ? 'rgba(255,255,255,.85)' : `rgba(255,255,255,${0.07 + 0.1 * (A.s + B.s - 1)})`; ctx.lineWidth = lit ? 1.4 : 0.7;
      ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke();
    });
    [...proj.keys()].sort((a, b) => proj[a].z - proj[b].z).forEach((i) => {
      const q = proj[i]; const p = pts[i]; const r = (i === hover ? 6 : 2.6) * (0.55 + q.s * 0.9);
      ctx.globalAlpha = i === hover ? 1 : 0.5 + 0.5 * Math.max(0, Math.min(1, (q.s - 0.4) * 1.4)); ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, 6.283); ctx.fill();
      if (i === hover) { ctx.globalAlpha = 0.35; ctx.beginPath(); ctx.arc(q.x, q.y, r + 5, 0, 6.283); ctx.fill(); }
    });
    ctx.globalAlpha = 1;
    if (hover >= 0) { const r = cv.getBoundingClientRect(); showTip(r.left + proj[hover].x, r.top + proj[hover].y, `${esc(pts[hover].g)} · ${esc(pts[hover].t)}`); } else hideTip();
    if (!still) raf = requestAnimationFrame(() => draw(false));
  };
  const at = (e) => { const r = cv.getBoundingClientRect(); mouse = { x: e.clientX - r.left, y: e.clientY - r.top }; if (reduce()) draw(true); };
  cv.addEventListener('pointermove', at); cv.addEventListener('pointerdown', at);
  cv.addEventListener('pointerleave', () => { mouse = null; hideTip(); if (reduce()) draw(true); });
  if (!pts.length) { ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.font = '600 13px Manrope, system-ui'; ctx.textAlign = 'center'; ctx.fillText('Le nuage se remplit au fil de tes données.', W / 2, H / 2); return; }
  draw(reduce());
}

// ---------- Rail latéral (écrans larges) ----------
function rail(root) {
  const nav = root.querySelector('.tabbar'); if (!nav || nav.querySelector('.badge')) return;
  nav.querySelectorAll('a').forEach((a) => { a.title = a.querySelector('span')?.textContent || ''; });
  const b = document.createElement('div'); b.className = 'badge'; b.textContent = 'C'; b.setAttribute('aria-hidden', 'true'); nav.prepend(b);
}

export function enhance(root, { animate }) {
  hideTip(); rail(root);
  footers(root); tilt(root); tips(root); cloud(root);
  if (animate && !reduce()) enter(root);
}
export function routeChanged(route) { const c = route !== lastRoute; lastRoute = route; return c; }
