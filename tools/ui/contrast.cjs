// Readability audit: every piece of text on every interface screen, measured against the pixels really behind it.
//   npx vite --port 5470 --strictPort &   then   node tools/ui/contrast.cjs [http://localhost:5470] [out-dir] [screen,screen]
// Contrast is WCAG's, from the text's colour to the background pixels that suit it worst (a tenth of them may be worse).
// 4.5 is the floor for body text, 3 for text of 18.5 px bold / 24 px and up.
// Icons: a fifth of the pixels an icon paints must stand 3:1 off what lies behind them.
// Edges: a pressable plate must show a 3:1 step on at least three of its four sides.
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://localhost:5470', out = process.argv[3] || '/tmp', only = process.argv[4]?.split(',');
const SCREENS = {
  keystone: 's=keystone&ks=splinter,echo,hydralaw&at=9', draft: 's=draft&at=9', 'draft-relics': 's=draft&cards=relic:hydra,part:element:frost,relic:whetstone&at=9', road: 's=road&at=9',
  hud: 's=hud', wave: 's=wave', tower: 's=tower', forge: 's=forge', boss: 's=boss', guide: 's=book', guidelist: 's=book&ch=runes', guidesearch: 's=book&q=how%20do%20i%20hit%20flyers', guidefoe: 's=book&p=foe:boss', guideempty: 's=book&q=qqqzzz', foundry: 's=foundry',
  settings: 's=settings', menu: 's=menu', maps: 's=maps', third: 's=defeat&save=third', gift: 's=defeat&save=third&got=master:pyre', danger: 's=maps&save=veteran', defeat: 's=defeat&at=9', victory: 's=victory&at=9', inspect: 's=inspect&kind=boss', defeatmore: 's=defeat&details=1', victorymore: 's=victory&details=1', homeland: 's=homeland&home=hellgate',
  goals: 's=foundry&tab=goals&save=veteran', goalsnew: 's=foundry&tab=goals', goalsdone: 's=foundry&tab=goals&save=veteran&done=1', looks: 's=foundry&tab=goals&save=veteran&look=1', goalnews: 's=wave&news=gold&lv=3',
};
(async () => {
  const b = await chromium.launch(); let bad = 0; const shape = { icons: 0, plates: 0 };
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
      const shapes = await p.evaluate(() => {
        const box = (n) => { const x = n.getBoundingClientRect(); return { x: x.left, y: x.top, w: x.width, h: x.height, cls: (n.className + ' in ' + (n.parentElement?.className || n.parentElement?.id)).slice(0, 60) }; };
        const seen = (n) => { const x = n.getBoundingClientRect(); if (x.width < 10 || x.left < 8 || x.top < 8 || x.right > innerWidth - 8 || x.bottom > innerHeight - 8 || n.closest('[disabled], [class*=locked]')) return false;
          let op = 1; for (let q = n; q; q = q.parentElement) { const c = getComputedStyle(q); if (c.visibility === 'hidden') return false; op *= +c.opacity; } if (op < 0.35) return false;
          const t = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2); return !!t && (n.contains(t) || t.contains(n)); };
        return { icons: [...document.querySelectorAll('.gi')].filter(seen).map(box), plates: [...document.querySelectorAll('button.btn, button.tog, .seg, .sw i')].filter((n) => seen(n) && (n.tagName !== 'BUTTON' || getComputedStyle(n).borderImageSource !== 'none')).map(box) };
      });
      await p.addStyleTag({ content: '.gi{visibility:hidden!important}' });
      const bare = (await p.screenshot()).toString('base64');
      const faint = await p.evaluate(async ({ bg, bare, shapes }) => {
        const load = async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0); return g; };
        const A = await load(bg), B = await load(bare), lin = (v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        const lum = (g, x, y, w, h) => { const d = g.getImageData(x | 0, y | 0, Math.max(1, w | 0), Math.max(1, h | 0)).data, r = []; for (let j = 0; j < d.length; j += 4) r.push(0.2126 * lin(d[j]) + 0.7152 * lin(d[j + 1]) + 0.0722 * lin(d[j + 2])); return r; };
        const cr = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        const icons = shapes.icons.map((o) => { const a = lum(A, o.x, o.y, o.w, o.h), b = lum(B, o.x, o.y, o.w, o.h), c = a.map((v, i) => cr(v, b[i])).filter((v) => v > 1.15).sort((x, y) => y - x); return { ...o, c: c.length ? c[Math.floor(c.length * 0.2)] : 1 }; }).filter((o) => o.c < 3);
        const mid = (l) => l.sort((x, y) => x - y)[l.length >> 1];
        const plates = shapes.plates.map((o) => { // a strip across the middle of each side: the brightest or darkest line of the rim against the ground outside
          const cx = o.x + o.w / 2 - 4, cy = o.y + o.h / 2 - 4, side = (f) => { const out = mid(f(-5).concat(f(-6))); return Math.max(...[-2, -1, 0, 1, 2, 3, 4, 5, 6].map((k) => cr(mid(f(k)), out))); };
          const s = [side((k) => lum(B, cx, o.y + k, 8, 1)), side((k) => lum(B, cx, o.y + o.h - 1 - k, 8, 1)), side((k) => lum(B, o.x + k, cy, 1, 8)), side((k) => lum(B, o.x + o.w - 1 - k, cy, 1, 8))].sort((x, y) => y - x); return { ...o, c: s[2] }; }).filter((o) => o.c < 3);
        return { icons, plates };
      }, { bg, bare, shapes });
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
      for (const [k, l] of Object.entries(faint)) { shape[k] += l.length; console.log(`  ${k}: ${shapes[k].length}, ${l.length} too faint`); const s = new Set(); for (const o of l.sort((x, y) => x.c - y.c)) if (!s.has(o.cls)) { s.add(o.cls); console.log(`    ${o.c.toFixed(1)}  ${o.cls}  at ${o.x | 0},${o.y | 0}`); } }
    } catch (e) { console.log(`\n${name}: ${String(e).slice(0, 120)}`); }
    await p.close();
  }
  await b.close(); console.log(`\n${bad} texts, ${shape.icons} icons and ${shape.plates} edges under the floor`);
})();
