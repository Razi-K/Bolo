// Generic UI helpers: modal, toast, confetti, count-up.
import { h } from './util.js';

export function modal(...children) {
  const card = h('div.modal-card', ...children);
  const wrap = h('div.modal', { onclick: (e) => { if (e.target === wrap) close(); } }, card);
  const close = () => { wrap.classList.add('closing'); setTimeout(() => wrap.remove(), 180); };
  document.body.append(wrap);
  return { el: card, close };
}

export function toast(text) {
  const t = h('div.toast', text);
  document.body.append(t);
  setTimeout(() => t.classList.add('show'), 10);
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 2600);
}

export function confetti(n = 70) {
  const colours = ['#0FA3A3', '#F5A524', '#F2555A', '#5B5FE0', '#2BB673', '#C2409A'];
  const layer = h('div.confetti');
  for (let i = 0; i < n; i++) {
    const p = h('i');
    p.style.left = Math.random() * 100 + '%';
    p.style.background = colours[i % colours.length];
    p.style.animationDelay = Math.random() * 0.6 + 's';
    p.style.animationDuration = 1.8 + Math.random() * 1.4 + 's';
    p.style.setProperty('--x', (Math.random() * 200 - 100) + 'px');
    p.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg');
    layer.append(p);
  }
  document.body.append(layer);
  setTimeout(() => layer.remove(), 3800);
}

export function countUp(el, to, ms = 900) {
  const start = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - start) / ms);
    el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Full-screen celebration card that resolves when the user taps continue
export function celebrate({ art, title, text, stats = [], button = 'Continue', confettiOn = false }) {
  return new Promise((resolve) => {
    const statEls = stats.map((s) => {
      const v = h('div.stat-val', s.prefix || '', h('span', '0'), s.suffix || '');
      setTimeout(() => countUp(v.querySelector('span'), s.value), 300);
      return h(`div.stat.${s.cls || ''}`, h('div.stat-label', s.label), v);
    });
    const screen = h('div.celebrate',
      h('div.celebrate-art', { html: art }),
      h('h1', title),
      text ? h('p', text) : null,
      stats.length ? h('div.stats', statEls) : null,
      h('div.celebrate-foot', h('button.btn.primary.wide', {
        type: 'button',
        onclick: () => { screen.classList.add('closing'); setTimeout(() => { screen.remove(); resolve(); }, 200); },
      }, button)));
    document.body.append(screen);
    if (confettiOn) confetti();
  });
}
