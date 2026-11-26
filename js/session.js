// Builds exercise queues for lessons, practice, dialogues, checkpoints and placement.
import { course, item, unitById, lessonItems } from './content.js';
import { getState } from './store.js';
import { seen, strength, pickForReview, mistakeIds } from './srs.js';
import { shuffle, sample, pick } from './util.js';
import { tokens, cleanEnglish } from './answer.js';
import { hasAudio } from './audio.js';

const wc = (it) => tokens(it.r).length;
const enWords = (it) => tokens(cleanEnglish(it.e)).length;

export function canSpeak() { return Date.now() > (getState().noSpeakUntil || 0); }
export function canListen() { return Date.now() > (getState().noListenUntil || 0); }

// Distractor items with different meanings, preferring the same unit
function distractors(it, n, pool) {
  const base = (pool && pool.length > n + 2 ? pool : lessonItems()).filter(
    (x) => x.id !== it.id && cleanEnglish(x.e) !== cleanEnglish(it.e) && x.r !== it.r,
  );
  return sample(base, n);
}

// Choose an exercise type for an item given difficulty (1 easy .. 3 hard)
function exerciseFor(it, level, pool, used = {}) {
  const multi = wc(it) >= 2;
  const audio = hasAudio(it.id) && canListen();
  const speak = canSpeak();
  const options = [];
  const add = (type, w) => { if (w > 0) options.push({ type, w: w / (1 + (used[type] || 0) * 0.7) }); };

  if (level === 1) {
    add('audio_choice', audio ? 3 : 0);
    add('en_choice', 2);
    add('tap_en', multi && enWords(it) >= 2 && enWords(it) <= 9 ? 3 : 0);
    add('listen_tap', multi && audio ? 3 : 0);
    add('speak', speak ? 2 : 0);
    add('shadow', speak && audio ? 1.5 : 0);
  } else if (level === 2) {
    add('listen_tap', multi && audio ? 3 : 0);
    add('tap_ur', multi ? 3 : 0);
    add('listen_type', audio ? 2.5 : 0);
    add('speak', speak ? 3 : 0);
    add('shadow', speak && audio ? 2 : 0);
    add('audio_choice', audio ? 1 : 0);
    add('type_ur', 1);
  } else {
    add('type_ur', 3);
    add('listen_type', audio ? 3 : 0);
    add('speak', speak ? 3.5 : 0);
    add('tap_ur', multi ? 1.5 : 0);
    add('shadow', speak && audio ? 1 : 0);
  }
  if (!options.length) add('en_choice', 1);
  const total = options.reduce((s, o) => s + o.w, 0);
  let r = Math.random() * total;
  let type = options[0].type;
  for (const o of options) { if ((r -= o.w) <= 0) { type = o.type; break; } }
  used[type] = (used[type] || 0) + 1;
  return makeExercise(type, it, pool, level);
}

export function makeExercise(type, it, pool, level = 2) {
  const ex = { type, item: it, level };
  if (type === 'audio_choice' || type === 'en_choice') {
    ex.options = shuffle([it, ...distractors(it, 3, pool)]);
  }
  if (type === 'tap_en') {
    const answer = tokens(cleanEnglish(it.e));
    const extra = distractors(it, 6, pool).flatMap((d) => tokens(cleanEnglish(d.e)));
    ex.answer = answer;
    ex.tiles = shuffle([...answer, ...sample(extra.filter((w) => !answer.includes(w)), Math.min(4, Math.max(2, 8 - answer.length)))]);
  }
  if (type === 'listen_tap' || type === 'tap_ur') {
    const answer = tokens(it.r);
    const extra = distractors(it, 8, pool).flatMap((d) => tokens(d.r));
    ex.answer = answer;
    ex.tiles = shuffle([...answer, ...sample([...new Set(extra.filter((w) => !answer.includes(w)))], Math.min(5, Math.max(2, 9 - answer.length)))]);
  }
  return ex;
}

