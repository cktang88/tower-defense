import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [url, out, w='320', h='180', t='500'] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h } }); const logs=[];
p.on('console', m => logs.push(m.text().slice(0,300))); p.on('pageerror', e => logs.push('ERR '+e.message));
await p.goto(url); const t0=Date.now();
while (Date.now()-t0 < +t*1000) { const r = await p.evaluate(() => window.__bench?.text ?? null).catch(()=>null); if (r) { console.log(r); break; } await new Promise(r=>setTimeout(r,3000)); if ((Date.now()-t0)%30000<3100) console.log(await p.evaluate(()=>[...document.body.children].at(-1)?.textContent?.slice(0,120)).catch(e=>e.message)); }
await p.setViewportSize({width:1280,height:720}).catch(()=>{}); await p.screenshot({ path: out, timeout: 120000 }).catch(e=>console.log(e.message)); console.log(logs.slice(-8).join('\n')); await b.close();
