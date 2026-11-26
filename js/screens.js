// Main screens: Learn path, Practice, Phrasebook, Profile, Guidebook; session flow.
import { h, $, icon, rich, download, dayKey } from './util.js';
import { course, unitById, lessonById, dialogueById, item, lessonItems } from './content.js';
import { getState, save, exportState, importState, resetState } from './store.js';
import { runSession, speakerBtn } from './lesson.js';
import { buildLesson, buildPractice, buildCheckpoint, buildPlacement, buildDialogue, practiceCounts } from './session.js';
import { awardSession, openChest, todayXP, goal, buyFreeze, FREEZE_COST, weekXP, addGems } from './game.js';
import { grade, seen } from './srs.js';
import { mascot } from './mascot.js';
import { modal, toast, celebrate, confetti } from './ui.js';
import { sfx } from './sfx.js';
import { searchKey } from './answer.js';
import { exportFlags, exportReviewSheet } from './flags.js';
import { playItem, hasAudio } from './audio.js';

let currentTab = 'learn';
const main = () => $('#main');

// ---------- Progress helpers ----------
const S = () => getState();
function nodeComplete(u, n) {
  const s = S();
  if (n.type === 'lesson') return (s.lessons[n.id]?.level || 0) >= 2;
  if (n.type === 'chest') return !!s.chests[n.id];
  if (n.type === 'dialogue') return !!s.dialogues[n.id]?.done;
  if (n.type === 'checkpoint') return !!s.units[u.id]?.checkpoint;
  return false;
}
export function unitUnlocked(u) {
  const i = course.units.indexOf(u);
  return i === 0 || !!S().units[course.units[i - 1].id]?.checkpoint;
}
function currentNode() {
  for (const u of course.units) {
    if (!unitUnlocked(u)) return null;
    for (const n of u.nodes) if (!nodeComplete(u, n)) return { u, n };
  }
  return null;
}
function nodeUnlocked(u, n) {
  if (!unitUnlocked(u)) return false;
  for (const m of u.nodes) {
    if (m === n) return true;
    if (!nodeComplete(u, m)) return false;
  }
  return false;
}

function completeUnit(u, seedSrs) {
  const s = S();
  for (const l of u.lessons) {
    s.lessons[l.id] = { level: Math.max(2, s.lessons[l.id]?.level || 0), completedAt: Date.now() };
    if (seedSrs) for (const it of l.items) if (!seen(it.id)) grade(it.id, 4);
  }
  for (const d of u.dialogues || []) s.dialogues[d.id] = { done: true };
  s.units[u.id] = { ...(s.units[u.id] || {}), checkpoint: true };
  save();
}

// ---------- Shell ----------
export function renderTopBar() {
  const s = S();
  const pct = Math.min(1, todayXP() / goal());
  const C = 2 * Math.PI * 14;
  const bar = $('#topbar');
  bar.replaceChildren(
    h('div.tb-course', h('span.flag-pk', { html: '<svg viewBox="0 0 30 20" width="30" height="20"><rect width="30" height="20" rx="3" fill="#01411C"/><rect width="7.5" height="20" rx="0" fill="#fff"/><circle cx="19" cy="10" r="5.4" fill="#fff"/><circle cx="20.6" cy="8.9" r="4.6" fill="#01411C"/><path d="M23.2 5.6l.5 1.6 1.6-.1-1.3 1 .6 1.5-1.4-.9-1.3 1 .4-1.6-1.3-.9 1.6-.1z" fill="#fff"/></svg>' })),
    h('button.tb-stat.streak' + (s.streak.lastDay === dayKey() ? '.lit' : ''), { type: 'button', onclick: () => showStreakInfo() }, icon('flame'), h('span', String(s.streak.count))),
    h('button.tb-stat.gems', { type: 'button', onclick: () => go('profile') }, icon('gem'), h('span', String(s.gems))),
    h('button.tb-goal', { type: 'button', 'aria-label': 'Daily goal', onclick: () => toast(`Today: ${todayXP()} / ${goal()} XP`) ,
      html: `<svg viewBox="0 0 36 36" width="34" height="34"><circle cx="18" cy="18" r="14" fill="none" stroke="#E3E6EA" stroke-width="5"/><circle cx="18" cy="18" r="14" fill="none" stroke="${pct >= 1 ? '#F5A524' : '#0FA3A3'}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct)}" transform="rotate(-90 18 18)"/><text x="18" y="22" text-anchor="middle" font-size="10" font-weight="800" fill="#2F3437">${pct >= 1 ? '✓' : Math.round(pct * 100) + '%'}</text></svg>` }),
  );
}

