// The opening levels: short battles that hand over one tool each. Plain data: the map and which of its roads exist, the
// waves written out, what is open, and the lines of advice. The game plays them with the sim of a long siege, but a
// level never touches the saved run, Essence, the run count or Goals.
import type { EnemyKind } from '../sim/enemies';
import type { BiomeId } from '../sim/map';
import { RUNES, type Recipe } from '../sim/components';
import type { ComboId } from '../sim/combos';
import type { StepId } from './stages';
import type { PowerId } from './powers';
import { ENEMY_INDEX, ENEMY_TYPES } from '../sim/enemies';
import { ALL_PART_IDS, saveMeta, type Meta } from './run';
import { prog } from './meta';
import { refreshLanes, type WavePlan } from '../sim/waves';

/** kind, how many, on which of the level's roads, first after s seconds, all out within s seconds, affix (sim/enemies.ts), health instead of the wave's */
export type Foes = [kind: EnemyKind, count: number, road: number, start: number, over: number, affix?: number, hp?: number];
export interface LevelWave {
  foes: Foes[];
  /** gold the whole wave is worth */
  pay: number;
  /** multiplies their health */
  hp: number;
  /** opened just before this wave, with its card */
  gives?: StepId[];
  /** the mana there is at least when it begins */
  mana?: number;
}
/** one line of advice; the first whose condition holds is said */
export interface LevelHint {
  /** said before and during this wave only (1 = the first); missing: always */
  wave?: number;
  when: 'empty' | 'placing' | 'rich' | /** its own tower may choose a path */ 'spec' | /** a rune is in one tower and not in the next */ 'again' | /** all are smashed, and the free one is spent */ 'gone:barricade' | /** the combination has happened here, or not yet */ `seen:${ComboId}` | `missing:${ComboId}` | /** the crystal's place is free */ 'crystal' | /** a boss stands behind his ward */ 'ward' | 'build' | 'fight' | 'upgrade' | 'forge' | 'forged' | /** a rune is at hand and a tower without one */ 'plain' | `use:${PowerId}` | `aim:${PowerId}`;
  text: string;
  /** of a spell: said again in every wave until it is cast there, because the battle is lost without it */
  every?: boolean;
  at?: string; spot?: [number, number];
}
export interface LevelDef {
  id: string; name: string;
  /** what the battle is about, in one sentence */
  line: string;
  /** what it teaches, in a few words, for the map. A combination is never named: finding it is the battle */
  teaches: string;
  layout: number; seed: number; roads: number[]; biome: BiomeId;
  /** the only places a tower can stand; missing: anywhere the ground allows */
  sites?: [number, number][];
  /** one more once the Prism is here, and only a Prism fits */
  crystal?: [number, number];
  hearts: number; gold: number; mana?: number;
  /** the Warlord's ward, as a share of his health (World.bossWard), at most 4: nobody shrugs off more than 80%; the first time it is up there is mana to break it */
  ward?: number;
  /** a smelter pays as if this many waves had been fought before */
  depth?: number;
  open: StepId[]; parts: string[]; rack: Recipe[];
  /** begins in the Forge, on this step, with a new tower */
  forge?: 'element';
  waves: LevelWave[];
  hints: LevelHint[];
  /** said when it is lost: what to do differently */
  lost: string; // <b> and <kbd> only
  /** what the end card says about a gift that has no line of its own */
  giftLine?: string;
  /** opened for good once won; the first is what the end card shows */
  gives: StepId[];
  /** the combination this level shows: the first time it happens the battle slows for a moment */
  show?: ComboId;
  /** towers and walls that stand already */
  stands?: { recipe: Recipe; at: [number, number] }[]; walls?: [number, number][];
  /** metres down each road, a little below the opening view: a wave is shown from when its first enemy is here (Game.marchOn), so that one sees it a few seconds after Begin wave */
  from: number[];
  /** where the camera looks first */
  look?: [x: number, z: number, dist: number];
}

