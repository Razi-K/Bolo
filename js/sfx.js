// Synthesised sound effects (no files needed, works offline).
import { getState } from './store.js';

let ctx = null;
function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// Unlock audio on first touch (iOS)
const unlock = () => { ac(); window.removeEventListener('touchend', unlock); window.removeEventListener('click', unlock); };
window.addEventListener('touchend', unlock);
window.addEventListener('click', unlock);

function tone(freq, start, dur, { type = 'sine', vol = 0.18, slide = 0 } = {}) {
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + start;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

const on = () => getState()?.settings?.sfx !== false;

export const sfx = {
  tap() { if (on()) tone(520, 0, 0.06, { type: 'triangle', vol: 0.08 }); },
  correct() {
    if (!on()) return;
    tone(784, 0, 0.12, { type: 'triangle' });
    tone(1175, 0.09, 0.22, { type: 'triangle' });
  },
  wrong() {
    if (!on()) return;
    tone(220, 0, 0.18, { type: 'sawtooth', vol: 0.07, slide: 0.8 });
    tone(196, 0.12, 0.22, { type: 'sawtooth', vol: 0.06, slide: 0.8 });
  },
  complete() {
    if (!on()) return;
    [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.3, { type: 'triangle', vol: 0.15 }));
    tone(1319, 0.48, 0.5, { type: 'sine', vol: 0.12 });
  },
  chest() {
    if (!on()) return;
    [880, 1109, 1319, 1760, 2217].forEach((f, i) => tone(f, i * 0.06, 0.25, { type: 'sine', vol: 0.1 }));
  },
  pop() { if (on()) tone(660, 0, 0.08, { type: 'sine', vol: 0.1, slide: 1.5 }); },
  recStart() { if (on()) tone(880, 0, 0.08, { type: 'sine', vol: 0.08 }); },
  streak() {
    if (!on()) return;
    [392, 523, 659, 784].forEach((f, i) => tone(f, i * 0.09, 0.25, { type: 'square', vol: 0.05 }));
  },
};
