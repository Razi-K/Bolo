// Spaced repetition (simplified SM-2), weighted by mistakes and self-ratings.
import { getState, save } from './store.js';

const DAY = 86400000;

export function rec(id) {
  return getState().srs[id];
}

// quality: 0..5 (1 = wrong/Again, 3 = Hard/typo, 4 = Good/correct, 5 = Easy)
export function grade(id, quality) {
  const s = getState().srs;
  const r = s[id] || { e: 2.5, i: 0, r: 0, due: 0, m: 0, s: 0, last: 0 };
  r.s++;
  r.last = Date.now();
  if (quality < 3) {
    r.m++;
    r.r = 0;
    r.i = 0;
    r.e = Math.max(1.3, r.e - 0.2);
    r.due = Date.now() + 10 * 60000; // see again soon
  } else {
    r.e = Math.max(1.3, r.e + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)));
    r.r++;
    if (r.r === 1) r.i = quality >= 5 ? 2 : 1;
    else if (r.r === 2) r.i = quality >= 5 ? 5 : 3;
    else r.i = Math.round(r.i * r.e * (quality === 3 ? 0.8 : 1));
    r.due = Date.now() + r.i * DAY;
  }
  s[id] = r;
  save();
  return r;
}

export const seen = (id) => !!getState().srs[id];

// 0 (new/weak) .. 1 (strong)
export function strength(id) {
  const r = rec(id);
  if (!r) return 0;
  const base = Math.min(1, r.r / 4);
  const penalty = Math.min(0.5, r.m * 0.1);
  return Math.max(0, base - penalty + Math.min(0.3, r.i / 30));
}

// Priority score for review: overdue and mistake-prone items first
export function priority(id, now = Date.now()) {
  const r = rec(id);
  if (!r) return -1;
  const overdueDays = (now - r.due) / DAY;
  return (overdueDays > 0 ? 2 + overdueDays : overdueDays * 0.5) + r.m * 0.7 + (2.5 - r.e) * 2;
}

export function dueIds(pool, now = Date.now()) {
  return pool.filter((id) => rec(id) && rec(id).due <= now);
}

// Pick n items for review from a pool of ids, weighted by priority with some randomness
export function pickForReview(pool, n) {
  const seenPool = pool.filter((id) => rec(id));
  const scored = seenPool.map((id) => ({ id, p: priority(id) + Math.random() * 1.5 }));
  scored.sort((a, b) => b.p - a.p);
  return scored.slice(0, n).map((x) => x.id);
}

export function mistakeIds(pool) {
  return pool.filter((id) => rec(id) && rec(id).m > 0).sort((a, b) => rec(b).m - rec(a).m);
}
