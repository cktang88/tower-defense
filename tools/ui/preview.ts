// UI-only harness: the real Game sim + DOM UI over a still of the battlefield, no 3D renderer (rung 2 for the UI).
//   npx vite --port <p> --strictPort   then   node scripts/shot.mjs "http://localhost:<p>/tools/ui/preview.html?s=hud&scale=1" out.png 800 1280 720
// ?s= menu | maps | hud | wave | tower | forge | draft | road | keystone | evo | boss | codex | foundry | settings | help | defeat | victory
//      | inspect (?kind=boss&itab=wounds|defences|kin) | homeland (?home=warrens|tuskhold|barrow|hellgate|anvilwrack) | book (?p=<page id>&ch=<chapter>&q=<search>, over any other screen too: s=hud&book=1)
//      | powers (?hand=smelter|b0  ?poor=1  ?press=tempest)
//      | report (the tower report after a wave: ?view= ?which= ?fold=1 ?heat=1 ?phase=build&sel=0&doing=1)
//   draft: ?cards=relic:hydra,part:element:frost,relic:whetstone   keystone: ?ks=splinter,echo,hydralaw   ?at=<sec> poses the reveal at that time
import '@fontsource/cinzel/500.css';
import '@fontsource/cinzel/700.css';
import '@fontsource/cinzel/900.css';
import { Game } from '../../src/game/game';
import { UI } from '../../src/ui/ui';
import { DEFAULT_RECIPES } from './preview-recipes';

{ const real = window.fetch.bind(window); window.fetch = (u, o) => real(typeof u === 'string' && u.startsWith('./assets/') ? u.slice(1) : u, o); } // this page lies two folders down: without it the guide's search never learns its words
const q = new URLSearchParams(location.search);
const s = q.get('s') ?? 'hud';
const bg = q.get('bg') ?? '/docs/screenshots/env-barrows.png';
(document.getElementById('app') as HTMLElement).style.backgroundImage = `url(${bg})`;
localStorage.clear();
const game = new Game();
game.meta.settings.uiScale = Number(q.get('scale') ?? 1);
game.meta.runs = Number(q.get('runs') ?? 5);
game.meta.news = 99; // s=news shows What's new
if (q.get('save')) await goalSave(q.get('save')!);
// ?steps=upgrade,tesla  a new player who has met just these (game/stages.ts); ?wave=2 the plan of wave 3; ?news=tesla an unlock card; ?pop=main the corner menu
if (q.has('steps')) { const { prog } = await import('../../src/game/meta'); prog(game.meta).steps = q.get('steps')!.split(',').filter(Boolean); }
game.newRun(3);
if (q.get('wave')) { game.newRun(3, { startWave: Number(q.get('wave')) + 1 }); }
if (q.get('news')) { const { give } = await import('../../src/game/stages'); give(game, q.get('news')!.split(',') as never); }
const ui = new UI(game, document.getElementById('ui')!);
await ui.fetchScreens(); // the game fetches them once its title stands
Object.assign(window, { game, ui });
if (q.get('at')) ui.fx.manual = true; // deterministic reveal: posed by ui.fx.seek() below
if (s !== 'evo') ui.fx.evolution = () => {}; // test builds would trigger it
const w = game.world, r = game.run;

function build(n: number) {
  let k = 0;
  for (let z = -40; z < 40 && k < n; z += 3) for (let x = -40; x < 40 && k < n; x += 3) {
    if (!game.canPlace(x, z)) continue;
    game.world.gold += 500;
    if (game.placeTower(DEFAULT_RECIPES[k % DEFAULT_RECIPES.length] ?? r.blueprints[k % r.blueprints.length], x, z)) k++;
  }
}
const w0 = () => game.world;
function run(sec: number) { for (let t = 0; t < sec; t += 0.05) game.update(0.05); }

