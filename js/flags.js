// "Flag this item" for native-speaker review, plus exports.
import { h, download } from './util.js';
import { getState, save } from './store.js';
import { course } from './content.js';
import { modal, toast } from './ui.js';

const REASONS = ['Translation is wrong', 'Sounds unnatural', 'Audio is wrong', 'Spelling should be accepted', 'Other'];

export function openFlagDialog(item, given) {
  let reason = REASONS[0];
  const note = h('textarea.type-box', { rows: 2, placeholder: 'Optional note (e.g. what a colleague said)' });
  const reasons = h('div.reason-list', REASONS.map((r, i) => {
    const b = h('button.choice' + (i === 0 ? '.selected' : ''), {
      type: 'button',
      onclick: () => { reason = r; reasons.querySelectorAll('.choice').forEach((x) => x.classList.remove('selected')); b.classList.add('selected'); },
    }, r);
    return b;
  }));
  const m = modal(
    h('h3', 'Flag for review'),
    h('div.flag-item', h('div.roman', item.r), h('div.muted', item.e)),
    reasons,
    note,
    h('button.btn.primary.wide', {
      type: 'button',
      onclick: () => {
        getState().flags.push({ id: item.id, r: item.r, e: item.e, u: item.u, reason, note: note.value.trim(), given: given || '', at: new Date().toISOString() });
        save();
        m.close();
        toast('Flagged. Export the list from Profile.');
      },
    }, 'Save flag'),
  );
}

const csvCell = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';

export function exportFlags() {
  const rows = [['id', 'roman', 'english', 'urdu_script', 'reason', 'note', 'my_answer', 'flagged_at']];
  for (const f of getState().flags) rows.push([f.id, f.r, f.e, f.u, f.reason, f.note, f.given, f.at]);
  download(`bolo-flags-${new Date().toISOString().slice(0, 10)}.csv`, '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\n'), 'text/csv');
}

// Full review sheet: every item, for a native speaker to check
export function exportReviewSheet() {
  const rows = [['id', 'unit', 'roman', 'english', 'urdu_script', 'accepted_variants', 'ok?', 'correction']];
  const seenIds = new Set();
  for (const u of course.units) {
    for (const l of u.lessons) for (const it of l.items) { rows.push([it.id, u.n, it.r, it.e, it.u, (it.alt || []).join(' | '), '', '']); seenIds.add(it.id); }
    for (const d of u.dialogues || []) for (const ln of d.lines) { rows.push([ln.id, u.n, ln.r, ln.e, ln.u, '', '', '']); seenIds.add(ln.id); }
  }
  for (const c of course.phrasebook) for (const it of c.items) if (!seenIds.has(it.id)) { rows.push([it.id, 'phrasebook', it.r, it.e, it.u, (it.alt || []).join(' | '), '', '']); seenIds.add(it.id); }
  download('bolo-native-review-sheet.csv', '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\n'), 'text/csv');
}
