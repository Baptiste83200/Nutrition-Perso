// Voix : écoute (reconnaissance de Safari, ou enregistrement de secours) et parole (synthèse d'iOS).

const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
export const hasRecognition = !!SR;
export const hasSynthesis = typeof window !== 'undefined' && 'speechSynthesis' in window;
export const hasRecorder = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && !!(window.AudioContext || window.webkitAudioContext);

// ---------- Parole ----------
let voice = null;
function pickVoice() {
  if (!hasSynthesis) return null;
  const vs = speechSynthesis.getVoices().filter((v) => /^fr/i.test(v.lang));
  if (!vs.length) return null;
  const score = (v) => (/premium|enhanced|améliorée/i.test(v.name) ? 4 : 0) + (/fr[-_]FR/i.test(v.lang) ? 2 : 0) + (/amélie|thomas|audrey|aurélie/i.test(v.name) ? 1 : 0) + (v.localService ? 0.5 : 0);
  return vs.sort((a, b) => score(b) - score(a))[0];
}
if (hasSynthesis) { speechSynthesis.onvoiceschanged = () => { voice = pickVoice(); }; voice = pickVoice(); }

// À appeler dans un geste de l'utilisateur : iOS refuse de parler tant qu'il n'a pas été « débloqué ».
export function unlockSpeech() {
  if (!hasSynthesis) return;
  try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) { /* ignore */ }
}

// Nettoie le texte pour la lecture à voix haute.
export function speakable(t) {
  return String(t)
    .replace(/[*_#`>|]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/(\d)\s?kcal\b/gi, '$1 calories')
    .replace(/(\d)\s?kg\b/gi, '$1 kilos')
    .replace(/(\d)\s?g\b/g, '$1 grammes')
    .replace(/\s+/g, ' ').trim();
}

let speakToken = 0;
export function stopSpeaking() { speakToken++; if (hasSynthesis) try { speechSynthesis.cancel(); } catch (e) { /* ignore */ } }

// Lit le texte phrase par phrase (iOS coupe les longs textes). Résout quand c'est fini ou interrompu.
export function speak(text) {
  return new Promise((resolve) => {
    if (!hasSynthesis) { resolve(); return; }
    const clean = speakable(text);
    if (!clean) { resolve(); return; }
    const my = ++speakToken;
    try { speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    const chunks = clean.match(/[^.!?…]+[.!?…]*/g)?.map((s) => s.trim()).filter(Boolean) || [clean];
    let i = 0; let guard;
    const next = () => {
      clearTimeout(guard);
      if (my !== speakToken || i >= chunks.length) { resolve(); return; }
      const u = new SpeechSynthesisUtterance(chunks[i++]);
      u.lang = 'fr-FR'; if (voice) u.voice = voice; u.rate = 1.04; u.pitch = 1;
      u.onend = next; u.onerror = next;
      // Garde-fou : si iOS n'appelle jamais onend, on ne bloque pas la conversation.
      guard = setTimeout(next, 4000 + u.text.length * 90);
      try { speechSynthesis.speak(u); } catch (e) { next(); }
    };
    next();
  });
}

// ---------- Écoute ----------
// listen() résout { text } (peut être vide), ou rejette { code } :
// 'denied' micro refusé, 'unsupported' reconnaissance indisponible, 'aborted' arrêtée par nous.
let activeStop = null;
export function stopListening() { activeStop?.(); }

export function listenNative({ onInterim } = {}) {
  return new Promise((resolve, reject) => {
    if (!SR) { reject({ code: 'unsupported' }); return; }
    const rec = new SR();
    rec.lang = 'fr-FR'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    let finalText = ''; let interim = ''; let done = false; let heard = false;
    const finish = (fn, v) => { if (done) return; done = true; activeStop = null; fn(v); };
    activeStop = () => { try { rec.abort(); } catch (e) { /* ignore */ } finish(reject, { code: 'aborted' }); };
    rec.onresult = (ev) => {
      heard = true; interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i];
        if (r.isFinal) finalText += r[0].transcript + ' '; else interim += r[0].transcript;
      }
      onInterim?.((finalText + interim).trim());
    };
    rec.onerror = (ev) => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') finish(reject, { code: 'denied' });
      else if (ev.error === 'no-speech' || ev.error === 'aborted') finish(resolve, { text: '' });
      else finish(reject, { code: ev.error || 'error' });
    };
    rec.onend = () => finish(resolve, { text: (finalText || interim).trim(), heard });
    try { rec.start(); } catch (e) { finish(reject, { code: 'error' }); }
  });
}

