// The Field Guide's pages, as data. Pure (no DOM), so tests/book.test.ts can hold them to the rules: one idea a page, one
// answer in a sentence or two, a small scene, facts as icon and number, links; at most WORDS words before anything folds.
// Every glossary term is a page, so every dotted word has one; tables without a dotted word of their own (paths, Danger,
// Keepsakes, oaths, tales) are added below. Numbers come from the sim and the game's tables, never from here.
// The search words of a page stand with the page (`ask`), so there is no second list to keep. The screen is ui/book.ts.
import { flags } from '../flags';
import { FOR_ONE } from './jobs';
import type { Game } from '../game/game';
import { COPY_STEP, INTEREST, INTEREST_MAX, MEND, MOVE_SHARE, PRICE, SELL_SHARE } from '../game/game';
import { MAX_POSTS, MAX_SMELTERS, MAX_WALLS, METEORS, COLLAPSE_TIME, FREEZE_TIME, TEMPEST_TIME } from '../game/powers';
import { ABILITIES, EVENTS, EVOLUTIONS, RELICS, ROADS } from '../game/run';
import { DANGER_ESSENCE, LADDER, MAX_DANGER } from '../game/danger';
import { KEEPSAKES, LORE as TALES, MASTERS, prog, sealedBy } from '../game/meta';
import { GOALS, PAGES as SHORT_TALES } from '../game/goals';
import { LORE, bestiaryRank, homelandOf } from '../game/lore';
import type { StepId } from '../game/stages';
import { AFFIX } from '../sim/enemies';
import { ALL_DELIVERIES, ALL_ELEMENTS, BASE_MOD_SLOTS, SLOT_WHEN, DELIVERIES, ELEMENTS, MODS, RUNES, TRIGGER_WHAT, TRIGGER_WHEN, type DeliveryId, type ElementId, type ModId, type TriggerWhat, type TriggerWhen } from '../sim/components';
import { CORE_BY_ID, CORE_SLOTS } from '../sim/cores';
import { ENEMY_INDEX, ENEMY_TYPES, type EnemyKind } from '../sim/enemies';
import { jobOf } from './jobs';
import { AIR_TABLE, AIR_WORD, partAir } from '../sim/air';
import { AFFLICT, CROWD, HARPOON, railKeep, LEVEL_DAMAGE, MOD_STEP, SPIN, compileRecipe } from '../sim/recipe';
import { FAN_SHARE, FOCUS, ATTUNED, MAX_LENSES } from '../sim/refraction';
import { SIGNATURE_SPECS, SPECS, SPEC_LEVELS } from '../sim/specs';
import { ELEMENT_WORD, VERB } from '../sim/surface';
import { MENACE, TOTAL_WAVES, WAVES_PER_ACT } from '../sim/waves';
import { ELEMENT_GUIDE, REACTIONS } from './forge-explain';
import { TERMS, termsIn } from './glossary';
import { KINDS, combos } from './combos';
import { JOBS, MOD_JOB, foePic, partTile, towerPic } from './art';

/** words a page may show before anything is folded: the answer and the facts */
export const WORDS = 40;
export const CHAPTERS = { basics: ['Basics', 'heart'], towers: ['Towers', 'd-bolt'], runes: ['Runes', 'm-split'], enemies: ['Enemies', 'skull'], powers: ['Powers', 'palisade'], between: ['Between runs', 'foundry'] } as const;
export type ChapterId = keyof typeof CHAPTERS;
export type Fact = [icon: string, value: string, label: string];
export interface Page {
  id: string; name: string; kind: string; ch: ChapterId; sect: string;
  /** small picture for the list, and the scene at the top of the page: tokens for ui/book.ts sceneHTML() */
  tile: string; scene: string;
  /** the answer, in one sentence or two short ones */
  says: string;
  facts: Fact[];
  /** plain text behind "More" */
  more: string[];
  see: string[];
  /** other words a player would search for */
  ask: string;
  /** short questions and single words that must open this page first, a|b|c (tests/book.test.ts asks every one) */
  first: string;
  /** the tool it needs, which may open later in the first battles (game/stages.ts) */
  step?: StepId;
  /** 'air' hits flyers; element ids */
  tags: Set<string>;
  /** a find: what must be met first. Missing: a rule, always readable */
  known?: (g: Game) => boolean;
  /** shown instead while it is not */
  riddle?: string;
  /** a homeland to visit */
  home?: string;
  /** for the player's own numbers: enemies slain */
  tally?: (g: Game) => string;
}