/** a player's record: 'old' is a save from before the ladders (one full win), 'veteran' has many runs behind it */
async function goalSave(kind: string) {
  const { prog } = await import('../../src/game/meta'), { settle } = await import('../../src/game/goals'), m = game.meta;
  if (kind === 'old') {
    Object.assign(m, { bestWave: 21, wins: 1, totalKills: 44992, ascension: 1, essence: 7001, evolutions: ['stormgun'], achievements: ['Thousand Cuts'] });
    m.prog = { goals: ['reach4', 'reach8', 'law1', 'hoard', 'graves', 'reach12', 'reach15', 'victory', 'keystone4', 'shatter'], best: { wave: 21, shatters: 478, gold: 35900, heatWave: 0, kills: 44992, refractions: 0 }, takenKeystones: 17, lawsSworn: 2, mastersPlayed: ['engineer'],
      parts: ['delivery:meteor', 'element:gold', 'delivery:summon', 'mod:vortex', 'what:singularity', 'when:shatter'], keystones: ['siegelaw', 'horizon', 'gambler', 'regress', 'purist', 'usury', 'broodlaw'], masters: ['engineer', 'pyre', 'rime', 'usurer', 'voidwright', 'tinker'] } as never;
    prog(m);
  } else if (kind === 'danger') { const p = prog(m); m.wins = 1; p.rules.push('pacts'); // ?open=<step> ?pick=<step>
    p.deeds.danger = Number(q.get('open') ?? 1) - 1; p.danger = Number(q.get('pick') ?? 0);
  } else if (kind === 'third') { // two short lost runs lie behind; with ?s=defeat this is the end of the third
    const { recordRun } = await import('../../src/game/meta');
    for (const wave of [5, 7]) { m.runs++; recordRun(m, { wave, win: false, danger: 0, master: 'engineer', keystones: 0, laws: 0, tally: { shatters: 0, refractions: 0, fell: 0, warlords: 0, keystones: 0, melee: 0, win: false, danger: 0, master: 'engineer', layout: '0', feats: [], waves: wave - 1, kills: wave * 420, gold: wave * 330, damage: wave * 6e4, champions: wave - 3, combos: wave * 9, streak: wave - 2 } } as never, wave * 5); m.essence += wave * 5; }
  } else if (kind === 'veteran') {
    const p = prog(m);
    m.evolutions = Array.from({ length: 10 }, (_, k) => `e${k}`); m.wins = 9; m.essence = 640; p.rules.push('pacts'); p.danger = 5;
    p.deeds = { ...p.deeds, waves: 260, gold: 210e3, kills: 410e3, fell: 2100, combos: 9000, champions: 1300, warlords: 24, keystones: 61, melee: 1400, damage: 61e6, shatters: 5200, refractions: 1700, streak: 14, wins: 9, topWin: 4, danger: 5, masters: ['a', 'b', 'c'], layouts: ['1', '2', '3', '4', '5'], feats: ['greed', 'crowd', 'cleanact', 'sevenfold'] };
    settle(m, p, true); p.openings = 1; p.unseen = ['gold', 'wins'];
  }
}

