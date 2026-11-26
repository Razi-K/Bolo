// Roman Urdu answer checking: tolerant of common WhatsApp-style spelling variants.

const STRIP = /[.,!?;:"“”'’`()\[\]،۔؟…-]/g;

// Normalise a single token so that common spelling variants collapse together.
export function normToken(t) {
  let s = t.toLowerCase();
  s = s.replace(/ee/g, 'i').replace(/oo/g, 'u');
  s = s.replace(/(.)\1+/g, '$1');          // collapse doubled letters (accha → acha, maain → main)
  s = s.replace(/(ai|ay|ae|ei|ey)/g, 'e');
  s = s.replace(/(au|aw)/g, 'o');
  s = s.replace(/v/g, 'w').replace(/q/g, 'k').replace(/f/g, 'p');
  s = s.replace(/chh/g, 'ch').replace(/(th|dh|bh|ph|jh)/g, (m) => m[0]);
  s = s.replace(/ia/g, 'ya');
  s = s.replace(/(.)\1+/g, '$1');          // collapse doubled letters (accha → acha)
  s = s.replace(/([aeiou])h$/, '$1');      // shukriyah → shukriya, woh → wo
  s = s.replace(/([^aeiou])y$/, '$1e');    // hy → he
  return s;
}

// Explicit word-level variants (compared after normToken on both sides)
const VARIANTS = {
  nahi: ['nahin', 'nai', 'nhi', 'nahiin', 'nae', 'nehi'],
  hai: ['h', 'hae', 'he', 'hy'],
  hain: ['hn', 'hen', 'hein'],
  kya: ['kia', 'ky'],
  main: ['mai', 'mae', 'me', 'mn'],
  mein: ['me', 'mai', 'mn', 'men', 'main'],
  aur: ['or', 'awr', 'aor'],
  bohat: ['bahut', 'bhot', 'bohot', 'bhut', 'bht', 'buhat'],
  theek: ['thik', 'tik', 'teek', 'thek'],
  accha: ['acha', 'achha', 'acha'],
  hoon: ['hun', 'hu', 'hon'],
  yeh: ['ye', 'yah'],
  woh: ['wo', 'vo', 'voh'],
  insha: ['inshallah'],
  mujhe: ['mjhe', 'mujhay', 'mujhy', 'muje'],
  thora: ['thoda', 'tora', 'thodi'],
  thori: ['thodi'],
  ke: ['k', 'kay'],
  ki: ['k'],
  ka: ['k'],
  se: ['say', 'sy'],
  ko: ['ku'],
  ji: ['jee', 'g'],
  tum: ['tm'],
  aap: ['ap'],
  kaise: ['kese', 'kaisay', 'kesy', 'kaisy'],
  kaisi: ['kesi'],
  shukriya: ['shukria', 'shukrya', 'shukriyah'],
};

// Build lookup: normalised canonical → set of normalised variants
const VMAP = new Map();
for (const [canon, vars] of Object.entries(VARIANTS)) {
  const c = normToken(canon);
  if (!VMAP.has(c)) VMAP.set(c, new Set());
  for (const v of vars) VMAP.get(c).add(normToken(v));
}

export function tokens(s) {
  return s
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(STRIP, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function tokenEq(expected, given) {
  if (expected === given) return true;
  const v = VMAP.get(expected);
  return !!(v && v.has(given));
}

function lev(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

// Compare one candidate answer. Returns 'exact' | 'typo' | null
function compareOne(expectedStr, givenStr) {
  const e = tokens(expectedStr).map(normToken);
  const g = tokens(givenStr).map(normToken);
  if (!g.length) return null;
  if (e.length === g.length) {
    let typos = 0;
    for (let i = 0; i < e.length; i++) {
      if (tokenEq(e[i], g[i])) continue;
      // tolerate a small slip only in longer words (short words carry grammar: hai/hain, ka/ki)
      // a different final vowel is a grammar change (mera/meri, raha/rahi), not a typo
      const endingSwap = e[i].slice(0, -1) === g[i].slice(0, -1) && /[aeiou]$/.test(e[i]) && /[aeiou]$/.test(g[i]);
      if (!endingSwap && e[i].length >= 4 && lev(e[i], g[i]) <= (e[i].length >= 8 ? 2 : 1)) { typos++; continue; }
      return null;
    }
    return typos ? 'typo' : 'exact';
  }
  // different spacing (e.g. "aapka" vs "aap ka", "khudahafiz")
  const ej = e.join(''), gj = g.join('');
  if (ej === gj) return 'exact';
  if (ej.length >= 8 && lev(ej, gj) <= 1) return 'typo';
  return null;
}

// Check a typed or tile-built answer against an item's Roman Urdu (and its alternatives).
export function checkRoman(given, item) {
  const candidates = [item.r, ...(item.alt || [])];
  let best = null;
  for (const c of candidates) {
    const res = compareOne(c, given);
    if (res === 'exact') return { ok: true, typo: false };
    if (res === 'typo') best = 'typo';
  }
  return best ? { ok: true, typo: true } : { ok: false, typo: false };
}

// English answers (word-bank): case/punctuation-insensitive, exact word sequence.
export function cleanEnglish(e) {
  return e.replace(/\(.*?\)/g, '').split('/')[0].replace(/\s+/g, ' ').trim();
}
export function checkEnglish(given, item) {
  const norm = (s) => tokens(s).join(' ');
  const target = norm(cleanEnglish(item.e));
  return { ok: norm(given) === target, typo: false };
}

// Search normalisation (phrasebook)
export function searchKey(s) {
  return tokens(s).map((t) => normToken(t).replace(/iya/g, 'ia').replace(/ya/g, 'ia')).join(' ');
}