// Enregistrement avec détection de silence, encodé en WAV 16 kHz (pour la transcription de secours).
export function listenRecorded({ onLevel, maxMs = 30000, waitMs = 9000 } = {}) {
  return new Promise(async (resolve, reject) => {
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch (e) { reject({ code: 'denied' }); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = new AC(); try { await ctx.resume(); } catch (e) { /* ignore */ }
    const src = ctx.createMediaStreamSource(stream);
    const proc = ctx.createScriptProcessor(4096, 1, 1);
    const chunks = []; let speech = false; let silentSince = 0; let noise = 0; let n = 0; const t0 = performance.now(); let done = false;
    const cleanup = () => {
      activeStop = null;
      try { proc.disconnect(); src.disconnect(); } catch (e) { /* ignore */ }
      stream.getTracks().forEach((t) => t.stop());
      try { ctx.close(); } catch (e) { /* ignore */ }
    };
    const finish = (aborted) => {
      if (done) return; done = true; cleanup();
      if (aborted) { reject({ code: 'aborted' }); return; }
      resolve(speech ? { wav: encodeWav(chunks, ctx.sampleRate, 16000) } : { wav: null });
    };
    activeStop = () => finish(true);
    proc.onaudioprocess = (e) => {
      if (done) return;
      const data = e.inputBuffer.getChannelData(0);
      let sum = 0; for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
      const rms = Math.sqrt(sum / data.length); onLevel?.(rms);
      const now = performance.now();
      if (n < 5) { noise = Math.max(noise, rms); n++; } // les premiers blocs servent à mesurer le bruit ambiant
      const thr = Math.max(0.02, noise * 2.8);
      if (rms > thr) { speech = true; silentSince = 0; } else if (speech && !silentSince) silentSince = now;
      if (speech) chunks.push(new Float32Array(data)); else { chunks.push(new Float32Array(data)); if (chunks.length > 6) chunks.shift(); } // petit tampon avant la parole
      if (speech && silentSince && now - silentSince > 1400) finish(false);
      else if (!speech && now - t0 > waitMs) finish(false);
      else if (now - t0 > maxMs) finish(false);
    };
    src.connect(proc); proc.connect(ctx.destination);
  });
}

function encodeWav(chunks, inRate, outRate) {
  let len = 0; chunks.forEach((c) => { len += c.length; });
  const all = new Float32Array(len); let o = 0; chunks.forEach((c) => { all.set(c, o); o += c.length; });
  const ratio = inRate / outRate; const outLen = Math.floor(all.length / ratio);
  const pcm = new Int16Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const a = Math.floor(i * ratio); const b = Math.min(all.length, Math.floor((i + 1) * ratio));
    let s = 0; for (let j = a; j < b; j++) s += all[j]; s /= Math.max(1, b - a);
    pcm[i] = Math.max(-1, Math.min(1, s)) * 0x7fff;
  }
  const buf = new ArrayBuffer(44 + pcm.length * 2); const v = new DataView(buf);
  const w = (off, str) => { for (let i = 0; i < str.length; i++) v.setUint8(off + i, str.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, outRate, true); v.setUint32(28, outRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, pcm[i], true);
  const bytes = new Uint8Array(buf); let bin = ''; const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
  return btoa(bin);
}