ui.state.screen = 'game';
if (q.get('tab') && s === 'foundry') (await import('../../src/ui/meta')).metaState.foundryTab = q.get('tab') as 'goals';
if (q.get('look')) (await import('../../src/ui/goals')).goalState.fold = 'looks';
if (q.get('sel')) (await import('../../src/ui/goals')).goalState.sel = q.get('sel')!;
if (q.get('fold') && s === 'foundry') (await import('../../src/ui/goals')).goalState.fold = q.get('fold') as 'more';
if (q.get('done')) (await import('../../src/ui/goals')).goalState.fold = 'done';
if (s === 'menu') ui.state.screen = 'menu';
else if (s === 'plain') {}
// ?s=campaign&won=light,wings   ?s=level&level=shelf&at=2 (waves behind it) &end=win|lost|lost2 &do=<js with game, ui>
else if (s === 'campaign') { const { prog } = await import('../../src/game/meta'), { LEVEL_BY_ID, winLevel } = await import('../../src/game/levels'); prog(game.meta).steps ??= []; for (const id of (q.get('won') ?? '').split(',').filter(Boolean)) winLevel(game.meta, LEVEL_BY_ID[id], 17); ui.state.screen = 'campaign'; }
else if (s === 'level') {
  const { give } = await import('../../src/game/stages'), { prog } = await import('../../src/game/meta'); prog(game.meta).steps ??= [];
  game.newRun(3, { level: q.get('level')! }); const l = game.level!, n = Number(q.get('at') ?? 0), R = game.run;
  for (let k = 1; k <= n; k++) if (l.waves[k]?.gives) { R.opened = []; give(game, l.waves[k].gives!); }
  R.wave = n; R.plan = game.planFor(n + 1, 0); if (n) for (const [x, z] of l.sites ?? [[-4, -26], [0, -38]]) game.placeTower(R.blueprints[0], x, z);
  const e = q.get('end'); if (e) { R.wave = l.waves.length; game.world.lives = e === 'win' ? 17 : 0; R.phase = e === 'win' ? 'victory' : 'defeat'; if (e === 'lost2') game.losses[l.id] = 2; }
  if (!n && !e) ui.levelBegun();
}
else if (['foundry', 'settings', 'maps', 'news'].includes(s)) ui.state.screen = s as 'maps';
else {
  build(['hud', 'draft', 'road', 'keystone', 'evo'].includes(s) ? 3 : 8);
  w.gold = 1234; r.mana = 95;
  if (s === 'wave' || s === 'tower' || s === 'boss' || s === 'defeat') { game.startWave(); run(s === 'defeat' ? 1 : 12); }
  if (s === 'tower') { const t = w.towers[0]; t.level = q.get('calm') ? 2 : 3; t.xp = 20; t.heat = q.get('calm') ? 0 : 40; w.recompile(t); ui.state.selected = t.id; if (q.get('more')) setTimeout(() => (document.querySelector('[data-act=more]') as HTMLElement).click(), 300); r.cores = { splinter: 1, overdrive: 2 }; }
  if (s === 'forge') {
    // ?unlock=1 shows every rune; ?recipe=<json> and ?tab= set up a specific forge state
    if (q.get('unlock')) r.unlocked = new Set((await import('../../src/game/run')).ALL_PART_IDS);
    if (q.get('recipe')) r.blueprints[0] = { ...r.blueprints[0], ...JSON.parse(q.get('recipe')!) };
    ui.openForge({ kind: 'blueprint', index: 0 });
    const F = ui.state.forge!; if (q.get('tab')) { F.tab = q.get('tab') as 'mod'; if (q.get('free')) { F.walk = false; F.reach = 9; } } if (q.get('nums')) F.nums = true;
  }
  if (s === 'draft') { r.wave = 4; r.phase = 'draft'; r.draft = (await import('../../src/game/run')).rollDraft(3, 4, r.unlocked, r.relics, 0); }
  if (s === 'draft' && q.get('cards')) r.draft = q.get('cards')!.split(',').map((c) => { const [kind, ...id] = c.split(':'); return { kind, id: id.join(':'), amount: 300 } as never; });
  if (s === 'draft' && q.has('second')) { r.unlocked = new Set(['delivery:bolt', 'delivery:cannon', 'delivery:arc']); (await import('../../src/game/run')).addSeconds(r.draft!, 3, 4, 0, r.unlocked, r.unlocked); } // each card's second rune
  if (s === 'keystone') { r.wave = 5; r.phase = 'build'; r.keystoneFinds = 1; r.keystoneOffer = (q.get('ks') ?? 'splinter,echo,hydralaw').split(','); }
  if (s === 'gate') { const { LAYOUTS } = await import('../../src/sim/map'); game.newRun(3, { layout: LAYOUTS.findIndex((l) => l.gates) }); game.world.gold = 460; ui.askGate(); }
  if (s === 'road') { r.wave = 7; r.phase = 'draft'; r.draft = (await import('../../src/game/run')).rollRoads(3, 7); }
  if (s === 'inspect' || s === 'homeland') {
    const { Inspector, showHomeland } = await import('../../src/ui/screens');
    const { ENEMY_INDEX } = await import('../../src/sim/enemies');
    const kind = (q.get('kind') ?? 'boss') as keyof typeof ENEMY_INDEX;
    game.newRun(3, { startWave: 7 }); build(10); w.gold = 3456; game.startWave(); run(40);
    const W = game.world;
    let at = -1;
    for (let i = 0; i < W.eCount; i++) if (W.eAlive[i] && W.eType[i] === ENEMY_INDEX[kind] && (at < 0 || W.eDmgTaken[i] > W.eDmgTaken[at])) at = i;
    if (at < 0) for (let i = 0; i < W.eCount; i++) if (W.eAlive[i]) { at = i; break; }
    const insp = new Inspector(game, document.getElementById('ui')!);
    insp.inspect(at); run(2); insp.tab = (q.get('itab') ?? 'wounds') as 'wounds'; insp.update(1, true);
    document.getElementById('ui')!.classList.add('inspecting');
    if (s === 'homeland') showHomeland(q.get('home') ?? 'warrens', game);
    Object.assign(window, { insp });
  }
  if (s === 'boss') { game.newRun(3, { startWave: 7 }); build(10); w.gold = 3456; game.startWave(); run(40); }
  if (s === 'defeat' || s === 'victory') { w.lives = s === 'defeat' ? 0 : w.lives; r.phase = s; r.wave = s === 'defeat' ? 13 : 21; r.essence = 214; const third = q.get('save') === 'third';
    Object.assign(w.stats, { kills: 24821, damage: 8.4e6, biggestHit: 91240, maxOnScreen: 1180, fellToDeath: 742, shatters: 390, triggers: 5120, combos: 260, goldEarned: 18400 });
    ['fire', 'frost', 'lightning', 'arcane', 'poison'].forEach((e, i) => { w.stats.damageByElement[e as 'fire'] = [4, 1.9, 1.3, 0.8, 0.4][i] * 1e6; });
    w.towers.forEach((t, i) => { t.damageDealt = 3.1e6 / (i + 1); t.level = 9 - i; });
    w.towers.forEach((t, i) => w.led.hit(w.led.row(t.id), ['fire', 'frost', 'lightning', 'gravity', 'poison', 'arcane', 'gold'].indexOf(t.recipe.element), 3.1e6 / (i + 1), 0));
    if (q.get('details')) (ui as unknown as { endDetails: boolean }).endDetails = true;
    r.relics.push('whetstone', 'hydra');
    if (s === 'defeat' && !q.get('none')) w.through = [{ type: 0, path: 0, n: 14, lives: 14 }, { type: 2, path: 0, n: 3, lives: 6 }];
    // ?save= first | old | veteran: whose goals the run is added to
    const { recordRun } = await import('../../src/game/meta');
    if (q.get('danger')) r.danger = Number(q.get('danger')); // the run's step
    const t = game.tally(s === 'victory', s === 'defeat' ? 12 : 21);
    if (!third) r.recap = recordRun(game.meta, { wave: r.wave, win: s === 'victory', danger: r.danger, master: r.master, keystones: 4, laws: 0, tally: { ...t, warlords: s === 'victory' ? 4 : 1, champions: 180, keystones: 6, streak: 9, damage: 27e6 } }, 214);
    if (third) { r.wave = 8; r.essence = 41; Object.assign(w.stats, { kills: 3920, damage: 7.1e5, goldEarned: 3100 }); game.meta.runs++; game.meta.essence += 41;
      if (q.get('got')) (await import('../../src/ui/goals')).goalState.got = q.get('got')!;
      r.recap = recordRun(game.meta, { wave: 8, win: false, danger: 0, master: r.master, keystones: 1, laws: 0, tally: { ...t, waves: 7, kills: 3920, gold: 3100, damage: 7.1e5, champions: 6, keystones: 1, streak: 5, combos: 90 } } as never, 41); }
    if (q.get('first')) { const { LEVELS, SIEGE_AFTER, winLevel } = await import('../../src/game/levels'), { siegeOver } = await import('../../src/game/stages'), { prog } = await import('../../src/game/meta'); prog(game.meta).steps = []; for (const l of LEVELS.slice(0, SIEGE_AFTER)) winLevel(game.meta, l, 12); siegeOver(game.meta, false); } // ?s=defeat&first=1: the end of a first siege
    if (q.get('most')) { const { GOALS } = await import('../../src/game/goals'); r.recap.gains = GOALS.map((x) => ({ id: x.id, level: 1, reward: x.rewards[0], tool: false })); } // every goal rises at once: no run can win more
  }
  if (s === 'report') { // a real wave, fought to its end: ?view=damage|value|blueprint  ?which=-1 the whole run  ?heat=1 the legend  ?phase=build
    game.newRun(3, { startWave: 4 }); ui.render(); build(14); w0().towers.forEach((t, i) => { t.level = 3 + (i % 4); game.world.recompile(t); });
    for (let n = 0; n < 2; n++) { game.startWave(); game.speed = 3; for (let t = 0; t < 400 && game.run.phase === 'wave'; t += 0.05) { game.update(0.05); } if (n === 0) { ui.render(); ui.report.close(); if (game.run.phase === 'draft') game.skipDraft(); } }
    ui.render();
    if (q.get('phase')) { ui.report.close(); if (game.run.phase === 'draft') game.skipDraft(); game.run.keystoneOffer = null; ui.state.selected = q.get('sel') ? game.world.towers[Number(q.get('sel'))].id : null; if (q.get('sel')) ui.report.act('none', ''); }
    if (q.get('view')) ui.report.act('rp-view', q.get('view')!);
    if (q.get('fold')) { ui.report.act('rp-view', 'blueprint'); ui.render(); (document.querySelector('[data-act=rp-fold]') as HTMLElement).click(); }
    if (q.get('which')) ui.report.which = Number(q.get('which'));
    if (q.get('heat')) ui.report.act('rp-map', '');
    if (q.get('doing')) { ui.render(); (document.querySelector('[data-act=doing]') as HTMLElement).click(); }
  }
  if (s === 'hud') { r.relics.push('whetstone', 'hydra'); game.toast('Relic: Runic Whetstone', 'epic'); game.toast('Called early: +40 gold', 'good'); }
  // ?s=powers&hand=smelter|b0  every state of the bar at once; ?poor=1 an empty purse; ?press=<power> a press that is refused
  if (s === 'absorb') { // the card at the cursor while Absorb is aimed at a second tower, and how the bar looks then
    const { previewAbsorb } = await import('../../src/game/absorb'), { absorbCard } = await import('../../src/ui/powerbar'), { towerName } = await import('../../src/game/circuit-text');
    const [a, b] = [w.towers[0], w.towers[1]];
    a.recipe = { delivery: 'bolt', element: 'fire', element2: 'gold', mods: ['split', 'rapid'], when: 'hit', what: 'nova' } as never; b.recipe = { delivery: 'arc', element: 'lightning', mods: ['chain', 'multishot', 'giant'], when: 'kill', what: 'nova' } as never;
    a.level = 3; b.level = 5; b.cores = ['splinter']; b.specs = ['x']; w.recompileAll(); w.gold = 1234; ui.state.selected = a.id; ui.state.grafting = a.id;
    const el = document.createElement('div'); el.id = 'routetip'; el.className = 'aim'; el.style.left = '520px'; el.style.top = '150px';
    el.innerHTML = absorbCard(previewAbsorb(game, a.id, b.id)!, towerName(a), towerName(b)); ui.root.classList.add('tagged');
    document.getElementById('ui')!.appendChild(el);
  }
  if (s === 'powers') {
    const { takePower, takeTower } = await import('../../src/game/hand');
    game.startWave(); run(6);
    w.gold = q.get('poor') ? 60 : 130; r.mana = q.get('poor') ? 40 : 95;
    for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) w.eHp[i] = 1e9;
    run(8); r.mana = 100; game.castAbility(game.abilities[3], 0, 0); run(1.5); r.mana = 95;
    if (q.get('poor')) { w.gold = 40; r.mana = 40; }
    const hd = q.get('hand') ?? 'barricade';
    ui.tell(/^b\d$/.test(hd) ? takeTower(game, ui.state, Number(hd[1])) : takePower(game, ui.state, hd as 'smelter'));
    if (q.get('press')) ui.tell(takePower(game, ui.state, q.get('press') as 'smelter'));
  }
  // ?fresh=mod:explosive the rune in hand · ?slot=mod:1 an open socket · ?bag=1 the satchel
  for (const k of (q.get('own') ?? '').split(',').filter(Boolean)) r.unlocked.add(k);
  if (q.get('fresh')) { r.unlocked.add(q.get('fresh')!); game.fresh = q.get('fresh'); game.unseen.add(q.get('fresh')!); }
  if (q.get('slot') || q.get('bag')) { const R = (await import('../../src/ui/runes')).runeState; ui.render(); R.slot = q.get('slot') as never; R.satchel = !!q.get('bag'); }
  if (q.get('tip')) setTimeout(() => {
    const el = document.querySelector(q.get('tip')!) as HTMLElement;
    const b = el.getBoundingClientRect();
    el.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse', clientX: b.x + b.width / 2, clientY: b.y + b.height / 2 }));
    el.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: b.x + b.width / 2, clientY: b.y + b.height / 2 }));
  }, 300);
}
if (s === 'evo') setTimeout(() => ui.fx.evolution('Hydra Engine', 'Fracture shots split into hydras that split again.'), 200);
if (q.get('news')) r.news.push({ kind: 'goal', id: q.get('news')!, level: Number(q.get('lv') ?? 1) }); // the goal plaque of a run
if (q.get('banner')) ui.banner(q.get('banner')!, 'Ogres and shamans', 'boss');
ui.render();
if (q.get('at')) { await new Promise((r) => setTimeout(r, 300)); ui.fx.seek(Number(q.get('at'))); }
if (s === 'book' || q.get('book')) { // the Field Guide, a third of the enemies met
  if (q.get('met') !== '0') { const { prog } = await import('../../src/game/meta'), P = prog(game.meta); P.book = ['foe:goblin', 'foe:orc', 'foe:boss', 'ks:echo', 'ks:split', 'master:engineer']; P.bestiary = [412, 60, 0, 31, 4]; P.seenKeystones = ['split', 'echo']; }
  ui.guide(q.get('p') ?? '');
  if (q.get('ch')) document.querySelector<HTMLElement>(`#book [data-bk="ch"][data-arg="${q.get('ch')}"]`)!.click();
  if (q.get('q')) { const f = document.querySelector<HTMLInputElement>('#book input')!; f.value = q.get('q')!; f.dispatchEvent(new Event('input', { bubbles: true })); }
}
(window as unknown as { __ready: boolean }).__ready = true;