const T = (delivery: Recipe['delivery'], element: Recipe['element'], mods: Recipe['mods'] = []): Recipe => ({ delivery, element, mods, when: 'none', what: 'nova' });
const THUNDER = T('cannon', 'lightning');
const COIL = T('arc', 'lightning'), RIME = T('bolt', 'frost'), VOID = T('cannon', 'gravity'), PRISM = T('prism', 'frost');
const BOLT = T('bolt', 'fire'), STORM = T('bolt', 'lightning'), ORB = T('cannon', 'fire');
const P = (...k: string[]) => ['delivery:bolt', 'element:fire', ...k];
const RUNS = 16; // hasted

export const LEVELS: LevelDef[] = [
  {
    id: 'light', name: 'First Light', line: 'Goblins come up the south road. Stop them.', teaches: 'Build and upgrade towers',
    layout: 0, seed: 7, roads: [2], biome: 'barrows', hearts: 20, gold: 200, open: [], parts: P(), rack: [BOLT],
    look: [1, -27, 72], from: [93],
    waves: [
      { foes: [['goblin', 14, 0, 0, 8]], pay: 60, hp: 1 },
      { foes: [['goblin', 26, 0, 0, 8]], pay: 100, hp: 1 },
      { foes: [['goblin', 30, 0, 0, 8], ['orc', 4, 0, 2, 6]], pay: 60, hp: 1, gives: ['upgrade'] },
    ],
    hints: [
      { when: 'placing', wave: 1, text: 'Now click the <b>glowing spot</b> beside the road.', spot: [-4, -26] },
      { when: 'empty', text: 'Click the <b>Gatling</b>. It is your first tower.', at: '[data-act="bp"]' },
      { when: 'upgrade', wave: 3, text: 'Click a <b>tower</b>, then <b>Upgrade</b>.' },
      { when: 'rich', text: 'You have gold for another tower. Build it beside the road.', at: '[data-act="bp"]' },
      { when: 'build', wave: 1, text: 'Press <b>Begin wave</b>. Towers shoot by themselves.', at: '[data-act="start"]' },
      { when: 'fight', wave: 1, text: 'Every goblin that gets in costs you a life. The red orb counts them.' },
      { when: 'fight', wave: 2, text: 'Drag to look around. The <b>wheel</b> brings you closer.' },
    ],
    lost: 'More towers stop more goblins: spend all your gold before each wave.',
    gives: ['lightning', 'upgrade', 'forge'],
  },
  {
    id: 'wings', name: 'Black Wings', line: 'Imps fly over your walls, and fire hardly burns them.', teaches: 'Choose what a tower shoots',
    layout: 0, seed: 7, roads: [0, 2], biome: 'barrows', hearts: 20, gold: 190, open: ['upgrade', 'forge', 'lightning'], parts: P('element:lightning'), rack: [BOLT], forge: 'element',
    look: [1, -30, 74], from: [130, 95],
    waves: [
      { foes: [['goblin', 20, 1, 0, 8]], pay: 100, hp: 1 },
      { foes: [['imp', 14, 0, 0, 8], ['goblin', 10, 1, 0, 8]], pay: 140, hp: 0.7 },
      { foes: [['imp', 70, 0, 0, 14], ['goblin', 14, 1, 0, 8]], pay: 90, hp: 1.6 },
    ],
    hints: [
      { when: 'forge', text: 'Click <b>Lightning</b>. It hits what fire cannot burn.', at: '#modal [data-arg="element:lightning"]' },
      { when: 'forged', text: 'Now take the new tower.', at: '#modal .btn.primary' },
      { when: 'placing', wave: 1, text: 'Now click open ground beside the <b>road</b>.' },
      { when: 'empty', text: 'Choose a tower. <b>Lightning</b> jumps from enemy to enemy.', at: '[data-act="bp"]' },
      { when: 'rich', wave: 2, text: 'Imps come next. Build a <b>lightning</b> tower near the gate.', at: '[data-act="bp"][data-arg="1"]' },
      { when: 'fight', wave: 2, text: 'Imps shrug off <b>fire</b>. Click one to see what hurts it.' },
      { when: 'rich', text: 'You have gold. Build, or upgrade a tower.' },
    ],
    lost: 'Imps hardly burn. Build <b>lightning</b> towers close to the gate.',
    gives: ['barricade', 'cannon'],
  },
  {
    id: 'shelf', name: 'The Last Shelf', line: 'You can build only near the gate, and the dead run fast.', teaches: 'Stop them, then strike',
    layout: 0, seed: 7, roads: [2], biome: 'barrows', sites: [[0, -38], [8, -36], [-8, -54]], hearts: 20, gold: 330, open: ['upgrade', 'cannon'], parts: P('delivery:cannon'), rack: [ORB, BOLT],
    look: [0, -45, 62], from: [119], show: 'anvil',
    waves: [
      { foes: [['skeleton', 12, 0, 0, 6, RUNS]], pay: 90, hp: 6.7 },
      { foes: [['skeleton', 28, 0, 0, 6, RUNS]], pay: 90, hp: 8 },
      { foes: [['skeleton', 36, 0, 0, 6, RUNS], ['orc', 8, 0, 2, 6]], pay: 90, hp: 9.45, gives: ['barricade'] },
      { foes: [['skeleton', 60, 0, 0, 8, RUNS], ['orc', 14, 0, 3, 6]], pay: 90, hp: 9.4 },
    ],
    hints: [
      { when: 'aim:barricade', text: 'Click the road where your towers can see it: the <b>glowing spot</b>.', spot: [-4, -43] },
      { when: 'use:barricade', text: 'Block the road. The first <b>Barricade</b> is free: press <kbd>B</kbd>.', at: '[data-act="power"][data-arg="barricade"]' },
      { when: 'empty', text: 'Towers can stand only on the <b>glowing spots</b> here.', at: '[data-act="bp"]' },
      { when: 'seen:anvil', text: 'The barricade gathers them. The orb hits them <b>all at once</b>.' },
      { when: 'gone:barricade', wave: 4, text: 'The road is open again. Block it: press <kbd>B</kbd>.', at: '[data-act="power"][data-arg="barricade"]' },
      { when: 'missing:anvil', wave: 4, text: 'They stand still at the barricade. Which tower likes a <b>crowd</b>?' },
      { when: 'rich', wave: 2, text: 'You have gold for another spot.', at: '[data-act="bp"]' },
    ],
    lost: '<b>Barricades</b> hold them where your towers can shoot them: press <kbd>B</kbd>, then click the road.',
    gives: ['frost'],
  },
  {
    id: 'hand', name: 'The Old Mine', line: 'They come far apart, and your lightning dies between them.', teaches: 'Two towers that work together',
    layout: 6, seed: 7, roads: [0], biome: 'barrows', sites: [[-20, -32], [-24, -22], [-32, -36], [-6, -40]], hearts: 20, gold: 300, open: ['upgrade', 'lightning', 'frost', 'tesla'], parts: P('element:lightning', 'element:frost', 'delivery:arc'), rack: [COIL, RIME],
    look: [-15, -29, 72], from: [233], show: 'livewire',
    waves: [
      { foes: [['goblin', 10, 0, 0, 16], ['skeleton', 4, 0, 0, 16]], pay: 110, hp: 6 },
      { foes: [['goblin', 22, 0, 0, 32], ['skeleton', 8, 0, 0, 32]], pay: 110, hp: 14 },
      { foes: [['goblin', 30, 0, 0, 50], ['skeleton', 12, 0, 0, 50]], pay: 110, hp: 22 },
    ],
    hints: [
      { when: 'seen:livewire', text: 'On the cold ones lightning leaps <b>twice as far</b>.' },
      { when: 'empty', text: 'You have <b>lightning</b> and <b>frost</b>. Build on the glowing spots.', at: '[data-act="bp"]' },
      { when: 'missing:livewire', text: 'One kind of tower is not enough here. Try <b>both</b>, side by side.', at: '[data-act="bp"]' },
      { when: 'rich', wave: 2, text: 'You have gold for another spot.', at: '[data-act="bp"]' },
    ],
    lost: 'One kind of tower cannot do it. Let two <b>different</b> ones shoot at the same enemies.',
    gives: ['tesla', 'frost', 'move'],
  },
  {
    id: 'tide', name: 'Goblin Tide', line: 'More goblins than your towers can shoot. Change how they shoot.', teaches: 'Runes change how a tower shoots',
    layout: 3, seed: 7, roads: [2], biome: 'barrows', sites: [[-6, -40], [-6, -54], [-8, -30], [6, -52]], hearts: 20, gold: 0, open: ['upgrade', 'forge', 'lightning', 'cannon'], parts: P('element:lightning'), rack: [STORM],
    look: [0, -43, 64], from: [97], show: 'anvil', stands: [{ recipe: ORB, at: [6, -40] }], walls: [[0, -46]],
    waves: [
      { foes: [['goblin', 90, 0, 0, 3]], pay: 450, hp: 8 },
      { foes: [['goblin', 120, 0, 0, 5]], pay: 120, hp: 10, gives: ['modifier'] },
      { foes: [['goblin', 180, 0, 0, 14]], pay: 120, hp: 34 },
      { foes: [['goblin', 300, 0, 0, 18]], pay: 120, hp: RUNES.volley ? 37 : 35 },
    ],
    hints: [
      { when: 'seen:anvil', wave: 1, text: 'The barricade gathers them. The orb hits them <b>all at once</b>.' },
      { when: 'fight', wave: 1, text: 'Watch what happens at the <b>barricade</b>.' },
      { when: 'build', wave: 1, text: 'A <b>barricade</b> and a <b>Siege Orb</b> are ready. Press <b>Begin wave</b> and watch.', at: '[data-act="start"]' },

      { when: 'rich', text: 'You have gold for another spot.', at: '[data-act="bp"]' },
      { when: 'again', text: 'You keep the <b>rune</b>. Fit it in the other towers too.' },
      { when: 'plain', text: 'Click a <b>tower</b> and fit a <b>rune</b>: Volley fires three shots at once.' },
      { when: 'upgrade', wave: 2, text: 'Spend what is left: click a <b>tower</b>, then <b>Upgrade</b>.' },
    ],
    lost: 'A <b>rune</b> changes how a tower shoots: fit <b>Volley</b> to every tower. Click a tower, then its empty slot.',
    giftLine: 'The whole horde: 21 waves. New tools join you on the way.',
    gives: ['siege', 'modifier'],
  },
  {
    id: 'lean', name: 'Lean Years', line: 'The dead carry no gold, and the last waves are heavy.', teaches: 'Earn more gold',
    layout: 4, seed: 7, roads: [1], biome: 'barrows', hearts: 20, gold: 420, depth: 9, open: ['upgrade', 'forge', 'lightning', 'cannon'], parts: P('element:lightning', 'delivery:cannon'), rack: [ORB, STORM],
    look: [48, -32, 64], from: [72],
    waves: [[20, 3], [26, 4.5], [34, 6.5], [44, 9], [56, 11.5], [80, 19]].map(([n, hp], k) => ({ foes: [['skeleton', n, 0, 0, 8], ['orc', Math.round(n / 3), 0, 2, 8]] as Foes[], pay: 60, hp, ...(k ? {} : { gives: ['smelter'] as StepId[] }) })),
    hints: [
      { when: 'aim:smelter', text: 'Click open ground, away from the road. It needs no view.' },
      { when: 'use:smelter', wave: 1, text: 'A <b>Smelter</b> costs 180 gold now and pays about 130 after every wave. Build it first: press <kbd>K</kbd>.', at: '[data-act="power"][data-arg="smelter"]' },
      { when: 'empty', text: 'One tower is enough for the first wave. Save the rest.', at: '[data-act="bp"]' },
      { when: 'rich', text: 'You have gold for another tower.', at: '[data-act="bp"]' },
    ],
    lost: 'A <b>Smelter</b> in the first wave pays for everything later: press <kbd>K</kbd>, then click open ground.',
    gives: ['smelter'],
  },
  {
    id: 'winter', name: 'Dead of Winter', line: 'Brutes that run. Stop them before you break them.', teaches: 'Two towers, and one is missing',
    layout: 0, seed: 7, roads: [2], biome: 'barrows', sites: [[8, -36], [0, -38], [4, -46]], hearts: 20, gold: 130, open: ['upgrade', 'cannon', 'frost'], parts: P('delivery:cannon', 'element:frost', 'element:lightning'), rack: [BOLT, RIME, THUNDER],
    look: [0, -52, 66], from: [131], show: 'shatter', stands: [{ recipe: RIME, at: [-8, -54] }],
    waves: [
      { foes: [['orc', 10, 0, 0, 8, RUNS]], pay: 200, hp: 3.7 },
      { foes: [['orc', 20, 0, 0, 8, RUNS]], pay: 120, hp: 6.4, gives: ['zero'], mana: 180 },
      { foes: [['orc', 26, 0, 0, 11, RUNS]], pay: 120, hp: 7.8, mana: 180 },
      { foes: [['orc', 34, 0, 0, 15, RUNS]], pay: 120, hp: 9.2, mana: 180 },
    ],
    hints: [
      { when: 'aim:zero', text: 'Click the middle of the crowd.' },
      { when: 'seen:shatter', wave: 1, text: 'One tower holds them, the other <b>breaks</b> them. Alone, each does little.' },
      { when: 'rich', wave: 1, text: 'This tower only <b>freezes</b> them. Which of the three breaks what is frozen?', spot: [8, -36] },
      { when: 'fight', wave: 1, text: 'Watch the <b>frozen</b> ones. Do they break, or thaw and walk on?' },
      { when: 'missing:shatter', text: 'They thawed and walked on. Try a <b>different</b> tower beside it.', spot: [0, -38] },
      { when: 'use:zero', text: 'You have mana for two casts of <b>Freeze</b>. Press <kbd>V</kbd>, then click the crowd.', at: '[data-act="power"][data-arg="zero"]' },
      { when: 'rich', text: 'You have gold for another spot.', at: '[data-act="bp"]' },
    ],
    lost: '<b>Frost</b> only stops them. Something <b>heavy</b> has to hit them while they stand still.',
    gives: ['zero', 'frost'],
  },
  {
    id: 'fronts', name: 'Three Fronts', line: 'Three roads, and no ground to build on by the eastern one.', teaches: 'Help for a road no tower reaches',
    layout: 0, seed: 7, roads: [0, 1, 2], biome: 'barrows', sites: [[-6, 0], [-6, -8], [-20, -3], [-26, -12]], crystal: [14, -2], hearts: 20, gold: 420, open: ['upgrade', 'cannon', 'lightning'], parts: P('delivery:cannon', 'element:lightning'), rack: [ORB, STORM],
    look: [-2, -10, 94], from: [107, 102, 73], show: 'glass',
    waves: [
      { foes: [['skeleton', 10, 0, 0, 8], ['goblin', 14, 2, 0, 8]], pay: 150, hp: 2 },
      { foes: [['skeleton', 18, 0, 0, 8], ['goblin', 20, 2, 0, 8], ['skeleton', 14, 1, 0, 10]], pay: 170, hp: 1.8, gives: ['militia'] },
      { foes: [['skeleton', 26, 0, 0, 8], ['goblin', 30, 2, 0, 8], ['skeleton', 20, 1, 0, 14]], pay: 170, hp: 1.8, gives: ['prism'] },
      { foes: [['orc', 12, 0, 0, 8], ['skeleton', 34, 2, 0, 8], ['skeleton', 28, 1, 0, 16]], pay: 170, hp: 7 },
    ],
    hints: [
      { when: 'aim:post', text: 'Click the <b>east road</b>, where no tower reaches.', spot: [31, -3] },
      { when: 'use:post', text: 'Nothing can be built by the east road. Post <b>Militia</b> there: press <kbd>M</kbd>.', at: '[data-act="power"][data-arg="post"]' },
      { when: 'crystal', wave: 3, text: 'Militia and Prism: <b>alone, neither is enough.</b>', spot: [14, -2] },
      { when: 'crystal', wave: 4, text: 'The spot in the middle is still free. Only a <b>Prism</b> fits there.', spot: [14, -2] },
      { when: 'empty', text: 'Build on the <b>glowing spots</b>. They see two of the three roads.', at: '[data-act="bp"]' },
      { when: 'rich', text: 'You have gold for another spot.', at: '[data-act="bp"]' },
    ],
    lost: '<b>Militia</b> hold the road no tower sees: press <kbd>M</kbd>, then click the east road. They hold, but they cannot kill: a <b>Prism</b> sends your towers\' shots over to them.',
    gives: ['militia', 'prism', 'tempest'],
  },
  {
    id: 'drop', name: 'The Drop', line: 'Too tough to shoot. But they all cross one bridge.', teaches: 'Let the ground do the work',
    layout: 7, seed: 7, roads: [1], biome: 'barrows', sites: [[-8, 0], [8, 34], [-10, -4]], hearts: 20, gold: 420, open: ['upgrade', 'cannon'], parts: P('delivery:cannon'), rack: [ORB],
    look: [0, 12, 94], from: [43],
    waves: [
      { foes: [['goblin', 12, 0, 0, 12]], pay: 160, hp: 2, gives: ['gravity'] },
      { foes: [['goblin', 32, 0, 0, 8]], pay: 160, hp: 31, gives: ['singularity'], mana: 140 },
      { foes: [['goblin', 46, 0, 0, 10]], pay: 160, hp: 48, mana: 280 },
      { foes: [['goblin', 64, 0, 0, 12]], pay: 160, hp: 60, mana: 280 },
    ],
    hints: [
      { when: 'aim:singularity', text: 'Click the middle of the <b>bridge</b> while they cross.', spot: [1, 18] },
      { when: 'use:singularity', every: true, text: 'Wait until they cross the bridge, then press <kbd>X</kbd>.', at: '[data-act="power"][data-arg="singularity"]' },
      { when: 'empty', text: 'Build a <b>gravity</b> orb beside the bridge: it throws them into the chasm.', at: '[data-act="bp"][data-arg="1"]' },
      { when: 'rich', text: 'One more <b>gravity</b> orb by the bridge.', at: '[data-act="bp"][data-arg="1"]' },
    ],
    lost: 'Do not try to shoot them. <b>Gravity</b> beside the bridge throws them into the chasm.',
    gives: ['gravity', 'singularity'],
  },
  {
    id: 'warlord', name: 'The Warlord', line: 'He walks slowly, and one step through the gate is the end. Everything you have, at once.', teaches: 'Beat a Warlord with all you have learnt',
    layout: 5, seed: 7, roads: [0, 1], biome: 'barrows', sites: [[-8, -30], [-6, -44], [10, -52], [-6, -56], [-16, -34]], ward: 4, hearts: 20, gold: 450, open: ['upgrade', 'spec', 'cannon', 'lightning', 'barricade', 'frost', 'harpoon', 'prism'], parts: P('delivery:cannon', 'delivery:prism', 'delivery:harpoon', 'element:lightning', 'element:frost'), rack: [ORB, STORM, RIME, T('harpoon', 'fire'), PRISM, BOLT],
    look: [3, -37, 90], from: [95, 94],
    waves: [
      { foes: [['goblin', 30, 0, 0, 8], ['skeleton', 20, 1, 0, 8]], pay: 260, hp: 3.4 },
      { foes: [['orc', 20, 1, 0, 8], ['goblin', 50, 0, 0, 8]], pay: 260, hp: 6 },
      { foes: [['boss', 1, 0, 0, 1, 0, 1.2], ['goblin', 90, 1, 0, 14], ['orc', 40, 0, 4, 12]], pay: 260, hp: 8.4, gives: ['meteorstorm'], mana: 300 },
    ],
    hints: [
      { when: 'ward', text: 'His <b>ward</b> soaks up nearly everything. Meteors break it at once: press <kbd>Z</kbd>, then click him.', at: '[data-act="power"][data-arg="meteorstorm"]' },
      { when: 'aim:meteorstorm', text: 'Click a little ahead of the <b>Warlord</b>: the meteors take a moment to fall.' },
      { when: 'use:meteorstorm', text: 'Meteors hurt the <b>Warlord</b>. Keep one storm for his ward.', at: '[data-act="power"][data-arg="meteorstorm"]' },
      { when: 'empty', text: 'Everything you have learnt is here. Choose what works <b>together</b>.', at: '[data-act="bp"]' },
      { when: 'spec', text: 'A tower with a gold ring can <b>specialise</b>. Click it and choose one of three paths.' },
      { when: 'rich', text: 'You have gold for another spot.', at: '[data-act="bp"]' },
      { when: 'fight', wave: 3, text: 'At the second mark on his bar the <b>Warlord</b> raises a ward.' },
    ],
    lost: 'At the second mark the Warlord raises a <b>ward</b> that soaks up nearly everything. Meteors break it at once: press <kbd>Z</kbd> and click him.',
    gives: ['meteorstorm', 'keystones', 'slots'],
  },
];
/** every place a level marks with a ring: its building spots and the ones its advice points at */
export const ringsOf = (l: LevelDef): [number, number][] => {
  const all = [...(l.sites ?? []), ...(l.crystal ? [l.crystal] : []), ...l.hints.flatMap((h) => h.spot ? [h.spot] : [])];
  return all.filter((a, k) => all.findIndex((b) => b[0] === a[0] && b[1] === a[1]) === k);
};
export const LEVEL_BY_ID: Record<string, LevelDef> = Object.fromEntries(LEVELS.map((l) => [l.id, l]));
/** the long siege opens after this many levels */
export const SIEGE_AFTER = 5;
export const NEXT = (id: string): LevelDef | undefined => LEVELS[LEVELS.findIndex((l) => l.id === id) + 1];

