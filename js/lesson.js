// Lesson runner and all exercise renderers.
import { h, $, icon, shuffle, pick, sleep, rich } from './util.js';
import { playItem, playUrl, stopAudio, hasAudio, canRecord, startRecording, stopRecording, releaseMic, ensureMic } from './audio.js';
import { checkRoman, checkEnglish, cleanEnglish, tokens } from './answer.js';
import { grade } from './srs.js';
import { sfx } from './sfx.js';
import { getState, save } from './store.js';
import { mascot, avatar } from './mascot.js';
import { makeExercise, canSpeak } from './session.js';
import { openFlagDialog } from './flags.js';

const PRAISE = ['Shabash!', 'Bohat khoob!', 'Zabardast!', 'Kya baat hai!', 'Great!', 'Nicely done!', 'Wah!'];

// ---------- Shared components ----------
export function speakerBtn(id, { big = false, slow = false, label = '' } = {}) {
  const ok = hasAudio(id);
  const b = h(`button.speaker${big ? '.big' : ''}${slow ? '.slow' : ''}`, {
    type: 'button',
    'aria-label': slow ? 'Play slowly' : 'Play audio',
    disabled: !ok,
    title: ok ? '' : 'Audio not generated yet',
    onclick: async (e) => {
      e.stopPropagation();
      b.classList.add('playing');
      await playItem(id, { slow });
      b.classList.remove('playing');
    },
  }, icon(slow ? 'turtle' : 'speaker'), label ? h('span', label) : null);
  return b;
}

function autoplay(id, delay = 0) {
  if (getState().settings.autoplay && hasAudio(id)) {
    if (delay) setTimeout(() => playItem(id), delay);
    else playItem(id);
  }
}

function prompt(text) {
  return h('h2.ex-prompt', text);
}

function bubble(content, { who = 'mascot', speaker = null } = {}) {
  return h('div.char-row',
    h('div.char', { html: who === 'mascot' ? mascot('idle', 96) : avatar(who, 64) }),
    h('div.bubble', speaker, content));
}

function tileBoard(tiles, onChange) {
  const answer = h('div.answer-area');
  const bank = h('div.bank');
  const chosen = [];
  const render = () => {
    answer.replaceChildren(...chosen.map((c, i) => h('button.tile', {
      type: 'button',
      onclick: () => { sfx.tap(); chosen.splice(i, 1); c.src.classList.remove('used'); render(); },
    }, c.word)));
    onChange(chosen.length > 0);
  };
  tiles.forEach((w) => {
    const b = h('button.tile', {
      type: 'button',
      onclick: () => {
        if (b.classList.contains('used')) return;
        sfx.tap();
        b.classList.add('used');
        chosen.push({ word: w, src: b });
        render();
      },
    }, w);
    bank.append(b);
  });
  return { el: h('div.tiles', answer, bank), get: () => chosen.map((c) => c.word) };
}

function textAnswer(onChange, placeholder = 'Type in Roman Urdu') {
  const ta = h('textarea.type-box', {
    rows: 3, placeholder, autocapitalize: 'off', autocorrect: 'off', autocomplete: 'off', spellcheck: 'false',
    oninput: () => onChange(ta.value.trim().length > 0),
  });
  return ta;
}

function choiceList(options, render, onSelect) {
  let selected = null;
  const wrap = h('div.choices');
  options.forEach((opt, i) => {
    const b = h('button.choice', {
      type: 'button',
      onclick: () => {
        sfx.tap();
        selected = opt;
        wrap.querySelectorAll('.choice').forEach((x) => x.classList.remove('selected'));
        b.classList.add('selected');
        onSelect(opt, i);
      },
    }, h('span.num', String(i + 1)), render(opt));
    wrap.append(b);
  });
  return { el: wrap, get: () => selected };
}

