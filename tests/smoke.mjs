// End-to-end smoke test: node tests/smoke.mjs [baseUrl]
// Plays through onboarding, a full lesson (with one deliberate mistake), a dialogue,
// the phrasebook and profile, and checks for console errors.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.argv[2] || 'http://localhost:8080/';
const SHOTS = process.env.SHOTS || '';
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, permissions: ['microphone'] });
const page = await ctx.newPage();
// Mimic Safari: reject element names Chrome now tolerates (e.g. 'div#id')
await page.addInitScript(() => {
  const orig = Document.prototype.createElement;
  Document.prototype.createElement = function (name, ...rest) {
    if (!/^[a-zA-Z][a-zA-Z0-9-]*$/.test(name)) throw new DOMException(`Invalid element name: ${name}`, 'InvalidCharacterError');
    return orig.call(this, name, ...rest);
  };
});
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const click = async (sel) => { await page.locator(sel).first().click(); await page.waitForTimeout(120); };

await page.goto(BASE);
await page.waitForSelector('.onboard');
await shot('01-onboard');
await click('text=Get started');
await click('text=Serious');
await click('text=Continue');
await click('text=Start from scratch');
await page.waitForSelector('.node.current');
await shot('02-path');

async function playExercise(makeMistake) {
  const ex = await page.evaluate(() => {
    const e = window.__boloEx; if (!e) return null;
    const o = { type: e.type, r: e.item?.r, answer: e.answer, level: e.level };
    if (e.options) o.correct = e.options.indexOf(e.item);
    if (e.question) o.correct = e.question.a;
    if (e.items) o.pairs = e.items.map((i) => ({ r: i.r, id: i.id }));
    return o;
  });
  if (!ex) return false;
  const t = ex.type;
  if (t === 'intro' || t === 'dlg_listen') { await click('.lesson-foot .btn'); return true; }
  if (['audio_choice', 'en_choice', 'situation', 'dlg_question'].includes(t)) {
    const idx = makeMistake ? (ex.correct + 1) % (await page.locator('.choice').count()) : ex.correct;
    await page.locator('.choice').nth(idx).click();
  } else if (['tap_en', 'listen_tap', 'tap_ur'].includes(t)) {
    const words = makeMistake ? [ex.answer[0]] : ex.answer;
    for (const w of words) await page.locator('.bank .tile:not(.used)', { hasText: new RegExp(`^${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }).first().click();
  } else if (t === 'listen_type' || t === 'type_ur') {
    await page.fill('textarea', makeMistake ? 'galat jawab' : ex.r.replace(/a/g, (m, i) => (i === 1 ? 'aa' : m)));
  } else if (t === 'match') {
    // pair by matching data: click left button with roman, then right with english
    const pairs = await page.evaluate(() => window.__boloEx.items.map((i) => ({ r: i.r, e: i.e.replace(/\(.*?\)/g, '').split('/')[0].replace(/\s+/g, ' ').trim() })));
    for (const p of pairs) {
      const ex = (t) => new RegExp('^\\s*' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$');
      await page.locator('.match-col').first().locator('.match-btn:not(.done)', { hasText: ex(p.r) }).first().click();
      await page.locator('.match-col').nth(1).locator('.match-btn:not(.done)', { hasText: ex(p.e) }).first().click();
      await page.waitForTimeout(80);
    }
    await page.waitForTimeout(500);
    return true;
  } else if (t === 'speak' || t === 'shadow') {
    await click('.mic'); await page.waitForTimeout(700); await click('.mic');
    await page.waitForSelector('.rate', { timeout: 8000 });
    await shot('05-speak');
    await click(makeMistake ? '.rate.again' : '.rate.good');
    if (makeMistake) await click('.banner .btn');
    return true;
  } else if (t === 'dlg_roleplay') {
    for (let i = 0; i < 200; i++) {
      if (await page.locator('.lesson-foot .btn:has-text("Continue")').count()) { await click('.lesson-foot .btn:has-text("Continue")'); return true; }
      if (await page.locator('.lesson-foot .mic').count()) { await click('.lesson-foot .mic'); await page.waitForTimeout(500); await click('.lesson-foot .mic'); await page.waitForSelector('.lesson-foot .btn:has-text("Next")', { timeout: 8000 }); await click('.lesson-foot .btn:has-text("Next")'); }
      await page.waitForTimeout(400);
    }
    throw new Error('roleplay did not finish');
  } else throw new Error('unknown type ' + t);
  await click('.lesson-foot .btn:has-text("Check")');
  await page.waitForSelector('.banner');
  if (makeMistake) { await shot('04-wrong-banner'); const bad = await page.locator('.banner.bad').count(); if (!bad) throw new Error('expected red banner'); }
  else { const good = await page.locator('.banner.good').count(); if (!good) throw new Error('expected green banner for ' + t + ' ' + ex.r); }
  await click('.banner .btn');
  return true;
}

async function playSession(label, mistakeAt = -1) {
  let n = 0, types = new Set();
  while (await page.locator('.lesson-screen').count()) {
    const t = await page.evaluate(() => window.__boloEx?.type);
    types.add(t);
    if (n === 3) await shot('03-' + label + '-' + t);
    const mistake = n === mistakeAt && !['intro', 'dlg_listen', 'match', 'dlg_roleplay'].includes(t);
    if (n === mistakeAt && !mistake) mistakeAt++;
    await playExercise(mistake);
    n++;
    if (n > 60) throw new Error('session too long');
  }
  console.log(`${label}: ${n} steps, types: ${[...types].join(', ')}`);
  // celebration screens
  for (let i = 0; i < 4 && await page.locator('.celebrate').count(); i++) {
    if (i === 0) await shot('06-' + label + '-complete');
    await page.locator('.celebrate .btn').click(); await page.waitForTimeout(300);
  }
}

// Lesson 1, level 1 with one mistake
await click('.node.current');
await click('.node-pop .btn');
await page.waitForSelector('.lesson-screen');
await playSession('lesson1', 4);
// Level 2
await click('.node.current'); await click('.node-pop .btn');
await playSession('lesson1-L2');
const state1 = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('bolo'); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('state'); g.onsuccess = () => res(g.result); }; }));
console.log('after 2 sessions: xp', state1.xp.total, 'streak', state1.streak.count, 'lesson level', state1.lessons.u1l1?.level, 'srs items', Object.keys(state1.srs).length);
await shot('07-path-after');

// Jump straight to a dialogue via practice replay is gated; play dialogue by unlocking path quickly: run lesson 2 twice, open chest, lesson 3 twice, dialogue
for (const step of ['lesson', 'lesson', 'chest', 'lesson', 'lesson', 'dialogue']) {
  await click('.node.current');
  if (step === 'chest') { await page.waitForSelector('.celebrate'); await shot('08-chest'); await click('.celebrate .btn'); continue; }
  await click('.node-pop .btn');
  await playSession(step);
}

// Guidebook
await click('.guide-btn'); await page.waitForSelector('.guidebook'); await shot('09-guidebook'); await click('.guidebook .icon-btn');
// Practice
await click('.nav-btn:has-text("Practice")'); await shot('10-practice');
await click('.practice-card:has-text("Smart review")'); await playSession('review');
// Phrasebook search
await click('.nav-btn:has-text("Phrases")'); await page.fill('input.search', 'shukria'); await page.waitForTimeout(200);
const hits = await page.locator('.pb-row').count(); console.log('phrasebook hits for "shukria":', hits); await shot('11-phrasebook');
// Profile
await click('.nav-btn:has-text("Profile")'); await shot('12-profile');

console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'No console errors');
await browser.close();
process.exit(errors.length ? 1 : 0);