/** hearts left when a level was won best; undefined: not won */
export const wonWith = (m: Meta, id: string): number | undefined => prog(m).campaign?.[id];
/** a level is open once the one before it is won */
export const levelOpen = (m: Meta, k: number): boolean => k === 0 || !!prog(m).steps?.includes('all') || !prog(m).steps || wonWith(m, LEVELS[k - 1].id) !== undefined;
/** the level to play next, undefined when all are won */
export const nextLevel = (m: Meta): LevelDef | undefined => LEVELS.find((l) => wonWith(m, l.id) === undefined);
/** the bell: won with three quarters of the lives */
export const bell = (m: Meta, l: LevelDef): boolean => (wonWith(m, l.id) ?? 0) >= l.hearts * 0.75;

/** wave n (from 1) of a level in the form the sim takes */
export function levelPlan(l: LevelDef, n: number): WavePlan {
  const w = l.waves[Math.min(n, l.waves.length) - 1];
  const groups = w.foes.map(([kind, count, path, start, over, affix, hp]) => ({ kind, count, path, start, interval: over / count, affix: affix ?? 0, ...(hp ? { hpMul: hp } : {}) }));
  const worth = groups.reduce((s, g) => s + g.count * ENEMY_TYPES[ENEMY_INDEX[g.kind]].gold, 0);
  const plan: WavePlan = {
    number: n, act: 1, boss: false, groups, total: groups.reduce((s, g) => s + g.count, 0), hpMul: w.hp, heavyMul: 1, thin: 1, goldMul: w.pay / Math.max(1, worth), label: `Wave ${n}`, elites: 0,
    lanes: l.roads.map((_, path) => ({ path, theme: null, name: 'Mixed host', kind: null, count: 0, bodies: 0, fliers: 0, main: false, headline: '', bulwarks: 0, censers: 0 })),
  };
  refreshLanes(plan);
  plan.lanes.reduce((a, b) => (b.bodies > a.bodies ? b : a)).main = true;
  return plan;
}

/** a level is won: its best result, and what it opens. For one who has everything open only the result is kept */
export function winLevel(m: Meta, l: LevelDef, lives: number): void {
  const p = prog(m);
  p.campaign = { ...(p.campaign ?? {}), [l.id]: Math.max(lives, wonWith(m, l.id) ?? 0) };
  if (p.steps && !p.steps.includes('all')) p.steps = [...new Set([...p.steps, ...l.gives])];
  saveMeta(m);
}
/** a level's own runes, for tests: every one must exist */
export const levelPartsOk = (l: LevelDef): boolean => l.parts.every((k) => ALL_PART_IDS.includes(k));
export { STORM };
