// Loads course content and the audio manifest; indexes every item by id.

export const course = { units: [], upcoming: [], phrasebook: [], items: new Map(), audio: {} };

async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Failed to load ${url}`);
  return r.json();
}

export async function loadContent() {
  const meta = await getJSON('content/course.json');
  const units = await Promise.all(meta.units.map((f) => getJSON('content/' + f)));
  course.title = meta.title;
  course.upcoming = meta.upcoming || [];
  course.units = units;
  for (const u of units) {
    u.lessons.forEach((l, li) => {
      l.unit = u.id;
      l.index = li;
      for (const it of l.items) {
        it.unit = u.id;
        it.lesson = l.id;
        course.items.set(it.id, it);
      }
    });
    for (const d of u.dialogues || []) {
      d.unit = u.id;
      for (const line of d.lines) {
        line.unit = u.id;
        line.dialogue = d.id;
        course.items.set(line.id, line);
      }
    }
    u.nodes = buildNodes(u);
  }
  const pb = await getJSON('content/' + meta.phrasebook);
  course.phrasebook = pb.categories.map((c) => ({
    name: c.name,
    items: c.items
      .map((x) => {
        if (typeof x === 'string') return course.items.get(x);
        x.unit = 'pb';
        course.items.set(x.id, x);
        return x;
      })
      .filter(Boolean),
  }));
  try {
    const m = await getJSON('audio/manifest.json');
    course.audio = m.items || {};
  } catch {
    course.audio = {};
  }
  return course;
}

// Path layout for a unit: L1, L2, chest, L3, L4, chest, L5, dialogue(s), checkpoint
function buildNodes(u) {
  const L = u.lessons.map((l) => ({ type: 'lesson', id: l.id, lesson: l }));
  const D = (u.dialogues || []).map((d) => ({ type: 'dialogue', id: d.id, dialogue: d }));
  const chest = (k) => ({ type: 'chest', id: `${u.id}c${k}` });
  const nodes = [];
  L.forEach((n, i) => {
    nodes.push(n);
    if (i === 1) nodes.push(chest(1));
    if (i === 2 && D[0]) nodes.push(D[0]);
    if (i === 3) nodes.push(chest(2));
  });
  D.slice(1).forEach((d) => nodes.push(d));
  nodes.push({ type: 'checkpoint', id: `${u.id}cp`, unit: u });
  return nodes;
}

export const item = (id) => course.items.get(id);
export const unitById = (id) => course.units.find((u) => u.id === id);
export const lessonById = (id) => {
  for (const u of course.units) for (const l of u.lessons) if (l.id === id) return l;
  return null;
};
export const dialogueById = (id) => {
  for (const u of course.units) for (const d of u.dialogues || []) if (d.id === id) return d;
  return null;
};
export const audioUrl = (id) => (course.audio[id] ? 'audio/' + course.audio[id] : null);

// All lesson items (not dialogue lines) for a list of unit ids
export function lessonItems(unitIds) {
  const out = [];
  for (const u of course.units) {
    if (unitIds && !unitIds.includes(u.id)) continue;
    for (const l of u.lessons) out.push(...l.items);
  }
  return out;
}
