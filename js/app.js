// Boot: load progress and content, register the service worker, onboarding, routing.
import { h, $ } from './util.js';
import { loadState, getState, save } from './store.js';
import { loadContent } from './content.js';
import { checkStreak } from './game.js';
import { go, startPlacement, setOfflineProgress, requestAudioCache, refresh } from './screens.js';
import { mascot } from './mascot.js';

async function boot() {
  await loadState();
  try {
    await loadContent();
  } catch (e) {
    $('#main').replaceChildren(h('div.empty', h('p', 'Could not load lessons. Connect to the internet once to download Bolo.'), h('p.muted.small', String(e))));
    return;
  }
  checkStreak();
  registerSW();
  if (!getState().onboarded) return onboarding();
  const tab = (location.hash || '#learn').slice(1);
  go(['learn', 'practice', 'phrasebook', 'profile'].includes(tab) ? tab : 'learn');
}

function onboarding() {
  const s = getState();
  const screen = h('div.onboard');
  const step1 = () => screen.replaceChildren(
    h('div.ob-art', { html: mascot('cheer', 170) }),
    h('h1', 'Salaam! I’m Bolo.'),
    h('p', 'Let’s get you speaking Urdu for your trip: short, offline lessons built for the Tube.'),
    h('div.ob-foot', h('button.btn.primary.wide', { type: 'button', onclick: step2 }, 'Get started')));
  const step2 = () => screen.replaceChildren(
    h('div.ob-art', { html: mascot('think', 120) }),
    h('h2', 'Pick a daily goal'),
    h('div.goal-opts.vertical', [[30, 'Casual', '≈10 min'], [50, 'Regular', '≈15 min'], [100, 'Serious', '≈30 min'], [150, 'Intense', '≈45–60 min']].map(([v, l, t]) =>
      h('button.goal-opt' + (s.settings.dailyGoal === v ? '.on' : ''), {
        type: 'button',
        onclick: (e) => { s.settings.dailyGoal = v; screen.querySelectorAll('.goal-opt').forEach((x) => x.classList.remove('on')); e.currentTarget.classList.add('on'); },
      }, h('b', l), h('span', `${v} XP/day · ${t}`)))),
    h('div.ob-foot', h('button.btn.primary.wide', { type: 'button', onclick: step3 }, 'Continue')));
  const finish = (placement) => {
    s.onboarded = true;
    save(true);
    screen.remove();
    go('learn');
    if (placement) startPlacement();
  };
  const step3 = () => screen.replaceChildren(
    h('div.ob-art', { html: mascot('happy', 120) }),
    h('h2', 'Know some Urdu already?'),
    h('p', 'Take a 2-minute placement test to skip what you know, or start from the beginning.'),
    h('div.ob-foot.stack',
      h('button.btn.primary.wide', { type: 'button', onclick: () => finish(true) }, 'Take the placement test'),
      h('button.btn.secondary.wide', { type: 'button', onclick: () => finish(false) }, 'Start from scratch')));
  step1();
  document.body.append(screen);
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  if (location.hostname === 'localhost' && location.search.includes('nosw')) return;
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => {
    requestAudioCache();
  }).catch((e) => console.warn('SW registration failed', e));
  navigator.serviceWorker.addEventListener('message', (e) => {
    const d = e.data || {};
    if (d.type === 'audio-progress') setOfflineProgress({ total: d.total, cached: d.cached, done: d.done });
  });
  // When a new version takes over, reload once so the latest code runs (not mid-lesson)
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloaded && !document.body.classList.contains('in-lesson')) { reloaded = true; location.reload(); return; }
    requestAudioCache();
  });
}

window.addEventListener('hashchange', () => {
  const tab = location.hash.slice(1);
  if (['learn', 'practice', 'phrasebook', 'profile'].includes(tab) && !document.body.classList.contains('in-lesson')) go(tab);
});

// Refresh the top bar when returning to the app on a new day
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && getState() && getState().onboarded && !document.body.classList.contains('in-lesson')) {
    checkStreak();
    refresh();
  }
});

boot();