// Recorder widget: mic → recording → compare (native / you / both)
function recorderWidget(it, onRecorded) {
  const box = h('div.recorder');
  let myUrl = null;
  const state = { recording: false };
  const supported = canRecord();
  const micBtn = h('button.mic', { type: 'button', 'aria-label': 'Record' }, icon('mic'));
  const label = h('div.mic-label', supported ? 'Tap to record' : 'Say it out loud');
  const compare = h('div.compare.hidden');

  const showCompare = () => {
    compare.replaceChildren(
      h('button.pill', { type: 'button', disabled: !hasAudio(it.id), onclick: () => playItem(it.id) }, icon('speaker'), 'Native'),
      h('button.pill', { type: 'button', disabled: !hasAudio(it.id), onclick: () => playItem(it.id, { slow: true }) }, icon('turtle'), 'Slow'),
      myUrl ? h('button.pill.me', { type: 'button', onclick: () => playUrl(myUrl) }, icon('play'), 'You') : null,
      myUrl && hasAudio(it.id) ? h('button.pill', {
        type: 'button',
        onclick: async () => { await playItem(it.id); await sleep(250); await playUrl(myUrl); },
      }, icon('play'), 'Both') : null,
    );
    compare.classList.remove('hidden');
  };

  const stop = async () => {
    if (!state.recording) return;
    state.recording = false;
    micBtn.classList.remove('rec');
    micBtn.replaceChildren(icon('mic'));
    myUrl = await stopRecording();
    label.textContent = myUrl ? 'Compare, then rate yourself' : 'Nothing recorded. Try again?';
    getState().stats.recordings++;
    showCompare();
    if (hasAudio(it.id)) { await sleep(150); await playItem(it.id); if (myUrl) { await sleep(250); await playUrl(myUrl); } }
    onRecorded(myUrl);
  };

  micBtn.addEventListener('click', async () => {
    if (!supported) { showCompare(); onRecorded(null); return; }
    if (state.recording) return stop();
    try {
      stopAudio();
      await startRecording(12000, stop);
      sfx.recStart();
      state.recording = true;
      micBtn.classList.add('rec');
      micBtn.replaceChildren(icon('stop'));
      label.textContent = 'Recording… tap to stop';
    } catch (e) {
      label.textContent = 'Microphone not available. Say it aloud, then compare.';
      showCompare();
      onRecorded(null);
    }
  });
  box.append(micBtn, label, compare);
  return box;
}

function ratingRow(onRate) {
  const rates = [
    { q: 1, label: 'Again', cls: 'again' },
    { q: 3, label: 'Hard', cls: 'hard' },
    { q: 4, label: 'Good', cls: 'good' },
    { q: 5, label: 'Easy', cls: 'easy' },
  ];
  return h('div.rating',
    h('div.rating-label', 'How close were you?'),
    h('div.rating-btns', rates.map((r) => h(`button.rate.${r.cls}`, { type: 'button', onclick: () => onRate(r.q) }, r.label))));
}

// ---------- Exercise renderers ----------
// Each returns { mode: 'check' | 'continue' | 'self', check?() }
const R = {};

R.intro = (ex, ctx) => {
  const it = ex.item;
  ctx.body.append(
    h('div.intro-card',
      h('div.intro-tag', ex.item.dialogue ? 'From the dialogue' : 'New phrase'),
      h('div.intro-row', h('div', { html: mascot('happy', 84) }),
        h('div.intro-text',
          h('div.intro-roman', it.r),
          h('div.intro-en', it.e))),
      it.note ? h('div.intro-note', it.note) : null,
      h('div.intro-audio', speakerBtn(it.id, { big: true }), speakerBtn(it.id, { slow: true })),
      !hasAudio(it.id) ? h('div.muted', 'Audio for this phrase is still being generated.') : null,
    ));
  autoplay(it.id);
  return { mode: 'continue' };
};

R.audio_choice = (ex, ctx) => {
  const it = ex.item;
  ctx.body.append(prompt('What does this mean?'),
    h('div.listen-row', speakerBtn(it.id, { big: true }), speakerBtn(it.id, { slow: true })));
  const list = choiceList(ex.options, (o) => h('span', o.e), () => ctx.ready(true));
  ctx.body.append(list.el);
  autoplay(it.id);
  return { mode: 'check', check: () => ({ ok: list.get() === it, answer: it.r, meaning: it.e }) };
};