function showStreakInfo() {
  const s = S();
  modal(h('div.center', h('div.big-flame', icon('flame')), h('h3', `${s.streak.count} day streak`),
    h('p', s.streak.lastDay === dayKey() ? 'You have practised today. Shabash!' : 'Complete a lesson today to keep your streak.'),
    h('p.muted', `Longest: ${s.streak.longest} days · Streak freezes: ${s.streak.freezes}/2`)));
}

export function renderNav() {
  const tabs = [
    ['learn', 'home', 'Learn'], ['practice', 'dumbbell', 'Practice'], ['phrasebook', 'book', 'Phrases'], ['profile', 'user', 'Profile'],
  ];
  $('#nav').replaceChildren(...tabs.map(([id, ic, label]) =>
    h('button.nav-btn' + (currentTab === id ? '.active' : ''), { type: 'button', onclick: () => go(id), 'aria-label': label }, icon(ic), h('span', label))));
}

export function go(tab) {
  currentTab = tab;
  if (location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab);
  renderTopBar();
  renderNav();
  const m = main();
  m.replaceChildren();
  m.scrollTop = 0;
  try {
    ({ learn: renderLearn, practice: renderPractice, phrasebook: renderPhrasebook, profile: renderProfile }[tab] || renderLearn)(m);
  } catch (e) {
    console.error(e);
    m.append(h('div.empty', h('p', 'Something went wrong showing this screen.'), h('p.muted.small', String(e && e.message || e))));
  }
}
export const refresh = () => go(currentTab);

// ---------- Learn (path) ----------
const OFFSETS = [0, 52, 78, 52, 0, -52, -78, -52];

