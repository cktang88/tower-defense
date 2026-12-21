// Headless screenshot helper: node scripts/shot.mjs <url> <out.png> [waitMs] [w] [h]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const [url, out, wait = '4000', w = '960', h = '540'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
const t0 = Date.now();
await page.goto(url);
await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 }).catch(() => logs.push('[shot] __ready timeout'));
await page.waitForTimeout(+wait);
if (process.env.EVAL) console.log('eval:', JSON.stringify(await page.evaluate(process.env.EVAL)));
await page.screenshot({ path: out });
console.log(`[shot] ${out} in ${Date.now() - t0}ms`);
console.log(logs.slice(-25).join('\n'));
await browser.close();