R.en_choice = (ex, ctx) => {
  const it = ex.item;
  ctx.body.append(prompt('Which one means…'), h('div.en-big', '“' + it.e + '”'));
  const list = choiceList(ex.options, (o) => h('span.roman', o.r), (o) => { ctx.ready(true); if (hasAudio(o.id)) playItem(o.id); });
  ctx.body.append(list.el);
  return { mode: 'check', check: () => ({ ok: list.get() === it, answer: it.r, meaning: it.e }) };
};

R.tap_en = (ex, ctx) => {
  const it = ex.item;
  ctx.body.append(prompt('Translate this sentence'),
    bubble(h('span.roman', it.r), { speaker: speakerBtn(it.id) }));
  const board = tileBoard(ex.tiles, (r) => ctx.ready(r));
  ctx.body.append(board.el);
  autoplay(it.id);
  return { mode: 'check', check: () => ({ ...checkEnglish(board.get().join(' '), it), answer: cleanEnglish(it.e), meaning: it.r, answerIsEnglish: true }) };
};

R.listen_tap = (ex, ctx) => {
  const it = ex.item;
  ctx.body.append(prompt('Tap what you hear'),
    h('div.listen-row', speakerBtn(it.id, { big: true }), speakerBtn(it.id, { slow: true })));
  const board = tileBoard(ex.tiles, (r) => ctx.ready(r));
  ctx.body.append(board.el);
  autoplay(it.id);
  return { mode: 'check', check: () => ({ ...checkRoman(board.get().join(' '), it), answer: it.r, meaning: it.e }) };
};

R.tap_ur = (ex, ctx) => {
  const it = ex.item;
  ctx.body.append(prompt('Write this in Urdu'), bubble(h('span', it.e)));
  const board = tileBoard(ex.tiles, (r) => ctx.ready(r));
  ctx.body.append(board.el);
  return { mode: 'check', check: () => ({ ...checkRoman(board.get().join(' '), it), answer: it.r, meaning: it.e }) };
};

R.listen_type = (ex, ctx) => {
  const it = ex.item;
  ctx.body.append(prompt('Type what you hear'),
    h('div.listen-row', speakerBtn(it.id, { big: true }), speakerBtn(it.id, { slow: true })));
  const ta = textAnswer((r) => ctx.ready(r));
  ctx.body.append(ta, h('div.muted.small', 'Any common spelling is fine: kya/kia, hai/hy, nahi/nahin.'));
  autoplay(it.id);
  return { mode: 'check', check: () => ({ ...checkRoman(ta.value, it), answer: it.r, meaning: it.e, given: ta.value }) };
};

R.type_ur = (ex, ctx) => {
  const it = ex.item;
  ctx.body.append(prompt('Write this in Urdu'), bubble(h('span', it.e)));
  const ta = textAnswer((r) => ctx.ready(r));
  ctx.body.append(ta);
  return { mode: 'check', check: () => ({ ...checkRoman(ta.value, it), answer: it.r, meaning: it.e, given: ta.value }) };
};

R.situation = (ex, ctx) => {
  const it = ex.item;
  ctx.body.append(prompt('What would you say?'),
    h('div.situation', h('div', { html: mascot('think', 72) }), h('p', ex.prompt)));
  const list = choiceList(ex.options, (o) => h('span.roman', o.r), (o) => { ctx.ready(true); if (hasAudio(o.id)) playItem(o.id); });
  ctx.body.append(list.el);
  return { mode: 'check', check: () => ({ ok: list.get() === it, answer: it.r, meaning: it.e }) };
};

