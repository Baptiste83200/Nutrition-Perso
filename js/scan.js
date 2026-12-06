// Scan de code-barres (caméra) + recherche dans Open Food Facts.
import { update, getState, uid } from './store.js';
import { openSheet, closeSheet, toast, esc, $, num, IC } from './ui.js';
import { n1 } from './calc.js';

let zxingPromise = null;
function loadZXing() {
  if (window.ZXing) return Promise.resolve();
  if (!zxingPromise) {
    zxingPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'vendor/zxing.min.js'; s.onload = resolve; s.onerror = () => { zxingPromise = null; reject(new Error('zxing')); };
      document.head.appendChild(s);
    });
  }
  return zxingPromise;
}

async function fetchProduct(code) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 9000);
  try {
    const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,product_name_fr,brands,nutriments`;
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error('http');
    const data = await res.json();
    if (data.status !== 1 || !data.product) return null;
    const p = data.product; const n = p.nutriments || {};
    const kcal = n['energy-kcal_100g'] ?? (n['energy_100g'] != null ? n['energy_100g'] / 4.184 : null);
    return {
      name: [p.product_name_fr || p.product_name || '', p.brands ? `(${String(p.brands).split(',')[0]})` : ''].join(' ').trim(),
      kcal: kcal != null ? Math.round(kcal) : '', p: n.proteins_100g ?? '', g: n.carbohydrates_100g ?? '', l: n.fat_100g ?? '', f: n.fiber_100g ?? '',
    };
  } finally { clearTimeout(t); }
}

export function startScan({ onClose, onSave }) {
  document.getElementById('scan-ui')?.remove();
  const el = document.createElement('div');
  el.className = 'scan'; el.id = 'scan-ui';
  el.innerHTML = `<video playsinline muted autoplay></video>
<div class="top"><button class="ibtn" id="sc-close" aria-label="Fermer">${IC.close(20)}</button><h1>Scanner un produit</h1><span style="width:44px"></span></div>
<div class="frame" aria-hidden="true"></div>
<p class="hint" id="sc-hint">Place le code-barres dans le cadre</p>
<div class="bottom"><div style="display:flex;gap:8px"><input id="sc-code" class="input" inputmode="numeric" placeholder="Ou saisis le code à la main" aria-label="Code-barres"><button class="btn" id="sc-go" style="width:auto">Chercher</button></div></div>`;
  document.body.appendChild(el);

  let reader = null; let stopped = false; let busy = false;
  const hint = (t) => { const h = $('#sc-hint'); if (h) h.textContent = t; };
  const stop = () => {
    stopped = true;
    try { reader?.reset(); } catch (e) { /* ignore */ }
    try { el.querySelector('video')?.srcObject?.getTracks().forEach((t) => t.stop()); } catch (e) { /* ignore */ }
  };
  const close = () => { stop(); el.remove(); onClose?.(); };
  $('#sc-close').addEventListener('click', close);

  async function lookup(code) {
    if (busy) return; busy = true;
    code = String(code).replace(/\D/g, '');
    if (code.length < 6) { busy = false; toast('Code invalide'); return; }
    const known = getState().customFoods.find((f) => f.barcode === code);
    if (known) { busy = false; stop(); el.remove(); onSave?.(known); toast('Produit déjà dans tes aliments'); return; }
    hint('Recherche du produit…');
    try {
      const prod = await fetchProduct(code);
      if (prod) { productSheet({ ...prod, barcode: code }, true); }
      else { productSheet({ name: '', kcal: '', p: '', g: '', l: '', f: '', barcode: code }, false); }
    } catch (e) {
      hint('Pas de réseau : saisis les valeurs à la main.');
      productSheet({ name: '', kcal: '', p: '', g: '', l: '', f: '', barcode: code }, false, true);
    }
    busy = false;
  }
  function productSheet(prod, found, offline = false) {
    stop();
    const f = (k, l) => `<div class="field"><label for="ps-${k}">${l}</label><input id="ps-${k}" class="input" type="number" inputmode="decimal" step="any" min="0" value="${prod[k] === '' ? '' : n1(prod[k]).replace(',', '.')}"></div>`;
    const sheet = openSheet(`<div class="bb" style="font-size:12px;color:var(--acc);letter-spacing:.04em">${found ? 'PRODUIT TROUVÉ · OPEN FOOD FACTS' : offline ? 'HORS CONNEXION' : 'PRODUIT INCONNU'}</div>
<h3>${found ? 'Vérifie les valeurs' : 'Saisis les valeurs'}</h3><p class="mut">Valeurs pour 100 g. Compare avec l’emballage et corrige si besoin avant d’enregistrer.</p>
<div class="field"><label for="ps-name">Nom</label><input id="ps-name" class="input" value="${esc(prod.name)}"></div>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">${f('kcal', 'Calories (kcal)')}${f('p', 'Protéines (g)')}${f('g', 'Glucides (g)')}${f('l', 'Lipides (g)')}${f('f', 'Fibres (g)')}</div>
<button class="btn" id="ps-save">Enregistrer dans mes aliments</button><button class="btn ghost" id="ps-cancel">Annuler</button>`);
    sheet.querySelector('#ps-cancel').addEventListener('click', () => { closeSheet(); close(); });
    sheet.querySelector('#ps-save').addEventListener('click', () => {
      const name = $('#ps-name').value.trim(); const kcal = $('#ps-kcal').value;
      if (!name) { toast('Donne un nom au produit'); return; }
      if (kcal === '') { toast('Indique les calories pour 100 g'); return; }
      const food = { id: 'c-' + uid(), name, cat: 'aut', kcal: num(kcal), p: num($('#ps-p').value), g: num($('#ps-g').value), l: num($('#ps-l').value), f: num($('#ps-f').value), ratio: 0, unit: null, unitG: null, custom: true, barcode: prod.barcode };
      update((s) => { s.customFoods.unshift(food); }, { silent: true });
      closeSheet(); el.remove(); onSave?.(food); toast('Produit enregistré');
    });
  }
  $('#sc-go').addEventListener('click', () => lookup($('#sc-code').value));
  $('#sc-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') lookup(e.target.value); });

  (async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('nocam');
      await loadZXing();
      const Z = window.ZXing;
      const hints = new Map();
      hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]);
      reader = new Z.BrowserMultiFormatReader(hints, 300);
      await reader.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' } }, audio: false }, el.querySelector('video'), (result) => {
        if (result && !stopped) lookup(result.getText());
      });
    } catch (e) {
      hint('Caméra indisponible : saisis le code-barres à la main ci-dessous.');
    }
  })();
}
