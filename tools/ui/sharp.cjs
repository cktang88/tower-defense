// Is any picture drawn larger than it is? Every screen of the interface at 1920x1080 and 2560x1440, on plain and on dense screens:
// each background, border, mask and <img> is compared with the pixels of the file the browser took. A soft picture is what a player
// calls low resolution. The sizes are written to tests/drawn.json, and tests/sharp-pictures.test.ts holds every file against them.
//   npx vite --port 5470 --strictPort &   then   node tools/ui/sharp.cjs [http://localhost:5470] [screen,screen]
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const base = process.argv[2] || 'http://localhost:5470', only = process.argv[3]?.split(','), FILE = path.join(__dirname, '../../tests/drawn.json');
const SCREENS = require('./screens.json');
const look = async () => {
  const out = {}, dpr = devicePixelRatio, size = async (u) => { const i = new Image(); i.src = u; await i.decode().catch(() => {}); return [i.naturalWidth, i.naturalHeight]; };
  const pick = (v) => { // the file of an image-set() that this screen gets
    const set = [...v.matchAll(/url\("([^"]+)"\)\s+([\d.]+)dppx/g)].map((m) => [m[1], +m[2]]).sort((a, b) => a[1] - b[1]);
    return set.length ? [(set.find((s) => s[1] >= dpr) ?? set.at(-1))].map(([u, k]) => [u, k]) : [...v.matchAll(/url\("([^"]+)"\)/g)].map((m) => [m[1], 1]);
  };
  const layers = (v) => { let d = 0, at = 0; const out = []; for (let i = 0; i < v.length; i++) { if (v[i] === '(') d++; else if (v[i] === ')') d--; else if (v[i] === ',' && !d) { out.push(v.slice(at, i)); at = i + 1; } } return [...out, v.slice(at)]; };
  const note = async (u, drawn, k = 1) => { if (!/assets\//.test(u) || /^data:/.test(u)) return; const [w] = await size(u), n = u.replace(/^.*assets\//, '').replace(/\?.*/, ''); if (w && drawn > 1) out[n] = Math.max(out[n] ?? 0, Math.round(drawn * dpr)); void k; };
  for (const el of document.querySelectorAll('*')) for (const p of [null, '::before', '::after']) {
    const c = getComputedStyle(el, p); if (p && c.content === 'none') continue; if (c.display === 'none' || c.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight) continue;
    const z = p ? r.width / (el.offsetWidth || r.width) : r.width / (el.offsetWidth || r.width), bw = p ? parseFloat(c.width) || 0 : el.offsetWidth || r.width, bh = p ? parseFloat(c.height) || 0 : el.offsetHeight || r.height;
    if (el.tagName === 'IMG' && !p) { const [w, h] = [el.naturalWidth, el.naturalHeight]; if (w) await note(el.currentSrc, c.objectFit === 'cover' ? Math.max(r.width, r.height * w / h) : r.width); continue; }
    for (const [img, sz] of [[c.backgroundImage, c.backgroundSize], [c.maskImage, c.maskSize]]) {
      if (!img || img === 'none') continue; let k = -1; const big = /\/(big|towers)\//.test(layers(img)[0]); // the small file under a large one only fills the moment until that is there
      for (const layer of layers(img)) {
        k++; const [f] = pick(layer); if (!f) continue; if (k && big) continue; const [w, h] = await size(f[0]); if (!w) continue;
        const s = (sz.split(/,\s*/)[k % sz.split(/,\s*/).length] || 'auto').trim(), [a, b = 'auto'] = s.split(' '), px = (v, full) => (v.endsWith('%') ? (parseFloat(v) / 100) * full : v.endsWith('px') ? parseFloat(v) : NaN);
        let d = s === 'cover' ? Math.max(bw, (bh * w) / h) : s === 'contain' ? Math.min(bw, (bh * w) / h) : px(a, bw); if (Number.isNaN(d)) { const q = px(b, bh); d = Number.isNaN(q) ? w / f[1] : (q * w) / h; }
        await note(f[0], d * z);
      }
    }
    const [f] = pick(c.borderImageSource || ''); if (f) { const [w] = await size(f[0]), s = c.borderImageSlice.split(' ').filter((x) => x !== 'fill'), left = s[3] ?? s[1] ?? s[0], bwid = c.borderImageWidth.split(' '), lw = bwid[3] ?? bwid[1] ?? bwid[0]; const cut = left.endsWith('%') ? (parseFloat(left) / 100) * w : parseFloat(left), wide = lw.endsWith('px') ? parseFloat(lw) : (parseFloat(lw) || 1) * parseFloat(c.borderLeftWidth); if (cut > 0 && wide > 0) await note(f[0], (wide / cut) * w * z); }
  }
  return out;
};
(async () => {
  const b = await chromium.launch(), max = only && fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {};
  for (const dpr of [1, 2]) {
    const ctx = await b.newContext({ deviceScaleFactor: dpr, viewport: { width: 1920, height: 1080 } });
    for (const [name, q] of Object.entries(SCREENS)) {
      if (only && !only.includes(name)) continue;
      const p = await ctx.newPage();
      try {
        await p.goto(`${base}/tools/ui/preview.html?${q}`, { waitUntil: 'load', timeout: 90000 }); await p.waitForFunction('window.__ready', { timeout: 60000 });
        for (const [W, H] of [[1920, 1080], [2560, 1440]]) {
          await p.setViewportSize({ width: W, height: H }); await p.evaluate(() => { window.ui.applyScale(); window.ui.render(); }); await p.waitForTimeout(400);
          for (const [n, d] of Object.entries(await p.evaluate(look))) { const m = (max[n] ??= [0, 0, '', '']); if (d > m[dpr - 1]) { m[dpr - 1] = d; m[dpr + 1] = `${name} ${W}x${H}`; } }
        }
      } catch (e) { console.log(`${name}: ${String(e).slice(0, 200)}`); process.exitCode = 1; }
      await p.close();
    }
    await ctx.close();
  }
  await b.close(); fs.writeFileSync(FILE, `{\n${Object.keys(max).sort().map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(max[k])}`).join(',\n')}\n}\n`); console.log(`${Object.keys(max).length} pictures measured`);
})();
