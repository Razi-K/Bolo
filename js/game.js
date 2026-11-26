// XP, streaks, gems, daily goal, chests.
import { getState, save } from './store.js';
import { dayKey, daysBetween } from './util.js';

export const todayXP = () => getState().xp.byDay[dayKey()] || 0;
export const goal = () => getState().settings.dailyGoal;

// Apply streak freezes / reset when the app opens
export function checkStreak() {
  const st = getState().streak;
  if (!st.lastDay) return;
  const gap = daysBetween(st.lastDay, dayKey());
  if (gap <= 1) return;
  const missed = gap - 1;
  if (st.freezes >= missed) {
    st.freezes -= missed;
    for (let i = 1; i <= missed; i++) {
      const d = new Date(st.lastDay + 'T12:00:00');
      d.setDate(d.getDate() + i);
      st.frozenDays.push(dayKey(d));
    }
    const y = new Date();
    y.setDate(y.getDate() - 1);
    st.lastDay = dayKey(y);
  } else {
    st.count = 0;
  }
  save();
}

// Award XP for a finished session. Returns events for the celebration screens.
export function awardSession(xp) {
  const s = getState();
  const events = { xp, streakExtended: false, goalMet: false, gems: 0 };
  const today = dayKey();
  const before = s.xp.byDay[today] || 0;
  s.xp.total += xp;
  s.xp.byDay[today] = before + xp;

  if (s.streak.lastDay !== today) {
    const gap = s.streak.lastDay ? daysBetween(s.streak.lastDay, today) : 99;
    s.streak.count = gap === 1 ? s.streak.count + 1 : 1;
    s.streak.lastDay = today;
    s.streak.longest = Math.max(s.streak.longest, s.streak.count);
    events.streakExtended = true;
    if ([3, 7, 14, 21, 30, 50, 100].includes(s.streak.count)) {
      events.gems += 50;
      events.milestone = s.streak.count;
    }
  }
  if (before < s.settings.dailyGoal && s.xp.byDay[today] >= s.settings.dailyGoal && !s.goalMetDays[today]) {
    s.goalMetDays[today] = true;
    events.goalMet = true;
    events.gems += 10;
  }
  s.gems += events.gems;
  save();
  return events;
}

export function addGems(n) {
  getState().gems += n;
  save();
}

export function openChest(id) {
  const s = getState();
  if (s.chests[id]) return 0;
  const gems = 15 + Math.floor(Math.random() * 4) * 5;
  s.chests[id] = true;
  s.gems += gems;
  save();
  return gems;
}

export const FREEZE_COST = 50;
export function buyFreeze() {
  const s = getState();
  if (s.gems < FREEZE_COST || s.streak.freezes >= 2) return false;
  s.gems -= FREEZE_COST;
  s.streak.freezes++;
  save();
  return true;
}

// Last 7 days of XP for the profile chart
export function weekXP() {
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const k = dayKey(d);
    out.push({ day: d.toLocaleDateString('en-GB', { weekday: 'short' }).slice(0, 2), xp: getState().xp.byDay[k] || 0 });
  }
  return out;
}
