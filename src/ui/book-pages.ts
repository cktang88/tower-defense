// The Field Guide's pages, as data. Pure (no DOM), so tests/book.test.ts can hold them to the rules: one idea a page, one
// answer in a sentence or two, a small scene, facts as icon and number, links; at most WORDS words before anything folds.
// Every glossary term is a page, so every dotted word has one; tables without a dotted word of their own (paths, Pacts,
// Keepsakes, oaths, tales) are added below. Numbers come from the sim and the game's tables, never from here.
// The search words of a page stand with the page (`ask`), so there is no second list to keep. The screen is ui/book.ts.
import { flags } from '../flags';
import { FOR_ONE } from './jobs';
import type { Game } from '../game/game';
import { COPY_STEP, INTEREST, INTEREST_MAX, MEND, MOVE_SHARE, PRICE, SELL_SHARE } from '../game/game';
import { MAX_POSTS, MAX_SMELTERS, MAX_WALLS, METEORS, COLLAPSE_TIME, FREEZE_TIME, TEMPEST_MAX } from '../game/powers';
import { ABILITIES, ASCENSIONS, EVENTS, EVOLUTIONS, MAX_ASCENSION, RELICS, ROADS } from '../game/run';
import { HEAT_ESSENCE, KEEPSAKES, LORE as TALES, MASTERS, PACTS, prog, sealedBy } from '../game/meta';
import { GOALS, PAGES as SHORT_TALES } from '../game/goals';
import { LORE, bestiaryRank, homelandOf } from '../game/lore';
import type { StepId } from '../game/stages';
import { AFFIX } from '../sim/enemies';
import { ALL_DELIVERIES, ALL_ELEMENTS, BASE_MOD_SLOTS, DELIVERIES, ELEMENTS, MODS, TRIGGER_WHAT, TRIGGER_WHEN, type DeliveryId, type ElementId, type ModId, type TriggerWhat, type TriggerWhen } from '../sim/components';
import { CORE_BY_ID, CORE_SLOTS } from '../sim/cores';
import { ENEMY_TYPES, type EnemyKind } from '../sim/enemies';
import { jobOf } from './jobs';
import { AIR_TABLE, AIR_WORD, partAir } from '../sim/air';
import { GRIP, HOLD_CD, HOLD_TIME, SHATTER_CD, SLAM_REACH } from '../sim/hero';
import { AFFLICT, CROWD, HARPOON, LEVEL_DAMAGE, MOD_STEP, SPIN, compileRecipe } from '../sim/recipe';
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
export const CHAPTERS = { basics: ['Basics', 'heart'], towers: ['Towers', 'd-bolt'], runes: ['Runes', 'm-split'], enemies: ['Enemies', 'skull'], powers: ['Powers', 'golem'], between: ['Between runs', 'foundry'] } as const;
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
    build: { first: 'build|tower|place|new tower|how to start|start', says: 'Pick a tower on the left, then click open ground beside a road.', scene: 'i:gold > t:bolt:fire', facts: [['d-bolt', '1 to 6', 'pick a tower'], ['level', '3%', 'more range for each metre of height']], ask: 'place put new tower where how to start buy cannot build here ground', see: 'price height weapon level' },
    integrity: { first: 'heart|lives|health|die|game over', says: 'Enemies that get through the gate cost the Heart lives. At zero the run is over.', scene: 'f:goblin > i:heart', facts: [['repair', `+${MEND}`, 'lives after each wave'], ['heart', '35%', 'left: it erupts, once a run']], ask: 'lose losing game over die health hp base castle defend lives leak through', see: 'mend laststand leak palisade golem' },
    win: { first: 'win|how long is the game|how many waves|goal of the game|end', says: `Survive ${TOTAL_WAVES} waves and beat both Abyssal Warlords in the last one.`, scene: 't:cannon:fire > f:boss', facts: [['begin', `${TOTAL_WAVES}`, 'waves'], ['codex', `${TOTAL_WAVES / WAVES_PER_ACT}`, 'acts']], ask: 'goal victory finish end beat the game how many waves until long endless last boss', see: 'foe:boss act wave' },
    wave: { first: 'next wave|round', facts: [['begin', `${TOTAL_WAVES}`, 'waves in a run'], ['codex', `${WAVES_PER_ACT}`, 'waves in an act']], scene: 'f:goblin*3 > i:heart', ask: 'round start next begin attack how many', see: 'early act win' },
    act: { says: 'A run has three acts, each in its own land. A boss ends each one: a Warlord, a great Juggernaut, and at last two Warlords.', ask: 'stage chapter level biome land', scene: 'f:boss', facts: [['begin', `${WAVES_PER_ACT}`, 'waves each']], see: 'road wave foe:boss' },
    road: { first: 'oath|choose a road|crossroads', says: `At the end of an act you choose an oath: one gift and one price for the next ${WAVES_PER_ACT} waves.`, ask: 'oath choose path crossroads road choice', see: 'act', scene: 'i:road-forge i:road-blood i:road-ember' },
    early: { first: 'early|skip|call early', says: 'Once a whole wave has arrived, you may start the next on top of it, and get gold at once.', ask: 'skip faster call next wave sooner extra gold', facts: [['gold', '30', 'gold, and 8 more for each wave so far'], ['mana', '+15', 'mana']], scene: 'i:early > i:gold', see: 'goldcoin greed wave' },
    leak: { first: 'they leak through|they get through|stop them|getting through', says: 'Each enemy that gets through costs lives. Hold them under your towers with a barricade, militia or the Golem.', ask: 'get getting through reach the gate escaped passed they leak through how to stop them', scene: 'f:ogre > i:heart', facts: (['goblin', 'ogre', 'boss'] as const).map(foeType).map((d): Fact => ['heart', `${d.lives}`, `${d.lives > 1 ? 'lives' : 'life'}: ${d.name}`]), see: 'palisade militia golem ab:zero mend' },
    mend: { first: 'heal|repair heart|more lives|get lives back', says: 'The Heart wins back a few lives after every wave. Some reward cards give more.', ask: 'repair restore lives more regain recover healing health back heart', facts: [['repair', `+${MEND}`, 'lives after each wave']], scene: 'i:repair > i:heart', see: 'integrity draft' },
    laststand: { says: 'Once a run, when few lives are left, the Heart erupts and throws everyone back.', ask: 'erupts explosion heart saves comeback', scene: 'i:heart > f:goblin*2', facts: [['heart', '35%', 'of its lives sets it off'], ['speed', '+60%', 'fire rate for 15s']], see: 'integrity' },
    menace: { first: 'why harder', says: 'Win a wave without a leak and Menace rises: more ogres and champions come. It pays Essence.', facts: [['skull', '+20%', 'ogres and champions a point'], ['heart', '1/5', 'of the Heart lost: it falls']], ask: 'harder difficulty why too many stronger skull number what is menace', see: 'greed champion essence', also: `It can rise from wave ${MENACE.from} on. At ${MENACE.card} it brings a fourth reward card, at ${MENACE.reroll} a free reroll.` },
    losing: { first: 'i keep losing|too hard|lose|losing|too difficult|i keep dying', says: 'Few strong towers beat many weak ones. Then:', facts: [['level', 'Upgrade', 'before you build more'], ['palisade', 'Hold them', 'where towers hit most road'], ['e-lightning', 'Two elements', 'some resist one'], ['swords', 'Report', 'shows what does little']], scene: 't:bolt:fire > i:level', ask: 'losing lose lost hard difficult help tips advice strategy how to survive', see: 'level palisade reach resist report' },
    tutorial: { first: 'tutorial|training|first battles|practice', says: 'Short battles that show one tool each. They are on the title screen, and you can play them again.', scene: 'i:road-ember > i:d-bolt', ask: 'tutorial learn teach lesson practice replay levels map', see: 'build wave losing' },
    seed: { ask: 'random same map number', see: 'daily' },
  }),
  ...def('basics', 'Gold and mana', {
    goldcoin: { first: 'money|more gold|no gold|earn gold|income', says: 'Every kill pays gold. These pay more:', scene: 'f:goblin > i:gold', facts: [['smelter', 'Smelter', 'after every wave'], ['treasure', pct(INTEREST), `interest a wave, at most ${INTEREST_MAX}`], ['early', 'Early', 'calling the next wave'], ['skull', 'Greed', 'more enemies']], ask: 'money cash earn more income get rich economy coins afford how poor', see: 'smelter interest early greed price', also: 'Enemies thrown into a chasm pay double. Enemies hit by the gold element drop coins.' },
    interest: { ask: 'save saving savings bank money', facts: [['treasure', pct(INTEREST), 'of what you hold'], ['gold', `${INTEREST_MAX}`, 'gold at most']], see: 'goldcoin smelter' },
    price: { first: 'price|cost|price went up|why more expensive|tower costs more|expensive|too expensive', says: 'Each part adds to the price. These make it dearer:', scene: 't:bolt:fire > i:gold', facts: [['d-bolt', `+${pct(COPY_STEP)}`, 'for each of its kind you own'], ['m-split', `+${pct(MOD_STEP)}`, 'for each modifier after the first'], ['sell', pct(SELL_SHARE), 'comes back when you sell'], ['follow', pct(MOVE_SHARE), 'to move it']], ask: 'cost expensive cheap same tower costs more now each time price rises why copies dearer', see: 'goldcoin sell move' },
    mana: { first: 'blue orb|orb|energy', says: 'The blue orb. Kills fill it, and it pays for your four spells.', scene: 'f:goblin > i:mana', facts: ABILITIES.map((a): Fact => [`a-${a.id}`, `${a.cost}`, a.name]), ask: 'blue orb energy fill faster cast get more ball', see: 'cataclysm early' },
    greed: { step: 'greed', says: 'Raise Greed in the wave panel, and the next wave brings more enemies and more gold.', facts: [['skull', '+25%', 'enemies a point'], ['gold', '+50%', 'gold a point']], ask: 'more gold harder wave plus minus risk', see: 'early goldcoin' },
  }),
  ...def('basics', 'The field', {
    height: { ask: 'hill elevation range further', facts: [['level', '3%', 'more range a metre']], scene: 'i:level > t:beam:frost', see: 'build' },
    gate: { ask: 'end of road exit', scene: 'f:goblin > i:shield', see: 'integrity leak' },
    chasm: { first: 'cliff|pit|fall|purple stuff', says: 'Enemies thrown over the edge die at once and pay double gold.', scene: 't:cannon:gravity > f:goblin', facts: [['gold', '×2', 'gold']], ask: 'cliff pit hole fall edge drop push off kill instantly', see: 'el:gravity earthshatter bridge knockback' },
    reach: { first: 'range|reach|why cant it hit|out of range|what can my tower hit', says: 'What lights up is what it hits. Hold a tower over open ground: that part of the road glows.', scene: 't:bolt:fire > i:route', facts: [['warning', 'Stops', 'at bridges and tunnels'], ['level', 'Never', 'stopped by hills']], ask: 'range reach far distance block blocked line of sight bridge tunnel under over road glow light lit hill circle ring', see: 'height build move bridge target' },
    bridge: { also: 'Where one road crosses above another, an enemy thrown off the upper one lands on the lower one and walks on.', says: 'Big blasts break a bridge, and everyone on it falls. Later it is rebuilt, stronger.', ask: 'broke broken destroyed collapse cross rebuild', facts: [['warning', '18s', 'until it stands again']], scene: 'i:x-nova > f:goblin*2', see: 'chasm reach area' },
    ...(flags.strata ? { torch: { says: 'The dead pile up into hills that slow the living. One torch a wave clears them.', ask: 'corpses bodies pile hill dead burn road', see: 'undead' } } : {}),
    fork: { first: 'fork|road splits|forked road|the braid', says: 'Close one way with a barricade, and enemies who have not reached the fork take the other. Close both, and they break through.', scene: 'f:goblin*3 > i:route', also: 'The Golem on Hold and a fallen bridge close a way too, while they last.', ask: 'fork forks split splits two ways divides choose way road braid ravine', see: 'palisade hold bridge' },
    routes: { says: 'Marks on the ground show where the next wave walks. Arcs show where it flies.', ask: 'path arrows yellow chevrons lines where will they come from walk markers show hide', see: 'wave flyer', facts: [['route', 'P', 'shows or hides them']] },
  }),
  ...def('basics', 'Controls', {
    settings: { first: 'settings|options|mute sound|sound|music|volume|language|graphics|screen shake', says: 'Open the menu at the top right, then Settings. The game is in English only.', scene: 'i:settings', facts: [['settings', 'Sound', 'effects and music'], ['settings', '85 to 130%', 'size of all text'], ['settings', 'Picture', 'quality and screen shake']], ask: 'settings options sound music volume mute loud quiet graphics quality lag fps slow computer text size font shake language damage numbers', see: 'keys camera' },
    keys: { first: 'cancel|controls|shortcuts|hotkeys|keyboard|keys and camera', says: 'The ones you need most:', ask: 'controls keyboard shortcuts hotkeys buttons mouse camera', facts: [['follow', 'Drag', 'moves the view'], ['reroll', 'Right-drag', 'turns it'], ['inspect', 'Wheel', 'zooms'], ['pause', 'Space', 'pauses'], ['help', '?', 'opens this guide']], see: 'camera speed' },
    camera: { first: 'camera|move the view|turn camera|rotate|zoom|angle|move camera', says: 'Drag with the right button to turn and tilt the view. It never moves by itself.', ask: 'move look around turn rotate rotating tilt angle zoom pan scroll view controls spin the camera', facts: [['follow', 'Drag', 'moves it'], ['reroll', 'Q E', 'turn it'], ['inspect', 'Wheel', 'zooms']], see: 'keys', scene: 'i:reroll' },
    speed: { first: 'pause|speed|faster|fast forward|slow motion', says: 'Space pauses the battle. You can still build and give orders.', ask: 'pause stop time fast forward faster slow motion half', facts: [['pause', 'Space', 'pauses'], ['early', '×3', 'at most'], ['begin', '×½', 'in the menu']], see: 'keys early' },
    save: { first: 'saved|quit|leave|exit', says: 'Yes: a siege saves by itself between waves. A wave you leave halfway starts again. A level does not save: it starts again.', also: 'To start over, leave and press New Run on the title screen.', ask: 'restart start over new game abandon give up is my game saved if i quit exit leave continue later progress lost resume close', see: 'essence' },
    inspect: { first: 'enemy stats|look at enemy', says: 'Click an enemy to see its health, what protects it, and what hurts it.', ask: 'enemy info stats what is weak against click details monster', scene: 'i:inspect > f:ogre', facts: [['inspect', 'Tab', 'the next strong enemy']], see: 'resist armour gear' },
    report: { first: 'statistics|stats|heatmap', step: 'report', says: 'After each wave it shows what every tower did, best first.', ask: 'statistics best tower damage ranking heatmap which tower good summary', facts: [['swords', 'Y', 'colours the map by damage']], see: 'price' },
  }),
  ...def('towers', 'Make them stronger', {
    level: { first: 'upgrade|level up|stronger|xp|experience|better tower', step: 'upgrade', says: 'Towers level up by killing, or at once for gold. Each level hits harder.', scene: 't:bolt:fire > i:level', facts: [['swords', `+${pct(LEVEL_DAMAGE)}`, 'damage a level'], ['m-split', '+1', 'modifier slot every second level'], ['spec', SPEC_LEVELS.join(' '), 'choose a path']], ask: 'upgrade upgrading experience xp stronger better improve more damage levelling give when choose path', see: 'spec modifier price' },
    spec: { first: 'choose path|path|paths|choose a path|gold ring|yellow ring|specialise|specialize', step: 'spec', says: `At levels ${SPEC_LEVELS.join(', ')} a tower chooses one of three paths. Free. It stays until you change the weapon.`, scene: 't:bolt:fire > i:spec', facts: [['spec', 'Gold ring', 'this tower can choose now']], ask: 'gold ring yellow glowing circle specialize specialization path upgrade choose signature star', see: 'level' },
    forge: { step: 'forge', says: 'In the Forge you put a weapon, an element and runes together into your own tower.', scene: 'i:d-cannon + i:e-fire + i:m-chain = t:cannon:fire', ask: 'create design custom craft change make new tower edit recipe reforge', facts: [['forge', 'F', 'opens it']], see: 'weapon element modifier trigger blueprint' },
    blueprint: { ask: 'recipe build bar slots change preset', facts: [['forge', 'F', 'changes one']], see: 'forge build' },
    graft: { first: 'merge|fuse|combine towers', step: 'experiments', says: 'One tower takes in another. It gains the other’s element and as many of its runes as fit.', scene: 't:bolt:fire + t:cannon:frost', facts: [['absorb', 'J', 'then click both'], ['gold', `${PRICE.absorb}`, 'gold']], ask: 'merge combine fuse two towers second element graft join', see: 'element evolution' },
    overclock: { step: 'overclock', says: 'Twice the fire rate, while heat climbs. At 100% it bursts and falls silent.', scene: 't:bolt:fire > i:overclock', facts: [['speed', '×2', 'fire rate'], ['warning', '8s', 'silent after overheating'], ['overclock', 'O', 'on or off']], ask: 'faster shooting boost heat overheat cool', see: 'silent speed' },
    mutate: { step: 'experiments', says: 'Once per tower: a random extra modifier and more damage, with one strange habit.', facts: [['gold', `${PRICE.mutate}`, 'gold'], ['swords', '+50%', 'damage']], ask: 'random mutation gamble', see: 'graft modifier' },
    target: { first: 'aim|priority|target', step: 'aim', says: 'Choose whom a tower shoots first: the strongest, flyers, the front or a crowd.', scene: 'i:target > f:goblin', facts: [['target', 'T', 'changes it']], ask: 'aim priority target first focus shoot which enemy choose', see: 'gear flyer' },
    move: { first: 'move tower|move', step: 'move', says: 'Between waves, click the tower, then Move. It keeps its level and its runes.', ask: 'relocate reposition place elsewhere', facts: [['gold', pct(MOVE_SHARE), 'of what it cost you'], ['follow', 'N', 'moves the chosen tower']], see: 'sell price' },
    sell: { first: 'refund|remove tower|delete tower', says: 'Click the tower, then Sell. Your runes and Keystones come back to you.', ask: 'remove delete refund destroy get rid of gold money back if i sell runes lost return', scene: 't:bolt:fire > i:gold', facts: [['gold', pct(SELL_SHARE), 'of all you spent comes back'], ['sell', 'Delete', 'sells the chosen tower']], see: 'move price' },
    silent: { first: 'tower stopped|tower does nothing|not shooting|not firing|tower quiet|silenced', says: 'It overheated, a Warlord roared, it was wrecked, or smoke hides the enemy. Click it: it says which.', scene: 't:arc:lightning ! i:warning', ask: 'not shooting stopped stop firing broken wrecked idle does nothing quiet disabled why repair silenced', facts: [['overclock', '8s', 'after overheating'], ['crown', '3.5s', 'after a War Cry'], ['repair', 'Free', 'repair after the wave']], see: 'overclock foe:boss trait:smoke spin' },
    resonance: { ask: 'aura buff towers next to each other support', facts: [['resonance', '14 m', 'around it'], ['swords', '+20%', 'damage'], ['speed', '+10%', 'fire rate']], see: 'part:mod:resonator' },
    familiar: { ask: 'pet minion creature summon', see: 'part:delivery:summon' },
  }),
  ...def('towers', 'Weapons', {
    weapon: { first: 'best tower|which tower is best|types of towers', says: 'The weapon decides how a tower attacks. Every tower has one.', scene: 't:bolt:fire t:cannon:frost t:harpoon:lightning', facts: [['j-one', FOR_ONE.map((d) => DELIVERIES[d].name).join(', '), 'for one tough enemy'], ['j-many', 'The others', 'for many']], ask: 'kinds types of towers which tower best list one enemy or crowd', see: 'part:delivery:bolt part:delivery:cannon part:delivery:harpoon prism' },
  }),
  ...def('towers', 'Prisms', {
    prism: { step: 'prism', says: 'It never fires. Other guns shoot through it, and their shots come out stronger, with its element.', scene: 't:bolt:fire > t:prism:frost > f:goblin', facts: [['swords', `+${pct(FOCUS)}`, 'damage'], ['route', 'L', 'or drag from a gun to it']], ask: 'does nothing not shooting mirror connect link lens crystal', see: 'route attuned part:delivery:bolt' },
    refract: { name: 'Shots through a Prism', ask: 'bend refract through prism', see: 'prism route' },
    route: { step: 'prism', says: 'Drag from a gun to a Prism in its range, and its shots go through it.', scene: 't:bolt:fire > t:prism:frost', facts: [['route', 'L', 'does the same'], ['d-prism', `${MAX_LENSES}`, 'Prisms in a row']], ask: 'connect link send shots prism drag line', see: 'prism' },
    fan: { ask: 'prism fracture volley copies', facts: [['m-split', pct(FAN_SHARE), 'damage each']], see: 'prism part:mod:split' },
    focus: { name: 'Stronger through a Prism', ask: 'prism more damage', facts: [['d-prism', `+${pct(FOCUS)}`, 'damage']], see: 'prism attuned' },
    attuned: { name: 'Matching Prism', ask: 'prism matching element', facts: [['d-prism', `+${pct(ATTUNED)}`, 'damage']], see: 'prism focus' },
  }),
  ...def('towers', 'Elements', {
    element: { says: 'The element decides what a hit does to an enemy, and to the ground.', scene: 'i:e-fire i:e-frost i:e-lightning i:e-gravity', facts: [['e-fire', `${ALL_ELEMENTS.length}`, 'elements']], ask: 'types damage colours which element', see: ['combos', ...ALL_ELEMENTS.slice(0, 4).map((e) => `el:${e}`)].join(' ') },
  }),
  ...def('towers', 'Combinations', {
    shatter: { says: `Break a frozen enemy with a blast or a throw. It bursts for ${pct(VERB.shatterShare)} of its health.`, scene: 'i:e-frost + i:e-gravity = f:goblin!w-shatter', facts: [['x-nova', m(VERB.shatterR), 'around it is hit too']], ask: 'break ice frozen statue', see: 'freeze knockback' },
    steam: { says: 'Fire on ice makes fog. Enemies inside are slow, but far towers cannot see them.', scene: 'i:e-fire + i:e-frost = f:goblin!e-frost', facts: [['e-frost', s(VERB.fogTime), 'of fog'], ['inspect', m(VERB.fogSight), 'is as far as towers see']], ask: 'fog mist cloud tower cannot see', see: 'el:fire el:frost silent' },
    flashfire: { scene: 'i:e-fire + i:e-poison = f:goblin!e-fire', ask: 'poison burns fire on poison', see: 'el:fire el:poison field' },
    livewire: { says: 'Lightning on a wet or chilled enemy jumps further and loses no damage.', scene: 'i:e-lightning + i:e-frost = f:goblin*2!e-lightning', facts: [['m-chain', m(VERB.wireHop), `a jump, not ${VERB.hop} m`]], ask: 'wet water electric', see: 'el:lightning chill' },
    grounding: { says: 'Gravity pulls a flyer down to walk, where fire, ice and poison on the ground reach it.', scene: 'i:e-gravity > f:imp', facts: [['e-gravity', s(VERB.groundTime), 'on foot']], ask: 'pull down flyers flying air', see: 'flyer el:gravity gauss' },
    gauss: { scene: 'i:e-gravity + i:e-lightning = f:goblin!e-lightning', ask: 'airborne slam thrown lightning', see: 'el:lightning el:gravity' },
    jolt: { says: 'A lightning chain that passes a tower makes it work twice as fast for a moment.', scene: 't:arc:lightning > t:cannon:fire', facts: [['speed', '×2', `for ${s(VERB.joltBank)}`], ['m-chain', m(VERB.joltR), 'near the chain']], ask: 'speed up towers lightning', see: 'el:lightning' },
    evolution: { says: 'The right parts in one tower wake a new form, with a name and more damage. Try things out.', scene: 'i:m-split + i:m-homing = i:evolution', facts: [['evolution', '+25%', 'damage']], ask: 'named secret recipe combo synergy combination special how do i get one evolve', see: 'forge modifier combos' },
  }),
  ...def('towers', 'What hits do', {
    burn: { first: 'burning|on fire', says: 'Sets the enemy and the ground alight. Most enemies stop at a line of flames.', scene: 't:bolt:fire > f:goblin!e-fire', facts: [['e-fire', s(VERB.nerve), 'they stop, at most'], ['e-fire', s(VERB.fireLife), 'the ground burns']], ask: 'fire on fire damage over time dot afraid run back', see: 'el:fire field detonate' },
    chill: { first: 'slow|slowing|slowed', says: 'Slows the enemy and ices the road. Five Chills freeze it.', scene: 't:arc:frost > f:goblin!e-frost', facts: [['e-frost', '5', 'Chills freeze']], ask: 'slow slowed slower slowing ice cold', see: 'freeze el:frost' },
    freeze: { first: 'frozen', says: 'A frozen enemy stands still and blocks the road. The damage it takes lands when it thaws.', scene: 'i:e-frost > f:goblin!e-frost', facts: [['e-frost', s(VERB.statueTime), 'frozen'], ['e-frost', '0.8s', 'for ogres and juggernauts'], ['crown', 'Never', 'for Warlords']], ask: 'stop stopped ice statue block hold freeze immune', see: 'shatter chill ab:zero furious' },
    stun: { ask: 'stop interrupt', see: 'el:lightning' },
    venom: { says: 'Hurts every second until the enemy dies, grows as it walks, and spreads in a crowd.', scene: 't:mine:poison > f:goblin*2!e-poison', facts: [['e-poison', `×${VERB.incubateMax}`, 'at its strongest'], ['h-barrow', '80%', 'less on the undead']], ask: 'poison toxic infect spread damage over time dot', see: 'el:poison undead' },
    bleed: { says: 'Each hit opens a wound that hurts every second, more while the enemy walks.', scene: 'i:m-serrated > f:orc!m-serrated', facts: [['m-serrated', pct(AFFLICT.bleed), 'of the hit a second, each stack'], ['m-serrated', `${AFFLICT.bleedMax}`, 'stacks at most']], ask: 'blood wound damage over time dot', see: 'part:mod:serrated stack detonate' },
    curse: { says: 'A cursed enemy takes more damage from everything.', scene: 'i:m-hex > f:ogre!m-hex', facts: [['m-hex', `+${pct(AFFLICT.curseAmp)}`, 'damage a stack'], ['m-hex', `${AFFLICT.curseMax}`, 'stacks at most'], ['m-hex', s(AFFLICT.curseTime), 'or until the next hit']], ask: 'hex debuff weaken vulnerable', see: 'part:mod:hex stack' },
    stack: { says: 'One layer of Bleed or Curse. Each new hit adds a layer.', ask: 'layers counter number', see: 'bleed curse' },
    detonate: { says: 'All the burn, poison and bleed left in an enemy lands at once.', scene: 'i:m-catalyst > f:ogre!m-catalyst', facts: [['m-catalyst', `×${AFFLICT.catalystMul}`, 'of what was left'], ['x-nova', m(AFFLICT.catalystR), 'around it, half']], ask: 'burst explode status', see: 'part:mod:catalyst burn venom bleed' },
    harpoon: { says: 'While a harpoon sticks in an enemy, every tower gets through its armour more easily.', scene: 't:harpoon:fire > f:juggernaut', facts: [['d-harpoon', s(HARPOON.stick), 'it sticks'], ['d-harpoon', pct(HARPOON.open), 'of the armour is open'], ['d-harpoon', s(HARPOON.stop), 'the enemy stops']], ask: 'spear pin hold armor armour break boss', see: 'part:delivery:harpoon' },
    pull: { says: 'Throws enemies back up the road, or into the chasm. The heaviest do not move.', scene: 't:cannon:gravity > f:goblin', ask: 'push away toss cannot move ogre', see: 'el:gravity chasm heavy' },
    knockback: { ask: 'push back away', scene: 't:cannon:fire > f:goblin', see: 'pull chasm heavy' },
    rewind: { says: 'Arcane hits send an enemy back to where it stood a moment ago. It keeps its wounds.', scene: 't:bolt:arcane > f:orc', facts: [['e-arcane', `${VERB.rewindEvery}th`, 'hit does it'], ['prev', s(VERB.rewindSec), 'back'], ['e-arcane', 'Once', 'per enemy']], ask: 'time back teleport enemy went backwards', see: 'el:arcane trait:arcane' },
    crit: { says: 'Now and then a hit deals much more.', facts: [['w-crit', '8%', 'chance'], ['w-crit', '×2', 'damage'], ['e-arcane', '×3', 'with Arcane']], ask: 'crit chance lucky double damage', see: 'el:arcane part:when:crit' },
    armor: { says: 'This damage ignores armour, so it hurts heavy enemies in full.', ask: 'ignore armour penetration heavy', scene: 'i:m-longshot > f:juggernaut', see: 'armour el:lightning part:mod:longshot' },
    gold: { says: 'Coins fall out of enemies hit by gold. Others leave the road to grab them.', scene: 't:bolt:gold > f:goblin!treasure', ask: 'loot coins pile looters lure distract', facts: [['swords', '+30%', 'damage to a looter'], ['treasure', s(VERB.pileLife), 'then it is yours']], see: 'el:gold goldcoin' },
    pierce: { ask: 'through several enemies line', scene: 'i:m-pierce > f:goblin*3', see: 'part:mod:pierce rail' },
    bounce: { ask: 'ricochet', scene: 'i:m-bounce > f:goblin*2', see: 'part:mod:bounce' },
    chain: { ask: 'jump arc lightning next enemy', scene: 'i:m-chain > f:goblin*3', see: 'el:lightning part:mod:chain part:delivery:arc' },
    split: { ask: 'fragments', scene: 'i:m-split > f:goblin*2', see: 'part:mod:split payload' },
    payload: { name: 'Runes on the copies', ask: 'order of modifiers fracture after', see: 'split modifier' },
    area: { says: 'The blast hits every enemy inside its circle.', ask: 'aoe splash explosion radius crowd groups', scene: 't:cannon:fire > f:goblin*3', see: 'part:delivery:cannon part:mod:explosive bridge' },
    field: { name: 'Ground effects', ask: 'burning ground floor puddle residue', scene: 'i:m-lingering > f:goblin*2', see: 'part:mod:lingering burn flyer' },
    homing: { ask: 'seek follow never miss', see: 'part:mod:homing' },
    ramp: { says: 'The longer it stays on one enemy, the harder it hits.', ask: 'beam stronger over time', facts: [['d-beam', '×4', 'at most']], scene: 't:beam:fire > f:ogre', see: 'part:delivery:beam' },
    twin: { ask: 'double shot', see: 'part:mod:duplicate' },
    blackhole: { ask: 'suck pull together vortex', see: 'part:mod:vortex ab:singularity' },
    aura: { ask: 'support buff neighbours', see: 'resonance' },
    meteor: { ask: 'rock sky fall', see: 'part:delivery:meteor ab:meteorstorm' },
    shards: { ask: 'splinters', see: 'part:what:shards part:mod:shatter' },
    spin: { says: 'The barrels wind up while it fires, and must cool after a while at full speed.', scene: 'i:m-spinup > f:goblin*2', facts: [['speed', `×${SPIN.max}`, 'fire rate at full spin'], ['warning', s(SPIN.vent), 'to cool']], ask: 'minigun wind up warm up', see: 'part:mod:spinup silent' },
    rail: { says: 'An instant line that hits every enemy on it, nearest first.', scene: 'i:m-rail > f:goblin*3', facts: [['m-rail', pct(CROWD.keep), 'of the damage goes on to the next']], ask: 'laser line railgun', see: 'part:mod:rail pierce' },
  }),
  ...def('runes', 'How runes work', {
    rune: { also: 'Click a slot in a tower to change or take out its rune. Undo, beside the slots, takes the last change back.', first: 'rune|undo|where did my rune go|take rune out|fit rune|use rune', says: 'A rune is a part you win and fit into towers. It is never used up: fit it in every tower.', scene: 'i:m-pierce > t:bolt:fire', facts: [['greed', 'I', 'shows your runes']], ask: 'what to do with runes put in insert use fit equip where are my runes where did my rune go slot won', see: 'satchel modifier forge draft' },
    satchel: { first: 'inventory|bag', says: 'Every rune and Keystone you have won. Pick one, then click a tower to put it in.', ask: 'inventory bag where list won runes find', facts: [['greed', 'I', 'opens it']], see: 'rune keystone' },
    modifier: { first: 'slots|slot', step: 'modifier', says: 'A modifier changes a tower’s shots: more of them, further, or with a blast.', scene: 'i:m-split i:m-chain i:m-explosive > t:bolt:fire', facts: [['m-split', `${BASE_MOD_SLOTS}`, 'slots to begin with'], ['level', '+1', 'every second level'], ['gold', `+${pct(MOD_STEP)}`, 'price for each after the first']], ask: 'mods slots how many upgrade shots stack same twice order', see: 'rune price level payload' },
    trigger: { step: 'bonus', says: 'A trigger decides when a tower fires its bonus effect for free.', scene: 'i:w-kill > i:x-nova', facts: [['w-kill', `${Object.keys(TRIGGER_WHEN).length - 1}`, 'triggers']], ask: 'when on hit on kill activate proc', see: 'bonus recursion' },
    bonus: { step: 'bonus', says: 'Something extra that a trigger fires for free, such as a blast or a meteor.', scene: 'i:w-hit > i:x-meteor', facts: [['x-recast', `${Object.keys(TRIGGER_WHAT).length}`, 'effects']], ask: 'extra effect free spell proc', see: 'trigger recursion' },
    recursion: { name: 'Chained effects', ask: 'chain effects set off', facts: [['r-recursion', '3', 'in a row']], see: 'bonus trigger' },
    draft: { first: 'reward|what did i just win|cards|card', says: 'After many waves you choose one card. Most are one of these:', scene: 'i:m-split i:r-whetstone i:core', ask: 'pick card choose reward after wave no reward what did i just win won get', facts: [['m-split', 'Rune', 'fits into towers'], ['r-whetstone', 'Relic', 'works at once'], ['core', 'Keystone', 'strong, with a price']], see: 'rune relic keystone reroll rarity' },
    reroll: { facts: [['gold', '25', 'gold, doubling each time']], ask: 'new cards different change', see: 'draft' },
    rarity: { ask: 'colour common rare epic legendary frame border', see: 'draft' },
    relic: { says: 'A relic changes a rule for all your towers until the run ends. It works at once.', scene: 'i:r-whetstone > t:bolt:fire t:cannon:frost', facts: [['r-whetstone', `${RELICS.length}`, 'relics']], ask: 'artifact passive difference between rune and relic permanent', see: 'rune draft keystone' },
    keystone: { first: 'where does this keystone go|big gem', step: 'keystones', says: 'Strong, with a price. Click a tower, then the Keystone in its panel. Some rule the whole run instead.', scene: 'i:core > t:cannon:arcane', facts: [['core', `${CORE_SLOTS}`, 'fit in a tower'], ['greed', 'I', 'shows yours']], ask: 'stone champion dropped where put where does this go big gem use', see: 'socket law champion' },
    socket: { name: 'Keystone in a tower', ask: 'put keystone in tower insert', facts: [['core', `${CORE_SLOTS}`, 'in each tower']], scene: 'i:core > t:bolt:fire', see: 'keystone' },
    law: { name: 'Keystone for the whole run', ask: 'whole run rule law permanent', see: 'keystone' },
  }),
  ...def('enemies', 'What protects them', {
    armour: { first: 'armor|tough', says: 'Armour takes a little off every hit, so many small hits suffer most.', scene: 't:bolt:fire > f:juggernaut!armour', facts: [['armour', '20%', 'of a hit always lands'], ['e-lightning', '0', 'armour against lightning'], ['m-serrated', '0', 'armour against burn, poison, bleed']], ask: 'small damage weak shots brute tank tough hard to kill reduce', see: 'armor el:lightning part:mod:overcharge foe:juggernaut' },
    resist: { first: 'no damage|tower does no damage|tower stopped hurting|resistance|immune|takes no damage|does no damage', says: 'It resists that element, wears gear against it, or its armour eats small hits. Click it: it shows which.', scene: 'i:e-fire > f:imp!shield', ask: 'immune immunity weak against resistant weakness no damage stopped hurting not hurt takes less resistance why', see: 'gear armour ward inspect' },
    gear: { says: 'Lean on one element and some enemies come dressed against it. Use a second element.', scene: 'i:e-fire > f:orc!shield', facts: [['shield', pct(VERB.traitResist), 'less damage from that element']], ask: 'adapt immune fire does nothing resist adaptation horde learned same element', see: 'resist target trait:fire trait:frost trait:lightning' },
    ward: { first: 'shield|glowing shield|bubble|shields|break shield', says: 'Break it with damage. A shaman renews it for everyone near, so kill the shaman first.', ask: 'glowing shield bubble blue protect shaman how do i break it', scene: 'f:shaman > f:goblin*2!shield', see: 'foe:shaman affix:2 resist' },
    'trait:wall': { ask: 'shield front block blast tower shield', scene: 't:cannon:fire > f:orc!shield', see: 'gear rail' },
    'trait:smoke': { ask: 'smoke cannot see hide tower not shooting', scene: 't:beam:fire > f:orc!warning', see: 'gear silent' },
  }),
  ...def('enemies', 'How they behave', {
    foe: { says: 'They march on the Heart. Click one to see what hurts it.', ask: 'monsters creatures list who', scene: 'f:goblin f:orc f:ogre > i:heart', see: 'inspect wave flyer heavy' },
    flyer: { first: 'fly|flying|hit flyers|air|anti air|they fly past|flyers', says: 'Imps and wraiths fly straight at the gate. Most towers hit them, if they stand near that line.', scene: 't:bolt:fire > f:imp f:wraith', facts: [['air-no', 'Never', 'barricades, militia, the Golem'], ['air-no', 'Never', 'fire and ice on the ground'], ['target', 'T', 'Aim can put flyers first']], ask: 'flying air fly wings anti air hit flyers kill flying which towers hit flyers past', see: 'target grounding part:delivery:bolt foe:imp foe:wraith', also: (['yes', 'part', 'no'] as const).map((l) => `${AIR_WORD[l]}: ${AIR_TABLE[l]}`).join(' ') },
    heavy: { ask: 'big enemies cannot throw push ogre', scene: 'f:ogre f:juggernaut', see: 'foe:ogre foe:juggernaut golem armour' },
    undead: { first: 'corpse|corpses', ask: 'skeletons poison does nothing immune', scene: 'i:e-poison > f:skeleton!shield', facts: [['e-poison', '80%', 'less from poison']], see: 'foe:skeleton foe:wraith' },
    furious: { first: 'why cant i freeze it|cannot freeze|wont freeze|red enemy', says: 'An enemy held up for too long turns Furious: nothing stops it for a moment.', ask: 'red angry cannot be stopped slowed frozen immune cannot freeze', scene: 'f:goblin!warning', facts: [['warning', s(VERB.delayMax), 'held up makes one furious'], ['speed', s(VERB.furyTime), 'it lasts']], see: 'freeze burn golem' },
    elite: { ask: 'special strong enemy crown', scene: 'f:juggernaut f:boss', see: 'champion foe:boss inspect' },
  }),
  ...def('enemies', 'Champions', {
    champion: { ask: 'big glowing strong enemy elite', scene: 'f:orc!c-champion', see: 'affix keystone leak' },
    affix: { says: 'Some champions carry a second trait, such as Hasted or Shielded.', ask: 'traits rare elite modifiers', facts: [['c-champion', `${Object.keys(AFFIX).length - 1}`, 'traits']], see: 'champion' },
  }),
  ...def('powers', 'The Golem', {
    golem: { first: 'golem|hero', step: 'golem', says: 'He holds a road alone. Press G, then click where he should stand.', scene: 'f:goblin*3 > i:golem', facts: [['golem', 'G', 'moves him'], ['kin', `${GRIP}`, 'small enemies held at a time'], ['air-no', 'No', 'flyers']], ask: 'hero giant what is the golem for block hold useless move him level dies dead', see: 'earthshatter hold heavy chasm' },
    earthshatter: { step: 'slam', says: 'The Golem throws everything around him back up the road, or over an edge.', scene: 'i:hero-shatter > f:goblin*2', facts: [['hero-shatter', 'R', 'slams'], ['begin', `${SHATTER_CD}s`, 'to recover'], ['e-gravity', m(SLAM_REACH), 'reach']], ask: 'golem attack stomp ability', see: 'golem chasm' },
    hold: { step: 'slam', says: 'For a moment nobody on foot gets past the Golem.', scene: 'f:orc*2 > i:hero-hold', facts: [['hero-hold', 'H', 'holds'], ['shield', `${HOLD_TIME}s`, 'it lasts'], ['begin', `${HOLD_CD}s`, 'to recover']], ask: 'golem shield wall block everyone', see: 'golem' },
  }),
  ...def('powers', 'What you build', {
    palisade: { first: 'wall|walls|block|fence|barricades', step: 'barricade', says: 'A wall across a road. Enemies must break it down while your towers fire.', scene: 'f:goblin*2 > i:palisade', facts: [['palisade', 'B', 'then click a road'], per(PRICE.barricade), ['palisade', `${MAX_WALLS}`, 'at most']], ask: 'wall block fence barricade stop slow road palisade', see: 'militia golem' },
    militia: { first: 'soldiers|army|troops', step: 'militia', says: 'Three spearmen hold a spot on the road, and come back after they fall.', scene: 'f:goblin*2 > i:militia', facts: [['militia', 'M', 'then click a road'], per(PRICE.post), ['militia', `${MAX_POSTS}`, 'posts at most']], ask: 'soldiers men troops units army guards spearmen', see: 'palisade golem' },
    smelter: { step: 'smelter', says: 'It costs gold now and pays gold after every wave. Build it early.', scene: 'i:smelter > i:gold', facts: [['smelter', 'K', 'then click open ground'], per(PRICE.smelter), ['smelter', `${MAX_SMELTERS}`, 'at most']], ask: 'income money bank mine farm economy generate gold', see: 'goldcoin interest' },
  }),
  ...def('powers', 'Spells', {
    cataclysm: { first: 'spell|spells|magic|cast', says: 'Press a spell’s key, then click the horde. Mana pays for it.', scene: 'i:mana > i:a-meteorstorm', facts: ABILITIES.map((a): Fact => [`a-${a.id}`, a.key, a.name]), ask: 'magic cast ability ultimate powers z x c v', see: 'mana ab:meteorstorm ab:zero ab:tempest ab:singularity' },
    'ab:meteorstorm': { step: 'meteorstorm', says: 'Meteors fall on the place you click. It hurts even a Warlord.', facts: [['a-meteorstorm', 'Z', 'casts it'], ['mana', `${spell('meteorstorm').cost}`, 'mana'], ['x-meteor', `${METEORS}`, 'meteors']], scene: 'i:a-meteorstorm > f:goblin*3', ask: 'spell fire damage warlord', see: 'cataclysm mana foe:boss' },
    'ab:singularity': { step: 'singularity', says: 'A black hole pulls a crowd together, then throws it away.', facts: [['a-singularity', 'X', 'casts it'], ['mana', `${spell('singularity').cost}`, 'mana'], ['begin', `${COLLAPSE_TIME}s`, 'it pulls']], scene: 'i:a-singularity > f:goblin*3', ask: 'black hole spell gravity', see: 'cataclysm chasm' },
    'ab:tempest': { step: 'tempest', says: 'Lightning strikes a whole crowd at once, flyers too.', facts: [['a-tempest', 'C', 'casts it'], ['mana', `${spell('tempest').cost}`, 'mana'], ['kin', `${TEMPEST_MAX}`, 'enemies at most']], scene: 'i:a-tempest > f:goblin*2 f:imp', ask: 'storm lightning spell', see: 'cataclysm' },
    'ab:zero': { step: 'zero', says: 'Freezes everyone in the circle. Use it when enemies are about to break through.', facts: [['a-zero', 'V', 'casts it'], ['mana', `${spell('zero').cost}`, 'mana'], ['e-frost', `${FREEZE_TIME}s`, 'frozen'], ['crown', 'Never', 'Warlords']], scene: 'i:a-zero > f:orc*2!e-frost', ask: 'freeze spell stop everyone emergency absolute zero', see: 'cataclysm shatter freeze' },
  }),
  ...def('between', 'Between runs', {
    foundry: { first: 'foundry|permanent upgrades', ask: 'home shop upgrades permanent meta progress', see: 'essence master keepsake pact goal' },
    essence: { says: 'You keep Essence when a run ends, won or lost. Spend it in the Foundry.', scene: 'i:essence > i:foundry', ask: 'currency permanent meta spend what is it for', see: 'foundry keepsake pact ascension' },
    master: { says: 'Your Master decides how a run starts, and has a rule of their own.', facts: [['forge', `${MASTERS.length}`, 'Masters']], ask: 'character class hero leader who', see: 'goal foundry' },
    keepsake: { facts: [['dice', `${KEEPSAKES.length}`, 'Keepsakes']], ask: 'permanent item start', see: 'essence foundry' },
    pact: { first: 'pacts|what do ascension and pacts do', says: 'A hardship you choose before a run, for more Essence.', facts: [['ascension', `+${pct(HEAT_ESSENCE)}`, 'Essence a point of Danger']], ask: 'pacts what do harder difficulty challenge modifiers', see: 'heat ascension essence' },
    heat: { ask: 'difficulty points danger', facts: [['essence', `+${pct(HEAT_ESSENCE)}`, 'Essence a point']], see: 'pact goal' },
    ascension: { says: 'Win a run to open a harder one. Each tier adds one more hardship. Stronger enemies come on slowly: they reach full strength in wave 9.', facts: [['ascension', `${MAX_ASCENSION}`, 'tiers'], ['essence', '+20%', 'Essence a tier']], ask: 'what does difficulty harder hard mode after winning', see: 'pact win' },
    goal: { first: 'goals|achievements|quests', says: 'Tasks that open new runes, Keystones and Masters. They count even when you lose.', scene: 'i:achievement > i:lock', ask: 'trophies trophy achievements achievement quest task challenge medals', see: 'unlock sealed' },
    sealed: { ask: 'locked why not available', see: 'goal unlock' },
    unlock: { first: 'unlock|locked|more towers', says: 'The first battles open the tools one by one. After that, Goals open new runes.', ask: 'unlock more towers new weapons locked get missing where is', scene: 'i:lock > t:meteor:fire', see: 'goal master sealed' },
    daily: { ask: 'today same for everyone challenge', see: 'seed' },
    chronicle: { ask: 'story history log what happened', see: 'foundry' },
  }),
};

