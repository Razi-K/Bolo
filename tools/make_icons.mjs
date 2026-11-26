// Renders the PWA icons from the mascot SVG using Playwright (node tools/make_icons.mjs)
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { mascot } from '../js/mascot.js';
import { fileURLToPath } from 'url';
import path from 'path';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'icons');
const browser = await chromium.launch();
const page = await browser.newPage();
async function render(size, file, pad) {
  const inner = Math.round(size * (1 - pad * 2));
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;background:linear-gradient(160deg,#FFF6E0,#FFE3A3)">${mascot('happy', inner)}</body></html>`);
  await page.screenshot({ path: path.join(dir, file) });
}
await render(180, 'apple-touch-icon.png', 0.06);
await render(192, 'icon-192.png', 0.06);
await render(512, 'icon-512.png', 0.06);
await render(512, 'icon-512-maskable.png', 0.16);
await browser.close();
console.log('icons written');