function renderLearn(m) {
  const cur = currentNode();
  if (!isStandalone() && !S().dismissedInstall) {
    m.append(h('div.install-hint',
      h('div', h('b', 'Install Bolo: '), 'tap ', h('b', 'Share'), ' then ', h('b', 'Add to Home Screen'), ' to use it offline on the Tube.'),
      h('button.icon-btn', { type: 'button', onclick: (e) => { S().dismissedInstall = true; save(); e.currentTarget.parentElement.remove(); } }, icon('close'))));
  }
  const dl = h('div#offline-status');
  m.append(dl);
  updateOfflineStatus();

  for (const u of course.units) {
    const unlocked = unitUnlocked(u);
    const header = h('div.unit-head', { style: { background: unlocked ? u.color : '#A7AEB6' } },
      h('div.unit-text', h('div.unit-n', `Unit ${u.n}`), h('div.unit-title', u.title)),
      h('button.guide-btn', { type: 'button', 'aria-label': 'Guidebook', onclick: () => openGuidebook(u) }, icon('book')));
    const path = h('div.path');
    let k = 0;
    u.nodes.forEach((n, i) => {
      const done = nodeComplete(u, n);
      const open = nodeUnlocked(u, n);
      const isCur = cur && cur.n === n;
      const off = OFFSETS[k++ % OFFSETS.length];
      const lvl = n.type === 'lesson' ? S().lessons[n.id]?.level || 0 : 0;
      const ic = n.type === 'chest' ? 'chest' : n.type === 'dialogue' ? 'chat' : n.type === 'checkpoint' ? 'trophy' : done ? 'check' : 'star';
      const cls = ['node', 'n-' + n.type, done ? 'done' : '', open ? 'open' : 'locked', isCur ? 'current' : '', lvl >= 3 ? 'legend' : ''].filter(Boolean).join('.');
      const btn = h('button.' + cls, {
        type: 'button',
        style: { '--c': u.color, transform: `translateX(${off}px)` },
        'aria-label': nodeTitle(n),
        onclick: (e) => onNodeTap(u, n, e.currentTarget),
      }, isCur ? h('div.start-bubble', n.type === 'chest' ? 'OPEN' : lvl ? 'CONTINUE' : 'START') : null,
        h('div.node-face', icon(open || done ? ic : (n.type === 'chest' ? 'chest' : 'lock'))),
        n.type === 'lesson' ? h('div.stars', [1, 2, 3].map((s) => h('i' + (lvl >= s ? '.on' : ''), icon('star')))) : null);
      const row = h('div.node-row', btn);
      if (i === 2 || i === 6) row.append(h('div.path-mascot', { style: off >= 0 ? { left: '8%' } : { right: '8%' }, html: i === 2 ? mascot(isCur ? 'happy' : 'idle', 96) : mascot('think', 84) }));
      path.append(row);
    });
    const section = h('section.unit', header, path);
    if (!unlocked) {
      section.append(h('div.jump', h('button.btn.secondary', { type: 'button', onclick: () => startTestOut(u) }, `Jump to Unit ${u.n}?`)));
    }
    m.append(section);
  }
  // Phase 2 preview
  m.append(h('section.unit.upcoming',
    h('div.unit-head', { style: { background: '#A7AEB6' } }, h('div.unit-text', h('div.unit-n', 'After your trip'), h('div.unit-title', 'Phase 2: towards A2–B1'))),
    h('div.upcoming-list', course.upcoming.map((x) => h('div.upcoming-item', h('b', `Unit ${x.n}: ${x.title}`), h('div.muted', x.goal))))));
  // scroll current node into view
  setTimeout(() => { const c = $('.node.current'); if (c) c.scrollIntoView({ block: 'center' }); }, 30);
}

function nodeTitle(n) {
  if (n.type === 'lesson') return n.lesson.title;
  if (n.type === 'dialogue') return 'Dialogue: ' + n.dialogue.title;
  if (n.type === 'chest') return 'Treasure chest';
  return 'Unit review';
}

function onNodeTap(u, n, el) {
  document.querySelectorAll('.node-pop').forEach((p) => p.remove());
  const open = nodeUnlocked(u, n);
  const row = el.parentElement;
  let pop;
  if (!open) {
    pop = h('div.node-pop.locked-pop', h('div.pop-title', nodeTitle(n)), h('div.pop-sub', 'Complete the levels above to unlock this.'));
  } else if (n.type === 'chest') {
    if (S().chests[n.id]) { pop = h('div.node-pop', { style: { '--c': u.color } }, h('div.pop-title', 'Already opened')); }
    else return doOpenChest(n.id);
  } else if (n.type === 'lesson') {
    const lvl = S().lessons[n.id]?.level || 0;
    const nextLvl = Math.min(3, lvl + 1);
    const sub = lvl >= 3 ? 'All stars earned. Practise again any time.' : lvl === 2 ? 'Level 3: hard mode, no hints' : `Level ${nextLvl} of 3`;
    pop = h('div.node-pop', { style: { '--c': u.color } },
      h('div.pop-title', n.lesson.title), h('div.pop-sub', sub),
      h('button.btn.white.wide', { type: 'button', onclick: () => startLesson(n.lesson, lvl >= 3 ? 3 : nextLvl) }, lvl >= 3 ? 'Practise +10 XP' : `Start +10 XP`));
  } else if (n.type === 'dialogue') {
    pop = h('div.node-pop', { style: { '--c': u.color } },
      h('div.pop-title', n.dialogue.title), h('div.pop-sub', 'Listen, answer questions, then role-play'),
      h('button.btn.white.wide', { type: 'button', onclick: () => startDialogue(n.dialogue) }, 'Start +15 XP'));
  } else {
    pop = h('div.node-pop', { style: { '--c': u.color } },
      h('div.pop-title', `Unit ${u.n} review`), h('div.pop-sub', 'Mixed practice of the whole unit'),
      h('button.btn.white.wide', { type: 'button', onclick: () => startCheckpoint(u) }, 'Start +25 XP'));
  }
  row.append(pop);
  sfx.tap();
  const close = (e) => { if (!pop.contains(e.target) && e.target !== el && !el.contains(e.target)) { pop.remove(); document.removeEventListener('click', close, true); } };
  setTimeout(() => document.addEventListener('click', close, true), 0);
}