R.match = (ex, ctx) => {
  const items = ex.items;
  ctx.body.append(prompt(ex.audioOnly ? 'Match the audio to its meaning' : 'Tap the matching pairs'));
  const left = h('div.match-col');
  const right = h('div.match-col');
  const grades = {};
  let sel = null, done = 0;
  const leftBtns = new Map();
  shuffle(items).forEach((it) => {
    const b = h('button.match-btn', {
      type: 'button',
      onclick: () => {
        if (b.classList.contains('done')) return;
        left.querySelectorAll('.match-btn').forEach((x) => x.classList.remove('selected'));
        b.classList.add('selected');
        sel = it;
        if (hasAudio(it.id)) playItem(it.id); else sfx.tap();
      },
    }, icon('speaker'), ex.audioOnly && hasAudio(it.id) ? null : h('span.roman', it.r));
    leftBtns.set(it, b);
    left.append(b);
  });
  shuffle(items).forEach((it) => {
    const b = h('button.match-btn', {
      type: 'button',
      onclick: () => {
        if (b.classList.contains('done') || !sel) return;
        if (sel === it) {
          sfx.pop();
          b.classList.add('done');
          leftBtns.get(it).classList.add('done');
          leftBtns.get(it).classList.remove('selected');
          grades[it.id] = grades[it.id] ?? 4;
          sel = null;
          if (++done === items.length) setTimeout(() => ctx.finish({ ok: true, grades, silent: true }), 350);
        } else {
          sfx.wrong();
          grades[sel.id] = 2;
          b.classList.add('wrong');
          setTimeout(() => b.classList.remove('wrong'), 400);
        }
      },
    }, h('span', cleanEnglish(it.e)));
    right.append(b);
  });
  ctx.body.append(h('div.match', left, right));
  return { mode: 'self' };
};

function speakCommon(ex, ctx, { shadow }) {
  const it = ex.item;
  const level = ex.level || 2;
  const showHint = shadow || (level < 3 && getState().settings.romanHints !== false);
  ctx.body.append(prompt(shadow ? 'Listen and repeat' : 'Say this in Urdu'));
  const romanEl = h('div.speak-roman' + (showHint ? '' : '.hidden-hint'), it.r);
  if (!showHint) romanEl.addEventListener('click', () => romanEl.classList.remove('hidden-hint'));
  if (shadow) {
    ctx.body.append(h('div.shadow-card', romanEl, h('div.muted', it.e),
      h('div.listen-row', speakerBtn(it.id, { big: true }), speakerBtn(it.id, { slow: true }))));
    autoplay(it.id);
  } else {
    ctx.body.append(bubble(h('span', it.e)), h('div.hint-wrap', romanEl, !showHint ? h('div.muted.small', 'Tap to reveal hint') : null));
  }
  const footer = h('div.self-footer');
  const rec = recorderWidget(it, () => {
    romanEl.classList.remove('hidden-hint');
    footer.replaceChildren(ratingRow((q) => ctx.finish({ ok: q >= 3, quality: q, selfRated: true, answer: it.r, meaning: it.e })));
  });
  ctx.body.append(rec);
  footer.append(h('button.link', {
    type: 'button',
    onclick: () => { getState().noSpeakUntil = Date.now() + 3600000; save(); ctx.finish({ skipped: true, noSpeak: true }); },
  }, "Can't speak now"));
  ctx.setFooter(footer);
  return { mode: 'self' };
}
R.speak = (ex, ctx) => speakCommon(ex, ctx, { shadow: false });
R.shadow = (ex, ctx) => speakCommon(ex, ctx, { shadow: true });

// ----- Dialogue: listen first (transcript hidden), then questions, then role-play -----
function dialogueBubbles(dlg, { hidden }) {
  const wrap = h('div.dialogue');
  const els = dlg.lines.map((line) => {
    const person = dlg.people[line.s];
    const mine = line.s === dlg.me;
    const el = h(`div.dlg-line${mine ? '.mine' : ''}${hidden ? '.masked' : ''}`,
      h('div.dlg-av', { html: avatar(person.name, 36) }),
      h('div.dlg-bubble', { onclick: () => playItem(line.id) },
        h('div.dlg-name', person.name),
        h('div.dlg-roman', line.r),
        h('div.dlg-en', line.e)));
    wrap.append(el);
    return el;
  });
  return { wrap, els };
}

