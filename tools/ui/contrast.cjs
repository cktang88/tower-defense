// Readability audit: every piece of text on every interface screen, measured against the pixels really behind it.
//   npx vite --port 5470 --strictPort &   then   node tools/ui/contrast.cjs [http://localhost:5470] [out-dir] [screen,screen]
// Contrast is WCAG's, from the text's colour to the background pixels that suit it worst (a tenth of them may be worse).
// 4.5 is the floor for body text, 3 for text of 18.5 px bold / 24 px and up.
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://localhost:5470', out = process.argv[3] || '/tmp', only = process.argv[4]?.split(',');
const SCREENS = {
  keystone: 's=keystone&ks=splinter,echo,hydralaw&at=9', draft: 's=draft&at=9', 'draft-relics': 's=draft&cards=relic:hydra,part:element:frost,relic:whetstone&at=9', road: 's=road&at=9',
  hud: 's=hud', wave: 's=wave', tower: 's=tower', forge: 's=forge', boss: 's=boss', codex: 's=codex', enemies: 's=codex&ctab=enemies', foundry: 's=foundry',
  settings: 's=settings', help: 's=help', menu: 's=menu', maps: 's=maps', defeat: 's=defeat&at=9', victory: 's=victory&at=9', inspect: 's=inspect&kind=boss&itab=lore', defeatmore: 's=defeat&details=1', victorymore: 's=victory&details=1', homeland: 's=homeland&home=hellgate',
  goals: 's=foundry&tab=goals&save=veteran', goalsnew: 's=foundry&tab=goals', goalsdone: 's=foundry&tab=goals&save=veteran&done=1', looks: 's=foundry&tab=goals&save=veteran&look=1', goalnews: 's=wave&news=gold&lv=3',
};
(async () => {
  const b = await chromium.launch(); let bad = 0;
  for (const [name, query] of Object.entries(SCREENS)) {
    if (only && !only.includes(name)) continue;
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
    try {
      await p.goto(`${base}/tools/ui/preview.html?${query}`, { waitUntil: 'load', timeout: 90000 });
      await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(2500);
      await p.addStyleTag({ content: '*,*::before,*::after{animation-play-state:paused!important;transition:none!important}' });
      await p.screenshot({ path: `${out}/ui-${name}.png` });
      const items = await p.evaluate(() => {
        const r = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) {
          const s = n.textContent.trim(), e = n.parentElement; if (s.length < 2 || !e) continue;
          const c = getComputedStyle(e); if (c.visibility === 'hidden' || c.display === 'none') continue;
          let op = 1; for (let q = e; q; q = q.parentElement) op *= +getComputedStyle(q).opacity;
          const g = document.createRange(); g.selectNodeContents(n); const x = g.getBoundingClientRect();
          if (op < 0.35 || x.width < 4 || x.height < 6 || x.left < 0 || x.top < 0 || x.right > innerWidth || x.bottom > innerHeight) continue;
          const top = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2); if (top && !e.contains(top) && !top.contains(e)) continue;
          r.push({ s: s.slice(0, 46), color: c.color, op, size: parseFloat(c.fontSize), bold: +c.fontWeight >= 600, cls: String(e.className?.baseVal ?? e.className).slice(0, 30) || e.tagName.toLowerCase(), x: x.left, y: x.top, w: x.width, h: x.height });
        }
        return r;
      });
      await p.addStyleTag({ content: '*{color:transparent!important;text-shadow:none!important;-webkit-text-fill-color:transparent!important}' });
      const bg = (await p.screenshot()).toString('base64');
      const res = await p.evaluate(async ({ bg, items }) => {
        const i = new Image(); i.src = 'data:image/png;base64,' + bg; await i.decode();
        const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0);
        const lin = (v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4, L = (a, b, d) => 0.2126 * lin(a) + 0.7152 * lin(b) + 0.0722 * lin(d);
        const t = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        return items.map((o) => {
          t.clearRect(0, 0, 1, 1); t.fillStyle = o.color; t.fillRect(0, 0, 1, 1); const [r, gg, bb, a] = t.getImageData(0, 0, 1, 1).data, k = (a / 255) * o.op;
          const d = g.getImageData(o.x | 0, o.y | 0, Math.max(1, o.w | 0), Math.max(1, o.h | 0)).data, cs = [];
          for (let j = 0; j < d.length; j += 4) { const m = (f, h) => f * k + h * (1 - k), lt = L(m(r, d[j]), m(gg, d[j + 1]), m(bb, d[j + 2])), lb = L(d[j], d[j + 1], d[j + 2]); cs.push((Math.max(lt, lb) + 0.05) / (Math.min(lt, lb) + 0.05)); }
          cs.sort((x, y) => x - y); return { ...o, c: cs[Math.floor(cs.length * 0.1)] };
        });
      }, { bg, items });
      const fail = res.filter((o) => o.c < (o.size >= 24 || (o.bold && o.size >= 18.5) ? 3 : 4.5)).sort((x, y) => x.c - y.c);
      bad += fail.length; console.log(`\n${name}: ${res.length} texts, ${fail.length} too faint`);
      const seen = new Set(); for (const o of fail) { const k = o.cls + o.color; if (seen.has(k)) continue; seen.add(k); console.log(`  ${o.c.toFixed(1)}  ${o.size}px ${o.color}  .${o.cls}  "${o.s}"`); }
    } catch (e) { console.log(`\n${name}: ${String(e).slice(0, 120)}`); }
    await p.close();
  }
  await b.close(); console.log(`\n${bad} texts under the floor`);
})();