async function doOpenChest(id) {
  const gems = openChest(id);
  sfx.chest();
  await celebrate({ art: chestArt(), title: `+${gems} gems!`, text: 'Spend gems on streak freezes in your Profile.', confettiOn: true });
  refresh();
}
function chestArt() {
  return `<svg width="150" height="130" viewBox="0 0 150 130" class="chest-open"><ellipse cx="75" cy="122" rx="50" ry="6" fill="#000" opacity=".1"/>
  <g class="lid"><path d="M25 50a20 20 0 0 1 20-20h60a20 20 0 0 1 20 20v8H25z" fill="#E8890C"/><rect x="25" y="52" width="100" height="8" fill="#B86A05"/></g>
  <rect x="25" y="60" width="100" height="58" rx="8" fill="#F5A524"/><rect x="25" y="60" width="100" height="10" fill="#E8890C"/>
  <rect x="66" y="64" width="18" height="22" rx="4" fill="#fff"/><g class="gems-burst"><path d="M60 40l8-12h14l8 12-15 18z" fill="#1690D8"/><path d="M38 30l5-7h8l5 7-9 10z" fill="#C2409A"/><path d="M96 26l5-7h8l5 7-9 10z" fill="#2BB673"/></g></svg>`;
}

// ---------- Session flows ----------
function startLesson(lesson, level) {
  document.querySelectorAll('.node-pop').forEach((p) => p.remove());
  const session = buildLesson(lesson, level);
  runSession(session, {
    onQuit: refresh,
    onDone: async (r) => {
      const s = S();
      const prev = s.lessons[lesson.id]?.level || 0;
      let gems = 0;
      if (level > prev) { s.lessons[lesson.id] = { level, completedAt: Date.now() }; gems = 5; addGems(gems); }
      save();
      await afterSession(r, { title: level === 3 ? 'Level 3 complete!' : 'Lesson complete!', gems });
    },
  });
}

function startDialogue(dlg) {
  document.querySelectorAll('.node-pop').forEach((p) => p.remove());
  runSession(buildDialogue(dlg), {
    onQuit: refresh,
    onDone: async (r) => {
      const first = !S().dialogues[dlg.id]?.done;
      S().dialogues[dlg.id] = { done: true };
      if (first) addGems(10);
      save();
      await afterSession(r, { title: 'Conversation complete!', gems: first ? 10 : 0 });
    },
  });
}

function startCheckpoint(u) {
  document.querySelectorAll('.node-pop').forEach((p) => p.remove());
  runSession(buildCheckpoint(u), {
    onQuit: refresh,
    onDone: async (r) => {
      const first = !S().units[u.id]?.checkpoint;
      S().units[u.id] = { ...(S().units[u.id] || {}), checkpoint: true };
      if (first) addGems(30);
      save();
      await afterSession(r, { title: `Unit ${u.n} complete!`, gems: first ? 30 : 0, big: true });
    },
  });
}

function startTestOut(u) {
  const m = modal(h('div.center', h('div', { html: mascot('think', 96) }), h('h3', `Jump to Unit ${u.n}?`),
    h('p', 'Get at least 80% right in a short test to skip ahead. No penalties if you don’t.'),
    h('button.btn.primary.wide', {
      type: 'button',
      onclick: () => {
        m.close();
        runSession(buildCheckpoint(u, true), {
          onQuit: refresh,
          onDone: async (r) => {
            const pass = r.accuracy >= 80;
            if (pass) { for (const prev of course.units) { if (prev === u) break; completeUnit(prev, true); } }
            await afterSession(r, { title: pass ? `Welcome to Unit ${u.n}!` : 'Good try!', text: pass ? 'Earlier units are marked complete; their phrases will appear in reviews.' : `You scored ${r.accuracy}%. Keep going through the path; you'll get there fast.` });
          },
        });
      },
    }, 'Start test')));
}

