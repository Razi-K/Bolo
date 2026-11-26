// Persistent progress in IndexedDB (single state object), with export/import.

const DB_NAME = 'bolo';
const STORE = 'kv';
const KEY = 'state';
let db = null;
let state = null;
let saveTimer = null;

export function defaultState() {
  return {
    v: 1,
    createdAt: Date.now(),
    onboarded: false,
    placementDone: false,
    settings: { dailyGoal: 100, sfx: true, autoplay: true, slowRate: 0.7, romanHints: true },
    xp: { total: 0, byDay: {} },
    streak: { count: 0, longest: 0, lastDay: null, freezes: 0, frozenDays: [] },
    gems: 50,
    lessons: {},     // lessonId -> { level: 0..3, completedAt }
    chests: {},      // chestId -> true
    dialogues: {},   // dialogueId -> { done: true }
    units: {},       // unitId -> { checkpoint: true }
    srs: {},         // itemId -> { e, i, r, due, m, s, last }
    flags: [],
    favourites: [],
    noSpeakUntil: 0,
    noListenUntil: 0,
    stats: { lessons: 0, seconds: 0, recordings: 0, perfect: 0 },
    goalMetDays: {},
  };
}

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbGet(key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const r = tx.objectStore(STORE).get(key);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
function idbPut(key, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function merge(base, saved) {
  for (const [k, v] of Object.entries(saved || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) {
      base[k] = merge(base[k], v);
    } else base[k] = v;
  }
  return base;
}

export async function loadState() {
  try {
    db = await openDB();
    const saved = await idbGet(KEY);
    state = merge(defaultState(), saved);
  } catch (e) {
    console.warn('IndexedDB unavailable, falling back to localStorage', e);
    db = null;
    state = merge(defaultState(), JSON.parse(localStorage.getItem('bolo-state') || 'null'));
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  return state;
}

export const getState = () => state;

export function save(immediate = false) {
  clearTimeout(saveTimer);
  const doSave = () => {
    const copy = JSON.parse(JSON.stringify(state));
    if (db) idbPut(KEY, copy).catch((e) => console.error('save failed', e));
    else localStorage.setItem('bolo-state', JSON.stringify(copy));
  };
  if (immediate) doSave();
  else saveTimer = setTimeout(doSave, 300);
}

export function exportState() {
  return JSON.stringify({ app: 'bolo', exportedAt: new Date().toISOString(), state }, null, 1);
}

export async function importState(text) {
  const data = JSON.parse(text);
  if (data.app !== 'bolo' || !data.state) throw new Error('This is not a Bolo backup file.');
  state = merge(defaultState(), data.state);
  save(true);
  return state;
}

export async function resetState() {
  state = defaultState();
  save(true);
}

// Save when the app is hidden (switching apps, locking phone)
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && state) save(true); });