/** a weapon, a modifier, an element: what the player would call it */
const ASK: Record<string, string> = {
  bolt: 'machine gun minigun turret basic first tower fast', cannon: 'mortar artillery bomb explosive splash', beam: 'laser ray', arc: 'electric zap lightning tower', nova: 'pulse ring around close', mine: 'trap bombs road', summon: 'pets minions creatures', meteor: 'sky rock',
  fire: 'burn flame hot', frost: 'slow slowing slowed cold ice freeze', lightning: 'electric shock thunder ignores armour', gravity: 'push pull throw purple black hole', poison: 'toxic green venom', arcane: 'magic time critical pink', gold: 'money coins greed midas',
  split: 'break fragments copies', multishot: 'more shots spread shotgun several', pierce: 'through line', bounce: 'jump between', chain: 'arc jump', return: 'come back', orbit: 'circle around', accelerate: 'faster shots', homing: 'follow aim never miss', explosive: 'blast splash aoe', growing: 'bigger', overcharge: 'more damage slower', rapid: 'faster fire rate attack speed', giant: 'big large', lingering: 'ground puddle', duplicate: 'double twice', shatter: 'burst shards', resonator: 'aura support buff', vortex: 'black hole suck', longshot: 'sniper long range far', rail: 'laser line', spinup: 'minigun machine gun', serrated: 'bleed', hex: 'curse weaken', catalyst: 'burst status',
};
const EL_ACT: Record<ElementId, string> = { fire: 'cannon', frost: 'arc', lightning: 'arc', gravity: 'cannon', poison: 'mine', arcane: 'bolt', gold: 'bolt' };
const CROWDED = new Set(['cannon', 'arc', 'nova', 'mine', 'meteor']);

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
      : [['heart', d.hp.toLocaleString('en'), 'health'], ['speed', `${d.speed}`, 'metres a second'], ...(d.armor ? [['armour', `${d.armor}`, 'armour'] as Fact] : []), ['warning', `${d.lives}`, `${d.lives > 1 ? 'lives' : 'life'} if it gets through`]],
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
      Object.assign(p, { ch: 'towers', sect: 'Elements', kind: `Element, from ${ELEMENTS[e].lore}`, tile: tileOf(`e-${e}`, e), says: dot(G.does), scene: `t:${EL_ACT[e]}:${e} > f:goblin*2!e-${e}`, more: [`Where to build it: ${low(G.spot)}`, `Weak spot: ${low(G.weak)}`], ask: ASK[e],
        facts: [['swords', `×${ELEMENTS[e].dmgMul}`, 'damage of the weapon'], ['gold', `+${ELEMENTS[e].cost}`, 'gold on the price']], see: [...new Set([HOW[e], ...G.kws, 'combos', `trait:${e}`])], tags: new Set([e]) });
    } else if (cat === 'part' && a === 'delivery') { const w = weapon(b as DeliveryId); Object.assign(p, { ch: 'towers', sect: 'Weapons', kind: 'Weapon', ask: ASK[b], ...w, ...told(x.text, 24), more: [...told(x.text, 24).more, ...w.more!], see: ['weapon', 'level', 'element', 'price'] }); }
    else if (cat === 'part') Object.assign(p, { ch: 'runes', sect: { mod: 'Modifiers', when: 'Triggers', what: 'Bonus effects' }[a], ask: ASK[b] ?? '', ...part(a, b), see: [{ mod: 'modifier', when: 'trigger', what: 'bonus' }[a]!, 'rune'] });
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
  const firsts: Record<string, string> = { 'foe:boss': 'boss|warlord|beat the warlord|last boss', 'part:delivery:mine': 'mines|mine|trap|traps', 'part:delivery:bolt': 'minigun|machine gun|gatling', 'part:delivery:cannon': 'mortar|cannon|artillery', 'part:delivery:beam': 'laser|beam', 'part:delivery:harpoon': 'harpoon|boss tower', 'part:delivery:arc': 'tesla', 'part:mod:longshot': 'sniper|longshot', 'el:frost': 'frost|ice', 'el:fire': 'fire', 'el:poison': 'poison', 'el:gold': 'midas', 'foe:skeleton': 'skeleton|skeletons', 'foe:ogre': 'ogre|ogres', 'foe:shaman': 'shaman|shamans' };
  for (const p of out) if (firsts[p.id]) p.first = firsts[p.id];
  // what works together is found by playing: which exist and when one counts as found comes from the battle itself (sim/combos.ts)
  const list = combos();
  for (const c of list) {
    let p = out.find((q) => q.id === c.id);
    if (!p) out.push(p = page({ id: c.id, name: c.name, kind: 'Combination', ch: 'towers', sect: c.group, tile: c.pic, scene: c.scene, says: c.says, facts: c.facts ?? [], see: ['combos', ...(c.see ?? [])], ask: c.words ?? '' }));
    if (c.id.startsWith('evo:')) { p.tile = c.pic; p.more = [...p.more, c.more!]; }
    p.sect = c.group; p.known = (g) => c.found(g.meta); p.riddle = c.riddle;
  }
  out.push(page({ id: 'combos', first: 'combo|combos|combine elements|pairs|synergy|elements together', name: 'Combinations', kind: 'What works together', ch: 'towers', sect: 'Combinations', tile: `<span class="art two f-frost">${gi('e-fire')}${gi('e-frost')}</span>`, scene: 'i:e-fire + i:e-frost = i:help', says: 'What one tower begins, another can finish. The right runes in one tower wake something new. Each find is written here.', facts: [['e-fire', `${list.length - EVOLUTIONS.length}`, 'things towers do together'], ['evolution', `${EVOLUTIONS.length}`, 'Evolutions of one tower']], see: ['evolution', 'element', 'modifier'], ask: 'which elements work together combine combo synergy mix pair two elements best good with reaction' }));
  for (const sp of [...SPECS, ...SIGNATURE_SPECS]) out.push(page({ id: `spec:${sp.id}`, name: sp.name, kind: `Path at level ${SPEC_LEVELS[sp.tier]}`, ch: 'towers', sect: 'Paths', ...told(sp.blurb), tile: tileOf(sp.delivery ? `d-${sp.delivery}` : `s-${sp.id}`, 'gold'), scene: `t:${sp.delivery ?? 'bolt'}:fire > i:${sp.delivery ? 'spec' : `s-${sp.id}`}`,
    facts: [['level', `${SPEC_LEVELS[sp.tier]}`, 'the level that offers it'], ['d-bolt', sp.delivery ? DELIVERIES[sp.delivery].name : 'Any', sp.delivery ? 'only' : 'weapon']], see: ['spec', ...(sp.delivery ? [sp.delivery === 'prism' ? 'prism' : `part:delivery:${sp.delivery}`] : [])] }));
  for (const x of PACTS) out.push(page({ id: `pact:${x.id}`, name: x.name, kind: 'Pact', ch: 'between', sect: 'Pacts', ...told(x.blurb), tile: tileOf(x.ico, 'fire'), scene: `i:${x.ico}`, facts: [['ascension', `${x.heat}`, 'Danger'], ['essence', `+${pct(HEAT_ESSENCE * x.heat)}`, 'Essence']], see: ['pact'] }));
  for (const x of KEEPSAKES) out.push(page({ id: `keep:${x.id}`, name: x.name, kind: 'Keepsake', ch: 'between', sect: 'Keepsakes', ...told(x.blurb), tile: tileOf(x.ico, 'gold'), scene: `i:${x.ico}`, facts: x.goal ? [] : [['essence', `${x.cost}`, 'Essence, once']], see: ['keepsake'] }));
  for (const [id, x] of Object.entries(ROADS)) out.push(page({ id: `oath:${id}`, name: x.name, kind: 'Oath for an act', ch: 'basics', sect: 'Oaths and bargains', ...told(x.blurb), tile: tileOf(`road-${id}`, 'stone'), scene: `i:road-${id}`, facts: [['begin', `${WAVES_PER_ACT}`, 'waves it binds you']], see: ['road'] }));
  for (const [id, x] of Object.entries(EVENTS)) out.push(page({ id: `event:${id}`, name: x.name, kind: 'Bargain on a card', ch: 'basics', sect: 'Oaths and bargains', ...told(x.blurb), tile: tileOf(`ev-${id}`, 'arcane'), scene: `i:ev-${id}`, see: ['draft'] }));
  ASCENSIONS.forEach((x, i) => out.push(page({ id: `asc:${i + 1}`, name: x.name, kind: `Ascension ${i + 1}`, ch: 'between', sect: 'Ascension', ...told(x.blurb), tile: tileOf('ascension', 'fire'), scene: 'i:ascension', see: ['ascension'] })));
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
  runes: ['How runes work', 'Modifiers', 'Triggers', 'Bonus effects', 'Relics', 'Keystones'],
  enemies: ['Who they are', 'How they behave', 'What protects them', 'Champions'],
  powers: ['The Golem', 'What you build', 'Spells'],
  between: ['Between runs', 'Masters', 'Keepsakes', 'Pacts', 'Ascension', 'Story'],
};
const BAR: Record<string, string> = { foes: 'foe', edge: 'routes', purse: 'goldcoin', pause: 'speed', slow: 'speed', speed: 'speed', keys: 'keys', guide: '', chronicle: 'chronicle', menu: 'keys', roads: 'wave', wavetab: 'wave', stone: 'keystone', forge: 'forge', runes: 'satchel', start: 'wave', report: 'report', early: 'early', spec: 'spec', less: 'greed', more: 'greed', cam: 'camera',
  hero: 'golem', hshatter: 'earthshatter', hhold: 'hold', barricade: 'palisade', militia: 'militia', smelter: 'smelter', absorb: 'graft', graft: 'graft', heart: 'integrity', lives: 'integrity', orb: 'mana', mana: 'mana' };
/** the page that explains what an element's data-tip names ('kw:burn', 'part:mod:split', 'bar:hero'), if there is one */
export function tipPage(tip: string): string | undefined {
  const k = tip.indexOf(':'), kind = tip.slice(0, k), id = tip.slice(k + 1);
  const at = kind === 'kw' ? id : kind === 'part' ? (id === 'delivery:prism' ? 'prism' : id.startsWith('element:') ? `el:${id.slice(8)}` : id === 'when:none' ? 'trigger' : `part:${id}`) : kind === 'relic' || kind === 'ks' || kind === 'evo' ? tip
    : kind === 'relics' ? 'relic' : kind === 'laws' ? 'law' : kind === 'goal' ? 'goal' : kind === 'calls' ? 'early' : kind === 'slot' || kind === 'ts' ? 'modifier' : kind === 'bar' ? BAR[id] ?? (pageOf(`ab:${id}`) ? `ab:${id}` : /^tower/.test(id) ? 'build' : undefined) : undefined;
  return at !== undefined && pageOf(at) ? at : undefined;
}