export function startPlacement(onFinish) {
  runSession(buildPlacement(), {
    onQuit: () => { onFinish && onFinish(); refresh(); },
    onDone: async (r) => {
      S().placementDone = true;
      let passed = 0;
      for (const u of course.units.slice(0, 3)) {
        const p = r.placement[u.id];
        if (p && p.ok >= 4) { completeUnit(u, true); passed++; } else break;
      }
      save();
      await afterSession(r, {
        title: 'Placement complete',
        text: passed ? `You've skipped ${passed} unit${passed > 1 ? 's' : ''}. Those phrases will still come up in reviews.` : "Let's start from Unit 1. It will move quickly for you.",
      });
      onFinish && onFinish();
    },
  });
}

async function afterSession(r, { title, text, gems = 0, big = false }) {
  const ev = awardSession(r.xp);
  sfx.complete();
  const mins = Math.floor(r.seconds / 60), secs = r.seconds % 60;
  await celebrate({
    art: mascot('cheer', 150),
    title,
    text: text || (r.perfect ? 'Perfect, no mistakes!' : null),
    confettiOn: true,
    stats: [
      { label: 'Total XP', value: r.xp, cls: 'gold', prefix: '' },
      { label: r.perfect ? 'Perfect' : 'Accuracy', value: r.accuracy, suffix: '%', cls: 'green' },
      { label: 'Time', value: mins, suffix: `:${String(secs).padStart(2, '0')}`, cls: 'blue' },
    ].concat(gems ? [{ label: 'Gems', value: gems, cls: 'purple' }] : []),
  });
  if (ev.streakExtended) {
    sfx.streak();
    await celebrate({
      art: `<div class="streak-art">${'<svg viewBox="0 0 24 24" width="120" height="120"><path fill="#F5A524" d="M12 2c1 4 5 5.5 5 11a5 5 0 0 1-10 0c0-2.5 1.2-4 2.5-5 .2 1.8 1 3 2.2 3.3C11 8.5 11 5 12 2z"/></svg>'}<div class="streak-num">${S().streak.count}</div></div>`,
      title: `${S().streak.count} day streak!`,
      text: ev.milestone ? `Milestone reached: +50 gems!` : 'Practise every day to keep it growing.',
    });
  }
  if (ev.goalMet) {
    await celebrate({ art: mascot('happy', 140), title: 'Daily goal reached!', text: `${goal()} XP today. +10 gems.`, confettiOn: true });
  }
  go(currentTab === 'practice' ? 'practice' : 'learn');
}

// ---------- Guidebook ----------
export function openGuidebook(u) {
  const screen = h('div.sheet.guidebook',
    h('div.sheet-head', h('button.icon-btn', { type: 'button', onclick: () => screen.remove() }, icon('close')), h('div.sheet-title', `Unit ${u.n} Guidebook`)),
    h('div.sheet-body',
      h('div.guide-intro', h('div', { html: mascot('happy', 80) }), h('div', h('h2', u.title), h('p.muted', u.goal))),
      u.guidebook.map((tip) => h('div.tip',
        h('div.tip-tag', 'TIP'),
        h('h3', tip.h),
        h('p', { html: rich(tip.t) }),
        (tip.ex || []).length ? h('div.tip-ex', tip.ex.map((id) => { const it = typeof id === 'string' ? item(id) : id; return it ? h('div.ex-row', speakerBtn(it.id), h('div', h('div.roman', it.r), h('div.muted', it.e))) : null; })) : null)),
      h('h3.key-head', 'Key phrases'),
      h('div.key-list', u.lessons.map((l) => h('div.key-lesson', h('div.key-title', l.title), l.items.map((it) => h('div.ex-row', speakerBtn(it.id), h('div', h('div.roman', it.r), h('div.muted', it.e)))))))));
  document.body.append(screen);
}