const pct = (x: number) => `${Math.round(x * 100)}%`, s = (n: number) => `${Math.round(n * 10) / 10}s`, m = (n: number) => `${Math.round(n * 10) / 10} m`;
const low = (x: string) => x.charAt(0).toLowerCase() + x.slice(1), cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1), dot = (x: string) => (/[.!?…]$/.test(x) ? x : `${x}.`);
const gi = (n: string) => `<i class="gi gi-${n}"></i>`;
export const tileOf = (ico: string, field: string) => `<span class="art f-${field}">${gi(ico)}</span>`;
export const wordsIn = (x: string) => x.match(/[\p{L}\p{N}×½∞✓][\p{L}\p{N}.,×%’'/-]*/gu)?.length ?? 0;
/** a text as its first sentence and the rest */
export function firstOf(text: string): [string, string] {
  const k = text.search(/(?<=[.!?])\s+(?=[A-Z+×])/);
  return k < 0 ? [text, ''] : [text.slice(0, k), text.slice(k).trim()];
}

// ------------------------------------------------------------------------------------------------ the first page
/** the game in six pictures: [page, scene, name, line] */
export const STEPS_SIX: [string, string, string, string][] = [
  ['build', 't:bolt:fire', 'Build', 'Put towers beside the road.'],
  ['wave', 'f:goblin*2 > i:heart', 'Fight', 'Stop every enemy before the Heart.'],
  ['draft', 'i:m-split i:gold i:r-whetstone', 'Win a card', 'After a wave, choose one reward.'],
  ['rune', 'i:m-split + t:bolt:fire', 'Fit a rune', 'It changes how a tower shoots.'],
  ['spec', 't:bolt:fire > i:spec', 'Specialise', 'Strong towers choose a path.'],
  ['win', 'f:boss', 'Win', `Beat the Warlord in wave ${TOTAL_WAVES}.`],
];
/** what players come here with: [question, page] */
export const TROUBLES: [string, string][] = [
  ['Why does it take no damage?', 'resist'], ['How do I hit flyers?', 'flyer'], ['How do I get more gold?', 'goldcoin'], ['Why did my tower stop?', 'silent'],
  ['What did I just win?', 'draft'], ['How do I win?', 'win'], ['I keep losing', 'losing'], ['Keys and camera', 'keys'],
];

// ------------------------------------------------------------------------------------------------ pages written by hand
interface Def { ch: ChapterId; sect: string; /** instead of the glossary's, which is a phrase from a card */ name?: string; /** instead of the glossary's first sentence */ says?: string; facts?: Fact[]; ask?: string; first?: string; step?: StepId; see?: string; scene?: string; /** more folded text */ also?: string }
const def = (ch: ChapterId, sect: string, xs: Record<string, Omit<Def, 'ch' | 'sect'>>): Record<string, Def> => Object.fromEntries(Object.entries(xs).map(([id, x]) => [id, { ch, sect, ...x }]));
const spell = (id: string) => ABILITIES.find((a) => a.id === id)!;
const per = ([first, more]: readonly [number, number]): Fact => ['gold', `${first}`, `gold, then ${more} more each`];
const foeType = (k: EnemyKind) => ENEMY_TYPES.find((d) => d.kind === k)!;

export const DEFS: Record<string, Def> = {
  ...def('basics', 'The battle', {
    build: { first: 'build|tower|place|new tower|how to start|start', says: 'Pick a tower on the left, then click open ground beside a road.', scene: 'i:gold > t:bolt:fire', facts: [['d-bolt', '1 to 6', 'pick a tower'], ['level', '3%', 'more range for each metre of height']], see: 'price height weapon level' },
    integrity: { first: 'heart|lives|health|die|game over', says: 'Enemies that get through the gate cost the Heart lives. At zero the run is over.', scene: 'f:goblin > i:heart', facts: [['repair', `+${MEND}`, 'lives after each wave'], ['heart', '35%', 'left: it erupts, once a run']], see: 'mend laststand leak palisade' },
    win: { first: 'win|how long is the game|how many waves|goal of the game|end', says: `Survive ${TOTAL_WAVES} waves and beat both Abyssal Warlords in the last one.`, scene: 't:cannon:fire > f:boss', facts: [['begin', `${TOTAL_WAVES}`, 'waves'], ['codex', `${TOTAL_WAVES / WAVES_PER_ACT}`, 'acts']], see: 'foe:boss act wave' },
    wave: { first: 'next wave|round', facts: [['begin', `${TOTAL_WAVES}`, 'waves in a run'], ['codex', `${WAVES_PER_ACT}`, 'waves in an act']], scene: 'f:goblin*3 > i:heart', see: 'early act win' },
    act: { says: 'A run has three acts, each in its own land. A boss ends each one: a Warlord, a great Juggernaut, and at last two Warlords.', scene: 'f:boss', facts: [['begin', `${WAVES_PER_ACT}`, 'waves each']], see: 'road wave foe:boss' },
    road: { first: 'oath|choose a road|crossroads', says: `At the end of an act you choose an oath: one gift and one price for the next ${WAVES_PER_ACT} waves.`, see: 'act', scene: 'i:road-forge i:road-blood i:road-ember' },
    early: { first: 'early|skip|call early', says: 'Once a whole wave has arrived, you may start the next on top of it, and get gold at once.', facts: [['gold', '30', 'gold, and 8 more for each wave so far'], ['mana', '+15', 'mana']], scene: 'i:early > i:gold', see: 'goldcoin greed wave' },
    leak: { first: 'they leak through|they get through|stop them|getting through', says: 'Each enemy that gets through costs lives. Hold them under your towers with a barricade or militia.', scene: 'f:ogre > i:heart', facts: (['goblin', 'ogre', 'boss'] as const).map(foeType).map((d): Fact => ['heart', `${d.lives}`, `${d.lives > 1 ? 'lives' : 'life'}: ${d.name}`]), see: 'palisade militia ab:zero mend' },
    mend: { first: 'heal|repair heart|more lives|get lives back', says: 'The Heart wins back a few lives after every wave. Some reward cards give more.', facts: [['repair', `+${MEND}`, 'lives after each wave']], scene: 'i:repair > i:heart', see: 'integrity draft' },
    laststand: { says: 'Once a run, when few lives are left, the Heart erupts and throws everyone back.', scene: 'i:heart > f:goblin*2', facts: [['heart', '35%', 'of its lives sets it off'], ['speed', '+60%', 'fire rate for 15s']], see: 'integrity' },
    menace: { first: 'why harder', says: 'Win a wave without a leak and Menace rises: more ogres and champions come. It pays Essence.', facts: [['skull', '+20%', 'ogres and champions a point'], ['heart', '1/5', 'of the Heart lost: it falls']], see: 'greed champion essence', also: `It can rise from wave ${MENACE.from} on. At ${MENACE.card} it brings a fourth reward card, at ${MENACE.reroll} a free reroll.` },
    losing: { first: 'i keep losing|too hard|lose|losing|too difficult|i keep dying', says: 'Few strong towers beat many weak ones. Then:', facts: [['level', 'Upgrade', 'before you build more'], ['palisade', 'Hold them', 'where towers hit most road'], ['e-lightning', 'Two elements', 'some resist one'], ['swords', 'Report', 'shows what does little']], scene: 't:bolt:fire > i:level', see: 'level palisade reach resist report' },
    tutorial: { first: 'tutorial|training|first battles|practice', says: 'Short battles that show one tool each. They are on the title screen, and you can play them again.', scene: 'i:road-ember > i:d-bolt', see: 'build wave losing' },
    seed: { see: 'daily' },
  }),
  ...def('basics', 'Gold and mana', {
    goldcoin: { first: 'money|more gold|no gold|earn gold|income', says: 'Every kill pays gold. These pay more:', scene: 'f:goblin > i:gold', facts: [['smelter', 'Smelter', 'after every wave'], ['treasure', pct(INTEREST), `interest a wave, at most ${INTEREST_MAX}`], ['early', 'Early', 'calling the next wave'], ['skull', 'Greed', 'more enemies']], see: 'smelter interest early greed price', also: 'Enemies thrown into a chasm pay double. Enemies hit by the gold element drop coins.' },
    interest: { facts: [['treasure', pct(INTEREST), 'of what you hold'], ['gold', `${INTEREST_MAX}`, 'gold at most']], see: 'goldcoin smelter' },
    price: { first: 'price|cost|price went up|why more expensive|tower costs more|expensive|too expensive', says: 'Each part adds to the price. These make it dearer:', scene: 't:bolt:fire > i:gold', facts: [['d-bolt', `+${pct(COPY_STEP)}`, 'for each of its kind you own'], ['m-split', `+${pct(MOD_STEP)}`, 'for each rune after the first'], ['sell', pct(SELL_SHARE), 'comes back when you sell'], ['follow', pct(MOVE_SHARE), 'to move it']], see: 'goldcoin sell move' },
    mana: { first: 'blue orb|orb|energy', says: 'The blue orb. Kills fill it, and it pays for your four spells.', scene: 'f:goblin > i:mana', facts: ABILITIES.map((a): Fact => [`a-${a.id}`, `${a.cost}`, a.name]), see: 'cataclysm early' },
    greed: { step: 'greed', says: 'Raise Greed in the wave panel, and the next wave brings more enemies and more gold.', facts: [['skull', '+25%', 'enemies a point'], ['gold', '+50%', 'gold a point']], see: 'early goldcoin' },
  }),
  ...def('basics', 'The field', {
    height: { facts: [['level', '3%', 'more range a metre']], scene: 'i:level > t:beam:frost', see: 'build' },
    gate: { scene: 'f:goblin > i:shield', see: 'integrity leak' },
    chasm: { first: 'cliff|pit|fall|purple stuff', says: 'Enemies thrown over the edge die at once and pay double gold.', scene: 't:cannon:gravity > f:goblin', facts: [['gold', '×2', 'gold'], ['e-gravity', 'Gravity', 'throws them'], ['d-spring', 'Plates, balls', 'and boulders too'], ['h-anvilwrack', 'Never', 'ogres and bigger']], see: 'el:gravity bridge knockback' },
    reach: { first: 'range|reach|why cant it hit|out of range|what can my tower hit', says: 'What lights up is what it hits. Hold a tower over open ground: that part of the road glows.', scene: 't:bolt:fire > i:route', facts: [['warning', 'Stops', 'at bridges'], ['level', 'Never', 'stopped by hills']], see: 'height build move bridge target' },
    bridge: { also: 'Where one road crosses above another, an enemy thrown off the upper one lands on the lower one and walks on.', says: 'Aim Meteors at a bridge and it breaks: everyone on it falls. Your towers only scratch it.', facts: [['warning', '18s', 'until it stands again']], scene: 'i:x-nova > f:goblin*2', see: 'chasm reach area' },
    ...(flags.strata ? { torch: { says: 'The dead pile up into hills that slow the living. One torch a wave clears them.', see: 'undead' } } : {}),
    turn: { first: 't|t key|key t|press t|what does t do|turn tower|turn a tower|turn it|rotate tower', says: 'Click the tower, then press T. It changes the direction of these three. Other towers pick other targets.', facts: [['d-spring', 'Plate', 'where it throws'], ['d-boulder', 'Boulder', 'up or down the road'], ['d-wrecker', 'Ball', 'the line it swings along']], see: 'part:delivery:spring part:delivery:boulder part:delivery:wrecker target' },
    fork: { ask: 'junction', first: 'fork|road splits|forked road|the braid', says: 'Close one way with a barricade, and enemies who have not reached the fork take the other. Close both, and they break through.', scene: 'f:goblin*3 > i:route', also: 'A fallen bridge closes a way too, until it is rebuilt.', see: 'palisade bridge twogates' },
    twogates: { first: 'door|doors|wooden door|two gates|swing the gates|shut gate|closed gate|gate is closed|one road is closed|change the gate', says: 'One way is open, one is shut. After every wave they change over. Before a wave you can click a gate and pay gold to change them again.', scene: 'f:goblin*3 > i:route', facts: [['gold', '50', 'gold, more each wave'], ['reroll', 'Again', 'the gold comes back']], also: 'A barricade in the open way does not open the shut gate.', see: 'fork' },
    routes: { says: 'Marks on the ground show where the next wave walks. Arcs show where it flies.', see: 'wave flyer', facts: [['route', 'P', 'shows or hides them']] },
  }),
  ...def('basics', 'Controls', {
    settings: { first: 'settings|options|mute sound|sound|music|volume|language|graphics|screen shake', says: 'Open the menu at the top right, then Settings. The game is in English only.', scene: 'i:settings', facts: [['settings', 'Sound', 'effects, music, or all off'], ['settings', '85 to 130%', 'size of all text'], ['settings', 'Picture', 'quality and screen shake']], see: 'keys camera' },
    keys: { first: 'cancel|controls|shortcuts|hotkeys|keyboard|keys and camera', says: 'The ones you need most:', facts: [['follow', 'Drag', 'moves the view'], ['reroll', 'Right-drag', 'turns it'], ['inspect', 'Wheel', 'zooms'], ['pause', 'Space', 'pauses'], ['help', '?', 'opens this guide']], see: 'camera speed' },
    camera: { first: 'camera|move the view|turn camera|rotate|zoom|angle|move camera', says: 'Drag with the right button to turn and tilt the view. It never moves by itself.', facts: [['follow', 'Drag', 'moves it'], ['reroll', 'Q E', 'turn it'], ['inspect', 'Wheel', 'zooms']], see: 'keys', scene: 'i:reroll' },
    speed: { first: 'pause|speed|faster|fast forward|slow motion', says: 'Space pauses the battle. You can still build and give orders.', facts: [['pause', 'Space', 'pauses'], ['early', '×3', 'at most'], ['begin', '×½', 'in the menu']], see: 'keys early' },
    save: { first: 'saved|quit|leave|exit', says: 'Yes: a siege saves by itself between waves. A wave you leave halfway starts again. A level does not save: it starts again.', also: 'To start over, leave and press New Run on the title screen.', see: 'essence' },
    inspect: { first: 'enemy stats|look at enemy', says: 'Click an enemy to see its health, what protects it, and what hurts it.', scene: 'i:inspect > f:ogre', facts: [['inspect', 'Tab', 'the next strong enemy']], see: 'resist armour gear' },
    report: { first: 'statistics|stats|heatmap', step: 'report', says: 'After each wave it shows what every tower did, best first.', facts: [['swords', 'Y', 'colours the map by damage']], see: 'price' },
  }),
  ...def('towers', 'Make them stronger', {
    level: { first: 'upgrade|level up|stronger|xp|experience|better tower', step: 'upgrade', says: 'Towers level up by killing, or at once for gold. Each level hits harder.', scene: 't:bolt:fire > i:level', facts: [['swords', `+${pct(LEVEL_DAMAGE)}`, 'damage a level'], ['m-split', '+1', `modifier slot ${SLOT_WHEN}`], ['spec', SPEC_LEVELS.join(' '), 'choose a path']], see: 'spec modifier price' },
    spec: { first: 'choose path|path|paths|choose a path|gold ring|yellow ring|specialise|specialize', step: 'spec', says: `At levels ${SPEC_LEVELS.join(', ')} a tower chooses one of three paths. Free. It stays until you change the weapon.`, scene: 't:bolt:fire > i:spec', facts: [['spec', 'Gold ring', 'this tower can choose now']], see: 'level' },
    forge: { step: 'forge', says: 'In the Forge you put a weapon, an element and runes together into your own tower.', scene: 'i:d-cannon + i:e-fire + i:m-chain = t:cannon:fire', facts: [['forge', 'F', 'opens it']], see: 'weapon element modifier trigger blueprint' },
    blueprint: { facts: [['forge', 'F', 'changes one']], see: 'forge build' },
    graft: { first: 'merge|fuse|combine towers', step: 'experiments', says: 'One tower takes in another. It gains the other’s element and as many of its runes as fit.', scene: 't:bolt:fire + t:cannon:frost', facts: [['absorb', 'J', 'then click both'], ['gold', `${PRICE.absorb}`, 'gold']], see: 'element evolution' },
    overclock: { step: 'overclock', says: 'Twice the fire rate, while heat climbs. At 100% it bursts and falls silent.', scene: 't:bolt:fire > i:overclock', facts: [['speed', '×2', 'fire rate'], ['warning', '8s', 'silent after overheating'], ['overclock', 'O', 'on or off']], see: 'silent speed' },
    mutate: { step: 'experiments', says: 'Once per tower: a random extra rune and more damage, with one strange habit.', facts: [['gold', `${PRICE.mutate}`, 'gold'], ['swords', '+50%', 'damage']], see: 'graft modifier' },
    target: { first: 'aim|priority|target', step: 'aim', says: 'Every weapon picks a good target by itself. You can send it at the front, the toughest or flyers instead.', scene: 'i:target > f:goblin', facts: [['target', 'T', 'changes it']], see: 'gear flyer' },
    move: { first: 'move tower|move', step: 'move', says: 'Between waves, click the tower, then Move. It keeps its level and its runes.', facts: [['gold', pct(MOVE_SHARE), 'of what it cost you'], ['follow', 'N', 'moves the chosen tower']], see: 'sell price' },
    sell: { first: 'refund|remove tower|delete tower', says: 'Click the tower, then Sell. Your runes and Keystones come back to you.', scene: 't:bolt:fire > i:gold', facts: [['gold', pct(SELL_SHARE), 'of all you spent comes back'], ['sell', 'Delete', 'sells the chosen tower']], see: 'move price' },
    silent: { first: 'tower stopped|tower does nothing|not shooting|not firing|tower quiet|silenced', says: 'It overheated, a Warlord roared, it was wrecked, or smoke hides the enemy. Click it: it says which.', scene: 't:arc:lightning ! i:warning', facts: [['overclock', '8s', 'after overheating'], ['crown', '3.5s', 'after a War Cry'], ['repair', 'Free', 'repair after the wave']], see: 'overclock foe:boss trait:smoke spin' },
    resonance: { facts: [['resonance', '14 m', 'around it'], ['swords', RUNES.resonance ? '+35%' : '+20%', 'damage'], ['speed', '+10%', 'fire rate']], see: 'part:mod:resonator' },
    familiar: { see: 'part:delivery:summon' },
  }),
  ...def('towers', 'Weapons', {
    weapon: { first: 'best tower|which tower is best|types of towers', says: 'The weapon decides how a tower attacks. Every tower has one.', scene: 't:bolt:fire t:cannon:frost t:harpoon:lightning', facts: [['j-one', FOR_ONE.map((d) => DELIVERIES[d].name).join(', '), 'for one tough enemy'], ['j-many', 'The others', 'for many']], see: 'part:delivery:bolt part:delivery:cannon part:delivery:harpoon prism' },
  }),
  ...def('towers', 'Prisms', {
    prism: { step: 'prism', says: 'It never fires. Other guns shoot through it, and their shots come out stronger, with its element.', scene: 't:bolt:fire > t:prism:frost > f:goblin', facts: [['swords', `+${pct(FOCUS)}`, 'damage'], ['route', 'L', 'or drag from a gun to it']], see: 'route attuned part:delivery:bolt' },
    refract: { name: 'Shots through a Prism', see: 'prism route' },
    route: { step: 'prism', says: 'Drag from a gun to a Prism in its range, and its shots go through it.', scene: 't:bolt:fire > t:prism:frost', facts: [['route', 'L', 'does the same'], ['d-prism', `${MAX_LENSES}`, 'Prisms in a row']], see: 'prism' },
    fan: { facts: [['m-split', pct(FAN_SHARE), 'damage each']], see: 'prism part:mod:split' },
    focus: { name: 'Stronger through a Prism', facts: [['d-prism', `+${pct(FOCUS)}`, 'damage']], see: 'prism attuned' },
    attuned: { name: 'Matching Prism', facts: [['d-prism', `+${pct(ATTUNED)}`, 'damage']], see: 'prism focus' },
  }),
  ...def('towers', 'Elements', {
    element: { says: 'The element decides what a hit does to an enemy, and to the ground.', scene: 'i:e-fire i:e-frost i:e-lightning i:e-gravity', facts: [['e-fire', `${ALL_ELEMENTS.length}`, 'elements']], see: ['combos', ...ALL_ELEMENTS.slice(0, 4).map((e) => `el:${e}`)].join(' ') },
  }),
  ...def('towers', 'Combinations', {
    shatter: { says: `Break a frozen enemy with a blast or a throw. It bursts for ${pct(VERB.shatterShare)} of its health.`, scene: 'i:e-frost + i:e-gravity = f:goblin!w-shatter', facts: [['x-nova', m(VERB.shatterR), 'around it is hit too']], see: 'freeze knockback' },
    steam: { says: 'Fire on ice makes fog. Enemies inside are slow, but far towers cannot see them. Build closer, or wait.', scene: 'i:e-fire + i:e-frost = f:goblin!e-frost', facts: [['e-frost', s(VERB.fogTime), 'of fog'], ['inspect', m(VERB.fogSight), 'how far towers see into it']], see: 'el:fire el:frost silent' },
    flashfire: { scene: 'i:e-fire + i:e-poison = f:goblin!e-fire', see: 'el:fire el:poison field' },
    livewire: { says: 'Lightning on a wet or chilled enemy jumps further and loses no damage.', scene: 'i:e-lightning + i:e-frost = f:goblin*2!e-lightning', facts: [['m-chain', m(VERB.wireHop), `a jump, not ${VERB.hop} m`]], see: 'el:lightning chill' },
    grounding: { says: 'Gravity pulls a flyer down to walk, where fire, ice and poison on the ground reach it.', scene: 'i:e-gravity > f:imp', facts: [['e-gravity', s(VERB.groundTime), 'on foot']], see: 'flyer el:gravity gauss' },
    gauss: { scene: 'i:e-gravity + i:e-lightning = f:goblin!e-lightning', see: 'el:lightning el:gravity' },
    jolt: { says: 'A lightning chain that passes a tower makes it work twice as fast for a moment.', scene: 't:arc:lightning > t:cannon:fire', facts: [['speed', '×2', `for ${s(VERB.joltBank)}`], ['m-chain', m(VERB.joltR), 'near the chain']], see: 'el:lightning' },
    evolution: { says: 'The right parts in one tower wake a new form, with a name and more damage. Try things out.', scene: 'i:m-split + i:m-homing = i:evolution', facts: [['evolution', '+25%', 'damage']], see: 'forge modifier combos' },
  }),
  ...def('towers', 'What hits do', {
    burn: { first: 'burning|on fire', says: 'Sets the enemy and the ground alight. Most enemies stop at a line of flames.', scene: 't:bolt:fire > f:goblin!e-fire', facts: [['e-fire', s(VERB.nerve), 'they stop, at most'], ['e-fire', s(VERB.fireLife), 'the ground burns']], see: 'el:fire field detonate' },
    chill: { first: 'slow|slowing|slowed', says: 'Slows the enemy and ices the road. Five Chills freeze it.', scene: 't:arc:frost > f:goblin!e-frost', facts: [['e-frost', '5', 'Chills freeze']], see: 'freeze el:frost' },
    freeze: { first: 'frozen', says: 'A frozen enemy stands still and blocks the road. The damage it takes lands when it thaws.', scene: 'i:e-frost > f:goblin!e-frost', facts: [['e-frost', s(VERB.statueTime), 'frozen'], ['e-frost', '0.8s', 'for ogres and juggernauts'], ['crown', 'Never', 'for Warlords']], see: 'shatter chill ab:zero furious' },
    stun: { see: 'el:lightning' },
    venom: { says: 'Hurts every second until the enemy dies, grows as it walks, and spreads in a crowd.', scene: 't:mine:poison > f:goblin*2!e-poison', facts: [['e-poison', `×${VERB.incubateMax}`, 'at its strongest'], ['h-barrow', '80%', 'less on the undead']], see: 'el:poison undead' },
    bleed: { says: 'Each hit opens a wound that hurts every second, more while the enemy walks.', scene: 'i:m-serrated > f:orc!m-serrated', facts: [['m-serrated', pct(AFFLICT.bleed), 'of the hit a second, each stack'], ['m-serrated', `${AFFLICT.bleedMax}`, 'stacks at most']], see: 'part:mod:serrated stack detonate' },
    curse: { says: 'A cursed enemy takes more damage from everything.', scene: 'i:m-hex > f:ogre!m-hex', facts: [['m-hex', `+${pct(AFFLICT.curseAmp)}`, 'damage a stack'], ['m-hex', `${AFFLICT.curseMax}`, 'stacks at most'], ['m-hex', s(AFFLICT.curseTime), 'or until the next hit']], see: 'part:mod:hex stack' },
    stack: { says: 'One layer of Bleed or Curse. Each new hit adds a layer.', see: 'bleed curse' },
    detonate: { says: 'All the burn, poison and bleed left in an enemy lands at once.', scene: 'i:m-catalyst > f:ogre!m-catalyst', facts: [...(RUNES.catalyst ? [['m-catalyst', 'Two', 'of the three at least'] as Fact] : []), ['m-catalyst', RUNES.catalyst ? '×1.5 or ×2.25' : `×${AFFLICT.catalystMul}`, 'of what was left'], ['x-nova', m(AFFLICT.catalystR), 'around it, half']], see: 'part:mod:catalyst burn venom bleed' },
    harpoon: { says: 'While a harpoon sticks in an enemy, every tower gets through its armour more easily.', scene: 't:harpoon:fire > f:juggernaut', facts: [['d-harpoon', s(HARPOON.stick), 'it sticks'], ['d-harpoon', pct(HARPOON.open), 'of the armour is open'], ['d-harpoon', s(HARPOON.stop), 'the enemy stops']], see: 'part:delivery:harpoon' },
    pull: { says: 'Throws enemies back up the road, or into the chasm. The heaviest do not move.', scene: 't:cannon:gravity > f:goblin', see: 'el:gravity chasm heavy' },
    knockback: { scene: 't:cannon:fire > f:goblin', see: 'pull chasm heavy' },
    rewind: { says: 'Arcane hits send an enemy back to where it stood a moment ago. It keeps its wounds.', scene: 't:bolt:arcane > f:orc', facts: [['e-arcane', `${VERB.rewindEvery}th`, 'hit does it'], ['prev', s(VERB.rewindSec), 'back'], ['e-arcane', 'Once', 'per enemy']], see: 'el:arcane trait:arcane' },
    crit: { says: 'Now and then a hit deals much more.', facts: [['w-crit', '8%', 'chance'], ['w-crit', '×2', 'damage'], ['e-arcane', '×3', 'with Arcane']], see: 'el:arcane part:when:crit' },
    armor: { says: 'This damage ignores armour, so it hurts heavy enemies in full.', scene: 'i:m-longshot > f:juggernaut', see: 'armour el:lightning part:mod:longshot' },
    gold: { says: 'Coins fall out of enemies hit by gold. Others leave the road to grab them.', scene: 't:bolt:gold > f:goblin!treasure', facts: [['swords', '+30%', 'damage to a looter'], ['treasure', s(VERB.pileLife), 'then it is yours']], see: 'el:gold goldcoin' },
    pierce: { scene: 'i:m-pierce > f:goblin*3', see: 'part:mod:pierce rail' },
    bounce: { scene: 'i:m-bounce > f:goblin*2', see: 'part:mod:bounce' },
    chain: { scene: 'i:m-chain > f:goblin*3', see: 'el:lightning part:mod:chain part:delivery:arc' },
    split: { scene: 'i:m-split > f:goblin*2', see: 'part:mod:split payload' },
    payload: { name: 'Runes on the copies', see: 'split modifier' },
    area: { says: 'The blast hits every enemy inside its circle.', scene: 't:cannon:fire > f:goblin*3', see: 'part:delivery:cannon part:mod:explosive bridge' },
    field: { name: 'Ground effects', scene: 'i:m-lingering > f:goblin*2', see: 'part:mod:lingering burn flyer' },
    homing: { see: 'part:mod:homing' },
    ramp: { says: 'The longer it stays on one enemy, the harder it hits.', facts: [['d-beam', '×4', 'at most'], ['d-beam', 'Hot', 'if the next heavy enemy is near']], scene: 't:beam:fire > f:ogre', see: 'part:delivery:beam' },
    twin: { see: 'part:mod:duplicate' },
    blackhole: { see: 'part:mod:vortex ab:singularity' },
    aura: { see: 'resonance' },
    meteor: { see: 'part:delivery:meteor ab:meteorstorm' },
    shards: { see: 'part:what:shards part:mod:shatter' },
    spin: { says: 'The barrels wind up while it fires, and must cool after a while at full speed.', scene: 'i:m-spinup > f:goblin*2', facts: [['speed', `×${SPIN.max}`, 'fire rate at full spin'], ['warning', s(SPIN.vent), 'to cool']], see: 'part:mod:spinup silent' },
    rail: { says: 'An instant line that hits every enemy on it, nearest first.', scene: 'i:m-rail > f:goblin*3', facts: [['m-rail', pct(railKeep()), 'of the damage goes on to the next']], see: 'part:mod:rail pierce' },
  }),
  ...def('runes', 'How runes work', {
    rune: { also: 'Click a slot in a tower to change or take out its rune. Undo, beside the slots, takes the last change back: between waves at any time, in battle for 10 seconds.', first: 'rune|undo|where did my rune go|take rune out|fit rune|use rune', says: 'A rune is a part you win and fit into towers. It is never used up: fit it in every tower.', scene: 'i:m-pierce > t:bolt:fire', facts: [['greed', 'I', 'shows your runes']], see: 'satchel modifier forge draft' },
    satchel: { first: 'inventory|bag', says: 'Every rune and Keystone you have won. Pick one, click a tower, then press the button to put it in.', facts: [['greed', 'I', 'opens it']], see: 'rune keystone' },
    modifier: { first: 'slots|slot', step: 'modifier', says: 'A shot rune changes a tower’s shots: more of them, further, or with a blast.', scene: 'i:m-split i:m-chain i:m-explosive > t:bolt:fire', facts: [['m-split', `${BASE_MOD_SLOTS}`, 'slots to begin with'], ['level', '+1', SLOT_WHEN], ['gold', `+${pct(MOD_STEP)}`, 'price for each after the first']], see: 'rune price level payload' },
    trigger: { step: 'bonus', says: 'A trigger decides when a tower fires its bonus effect for free.', scene: 'i:w-kill > i:x-nova', facts: [['w-kill', `${Object.keys(TRIGGER_WHEN).length - 1}`, 'triggers']], see: 'bonus recursion' },
    bonus: { step: 'bonus', says: 'Something extra that a trigger fires for free, such as a blast or a meteor.', scene: 'i:w-hit > i:x-meteor', facts: [['x-recast', `${Object.keys(TRIGGER_WHAT).length}`, 'effects']], see: 'trigger recursion' },
    recursion: { name: 'Chained effects', facts: [['r-recursion', '3', 'in a row']], see: 'bonus trigger' },
    draft: { first: 'reward|what did i just win|cards|card', says: 'After many waves you choose one card. Most are one of these:', scene: 'i:m-split i:r-whetstone i:core', facts: [['m-split', 'Rune', 'fits into towers'], ['r-whetstone', 'Relic', 'works at once'], ['core', 'Keystone', 'strong, with a price']], see: 'rune relic keystone reroll rarity' },
    reroll: { facts: [['gold', '25', 'gold, doubling each time']], see: 'draft' },
    rarity: { see: 'draft' },
    relic: { says: 'A relic changes a rule for all your towers until the run ends. It works at once.', scene: 'i:r-whetstone > t:bolt:fire t:cannon:frost', facts: [['r-whetstone', `${RELICS.length}`, 'relics']], see: 'rune draft keystone' },
    keystone: { first: 'where does this keystone go|big gem', step: 'keystones', says: 'Strong, with a price. Click a tower, then the Keystone in its panel. Some rule the whole run instead.', scene: 'i:core > t:cannon:arcane', facts: [['core', `${CORE_SLOTS}`, 'fit in a tower'], ['greed', 'I', 'shows yours']], see: 'socket law champion' },
    ...(RUNES.volley && RUNES.halo ? { newrunes: { first: 'new runes|runes changed|rune changed|new rules|what changed', says: 'Eleven runes work differently now. Click a rune in a tower to read its rule.', see: 'part:mod:multishot part:mod:longshot part:mod:orbit part:mod:catalyst part:mod:explosive' } } : {}),
    socket: { name: 'Keystone in a tower', facts: [['core', `${CORE_SLOTS}`, 'in each tower']], scene: 'i:core > t:bolt:fire', see: 'keystone' },
    law: { name: 'Keystone for the whole run', see: 'keystone' },
  }),
  ...def('enemies', 'What protects them', {
    armour: { first: 'armor|tough', says: 'Armour stops a share of every tower hit. Click an enemy to see how much.', scene: 't:bolt:fire > f:juggernaut!armour', facts: [...(['orc', 'ogre', 'juggernaut'] as const).map((k): Fact => ['armour', pct(ENEMY_TYPES[ENEMY_INDEX[k]].armor), ENEMY_TYPES[ENEMY_INDEX[k]].name]), ['e-lightning', '0', RUNES.sear ? 'against lightning' : 'against lightning, burn, poison']], see: 'armor el:lightning part:mod:pierce foe:juggernaut' },
    resist: { first: 'no damage|tower does no damage|tower stopped hurting|resistance|immune|takes no damage|does no damage', says: 'It resists that element, wears gear against it, or its armour stops most of a hit. Click it: it shows which.', scene: 'i:e-fire > f:imp!shield', see: 'gear armour ward inspect' },
    gear: { says: 'Lean on one element and some enemies come dressed against it. Use a second element.', scene: 'i:e-fire > f:orc!shield', facts: [['shield', pct(VERB.traitResist), 'less damage from that element']], see: 'resist target trait:fire trait:frost trait:lightning' },
    cover: { first: 'company|companies|group|groups|enemies together|protect each other|enemies protect each other|cover each other|bodyguard', says: 'Some keep others alive. The one with the staff is a shaman: kill it first. Click an enemy to see what protects it.', facts: [['shield', 'Shaman', 'wards all near it'], ['armour', 'Shield-bearer', 'stops blasts for others'], ['c-vampiric', 'Vampiric', 'heals when others die']], see: 'foe:shaman ward trait:wall affix:4 inspect' },
    ward: { first: 'shield|glowing shield|bubble|shields|break shield', says: 'A glowing bubble that takes the damage for the enemy. Hits wear it down, your Meteor Storm breaks it at once. A shaman makes new ones.', scene: 'f:shaman > f:goblin*2!shield', facts: [['a-meteorstorm', 'Z', 'Meteor Storm']], see: 'foe:shaman ab:meteorstorm affix:2 resist' },
    'trait:wall': { scene: 't:cannon:fire > f:orc!shield', see: 'gear rail' },
    'trait:smoke': { scene: 't:beam:fire > f:orc!warning', see: 'gear silent' },
  }),
  ...def('enemies', 'How they behave', {
    foe: { says: 'They march on the Heart. Click one to see what hurts it.', scene: 'f:goblin f:orc f:ogre > i:heart', see: 'inspect wave flyer heavy' },
    flyer: { first: 'fly|flying|hit flyers|air|anti air|they fly past|flyers', says: 'Imps and wraiths fly straight at the gate. Most towers hit them, if they stand near that line.', scene: 't:bolt:fire > f:imp f:wraith', facts: [['air-no', 'Never', 'Siege Orbs, barricades, militia'], ['air-no', 'Never', 'fire and ice on the ground'], ['target', 'T', 'Aim can put flyers first']], see: 'target grounding part:delivery:bolt foe:imp foe:wraith', also: (['yes', 'part', 'no'] as const).map((l) => `${AIR_WORD[l]}: ${AIR_TABLE[l]}`).join(' ') },
    heavy: { scene: 'f:ogre f:juggernaut', see: 'foe:ogre foe:juggernaut palisade armour' },
    undead: { first: 'corpse|corpses', scene: 'i:e-poison > f:skeleton!shield', facts: [['e-poison', '80%', 'less from poison']], see: 'foe:skeleton foe:wraith' },
    furious: { first: 'why cant i freeze it|cannot freeze|wont freeze|red enemy', says: 'An enemy held up for too long turns Furious: nothing stops it for a moment.', scene: 'f:goblin!warning', facts: [['warning', s(VERB.delayMax), 'held up makes one furious'], ['speed', s(VERB.furyTime), 'it lasts']], see: 'freeze burn palisade' },
    elite: { scene: 'f:juggernaut f:boss', see: 'champion foe:boss inspect' },
  }),
  ...def('enemies', 'Champions', {
    champion: { scene: 'f:orc!c-champion', see: 'affix keystone leak' },
    affix: { says: 'Some champions carry a second trait, such as Hasted or Shielded.', facts: [['c-champion', `${Object.keys(AFFIX).length - 1}`, 'traits']], see: 'champion' },
  }),
  ...def('powers', 'What you build', {
    palisade: { also: 'Where a road forks, a barricade sends the horde the other way.', first: 'wall|walls|block|fence|barricades', step: 'barricade', says: 'A wall across a road. Enemies must break it down while your towers fire.', scene: 'f:goblin*2 > i:palisade', facts: [['palisade', 'B', 'then click a road'], per(PRICE.barricade), ['palisade', `${MAX_WALLS}`, 'at most']], see: 'fork militia' },
    militia: { first: 'soldiers|army|troops', step: 'militia', says: 'Three spearmen hold a spot on the road, and come back after they fall.', scene: 'f:goblin*2 > i:militia', facts: [['militia', 'M', 'then click a road'], per(PRICE.post), ['militia', `${MAX_POSTS}`, 'posts at most']], see: 'palisade' },
    smelter: { step: 'smelter', says: 'It costs gold now and pays gold after every wave. Build it early.', scene: 'i:smelter > i:gold', facts: [['smelter', 'K', 'then click open ground'], per(PRICE.smelter), ['smelter', `${MAX_SMELTERS}`, 'at most']], see: 'goldcoin interest' },
  }),
  ...def('powers', 'Spells', {
    cataclysm: { first: 'spell|spells|magic|cast', says: 'Press a spell’s key, then click the horde. Mana pays for it.', scene: 'i:mana > i:a-meteorstorm', facts: ABILITIES.map((a): Fact => [`a-${a.id}`, a.key, a.name]), see: 'mana ab:meteorstorm ab:zero ab:tempest ab:singularity' },
    'ab:meteorstorm': { step: 'meteorstorm', says: 'Meteors fall on the place you click. It hurts even a Warlord.', facts: [['a-meteorstorm', 'Z', 'casts it'], ['mana', `${spell('meteorstorm').cost}`, 'mana'], ['x-meteor', `${METEORS}`, 'meteors']], scene: 'i:a-meteorstorm > f:goblin*3', see: 'cataclysm mana foe:boss' },
    'ab:singularity': { step: 'singularity', says: 'A black hole pulls a crowd together, then throws it away.', facts: [['a-singularity', 'X', 'casts it'], ['mana', `${spell('singularity').cost}`, 'mana'], ['begin', `${COLLAPSE_TIME}s`, 'it pulls']], scene: 'i:a-singularity > f:goblin*3', see: 'cataclysm chasm' },
    'ab:tempest': { step: 'tempest', says: 'A thunderstorm stays where you cast it and strikes everyone who walks through, flyers too. Cast it ahead of the horde.', facts: [['a-tempest', 'C', 'casts it'], ['mana', `${spell('tempest').cost}`, 'mana'], ['begin', `${TEMPEST_TIME}s`, 'it stays']], scene: 'i:a-tempest > f:goblin*2 f:imp', see: 'cataclysm' },
    'ab:zero': { step: 'zero', says: 'Freezes everyone in the circle. Use it when enemies are about to break through.', facts: [['a-zero', 'V', 'casts it'], ['mana', `${spell('zero').cost}`, 'mana'], ['e-frost', `${FREEZE_TIME}s`, 'frozen'], ['crown', 'Never', 'Warlords']], scene: 'i:a-zero > f:orc*2!e-frost', see: 'cataclysm shatter freeze' },
  }),
  ...def('between', 'Between runs', {
    foundry: { first: 'foundry|permanent upgrades', see: 'essence master keepsake heat goal' },
    essence: { says: 'You keep Essence when a run ends, won or lost. Spend it in the Foundry.', scene: 'i:essence > i:foundry', see: 'foundry keepsake heat' },
    master: { says: 'Your Master decides how a run starts, and has a rule of their own.', facts: [['forge', `${MASTERS.length}`, 'Masters']], see: 'goal foundry' },
    keepsake: { facts: [['dice', `${KEEPSAKES.length}`, 'Keepsakes']], see: 'essence foundry' },
    heat: { first: 'difficulty|danger|hard mode|pacts|ascension|play it again but harder', says: 'Makes a run harder, and pays more. Each step adds one problem, such as stronger enemies, and keeps the earlier ones. Win the first act at your highest step to open the next.', scene: `${LADDER.slice(0, 3).map((x) => `i:${x.ico}`).join(' + ')} = i:essence`, facts: [['ascension', `${MAX_DANGER}`, 'steps'], ['essence', `+${pct(DANGER_ESSENCE)}`, 'Essence a step']], also: `Stronger, faster and more numerous enemies come step by step: they reach the full strength of your Danger in wave 9.`, see: 'essence goal win' },
    goal: { first: 'goals|achievements|quests', says: 'Tasks that open new runes, Keystones and Masters. They count even when you lose.', scene: 'i:achievement > i:lock', see: 'unlock sealed' },
    sealed: { see: 'goal unlock' },
    unlock: { first: 'unlock|locked|more towers', says: 'The first battles open the tools one by one. After that, Goals open new runes.', scene: 'i:lock > t:meteor:fire', see: 'goal master sealed' },
    daily: { see: 'seed' },
    chronicle: { see: 'foundry' },
  }),
};

/** a weapon, a modifier, an element: what the player would call it */
const ASK: Record<string, string> = {
  bolt: 'machine gun minigun turret basic first tower fast', cannon: 'mortar artillery bomb explosive splash', beam: 'laser ray', arc: 'electric zap lightning tower', nova: 'pulse ring around close', mine: 'trap bombs road', summon: 'pets minions creatures', meteor: 'sky rock',
  fire: 'burn flame hot', frost: 'slow slowing slowed cold ice freeze', lightning: 'electric shock thunder ignores armour', gravity: 'push pull throw purple black hole', poison: 'toxic green venom', arcane: 'magic time critical pink', gold: 'money coins greed midas',
  split: 'break fragments copies', multishot: 'more shots spread shotgun several', pierce: 'through line', bounce: 'jump between', chain: 'arc jump', return: 'come back', orbit: 'circle around', accelerate: 'faster shots', homing: 'follow aim never miss', explosive: 'blast splash aoe', growing: 'bigger', overcharge: 'more damage slower', rapid: 'faster fire rate attack speed', giant: 'big large', lingering: 'ground puddle', duplicate: 'double twice', shatter: 'burst shards', resonator: 'aura support buff', vortex: 'black hole suck', longshot: 'sniper long range far', rail: 'laser line', spinup: 'minigun machine gun', serrated: 'bleed', hex: 'curse weaken', catalyst: 'burst status',
};
const EL_ACT: Record<ElementId, string> = { fire: 'cannon', frost: 'arc', lightning: 'arc', gravity: 'cannon', poison: 'mine', arcane: 'bolt', gold: 'bolt' };
const CROWDED = new Set(['cannon', 'arc', 'nova', 'mine', 'meteor', 'boulder', 'spring', 'wrecker']);

// ------------------------------------------------------------------------------------------------ pages made from the tables
const RARITY = ['Common', 'Rare', 'Epic', 'Legendary'], RAR_FIELD = ['stone', 'frost', 'arcane', 'gold'];
const HOW: Record<ElementId, string> = { fire: 'burn', frost: 'chill', lightning: 'chain', gravity: 'pull', poison: 'venom', arcane: 'rewind', gold: 'gold' };
const page = (x: Partial<Page> & Pick<Page, 'id' | 'name' | 'kind' | 'ch' | 'sect' | 'tile' | 'says'>): Page => ({ scene: '', facts: [], more: [], see: [], ask: '', first: '', tags: new Set(), ...x });
/** a table's text: what fits in `room` words answers, the rest folds */
export const told = (text: string, room = 28): { says: string; more: string[] } => {
  if (wordsIn(text) <= room) return { says: dot(text), more: [] };
  let says = '', rest = text;
  while (rest) { const [a, b] = firstOf(rest); if (says && wordsIn(says) + wordsIn(a) > room) break; says = says ? `${says} ${a}` : a; rest = b; }
  if (wordsIn(says) > room) { let cut = -1; for (const x of says.matchAll(/[:;,] /g)) if (wordsIn(says.slice(0, x.index)) <= room) cut = x.index!; if (cut > 0) { rest = `${cap(says.slice(cut + 2))} ${rest}`; says = says.slice(0, cut); } }
  return { says: dot(says), more: rest.trim() ? [dot(rest.trim())] : [] };
};

function weapon(d: DeliveryId): Partial<Page> {
  const st = compileRecipe({ delivery: d, element: 'fire', mods: [], when: 'none', what: 'nova' }), x = DELIVERIES[d], air = partAir('delivery', d), job = jobOf('delivery', d);
  return { scene: `t:${d}:fire > f:${d === 'harpoon' ? 'juggernaut' : `goblin${CROWDED.has(d) ? '*3' : ''}`}`, tags: new Set(air?.level === 'yes' ? ['air'] : []), more: air ? [`${AIR_WORD[air.level]}. ${air.why}`] : [], tile: partTile('delivery', d),
    facts: [...(job ? [[`j-${job}`, job === 'one' ? 'One' : 'Many', job === 'one' ? 'tough enemy' : 'enemies'] as Fact] : []), ['swords', `${Math.round(x.damage)}`, 'damage'], ['speed', x.rate >= 1 ? `${x.rate}` : s(1 / x.rate), x.rate >= 1 ? 'shots a second' : 'between shots'], ['target', m(d === 'nova' ? x.aoe : st.range), 'range'], ['gold', `${st.cost}`, 'gold, with fire']] };
}
/** elements whose rule the rune package changes: their full text joins the page while it is on */
const RETOLD: Partial<Record<ElementId, boolean>> = { gravity: RUNES.crush, frost: RUNES.brittle, arcane: RUNES.gap, gold: RUNES.ransom };
/** weapons that T turns: what they do, and how to turn them */
const TURNED: Partial<Record<DeliveryId, string>> = {
  spring: 'Lays a plate on the road and throws whoever stands on it. To change the direction, click the tower and press T.',
  boulder: 'Rolls a huge boulder down the road, or up it. To change the direction, click the tower and press T.',
  wrecker: 'Swings an iron ball over the road. To change the direction, click the tower and press T.',
};
function part(cat: string, id: string): Partial<Page> {
  const p = cat === 'mod' ? MODS[id as ModId] : cat === 'when' ? TRIGGER_WHEN[id as TriggerWhen] : TRIGGER_WHAT[id as TriggerWhat], air = partAir(cat, id);
  const job = cat === 'mod' ? JOBS.find(([j]) => j === MOD_JOB[id as ModId])?.[1] ?? '' : '', { says, more } = told(p.blurb);
  const ico = `${{ mod: 'm', when: 'w', what: 'x' }[cat]}-${id}`, wide = cat === 'mod' && (MOD_JOB[id as ModId] === 'reach' || MOD_JOB[id as ModId] === 'area');
  return { says, more: [...more, ...(air ? [`${AIR_WORD[air.level]}. ${air.why}`] : [])], facts: [['gold', `+${p.cost}`, 'gold on the price'], ['star', RARITY[p.rarity], job ? `rune: ${low(job)}` : 'rune']], tags: new Set(air?.level === 'yes' ? ['air'] : []), tile: partTile(cat, id),
    scene: cat === 'mod' ? `i:${ico} + t:bolt:fire > f:goblin${wide ? '*3' : ''}` : cat === 'when' ? `i:${ico} > i:x-nova` : `i:w-kill > i:${ico} f:goblin*2` };
}
/** a Warlord does something new at each mark on his bar */
const BOSS_SAYS = 'At each mark on his health bar he does something new. Keep mana for the end.';
function enemy(k: EnemyKind): Partial<Page> {
  const t = ENEMY_TYPES.findIndex((d) => d.kind === k), d = ENEMY_TYPES[t], L = LORE[k], h = homelandOf(k), boss = k === 'boss';
  const res = Object.entries(d.resist) as [ElementId, number][], less = res.length ? `Takes less damage from ${res.map(([e, v]) => `${ELEMENT_WORD[e].toLowerCase()} (${pct(v)})`).join(', ')}.` : '';
  const here = (g: Game) => g.world?.killsByType?.[t] ?? 0, ever = (g: Game) => prog(g.meta).bestiary[t] ?? 0;
  const { says, more } = told(d.blurb, 22);
  return {
    kind: L.title, sect: 'Who they are', tile: foePic(k), scene: `f:${k}`, home: h.id, tags: new Set([...(d.flying ? ['flies'] : [])]), says: boss ? BOSS_SAYS : says, more: [...(boss ? [dot(d.blurb)] : more), ...(less ? [less] : []), L.entry, `Advice: ${L.counsel}`],
    facts: boss ? [['crown', '66%', 'War Cry: near towers fall silent'], ['crown', '33%', 'Bone Shield: a ward, and wraiths'], ['heart', `${d.lives}`, 'lives if he gets through']]
      : [['heart', d.hp.toLocaleString('en'), 'health'], ['speed', `${d.speed}`, 'metres a second'], ...(d.armor ? [['armour', pct(d.armor), 'of each hit stopped'] as Fact] : []), ['warning', `${d.lives}`, `${d.lives > 1 ? 'lives' : 'life'} if it gets through`]],
    known: boss ? undefined : (g) => bestiaryRank(k, ever(g)) > 0 || ever(g) > 0 || prog(g.meta).inspected.includes(t) || here(g) > 0 || !!g.run?.plan?.groups.some((x) => x.kind === k), riddle: `Someone from ${h.name} whom you have not met yet.`,
    tally: (g) => (ever(g) + here(g) ? `You have slain ${(ever(g) + here(g)).toLocaleString('en')}.` : ''),
    see: [...(d.flying ? ['flyer'] : []), ...(d.mass >= 6 && !boss ? ['heavy'] : []), ...(d.undead ? ['undead'] : []), ...(d.armor ? ['armour'] : []), ...(k === 'shaman' ? ['ward'] : []), ...(boss ? ['win', 'silent', 'ab:meteorstorm'] : []), 'resist'],
    ask: { goblin: 'small fast many green', orc: 'brute big green armour', skeleton: 'bones undead', imp: 'fire flying demon', ogre: 'giant big', burrower: 'underground tunnel dig worm cannot hit', shaman: 'magic healer shield', boss: 'warlord final boss kill beat boss dragon lord marks on his bar phases war cry last stand', wraith: 'ghost flying ice miss', juggernaut: 'tank ram metal' }[k],
  };
}

function build(): Page[] {
  const out: Page[] = [];
  for (const x of TERMS) {
    const D = DEFS[x.id], [cat, a, b] = x.id.split(':'), first = told(x.text);
    const p = page({ id: x.id, name: x.name, kind: x.kind, ch: D?.ch ?? 'basics', sect: D?.sect ?? '', tile: tileOf(x.icon, 'stone'), ...first });
    if (cat === 'el') {
      const e = a as ElementId, G = ELEMENT_GUIDE[e];
      Object.assign(p, { ch: 'towers', sect: 'Elements', kind: `Element, from ${ELEMENTS[e].lore}`, tile: tileOf(`e-${e}`, e), says: dot(G.does), scene: `t:${EL_ACT[e]}:${e} > f:goblin*2!e-${e}`, more: [...(RETOLD[e] ? [ELEMENTS[e].blurb] : []), `Where to build it: ${low(G.spot)}`, `Weak spot: ${low(G.weak)}`], ask: ASK[e],
        facts: [['swords', `×${ELEMENTS[e].dmgMul}`, 'damage of the weapon'], ['gold', `+${ELEMENTS[e].cost}`, 'gold on the price']], see: [...new Set([HOW[e], ...G.kws, 'combos', `trait:${e}`])], tags: new Set([e]) });
    } else if (cat === 'part' && a === 'delivery') { const w = weapon(b as DeliveryId); Object.assign(p, { ch: 'towers', sect: 'Weapons', kind: 'Weapon', ask: ASK[b], ...w, ...told(x.text, 24), more: [...told(x.text, 24).more, ...w.more!], see: ['weapon', 'level', 'element', 'price'] });
      const tu = TURNED[b as DeliveryId]; if (tu) Object.assign(p, { says: tu, more: [x.text, ...w.more!], see: ['turn', 'level', 'price', ...(b === 'boulder' ? ['heavy'] : ['chasm'])] }); }
    else if (cat === 'part') Object.assign(p, { ch: 'runes', sect: { mod: 'Shot runes', when: 'Triggers', what: 'Bonus effects' }[a], ask: ASK[b] ?? '', ...part(a, b), see: [{ mod: 'modifier', when: 'trigger', what: 'bonus' }[a]!, 'rune'] });
    else if (cat === 'relic' && a) { const r = RELICS.find((q) => q.id === a)!; Object.assign(p, { ch: 'runes', sect: 'Relics', tile: tileOf(`r-${a}`, RAR_FIELD[r.rarity]), scene: `i:r-${a} > t:bolt:fire t:arc:frost`, facts: [['star', RARITY[r.rarity], 'relic'], ['r-whetstone', 'At once', 'until the run ends']], see: ['relic'] }); }
    else if (cat === 'ks') {
      const k = CORE_BY_ID[a], law = k.kind === 'law', t = told(k.blurb, 24);
      Object.assign(p, { ch: 'runes', sect: 'Keystones', kind: law ? 'Keystone: rules the whole run' : 'Keystone: goes into one tower', says: t.says, more: [...t.more, `Its price: ${low(dot(k.price))}`], tile: tileOf(k.ico, 'arcane'), scene: law ? `i:${k.ico} > t:bolt:fire t:arc:frost` : `i:${k.ico} > t:cannon:arcane`, facts: [['star', RARITY[k.rarity], 'Keystone'], ['core', law ? 'All' : 'One', law ? 'towers' : 'tower']], see: ['keystone', law ? 'law' : 'socket'],
        known: (g: Game) => prog(g.meta).seenKeystones.includes(k.id), riddle: 'A Keystone you have not been offered yet.' });
    } else if (cat === 'evo') { const e = EVOLUTIONS.find((q) => q.id === a)!; Object.assign(p, { ch: 'towers', sect: 'Combinations', kind: 'Evolution', ...told(e.blurb), tile: tileOf('evolution', 'gold'), scene: 'i:evolution > t:bolt:fire', facts: [['evolution', '+25%', 'damage']], see: ['evolution', 'forge'], known: (g: Game) => g.meta.evolutions.includes(a), riddle: 'The right parts in one tower wake it.' }); }
    else if (cat === 'foe' && a) Object.assign(p, { ch: 'enemies' }, enemy(a as EnemyKind));
    else if (cat === 'affix' && a) Object.assign(p, { ch: 'enemies', sect: 'Champions', tile: tileOf(x.icon, 'fire'), scene: `f:orc!${x.icon}`, see: ['champion', 'affix'] });
    else if (cat === 'trait' && (ALL_ELEMENTS as string[]).includes(a)) Object.assign(p, { ch: 'enemies', sect: 'What protects them', tile: tileOf('shield', a), scene: `i:e-${a} > f:orc!shield`, facts: [['shield', pct(VERB.traitResist), `less from ${ELEMENT_WORD[a as ElementId].toLowerCase()}`]], see: ['gear', `el:${a}`], tags: new Set([a]), ask: `immune ${a} resist gear` });
    else if (cat === 'master' && a) { const M = MASTERS.find((q) => q.id === a)!; Object.assign(p, { ch: 'between', sect: 'Masters', kind: M.title, ...told(M.rule), tile: tileOf(M.ico, 'gold'), scene: `i:${M.ico}`, see: ['master', 'goal'], known: (g: Game) => prog(g.meta).masters.includes(a), riddle: `Won with a goal: ${low(dot(sealedBy(`master:${a}`) ?? sealedBy(a) ?? 'play on'))}` }); }
    if (D) {
      Object.assign(p, D.says ? { says: D.says, more: [x.text] } : first, { name: D.name ?? p.name, scene: D.scene ?? `i:${x.icon}`, facts: D.facts ?? p.facts, first: D.first ?? '', step: D.step, ask: `${D.ask ?? ''} ${p.ask}`, see: D.see?.split(' ').filter(Boolean) ?? p.see });
      if (D.also) p.more.push(D.also);
      const r = REACTIONS.find((q) => q.kw === x.id), el = /^e-(\w+)$/.exec(x.icon)?.[1];
      if (r && D.sect === 'Combinations') p.tile = `<span class="art two f-${r.els[0]}">${gi(`e-${r.els[0]}`)}${gi(`e-${r.els[1]}`)}</span>`;
      else p.tile = tileOf(x.icon, el ?? (D.sect === 'Spells' ? 'lightning' : D.sect === 'What you build' ? 'build' : 'stone'));
    }
    if (x.id === 'prism') { p.sect = 'Weapons'; p.tile = `<span class="art f-frost">${towerPic({ delivery: 'prism', element: 'frost' })}</span>`; p.tags.add('air'); }
    if (!p.scene) p.scene = `i:${x.icon}`;
    if (cat === 'relic' || cat === 'ks' || cat === 'part') for (const t of termsIn(`${p.says} ${p.more.join(' ')}`)) if (t.startsWith('el:')) p.tags.add(t.slice(3));
    out.push(p);
  }
  // the obvious words for a thing, each on one page only: whoever types one of them gets that page first
  const firsts: Record<string, string> = {
    'part:delivery:bolt': 'gatling|minigun|machine gun|rapid fire|gun', 'part:delivery:cannon': 'mortar|cannon|artillery|bomb|bombs|splash tower', 'part:delivery:beam': 'lens|laser|beam|ray', 'part:delivery:arc': 'tesla|coil|zap|chain tower',
    'part:delivery:nova': 'pulse|obelisk|pillar|ring tower', 'part:delivery:mine': 'mines|mine|trap|traps|land mine', 'part:delivery:summon': 'kiln|pet|pets|golem|summoner', 'part:delivery:meteor': 'anchor|meteor tower|sky|meteors',
    'part:delivery:harpoon': 'harpoon|boss tower|spear|crossbow|ballista', 'part:delivery:boulder': 'cradle|boulder|boulders|rock|rocks|rolling stone', 'part:delivery:spring': 'spring|springs|springboard|catapult|trap door|flip|plate|trampoline|launch pad', 'part:delivery:wrecker': 'wrecking ball|ball|crane|pendulum|swing|flail',
    prism: 'mirror|crystal|glass', smelter: 'gold mine|bank|farm', militia: 'soldiers|army|troops|men', palisade: 'wall|walls|block|fence|barricades',
    'el:frost': 'frost|ice|cold', 'el:fire': 'fire', 'el:lightning': 'electric|electricity', 'el:gravity': 'pull', 'el:poison': 'poison', 'el:gold': 'midas',
    'part:mod:multishot': 'multishot|more shots', 'part:mod:pierce': 'lance', 'part:mod:orbit': 'orbit', 'part:mod:explosive': 'explosive|explode', 'part:mod:giant': 'giant shot',
    'part:mod:longshot': 'sniper|longshot|scope', 'part:mod:vortex': 'vortex', 'part:mod:duplicate': 'duplicate', 'part:mod:resonator': 'resonator',
    'foe:goblin': 'goblin|goblins', 'foe:orc': 'orc|orcs|brute|brutes', 'foe:skeleton': 'skeleton|skeletons|bones', 'foe:imp': 'imp|imps|bat|bats|demon|demons', 'foe:ogre': 'ogre|ogres|giant|giants|troll', 'foe:shaman': 'shaman|shamans|healer|healers|witch|wizard|staff',
    'foe:burrower': 'burrower|burrowers|worm|worms|digger|mole', 'foe:wraith': 'wraith|wraiths|ghost|ghosts', 'foe:juggernaut': 'juggernaut|juggernauts|tank|ram', 'foe:boss': 'boss|warlord|beat the warlord|last boss|dragon',
    settings: 'mute', camera: 'pinch|drag|scroll', keys: 'enter|enter key',
  };
  for (const p of out) if (firsts[p.id]) p.first = [...new Set([...p.first.split('|').filter(Boolean), ...firsts[p.id].split('|')])].join('|');
  // what works together is found by playing: which exist and when one counts as found comes from the battle itself (sim/combos.ts)
  const list = combos();
  for (const c of list) {
    let p = out.find((q) => q.id === c.id);
    if (!p) out.push(p = page({ id: c.id, name: c.name, kind: 'Combination', ch: 'towers', sect: c.group, tile: c.pic, scene: c.scene, says: c.says, facts: c.facts ?? [], see: ['combos', ...(c.see ?? [])], ask: c.words ?? '' }));
    if (c.id.startsWith('evo:')) { p.tile = c.pic; p.more = [...p.more, c.more!]; }
    p.sect = c.group; p.known = (g) => c.found(g.meta); p.riddle = c.riddle;
  }
  out.push(page({ id: 'combos', first: 'combo|combos|combine elements|pairs|synergy|elements together', name: 'Combinations', kind: 'What works together', ch: 'towers', sect: 'Combinations', tile: `<span class="art two f-frost">${gi('e-fire')}${gi('e-frost')}</span>`, scene: 'i:e-fire + i:e-frost = i:help', says: 'What one tower begins, another can finish. The right runes in one tower wake something new. Each find is written here.', facts: [['e-fire', `${list.length - EVOLUTIONS.length}`, 'things towers do together'], ['evolution', `${EVOLUTIONS.length}`, 'Evolutions of one tower']], see: ['evolution', 'element', 'modifier'], ask: 'which elements work together combine combo synergy mix pair two elements best good with reaction' }));
  for (const sp of [...SPECS, ...SIGNATURE_SPECS]) out.push(page({ id: `spec:${sp.id}`, name: sp.name, kind: `Path at level ${SPEC_LEVELS[sp.tier]}`, ch: 'towers', sect: 'Paths', says: sp.blurb, more: sp.more ? [sp.more] : [], tile: tileOf(sp.delivery ? `d-${sp.delivery}` : `s-${sp.id}`, 'gold'), scene: `t:${sp.delivery ?? 'bolt'}:fire > i:${sp.delivery ? 'spec' : `s-${sp.id}`}`,
    facts: [['level', `${SPEC_LEVELS[sp.tier]}`, 'the level that offers it'], ['d-bolt', sp.delivery ? DELIVERIES[sp.delivery].name : 'Any', sp.delivery ? 'only' : 'weapon']], see: ['spec', ...(sp.delivery ? [sp.delivery === 'prism' ? 'prism' : `part:delivery:${sp.delivery}`] : [])] }));
  for (const x of KEEPSAKES) out.push(page({ id: `keep:${x.id}`, name: x.name, kind: 'Keepsake', ch: 'between', sect: 'Keepsakes', ...told(x.blurb), tile: tileOf(x.ico, 'gold'), scene: `i:${x.ico}`, facts: x.goal ? [] : [['essence', `${x.cost}`, 'Essence, once']], see: ['keepsake'] }));
  for (const [id, x] of Object.entries(ROADS)) out.push(page({ id: `oath:${id}`, name: x.name, kind: 'Oath for an act', ch: 'basics', sect: 'Oaths and bargains', ...told(x.blurb), tile: tileOf(`road-${id}`, 'stone'), scene: `i:road-${id}`, facts: [['begin', `${WAVES_PER_ACT}`, 'waves it binds you']], see: ['road'] }));
  for (const [id, x] of Object.entries(EVENTS)) out.push(page({ id: `event:${id}`, name: x.name, kind: 'Bargain on a card', ch: 'basics', sect: 'Oaths and bargains', ...told(x.blurb), tile: tileOf(`ev-${id}`, 'arcane'), scene: `i:ev-${id}`, see: ['draft'] }));
  LADDER.forEach((x, i) => out.push(page({ id: `danger:${i + 1}`, name: x.name, kind: `Danger ${i + 1}`, ch: 'between', sect: 'Danger', ...told(x.blurb), tile: tileOf(x.ico, 'fire'), scene: `i:${x.ico}`, see: ['heat'] })));
  TALES.forEach((x, i) => out.push(page({ id: `tale:${i}`, name: x.title, kind: 'The story', ch: 'between', sect: 'Story', ...told(x.text), tile: tileOf('codex', 'gold'), scene: 'i:codex', known: (g) => i < prog(g.meta).lore, riddle: i === TALES.length - 1 ? 'Win a run to read the last page.' : 'One page opens each time a run ends.' })));
  for (const [id, x] of Object.entries(SHORT_TALES)) { const goal = GOALS.find((z) => z.rewards.some((r) => r.kind === 'page' && r.id === id)); out.push(page({ id: `page:${id}`, name: x.title, kind: 'A tale', ch: 'between', sect: 'Story', ...told(x.text), tile: tileOf('help', 'gold'), scene: 'i:help', known: (g) => prog(g.meta).looks.includes(`page:${id}`), riddle: `Won with the goal ${goal?.name ?? ''}.` })); }
  // the pages written by hand explain, so they come first in their section, in the order they were written
  const order = Object.keys(DEFS), at = (p: Page) => { const k = order.indexOf(p.id); return p.id === 'combos' ? order.indexOf('shatter') - 0.5 : k < 0 ? 999 : k; };
  out.sort((a, b) => at(a) - at(b));
  // links: the ones written down, then the words the page itself uses
  const ids = new Set(out.map((p) => p.id));
  for (const p of out) p.see = [...new Set([...p.see, ...termsIn(`${p.says} ${p.more.join(' ')}`)])].filter((x) => x !== p.id && ids.has(x)).slice(0, 5);
  return out;
}

let all: Page[] | null = null, byId: Record<string, Page> = {};
/** every page, in the order of the chapters' lists; made at the first look */
export function pages(): Page[] { if (!all) { all = build(); byId = Object.fromEntries(all.map((p) => [p.id, p])); } return all; }
export const pageOf = (id: string): Page | undefined => (pages(), byId[id]);
export const knownTo = (p: Page, g: Game): boolean => !p.known || p.known(g);
/** the order of the sections in each chapter */
export const SECTS: Record<ChapterId, string[]> = {
  basics: ['The battle', 'Gold and mana', 'The field', 'Controls', 'Oaths and bargains'],
  towers: ['Weapons', 'Elements', 'Make them stronger', 'Combinations', ...KINDS, 'Paths', 'What hits do', 'Prisms'],
  runes: ['How runes work', 'Shot runes', 'Triggers', 'Bonus effects', 'Relics', 'Keystones'],
  enemies: ['Who they are', 'How they behave', 'What protects them', 'Champions'],
  powers: ['What you build', 'Spells'],
  between: ['Between runs', 'Masters', 'Keepsakes', 'Danger', 'Story'],
};
const BAR: Record<string, string> = { foes: 'foe', edge: 'routes', purse: 'goldcoin', pause: 'speed', slow: 'speed', speed: 'speed', keys: 'keys', guide: '', chronicle: 'chronicle', menu: 'keys', roads: 'wave', wavetab: 'wave', stone: 'keystone', forge: 'forge', runes: 'satchel', start: 'wave', report: 'report', early: 'early', spec: 'spec', less: 'greed', more: 'greed', cam: 'camera',
  barricade: 'palisade', militia: 'militia', smelter: 'smelter', absorb: 'graft', graft: 'graft', heart: 'integrity', lives: 'integrity', orb: 'mana', mana: 'mana' };
/** the page that explains what an element's data-tip names ('kw:burn', 'part:mod:split', 'bar:barricade'), if there is one */
export function tipPage(tip: string): string | undefined {
  const k = tip.indexOf(':'), kind = tip.slice(0, k), id = tip.slice(k + 1);
  const at = kind === 'kw' ? id : kind === 'part' ? (id === 'delivery:prism' ? 'prism' : id.startsWith('element:') ? `el:${id.slice(8)}` : id === 'when:none' ? 'trigger' : `part:${id}`) : kind === 'relic' || kind === 'ks' || kind === 'evo' ? tip
    : kind === 'relics' ? 'relic' : kind === 'laws' ? 'law' : kind === 'goal' ? 'goal' : kind === 'calls' ? 'early' : kind === 'slot' || kind === 'ts' ? 'modifier' : kind === 'bar' ? BAR[id] ?? (pageOf(`ab:${id}`) ? `ab:${id}` : /^tower/.test(id) ? 'build' : undefined) : undefined;
  return at !== undefined && pageOf(at) ? at : undefined;
}
