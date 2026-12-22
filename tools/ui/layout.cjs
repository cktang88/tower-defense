// Does the interface still fit? Every screen at every interface size and at four window sizes: nothing you can press is
// covered, cut off by the window or smaller than 28 px.
// At 85%, which a player picks to make things smaller, the floor is 24 px. What lies under an open screen does not count.
//   npx vite --port 5470 --strictPort &   then   node tools/ui/layout.cjs [http://localhost:5470] [screen,screen]
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://localhost:5470', only = process.argv[3]?.split(',');
const SCREENS = { hud: 's=hud', cornermenu: 's=wave', wave: 's=wave', tower: 's=tower', boss: 's=boss', inspect: 's=inspect&kind=boss', forge: 's=forge', draft: 's=draft&at=9', settings: 's=settings', menu: 's=menu', maps: 's=maps', third: 's=defeat&save=third', gift: 's=defeat&save=third&got=master:pyre', danger: 's=maps&save=veteran', guide: 's=book', guidelist: 's=book&ch=towers', guidesearch: 's=book&q=how%20do%20i%20hit%20flyers', guidefoe: 's=book&p=foe:boss', foundry: 's=foundry', goals: 's=foundry&tab=goals&save=veteran', defeat: 's=defeat&at=9', victory: 's=victory&at=9' };
(async () => {
  const b = await chromium.launch(); let bad = 0;
  for (const [name, q] of Object.entries(SCREENS)) {
    if (only && !only.includes(name)) continue;
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
    try {
      await p.goto(`${base}/tools/ui/preview.html?${q}`, { waitUntil: 'load', timeout: 90000 }); await p.waitForFunction('window.__ready', { timeout: 60000 });
      if (name === 'cornermenu') await p.evaluate(() => window.ui.toggleMenu()); // the corner's small menu
      for (const [W, H] of [[1280, 720], [1920, 1080], [1440, 900], [960, 540]]) for (const z of [0.85, 1, 1.15, 1.3]) {
        if (W < 1000 && z > 1) continue; // a small window at a larger size: the player picked one or the other
        await p.setViewportSize({ width: W, height: H });
        await p.evaluate((z) => { const u = window.ui; u.game.meta.settings.uiScale = z; u.applyScale(); u.render(); }, z); await p.waitForTimeout(250);
        const l = await p.evaluate(() => {
          const r = [];
          for (const n of document.querySelectorAll('button, [data-act], [data-ia]')) {
            const x = n.getBoundingClientRect(), c = getComputedStyle(n); if (n.disabled || x.width < 2 || c.visibility === 'hidden' || c.pointerEvents === 'none' || n.matches('[data-screen], .modal')) continue;
            let op = 1, clip = null; for (let q = n.parentElement; q; q = q.parentElement) { const s = getComputedStyle(q); op *= +s.opacity; if (!clip && /auto|scroll|hidden/.test(s.overflowY)) clip = q.getBoundingClientRect(); } if (op < 0.35) continue;
            const id = `${(n.dataset.act || n.dataset.ia || n.className).slice(0, 18)}:${(n.dataset.arg || n.textContent.trim()).slice(0, 18)}`, cx = x.left + x.width / 2, cy = x.top + x.height / 2;
            if (clip && clip.height < innerHeight - 4 && (cy < clip.top || cy > clip.bottom)) continue; // scrolled away
            if (x.left < -1 || x.top < -1 || x.right > innerWidth + 1 || x.bottom > innerHeight + 1) { r.push(`off the window  ${id}`); continue; }
            if (Math.min(x.width, x.height) < (window.ui.game.meta.settings.uiScale < 1 ? 23.5 : 27.5) && c.display !== 'inline') r.push(`small ${x.width | 0}x${x.height | 0}  ${id}`);
            const t = document.elementFromPoint(cx, cy); if (t && !n.contains(t) && !t.contains(n) && !(((o) => o && !o.contains(n))(t.closest('#book, [data-screen], .modal, #forge, .cmenu')))) r.push(`covered by ${(t.id || t.className || t.tagName).toString().slice(0, 24)}  ${id}`);
          }
          return r;
        });
        bad += l.length; if (l.length) console.log(`${name} ${W}x${H} at ${Math.round(z * 100)}%: ${l.length}\n   ${[...new Set(l)].slice(0, 6).join('\n   ')}`);
      }
    } catch (e) { bad++; console.log(`${name}: ${String(e).slice(0, 160)}`); }
    await p.close();
  }
  await b.close(); console.log(`${bad} controls do not fit`);
})();