// ---------- Practice ----------
function renderPractice(m) {
  const c = practiceCounts();
  m.append(h('div.page-head', h('h1', 'Practice'), h('p.muted', 'Short sessions from what you have learned, weighted towards your weak spots.')));
  if (c.learned < 4) {
    m.append(h('div.empty', h('div', { html: mascot('think', 110) }), h('p', 'Finish your first lesson to unlock practice.')));
    return;
  }
  const card = (title, sub, ic, color, mode, disabled) => h('button.practice-card', {
    type: 'button', disabled, style: { '--c': color },
    onclick: () => runSession(buildPractice(mode), { onQuit: refresh, onDone: (r) => afterSession(r, { title: 'Practice complete!' }) }),
  }, h('div.pc-icon', icon(ic)), h('div.pc-text', h('div.pc-title', title), h('div.pc-sub', sub)));
  m.append(
    card('Smart review', c.due ? `${c.due} phrases due now` : 'Keep phrases fresh', 'lightning', '#0FA3A3', 'review'),
    card('Speaking drill', 'Say phrases aloud and compare with native audio', 'mic', '#F2555A', 'speaking'),
    card('Listening drill', 'Type and tap what you hear', 'ear', '#5B5FE0', 'listening'),
    card('Fix mistakes', c.mistakes ? `${c.mistakes} phrases you found tricky` : 'No mistakes yet', 'check', '#E8890C', 'mistakes', !c.mistakes),
  );
  const dlgs = course.units.flatMap((u) => u.dialogues).filter((d) => S().dialogues[d.id]?.done);
  if (dlgs.length) {
    m.append(h('h3.sec-head', 'Replay conversations'), h('div.dlg-list', dlgs.map((d) => h('button.dlg-pill', {
      type: 'button', onclick: () => runSession(buildDialogue(d), { onQuit: refresh, onDone: (r) => afterSession(r, { title: 'Conversation complete!' }) }),
    }, icon('chat'), d.title))));
  }
  m.append(h('h3.sec-head', 'Guidebooks'), h('div.dlg-list', course.units.filter(unitUnlocked).map((u) => h('button.dlg-pill', { type: 'button', onclick: () => openGuidebook(u) }, icon('book'), `Unit ${u.n}: ${u.title}`))));
  m.append(h('p.muted.small.center', `${c.learned} phrases learned`));
}

