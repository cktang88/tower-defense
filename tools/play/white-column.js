// Stages the late battle in which a white column bleached a tower and part of the road (docs/play-findings.md, "The white column").
// Paste it into the console of a running game, or give it to the screenshot tool:
//   PRE="$(cat tools/play/white-column.js)" EVAL="lateBattle(43)" node scripts/shot.mjs "http://localhost:<port>/?seed=3&quality=high" out.png 9000 1280 720
// `lateBattle(sec)` starts wave 16 and plays on to that second; call it again with a later second to go on.
// Skipping makes the next pictures far too bright: to judge the light, let the game run by itself for two seconds after the last call.
(() => {
  const PATHS = { beam: 'lens prism solarlance', arc: 'overvolt conductor thunderhead', harpoon: 'barbs winch whaler', nova: 'widepulse resonantpulse heartquake', mine: 'shapedcharge clustermine minefield',
    summon: 'pack brood alpha', meteor: 'starfall crater extinction', boulder: 'longchute ironbound landslide', spring: 'longlever counterweight twinplates', wrecker: 'flywheel deadweight twinballs', cannon: 'heavyshot clustershell siegebreaker' };
  const AT = [['beam', 'fire', 12, -39], ['beam', 'fire', 8, -38], ['arc', 'lightning', -17, -53], ['arc', 'lightning', -9, -38], ['harpoon', 'fire', 18, -53], ['harpoon', 'fire', -26, -40], ['nova', 'fire', -11, -26],
    ['mine', 'fire', 12, -23], ['summon', 'frost', -4, -26], ['meteor', 'fire', 4, -43], ['boulder', 'fire', 22, -30], ['spring', 'fire', -24, -29], ['wrecker', 'fire', 4, -24], ['cannon', 'fire', 4, -39]];
  const app = window.app; let at = -1;
  app.beginRun({ seed: 3, layout: 2 }); // The Quarry
  window.lateBattle = (sec) => {
    const g = app.game, w = g.world, out = [];
    if (at < 0) {
      g.run.draft = null; g.run.phase = 'build'; w.gold = 90000; w.lives = 5000;
      for (const [d, element, x0, z0] of AT) {
        g.run.unlocked.add('delivery:' + d); let spot = null;
        for (let r = 0; r < 14 && !spot; r++) for (let k = 0; k < 24 && !spot; k++) { const x = x0 + Math.cos(k * 0.262) * r, z = z0 + Math.sin(k * 0.262) * r; if (g.canPlace(x, z)) spot = [x, z]; }
        const t = spot && g.placeTower({ delivery: d, element, mods: [], when: 'none', what: 'nova' }, ...spot);
        if (!t) { out.push('no room: ' + d); continue; }
        for (let n = 0; n < 12 && t.level < 10; n++) g.buyLevel(t.id);
        for (const id of PATHS[d].split(' ')) g.chooseSpec(t.id, id);
      }
      g.run.wave = 15; g.run.plan = g.planFor(16, g.run.seed); g.startWave(); at = 0;
    }
    app.ui.state.selected = null; w.lives = 5000;
    if (sec > at) { app.advance(sec - at); at = sec; }
    return [...out, 'wave ' + g.run.wave, g.run.phase, w.towers.map((t) => t.recipe.delivery + t.level + ':' + (t.specs ?? []).length).join(' ')];
  };
  return 'ready';
})()
