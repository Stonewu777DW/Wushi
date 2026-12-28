// Signs in to the local build and screenshots each path at phone width: node dev/local/shot.mjs <out dir> <path>...
// SHOT_USER picks the account (default stone).
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const [out, ...paths] = process.argv.slice(2);
const APP = 'http://localhost:54321';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 2 });
page.on('pageerror', (e) => console.log('page error:', e.message));
page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text().slice(0, 300)));
await page.goto(`${APP}/sign-in`);
await page.getByPlaceholder('Username').fill(process.env.SHOT_USER ?? 'stone');
await page.getByPlaceholder(/^Password/).fill('password');
await page.getByText('Sign in', { exact: true }).last().click();
await page.waitForURL((u) => !u.pathname.includes('sign-in'));
for (const p of paths) {
  await page.goto(APP + p);
  await page.waitForTimeout(1500);
  const file = `${out}/${p.replace(/^\/|\?.*$/g, '').replaceAll('/', '-') || 'index'}.png`;
  await page.screenshot({ path: file });
  console.log(file);
}
await browser.close();