async function playDialogue(dlg, els, token) {
  for (let i = 0; i < dlg.lines.length; i++) {
    if (token.stop) return;
    els.forEach((e) => e.classList.remove('active'));
    els[i].classList.add('active');
    els[i].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const ok = await playItem(dlg.lines[i].id);
    if (!ok) await sleep(1200);
    await sleep(350);
  }
  els.forEach((e) => e.classList.remove('active'));
}

R.dlg_listen = (ex, ctx) => {
  const dlg = ex.dialogue;
  let token = { stop: false };
  ctx.onLeave(() => { token.stop = true; stopAudio(); });
  const { wrap, els } = dialogueBubbles(dlg, { hidden: true });
  const toggle = h('button.pill', {
    type: 'button',
    onclick: () => { els.forEach((e) => e.classList.toggle('masked')); },
  }, 'Show / hide transcript');
  const play = h('button.pill.primary', {
    type: 'button',
    onclick: () => { token.stop = true; token = { stop: false }; playDialogue(dlg, els, token); },
  }, icon('play'), 'Play conversation');
  ctx.body.append(prompt('Listen to the conversation'), h('p.setting', dlg.setting), h('div.dlg-controls', play, toggle), wrap);
  if (getState().settings.autoplay) playDialogue(dlg, els, token);
  return { mode: 'continue' };
};

R.dlg_question = (ex, ctx) => {
  const dlg = ex.dialogue, q = ex.question;
  const token = { stop: false };
  ctx.onLeave(() => { token.stop = true; stopAudio(); });
  const { wrap, els } = dialogueBubbles(dlg, { hidden: true });
  const details = h('details.dlg-details', h('summary', 'Replay or read the conversation'), h('div.dlg-controls',
    h('button.pill', { type: 'button', onclick: () => playDialogue(dlg, els, token) }, icon('play'), 'Replay'),
    h('button.pill', { type: 'button', onclick: () => els.forEach((e) => e.classList.toggle('masked')) }, 'Transcript')), wrap);
  const list = choiceList(q.o, (o) => h('span', o), () => ctx.ready(true));
  ctx.body.append(prompt(q.q), list.el, details);
  return { mode: 'check', check: () => ({ ok: list.get() === q.o[q.a], answer: q.o[q.a], answerIsEnglish: true, noItem: true }) };
};

R.dlg_roleplay = (ex, ctx) => {
  const dlg = ex.dialogue;
  const token = { stop: false };
  ctx.onLeave(() => { token.stop = true; stopAudio(); });
  const wrap = h('div.dialogue');
  const footer = h('div.self-footer');
  ctx.body.append(prompt('Your turn: role-play'), h('p.setting', `You play ${dlg.people[dlg.me].name === 'You' ? 'yourself' : dlg.people[dlg.me].name}. Say your lines aloud and compare.`), wrap);
  ctx.setFooter(footer);
  let i = 0;
  const speakOk = canSpeak();
  const next = async () => {
    if (token.stop) return;
    if (i >= dlg.lines.length) {
      footer.replaceChildren(h('button.btn.primary.wide', { type: 'button', onclick: () => ctx.finish({ ok: true, silent: true }) }, 'Continue'));
      return;
    }
    const line = dlg.lines[i++];
    const person = dlg.people[line.s];
    const mine = line.s === dlg.me;
    const el = h(`div.dlg-line${mine ? '.mine' : ''}`,
      h('div.dlg-av', { html: avatar(person.name, 36) }),
      h('div.dlg-bubble', { onclick: () => playItem(line.id) },
        h('div.dlg-name', person.name), h('div.dlg-roman', line.r), h('div.dlg-en', line.e)));
    wrap.append(el);
    el.scrollIntoView({ block: 'end', behavior: 'smooth' });
    if (!mine) {
      footer.replaceChildren(h('div.muted', '…'));
      const ok = await playItem(line.id);
      if (!ok) await sleep(1400);
      await sleep(300);
      next();
    } else {
      el.classList.add('your-turn');
      const proceed = h('button.btn.primary.wide', { type: 'button', onclick: () => { el.classList.remove('your-turn'); next(); } }, 'Next');
      if (speakOk) {
        const rec = recorderWidget(line, () => { footer.replaceChildren(proceed); });
        rec.classList.add('compact');
        footer.replaceChildren(rec, h('button.link', { type: 'button', onclick: () => { el.classList.remove('your-turn'); next(); } }, 'Skip'));
      } else {
        footer.replaceChildren(h('div.compare', speakerBtn(line.id, { label: 'Hear it' })), proceed);
      }
    }
  };
  next();
  return { mode: 'self' };
};

