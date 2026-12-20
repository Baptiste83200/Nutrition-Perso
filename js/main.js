// Point d'entrée : routage, événements, thème, mode hors ligne.
import { load, getState, subscribe } from './store.js';
import { render, actions, inputs, changes, setRerender } from './views.js';
import { athleteActions, athleteInputs } from './athlete.js';
import { tabbar, $ } from './ui.js';
import { enhance, routeChanged } from './fx.js';
import { initCoach } from './coach.js';

Object.assign(actions, athleteActions); Object.assign(inputs, athleteInputs);
load();
const app = document.getElementById('app');

function applyTheme() {
  const t = getState().profile.theme;
  const root = document.documentElement;
  if (['light', 'dark', 'mountain', 'dawn', 'night'].includes(t)) root.dataset.theme = t; else delete root.dataset.theme;
  const bg = getComputedStyle(root).getPropertyValue('--bg').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg || '#E9EFE0');
}

function paint({ keepScroll }) {
  const parts = (location.hash.slice(1) || 'home').split('/');
  const r = render(parts);
  if (r.redirect) { location.replace(r.redirect); return; }
  const y = keepScroll ? window.scrollY : 0;
  app.innerHTML = r.html + (r.tab ? tabbar(r.tab) : '');
  window.scrollTo(0, y);
  document.title = 'Coach';
  r.after?.();
  try { enhance(app, { animate: routeChanged(location.hash) }); } catch (e) { console.warn('fx', e); }
}
const rerender = () => { applyTheme(); paint({ keepScroll: true }); };
setRerender(rerender);
subscribe(rerender);
window.addEventListener('hashchange', () => { document.getElementById('sheet-overlay')?.remove(); applyTheme(); paint({ keepScroll: false }); });

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-act]');
  if (t && actions[t.dataset.act]) { actions[t.dataset.act](t, e); }
});
document.addEventListener('input', (e) => {
  const t = e.target.closest('[data-input]');
  if (t && inputs[t.dataset.input]) inputs[t.dataset.input](t, e);
});
document.addEventListener('change', (e) => {
  const t = e.target.closest('[data-change]');
  if (t && changes[t.dataset.change]) changes[t.dataset.change](t, e);
});
window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

applyTheme();
paint({ keepScroll: false });
initCoach();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  // Quand une nouvelle version prend la main, on recharge une fois pour l'afficher tout de suite.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {}));
}