function situationExercises(unitIds, focusIds) {
  const out = [];
  for (const u of course.units) {
    if (!unitIds.includes(u.id)) continue;
    for (const s of u.situations || []) {
      if (focusIds && !focusIds.includes(s.a)) continue;
      const a = item(s.a);
      if (!a) continue;
      out.push({ type: 'situation', item: a, prompt: s.p, options: shuffle([a, ...s.d.map(item).filter(Boolean)]) });
    }
  }
  return out;
}

// Match pairs need distinct meanings and distinct Roman text
function uniqueForMatch(items) {
  const en = new Set(), ro = new Set();
  return items.filter((it) => {
    const e = cleanEnglish(it.e).toLowerCase(), r = it.r.toLowerCase();
    if (en.has(e) || ro.has(r)) return false;
    en.add(e); ro.add(r);
    return true;
  });
}
function matchExercise(items, audioOnly = false) {
  return { type: 'match', items: uniqueForMatch(items).slice(0, 5), audioOnly };
}

// ---------- Lesson session ----------
// level 1: first half introduced; level 2: second half; level 3: hard review of all
export function buildLesson(lesson, level) {
  const items = lesson.items;
  const half = Math.ceil(items.length / 2);
  const unitPool = unitById(lesson.unit).lessons.flatMap((l) => l.items);
  let focus;
  if (level === 1) focus = items.slice(0, half);
  else if (level === 2) focus = items.slice(half);
  else focus = shuffle(items).sort((a, b) => strength(a.id) - strength(b.id)).slice(0, 8);

  const queue = [];
  const used = {};
  const newOnes = focus.filter((it) => !seen(it.id));
  const diff = level === 3 ? 3 : 1;

  // Introduce new items in pairs, each followed by a gentle check
  for (let i = 0; i < newOnes.length; i += 2) {
    const pair = newOnes.slice(i, i + 2);
    pair.forEach((it) => queue.push({ type: 'intro', item: it }));
    pair.forEach((it) => queue.push(makeExercise(hasAudio(it.id) && canListen() ? 'audio_choice' : 'en_choice', it, unitPool, 1)));
  }
  // Match pairs over the focus set
  if (uniqueForMatch(focus).length >= 3 && level < 3) queue.push(matchExercise(shuffle(focus)));
  // Main practice: each focus item once (twice for multi-word in level 2)
  for (const it of shuffle(focus)) {
    queue.push(exerciseFor(it, level === 1 ? (seen(it.id) ? 2 : 1) : level === 2 ? (seen(it.id) ? 2 : 1) : 3, unitPool, used));
  }
  for (const it of shuffle(focus).slice(0, level === 3 ? 4 : 3)) {
    queue.push(exerciseFor(it, level === 3 ? 3 : 2, unitPool, used));
  }
  // A situation prompt if one matches the focus set
  const sit = situationExercises([lesson.unit], focus.map((f) => f.id));
  if (sit.length) queue.push(pick(sit));
  // Review two earlier items
  const earlier = lessonItems().filter((x) => seen(x.id) && !focus.includes(x)).map((x) => x.id);
  for (const id of pickForReview(earlier, 2)) queue.push(exerciseFor(item(id), 2, unitPool, used));

  return { kind: 'lesson', id: lesson.id, level, queue: spread(queue), xpBase: 10 };
}

// Avoid two exercises on the same item back-to-back (except intro → check)
function spread(queue) {
  const out = [];
  const rest = [...queue];
  const introSection = [];
  while (rest.length && (rest[0].type === 'intro' || (introSection.length && rest[0].type.endsWith('choice') && introSection.some((e) => e.item === rest[0].item)))) {
    introSection.push(rest.shift());
  }
  out.push(...introSection);
  while (rest.length) {
    const last = out[out.length - 1];
    let idx = rest.findIndex((e) => !last || !e.item || e.item !== last.item);
    if (idx < 0) idx = 0;
    out.push(rest.splice(idx, 1)[0]);
  }
  return out;
}