// ---------- Phrasebook ----------
function renderPhrasebook(m) {
  let cat = 'All', q = '';
  const list = h('div.pb-list');
  const search = h('input.search', { type: 'search', placeholder: 'Search English or Roman Urdu', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', oninput: () => { q = search.value; draw(); } });
  const chips = h('div.chips');
  const cats = ['All', '★ Saved', ...course.phrasebook.map((c) => c.name)];
  const drawChips = () => chips.replaceChildren(...cats.map((c) => h('button.chip' + (c === cat ? '.on' : ''), { type: 'button', onclick: () => { cat = c; drawChips(); draw(); } }, c)));
  const draw = () => {
    const favs = new Set(S().favourites);
    let entries = [];
    const seenIds = new Set();
    for (const c of course.phrasebook) for (const it of c.items) {
      if (seenIds.has(it.id) && cat === 'All') continue;
      if (cat === '★ Saved' ? favs.has(it.id) : cat === 'All' || cat === c.name) { entries.push(it); seenIds.add(it.id); }
    }
    if (q.trim()) {
      // Search everything (phrasebook + all lesson items)
      const key = searchKey(q), ql = q.toLowerCase().trim();
      const pool = [...new Map([...course.phrasebook.flatMap((c) => c.items), ...lessonItems()].map((x) => [x.id, x])).values()];
      entries = pool.filter((it) => searchKey(it.r).includes(key) || it.e.toLowerCase().includes(ql));
    }
    list.replaceChildren(...entries.slice(0, 150).map((it) => h('div.pb-row', { onclick: () => playItem(it.id) },
      h('div.pb-text', h('div.roman', it.r), h('div.muted', it.e)),
      speakerBtn(it.id, { slow: true }),
      h('button.star-btn' + (favs.has(it.id) ? '.on' : ''), {
        type: 'button', 'aria-label': 'Save',
        onclick: (e) => {
          e.stopPropagation();
          const f = S().favourites; const i = f.indexOf(it.id);
          if (i >= 0) f.splice(i, 1); else f.push(it.id);
          save(); e.currentTarget.classList.toggle('on');
        },
      }, icon('star')))));
    if (!entries.length) list.append(h('p.muted.center', cat === '★ Saved' ? 'Tap the star on any phrase to save it here.' : 'No matches.'));
  };
  m.append(h('div.page-head', h('h1', 'Trip Phrasebook'), h('p.muted', 'Tap a phrase to hear it. Works offline.')), h('div.search-wrap', icon('search'), search), chips, list);
  drawChips();
  draw();
}

// ---------- Profile ----------
function renderProfile(m) {
  const s = S();
  const learned = lessonItems().filter((x) => seen(x.id)).length;
  const wk = weekXP();
  const maxXP = Math.max(goal(), ...wk.map((d) => d.xp));
  const stat = (ic, val, label, cls) => h('div.pstat.' + cls, icon(ic), h('div', h('div.pstat-val', String(val)), h('div.muted', label)));
  const toggle = (label, key) => h('label.setting-row', h('span', label), h('input', {
    type: 'checkbox', checked: s.settings[key] ? true : null,
    onchange: (e) => { s.settings[key] = e.target.checked; save(); },
  }));

  m.append(
    h('div.profile-head', h('div', { html: mascot('happy', 90) }), h('div', h('h1', 'Your progress'), h('p.muted', `Learning since ${new Date(s.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`))),
    h('div.pstats',
      stat('flame', s.streak.count, 'Day streak', 'orange'),
      stat('lightning', s.xp.total, 'Total XP', 'gold'),
      stat('book', learned, 'Phrases learned', 'teal'),
      stat('gem', s.gems, 'Gems', 'blue')),
    h('h3.sec-head', 'This week'),
    h('div.week', wk.map((d) => h('div.week-col', h('div.week-bar-wrap', h('div.week-bar', { style: { height: Math.round((d.xp / maxXP) * 100) + '%' } })), h('div.week-xp', d.xp ? String(d.xp) : ''), h('div.week-day', d.day)))),
    h('h3.sec-head', 'Daily goal'),
    h('div.goal-opts', [[30, 'Casual'], [50, 'Regular'], [100, 'Serious'], [150, 'Intense']].map(([v, l]) => h('button.goal-opt' + (s.settings.dailyGoal === v ? '.on' : ''), {
      type: 'button', onclick: () => { s.settings.dailyGoal = v; save(); refresh(); },
    }, h('b', l), h('span', `${v} XP`)))),
    h('h3.sec-head', 'Shop'),
    h('div.shop-row', h('div.shop-icon', icon('flame')), h('div.shop-text', h('b', 'Streak freeze'), h('div.muted', `Keeps your streak if you miss a day. Equipped: ${s.streak.freezes}/2`)),
      h('button.btn.secondary.small', { type: 'button', disabled: s.streak.freezes >= 2 || s.gems < FREEZE_COST ? true : null, onclick: () => { if (buyFreeze()) { sfx.chest(); toast('Streak freeze equipped'); refresh(); } } }, icon('gem'), String(FREEZE_COST))),
    h('h3.sec-head', 'Settings'),
    h('div.settings',
      toggle('Sound effects', 'sfx'),
      toggle('Auto-play audio', 'autoplay'),
      toggle('Show Roman hints when speaking', 'romanHints'),
      h('label.setting-row', h('span', 'Slow audio speed'), h('select', {
        onchange: (e) => { s.settings.slowRate = parseFloat(e.target.value); save(); },
      }, [0.6, 0.7, 0.8].map((v) => h('option', { value: v, selected: s.settings.slowRate === v ? true : null }, `${v}×`)))),
      s.noSpeakUntil > Date.now() ? h('button.setting-row.link-row', { type: 'button', onclick: () => { s.noSpeakUntil = 0; save(); refresh(); } }, h('span', 'Speaking exercises paused'), h('b', 'Resume')) : null),
    h('h3.sec-head', 'Offline'),
    h('div.settings', h('div.setting-row', h('span', 'Offline status'), h('span#offline-detail.muted', 'Checking…')),
      h('button.setting-row.link-row', { type: 'button', onclick: () => { requestAudioCache(true); toast('Downloading audio…'); } }, h('span', 'Re-download audio'), icon('down'))),
    h('h3.sec-head', 'Backup'),
    h('div.btn-row',
      h('button.btn.secondary', { type: 'button', onclick: () => download(`bolo-backup-${dayKey()}.json`, exportState()) }, 'Export progress'),
      h('label.btn.secondary', 'Import progress', h('input', {
        type: 'file', accept: '.json,application/json', hidden: true,
        onchange: async (e) => {
          const f = e.target.files[0]; if (!f) return;
          try { await importState(await f.text()); toast('Progress restored'); refresh(); } catch (err) { alert(err.message); }
        },
      }))),
    h('h3.sec-head', 'Native-speaker review'),
    h('p.muted.small', 'Every phrase is marked for native review. Flag anything that sounds off with the flag icon after an answer, then export the list or the full review sheet for a colleague.'),
    h('div.flag-list', s.flags.length ? s.flags.slice(-20).reverse().map((f) => h('div.flag-row', h('div', h('div.roman', f.r), h('div.muted.small', `${f.reason}${f.note ? ' · ' + f.note : ''}`)))) : h('p.muted.small', 'No flagged items yet.')),
    h('div.btn-row',
      h('button.btn.secondary', { type: 'button', disabled: !s.flags.length ? true : null, onclick: exportFlags }, `Export flags (${s.flags.length})`),
      h('button.btn.secondary', { type: 'button', onclick: exportReviewSheet }, 'Full review sheet')),
    s.flags.length ? h('button.link', { type: 'button', onclick: () => { if (confirm('Clear all flagged items?')) { s.flags = []; save(); refresh(); } } }, 'Clear flags') : null,
    h('h3.sec-head', 'More'),
    h('div.btn-row',
      h('button.btn.secondary', { type: 'button', onclick: () => startPlacement() }, 'Retake placement test'),
      h('button.btn.danger-outline', {
        type: 'button',
        onclick: async () => { if (confirm('Reset ALL progress? Export a backup first if unsure.') && confirm('Are you sure? This cannot be undone.')) { await resetState(); location.reload(); } },
      }, 'Reset progress')),
    h('p.muted.small.center', 'Bolo · Phase 1 · Original content for personal study'),
  );
  updateOfflineStatus();
}

// ---------- Offline / service worker ----------
export function isStandalone() {
  return window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}

let offline = { total: 0, cached: 0, done: false, active: false };
export function setOfflineProgress(p) {
  offline = { ...offline, ...p };
  updateOfflineStatus();
}
function updateOfflineStatus() {
  const pill = $('#offline-status');
  const detail = $('#offline-detail');
  const text = !('serviceWorker' in navigator)
    ? 'Offline mode not supported in this browser'
    : offline.done
      ? `Ready offline · ${offline.cached} audio clips saved`
      : offline.total
        ? `Saving audio for offline: ${Math.round((offline.cached / offline.total) * 100)}%`
        : 'Preparing offline mode…';
  if (detail) detail.textContent = text;
  if (pill) {
    if (offline.done || !offline.total) pill.replaceChildren();
    else pill.replaceChildren(h('div.offline-pill', h('div.offline-bar', { style: { width: Math.round((offline.cached / offline.total) * 100) + '%' } }), h('span', text)));
  }
}
export function requestAudioCache(force = false) {
  if (navigator.serviceWorker && navigator.serviceWorker.controller) {
    navigator.serviceWorker.controller.postMessage({ type: 'cache-audio', force });
  }
}