// ---------- Runner ----------
export function runSession(session, { onDone, onQuit }) {
  const root = h('div.lesson-screen');
  const progressFill = h('div.progress-fill');
  const combo = h('div.combo');
  const header = h('div.lesson-head',
    h('button.icon-btn', { type: 'button', 'aria-label': 'Quit', onclick: () => quit() }, icon('close')),
    h('div.progress', progressFill, combo));
  const body = h('div.lesson-body');
  const footer = h('div.lesson-foot');
  root.append(header, body, footer);
  document.body.append(root);
  document.body.classList.add('in-lesson');

  const queue = [...session.queue];
  const total0 = queue.length;
  let doneCount = 0, mistakes = 0, firstTry = 0, graded = 0, streak = 0, maxStreak = 0;
  const started = Date.now();
  const seenWrong = new Set();
  const placement = {};
  let leaveHooks = [];
  let current = null;

  const updateProgress = () => {
    const pct = (doneCount / (doneCount + queue.length + (current ? 1 : 0))) * 100;
    progressFill.style.width = Math.max(3, pct) + '%';
    combo.textContent = streak >= 3 ? `${streak} IN A ROW` : '';
  };

  const leave = () => { leaveHooks.forEach((f) => f()); leaveHooks = []; stopAudio(); };

  function quit() {
    if (doneCount > 2 && !confirm('Quit this lesson? Your progress in it will be lost.')) return;
    leave();
    releaseMic();
    root.remove();
    document.body.classList.remove('in-lesson');
    onQuit && onQuit();
  }

  function next() {
    leave();
    current = queue.shift();
    window.__boloEx = current; // used by automated tests
    if (!current) return finishSession();
    updateProgress();
    body.replaceChildren();
    body.scrollTop = 0;
    footer.replaceChildren();
    footer.className = 'lesson-foot';
    const checkBtn = h('button.btn.primary.wide', { type: 'button', disabled: true }, 'Check');
    let api;
    const ctx = {
      body,
      ready: (v) => { checkBtn.disabled = !v; },
      finish: (res) => handleResult(res),
      setFooter: (el) => footer.replaceChildren(el),
      onLeave: (f) => leaveHooks.push(f),
    };
    const renderer = R[current.type];
    if (!renderer) { console.warn('Unknown exercise', current.type); return next(); }
    api = renderer(current, ctx);
    if (api.mode === 'check') {
      checkBtn.addEventListener('click', () => handleResult(api.check()));
      footer.replaceChildren(checkBtn);
      // Enter key submits typed answers
      const ta = $('textarea', body);
      if (ta) {
        ta.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (!checkBtn.disabled) checkBtn.click(); } });
        setTimeout(() => ta.focus(), 50);
      }
    } else if (api.mode === 'continue') {
      footer.replaceChildren(h('button.btn.primary.wide', { type: 'button', onclick: () => { doneCount++; next(); } }, 'Continue'));
    }
  }

  function applyGrades(res) {
    const it = current.item;
    if (res.grades) { for (const [id, q] of Object.entries(res.grades)) grade(id, q); return; }
    if (!it || res.noItem) return;
    if (res.selfRated) grade(it.id, res.quality);
    else grade(it.id, res.ok ? (res.typo ? 3 : (seenWrong.has(current) ? 3 : 4)) : 1);
  }

  function handleResult(res) {
    if (res.skipped) {
      doneCount++;
      if (res.noSpeak) {
        // Swap remaining speaking exercises for listening ones
        for (let i = 0; i < queue.length; i++) {
          const q = queue[i];
          if ((q.type === 'speak' || q.type === 'shadow') && q.item) queue[i] = makeExercise(hasAudio(q.item.id) ? 'listen_type' : 'type_ur', q.item, null, 2);
        }
      }
      return next();
    }
    const firstAttempt = !seenWrong.has(current);
    graded++;
    if (session.kind === 'placement' && current.unit) {
      placement[current.unit] = placement[current.unit] || { ok: 0, n: 0 };
      placement[current.unit].n++;
      if (res.ok) placement[current.unit].ok++;
    }
    applyGrades(res);
    if (res.ok) {
      if (firstAttempt) firstTry++;
      streak++;
      maxStreak = Math.max(maxStreak, streak);
    } else {
      mistakes++;
      streak = 0;
      if (!session.noRequeue) {
        seenWrong.add(current);
        const again = { ...current, retry: true };
        seenWrong.add(again);
        queue.splice(Math.min(queue.length, 2 + Math.floor(Math.random() * 3)), 0, again);
      }
    }
    if (res.silent || res.selfRated) {
      if (res.selfRated) { res.ok ? sfx.correct() : sfx.pop(); }
      doneCount += res.ok || session.noRequeue ? 1 : 0;
      if (res.selfRated && !res.ok) {
        showBanner(res, () => next());
        return;
      }
      return next();
    }
    if (res.ok || session.noRequeue) doneCount++;
    res.ok ? sfx.correct() : sfx.wrong();
    showBanner(res, () => next());
  }

  function showBanner(res, cont) {
    updateProgress();
    body.classList.add('locked');
    const it = current.item;
    const good = res.ok;
    const title = good ? (res.typo ? 'Correct, but watch the spelling' : pick(PRAISE)) : res.selfRated ? "We'll come back to this one" : 'Correct answer:';
    const showAnswer = !good || res.typo || current.type === 'audio_choice';
    const banner = h(`div.banner.${good ? 'good' : 'bad'}`,
      h('div.banner-top',
        h('div.banner-title', icon(good ? 'check' : 'close'), title),
        h('div.banner-tools',
          it && !res.noItem && hasAudio(it.id) ? h('button.icon-btn', { type: 'button', 'aria-label': 'Play', onclick: () => playItem(it.id) }, icon('speaker')) : null,
          it && !res.noItem ? h('button.icon-btn', { type: 'button', 'aria-label': 'Flag this item', onclick: () => openFlagDialog(it, res.given) }, icon('flag')) : null)),
      showAnswer && res.answer ? h('div.banner-answer', res.answerIsEnglish ? res.answer : h('span.roman', res.answer)) : null,
      showAnswer && res.meaning && !res.answerIsEnglish ? h('div.banner-meaning', res.meaning) : null,
      h('button.btn.wide' + (good ? '.primary' : '.danger'), { type: 'button', onclick: () => { body.classList.remove('locked'); cont(); } }, 'Continue'));
    footer.replaceChildren(banner);
    footer.className = 'lesson-foot with-banner';
    if (good && it && !res.noItem && current.type !== 'audio_choice' && current.type !== 'listen_tap' && current.type !== 'listen_type' && getState().settings.autoplay) {
      playItem(it.id);
    }
  }

  function finishSession() {
    leave();
    releaseMic();
    const seconds = Math.round((Date.now() - started) / 1000);
    const accuracy = graded ? Math.round((firstTry / graded) * 100) : 100;
    const perfect = mistakes === 0 && graded > 0;
    const xp = session.xpBase + (perfect ? 5 : 0) + Math.floor(maxStreak / 5) * 2;
    const st = getState();
    st.stats.seconds += seconds;
    st.stats.lessons++;
    if (perfect) st.stats.perfect++;
    save();
    root.remove();
    document.body.classList.remove('in-lesson');
    onDone && onDone({ xp, accuracy, seconds, perfect, mistakes, placement, total: total0 });
  }

  next();
  return { quit };
}