// ---------- Practice sessions ----------
function learnedItems() {
  return lessonItems().filter((x) => seen(x.id));
}

export function buildPractice(mode) {
  const learned = learnedItems();
  const ids = learned.map((x) => x.id);
  const used = {};
  let chosen = [];
  let queue = [];
  if (mode === 'review') {
    chosen = pickForReview(ids, 10).map(item);
    queue = chosen.map((it) => exerciseFor(it, strength(it.id) > 0.5 ? 3 : 2, learned, used));
    const units = [...new Set(chosen.map((c) => c.unit))];
    const sit = situationExercises(units, ids);
    if (sit.length) queue.push(pick(sit));
  } else if (mode === 'mistakes') {
    chosen = mistakeIds(ids).slice(0, 10).map(item);
    queue = chosen.map((it) => exerciseFor(it, 2, learned, used));
  } else if (mode === 'speaking') {
    chosen = pickForReview(ids, 8).map(item);
    queue = chosen.map((it, i) => makeExercise(i % 3 === 2 && hasAudio(it.id) ? 'shadow' : 'speak', it, learned, 3));
    const units = [...new Set(chosen.map((c) => c.unit))];
    sample(situationExercises(units, ids), 2).forEach((s) => queue.push(s));
  } else if (mode === 'listening') {
    chosen = pickForReview(ids.filter(hasAudio), 10).map(item);
    queue = chosen.map((it, i) => makeExercise(['listen_type', 'listen_tap', 'audio_choice'][i % 3] === 'listen_tap' && wc(it) < 2 ? 'listen_type' : ['listen_type', 'listen_tap', 'audio_choice'][i % 3], it, learned, 2));
    if (uniqueForMatch(chosen).length >= 3) queue.push(matchExercise(shuffle(chosen), true));
  }
  return { kind: 'practice', id: mode, level: 0, queue: shuffle(queue), xpBase: 10 };
}

export function practiceCounts() {
  const ids = learnedItems().map((x) => x.id);
  const now = Date.now();
  const s = getState().srs;
  return {
    learned: ids.length,
    due: ids.filter((id) => s[id].due <= now).length,
    mistakes: mistakeIds(ids).length,
  };
}

// ---------- Checkpoint / test-out ----------
export function buildCheckpoint(unit, testOut = false) {
  const pool = unit.lessons.flatMap((l) => l.items);
  const chosen = sample(pool, testOut ? 14 : 16);
  const used = {};
  const queue = chosen.map((it, i) => exerciseFor(it, i < 5 ? 2 : 3, pool, used));
  sample(situationExercises([unit.id]), 2).forEach((s) => queue.push(s));
  return { kind: testOut ? 'testout' : 'checkpoint', id: unit.id, level: 0, queue: shuffle(queue), xpBase: testOut ? 20 : 25 };
}

// ---------- Placement (units 1–3, five questions each, easy → harder) ----------
export function buildPlacement() {
  const queue = [];
  for (const u of course.units.slice(0, 3)) {
    const pool = u.lessons.flatMap((l) => l.items);
    sample(pool, 5).forEach((it, i) => {
      const type = i < 2 ? (hasAudio(it.id) ? 'audio_choice' : 'en_choice') : i < 4 ? (wc(it) >= 2 ? 'tap_ur' : 'en_choice') : 'type_ur';
      const ex = makeExercise(type, it, pool, 2);
      ex.unit = u.id;
      queue.push(ex);
    });
  }
  return { kind: 'placement', id: 'placement', level: 0, queue, xpBase: 10, noRequeue: true };
}

// ---------- Dialogue ----------
export function buildDialogue(dlg) {
  const queue = [{ type: 'dlg_listen', dialogue: dlg }];
  dlg.questions.forEach((q) => queue.push({ type: 'dlg_question', dialogue: dlg, question: q }));
  queue.push({ type: 'dlg_roleplay', dialogue: dlg });
  return { kind: 'dialogue', id: dlg.id, level: 0, queue, xpBase: 15 };
}
