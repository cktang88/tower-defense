// One glossary for every word a card, panel or preview can use, and the one function that marks those words up.
// Pure (no DOM). Facts come from the game's own tables (sim/*, game/*) and from the forge's keyword texts
// (forge-explain.ts KEYWORDS), so an explanation cannot drift from what the game does; tests/glossary.test.ts fails
// when a card uses a word that is neither here nor on its list of plain words.
// The hover, focus and touch behaviour is ui/gloss-tip.ts.
import { flags } from '../flags';
import { DELIVERIES, ELEMENTS, MODS, TRIGGER_WHEN, TRIGGER_WHAT, ALL_DELIVERIES, ALL_ELEMENTS, ALL_MODS, ALL_WHEN, ALL_WHAT, BASE_MOD_SLOTS, RUNES, SLOT_WHEN, type ElementId } from '../sim/components';
import { CORES, CORE_SLOTS } from '../sim/cores';
import { ENEMY_TYPES, AFFIX, AFFIX_NAMES, type EnemyKind } from '../sim/enemies';
import { FOCUS, ATTUNED } from '../sim/refraction';
import { SPEC_LEVELS, pendingSpecTier } from '../sim/specs';
import { TRAITS, TRAIT_BY_ID, TRAIT_BULWARK, CENSER_TRAIT, VERB } from '../sim/surface';
import { MENACE, PUSH, TOTAL_WAVES, WAVES_PER_ACT } from '../sim/waves';
import { COPY_STEP, INTEREST, INTEREST_MAX, MEND, MOVE_SHARE, SELL_SHARE, type Game } from '../game/game';
import { MAX_POSTS, MAX_SMELTERS, MAX_WALLS } from '../game/powers';
import { MOD_STEP } from '../sim/recipe';
import { DANGER_ESSENCE, MAX_DANGER } from '../game/danger';
import { ABILITIES, EVOLUTIONS, RELICS, metaCost } from '../game/run';
import { AFFIX_ICON, AFFIX_TEXT } from '../game/inspect';
import { MASTERS } from '../game/meta';
import { KEYWORDS, ELEMENT_GUIDE, partLine } from './forge-explain';

/** what the player has right now: read from the running game by liveOf() */
export interface Live {
  gold: number; mana: number; manaMax: number; lives: number; maxLives: number; essence: number;
  greed: number; menace: number; wave: number; act: number; danger: number;
  smelters: number; smelterIncome: number; smelterCost: number; militia: number; militiaCost: number; palisades: number; palisadeCost: number;
  graftCost: number; mutateCost: number; rerollCost: number;
  relics: number; laws: number; keystones: number; evolutions: number; canSpecialise: number;
  adapted: ElementId | null;
}
export interface Term {
  id: string; name: string;
  /** every way a text may write it, separated by |. A variant with a capital letter matches only as written; an all-lower-case one matches any case */
  words: string;
  kind: string; icon: string; colour: string;
  text: string;
  /** the player's own number, when a run is on */
  now?: (l: Live) => string;
}

const C = { money: '#ffd23f', mana: '#7fe2ff', heart: '#ff9c8c', foe: '#ffb08a', hurt: '#ff9c8c', tower: '#8fc4ff', shot: '#8fe0d0', prize: '#ffc25a', fel: '#9bea72', build: '#e8cf9a', meta: '#d7a6ff', plain: '#dfe6ee' };
const EL: Record<ElementId, string> = { fire: '#ff9a52', frost: '#8fdcff', lightning: '#b9c6ff', gravity: '#c0a6ff', poison: '#a5e85f', arcane: '#e09bff', gold: '#ffd23f' };
const pct = (x: number) => `${Math.round(x * 100)}%`;
const n0 = (x: number) => Math.floor(x).toLocaleString('en');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const list = (xs: string[]) => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
const s = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

// ------------------------------------------------------------------------------------------------ what the forge already explains
/** [words, icon, colour] for each of forge-explain's keywords; the text is theirs */
const KW: Record<string, [string, string, string]> = {
  burn: ['burn|burns|burning|burnt|ignite|ignites|alight|Ignite', 'e-fire', EL.fire],
  chill: ['chill|chills|chilled|ice|Chill', 'e-frost', EL.frost],
  freeze: ['freeze|freezes|frozen|statue|statues', 'e-frost', EL.frost],
  shatter: ['shatter|shatters|shattered', 'w-shatter', EL.frost],
  stun: ['stun|stuns|stunned', 'e-lightning', EL.lightning],
  venom: ['infect|infected|infects', 'e-poison', EL.poison],
  pull: ['Throw|throws|throws enemies back|thrown', 'e-gravity', EL.gravity],
  crit: ['critical|critical hit|critical hits|critical hit chance|crit', 'w-crit', '#ff9fd8'],
  gold: ['coin|coins|coin pile|loot|looters', 'treasure', C.money],
  pierce: ['pierce|pierces|piercing', 'm-pierce', C.shot],
  bounce: ['bounce|bounces|ricochets', 'm-bounce', C.shot],
  chain: ['chain|chains|chaining|arcs to', 'm-chain', C.shot],
  split: ['split|splits|copies', 'm-split', C.shot],
  payload: ['Copies only', 'm-split', C.shot],
  area: ['Area|blast|blasts|explode|explodes|explosion|explosions', 'm-explosive', C.shot],
  field: ['burning ground|ground of its element|poisoned ground|icy ground|static|gravity well|gravity wells', 'm-lingering', C.shot],
  knockback: ['knockback|knock back|knocks back|knock enemies back|knocks enemies back|knock', 'm-giant', C.shot],
  homing: ['homing', 'm-homing', C.shot],
  harpoon: ['harpooned|sticks in it', 'd-harpoon', C.hurt],
  ramp: ['ramp|ramps|ramping|ramps up', 'd-beam', C.shot],
  twin: ['twin|twin shot', 'm-duplicate', C.shot],
  blackhole: ['black hole|black holes', 'm-vortex', EL.gravity],
  bonus: ['bonus effect|bonus effects', 'x-recast', C.meta],
  aura: ['aura|amplifier', 'resonance', C.tower],
  refract: ['bends shots|bend shots|bends the shots|bent shot|bent shots|bent hit|bent hits', 'd-prism', EL.frost],
  route: ['route|routes|routed', 'route', EL.frost],
  fan: ['fan|fans', 'm-split', EL.frost],
  steam: ['steam|fog', 'e-frost', EL.frost],
  gauss: ['Gauss', 'e-lightning', EL.lightning],
  flashfire: ['flashfire', 'e-fire', EL.fire],
  livewire: ['live wire', 'e-lightning', EL.lightning],
  grounding: ['Grounding', 'e-gravity', EL.gravity],
  jolt: ['jolt|speeds up your towers|speeds up towers', 'e-lightning', EL.lightning],
  rewind: ['rewind|rewinds|rewound|sends an enemy back|sends each enemy back', 'e-arcane', EL.arcane],
  furious: ['furious', 'warning', C.foe],
  bleed: ['bleed|bleeds|bleeding', 'm-serrated', C.hurt],
  curse: ['curse|curses|cursed|curse stack|curse stacks', 'm-hex', C.meta],
  detonate: ['detonate|detonates|detonation', 'm-catalyst', C.shot],
  armor: ['armour pierce|armour-piercing|ignores armour|ignore armour', 'm-longshot', C.shot],
  elite: ['elite|elites', 'crown', C.foe],
  spin: ['spin-up|full spin|at full spin|at full spin overheats', 'm-spinup', C.shot],
  rail: ['rail|rails', 'm-rail', C.shot],
  target: ['Aim|Targeting', 'target', C.tower],
};
const STATUS = new Set(['harpoon', 'burn', 'chill', 'freeze', 'stun', 'venom', 'bleed', 'curse', 'furious']);
const REACTION = new Set(['shatter', 'steam', 'gauss', 'flashfire', 'livewire', 'grounding', 'jolt', 'rewind', 'pull', 'gold']);
const kwKind = (k: string) => STATUS.has(k) ? 'Status' : REACTION.has(k) ? 'What elements do' : k === 'elite' ? 'The horde' : 'How shots behave';

// ------------------------------------------------------------------------------------------------ the rest, by hand
const t = (id: string, name: string, words: string, kind: string, icon: string, colour: string, text: string, now?: Term['now']): Term => ({ id, name, words, kind, icon, colour, text, now });
const spellCosts = [...ABILITIES].sort((a, b) => a.cost - b.cost);

const HAND: Term[] = [
  // ---- what you hold
  t('goldcoin', 'Gold', 'gold|treasury|Treasure', 'Resource', 'gold', C.money, 'Pays for towers, upgrades, the Forge, militia, barricades and Smelters. Earned from kills, Smelters and what you save.', (l) => `You have ${n0(l.gold)}.`),
  t('mana', 'Mana', 'mana', 'Resource', 'mana', C.mana, `Pays for your four spells (${spellCosts.map((a) => `${a.name} ${a.cost}`).join(', ')}). Fills from kills and, slowly, by itself during a wave.`, (l) => {
    const next = spellCosts.find((a) => a.cost > l.mana);
    return `You have ${n0(l.mana)} of ${l.manaMax}.${next ? ` ${next.name} needs ${next.cost}.` : ' Enough for any of them.'}`;
  }),
  t('integrity', 'The Heart', 'lives|life|Foundry Heart|the Heart|Heart|Hearts', 'Resource', 'heart', C.heart, 'What you defend. Every enemy that gets through the gate costs it lives. At zero lives the run is over.', (l) => `The Heart has ${n0(Math.max(0, l.lives))} of ${n0(l.maxLives)} lives.`),
  t('essence', 'Essence', 'essence', 'Resource', 'essence', C.meta, 'Kept when a run ends. Spend it in the Foundry, between runs, on starting runes and Keepsakes.', (l) => `You have saved ${n0(l.essence)}.`),
  t('greed', 'Greed', 'greed', 'Your choice', 'greed', C.money, 'More enemies in the next wave for more gold: each point adds 25% more enemies and pays 50% more gold. It goes back to zero after the wave.', (l) => l.greed ? `Now ${l.greed}: +${l.greed * 25}% enemies, +${l.greed * 50}% gold.` : 'Now 0.'),
  t('menace', 'Menace', 'menace', 'The horde', 'skull', C.foe, `Win a wave without a leak and the horde sends ${Math.round((MENACE.step - 1) * 100)}% more ogres and champions a point. It pays Essence, then an extra card. It falls when a wave costs a fifth of the Heart.`, (l) => `Now ${l.menace}.`),
  t('leak', 'Leak', 'leak|leaks', 'The horde', 'warning', C.heart, 'An enemy that reaches the gate. It costs the Heart lives: big enemies cost more, champions twice as much.'),

  // ---- the four spells
  t('cataclysm', 'Spells', 'spell|spells|Cataclysm|Cataclysms', 'Yours to cast', 'a-meteorstorm', C.mana, `Great magic you cast yourself during a wave: ${list(ABILITIES.map((a) => `${a.name} (${a.key})`))}. Paid with mana. Press its key, then click the horde.`, (l) => {
    const ok = ABILITIES.filter((a) => a.cost <= l.mana).map((a) => a.name);
    return ok.length ? `Ready now: ${list(ok)}.` : `You have ${n0(l.mana)} mana; the cheapest needs ${spellCosts[0].cost}.`;
  }),
  ...ABILITIES.map((a) => t(`ab:${a.id}`, a.name, a.id === 'zero' ? 'Absolute Zero' : a.name, `Spell · key ${a.key}`, `a-${a.id}`, C.mana, `${a.blurb} Reaches ${a.radius}m round the point you click. Costs ${a.cost} mana.`, (l) => a.cost <= l.mana ? 'Ready.' : `You have ${n0(l.mana)} of ${a.cost} mana.`)),

  // ---- building towers
  t('rune', 'Rune', 'rune|runes', 'Towers', 'forge', C.prize, 'Any part you win and fit into a tower: a Weapon, an Element, a Shot rune, a Trigger or a Bonus effect. It is never used up: put it in as many towers as you like. Press I to see yours, or click a slot on a tower.'),
  t('weapon', 'Weapon', 'weapon|weapons', 'Towers', 'd-bolt', C.tower, `The kind of tower: how it attacks. ${list(ALL_DELIVERIES.map((d) => DELIVERIES[d].name))}. Every tower has one.`),
  t('element', 'Element', 'element|elements|elemental', 'Towers', 'e-fire', C.tower, `What a tower's shots are made of, and what they do to enemies and to the ground: ${list([...ALL_ELEMENTS])}. A tower that absorbs another gains a second one.`),
  t('modifier', 'Shot rune', 'shot rune|shot runes|rune slot|rune slots', 'Towers', 'm-split', C.tower, `A rune that changes a tower's shots. A tower starts with ${BASE_MOD_SLOTS} rune slots and gains one ${SLOT_WHEN}. The same rune can go in twice, and the order can matter.`),
  t('trigger', 'Trigger', 'trigger|triggers|on-hit triggers', 'Towers', 'w-kill', C.tower, `Decides when a tower fires its bonus effect: ${list(ALL_WHEN.filter((w) => w !== 'none').map((w) => TRIGGER_WHEN[w].name))}.`),
  t('recursion', 'Steps deeper', 'recursion|steps deeper|set each other off|in a row', 'Towers', 'r-recursion', C.meta, 'A bonus effect can set off another, and so on, up to 3 in a row. Some relics and Keystones allow more.'),
  t('forge', 'Forge', 'Arcane Forge|the Forge|Forge|reforge|forged', 'Towers', 'forge', C.tower, 'Where you put runes together into towers. Press F to change a blueprint, or select a tower and press Reforge to change one that already stands. A new weapon ends the old one’s own paths, and a Keystone that no longer fits goes back to your runes.'),
  t('blueprint', 'Blueprint', 'blueprint|blueprints', 'Towers', 'forge', C.tower, 'One of the tower recipes on your build bar. Change it in the Forge; towers already standing keep the parts they have.'),
  t('evolution', 'Evolution', 'evolution|evolutions|evolve', 'Towers', 'evolution', C.prize, `A named combination of runes. A tower that matches one gets the name and 25% more damage for as long as it matches.`, (l) => `You have found ${l.evolutions} of ${EVOLUTIONS.length}.`),
  t('spec', 'Specialisation', 'specialise|specialisation|specialisations|specialisation path|signature', 'Towers', 'spec', C.tower, `At levels ${list(SPEC_LEVELS.map(String))} a tower picks one lasting improvement out of three. One of the three belongs to its weapon alone.`, (l) => l.canSpecialise ? `${s(l.canSpecialise, 'tower')} can choose now.` : ''),
  t('level', 'Level', 'level-ups|levelling|level up|level|levels', 'Towers', 'level', C.tower, `Towers rise through 10 levels, from kills or by paying for an Upgrade. Every level makes them stronger, and ${RUNES.slots ? 'levels 4 and 7 open' : 'every second level adds'} a rune slot.`),
  t('overclock', 'Overclock', 'overclock|heat|overheat|overheats', 'Towers', 'overclock', C.tower, 'Doubles a tower’s fire rate while its heat climbs. At 100% heat it blows up everything near it and stays silent for 8 seconds. Switch it off to let it cool.'),
  t('satchel', 'Your runes', 'satchel', 'Towers', 'forge', C.prize, 'All the runes and Keystones you have won in this run. Press I to open it, pick one, click a tower, then press the button to put it in.'),
  t('graft', 'Absorb', 'absorb|absorbs|absorbed|absorbing', 'Towers · key J', 'absorb', C.tower, 'One tower takes another into itself. It keeps its weapon, gains the other’s element as a second element and as many of its runes as fit. The other tower is gone.', (l) => `Costs ${l.graftCost} gold.`),
  t('mutate', 'Mutate', 'mutate|mutation', 'Towers', 'mutate', C.tower, 'Once per tower: a random extra rune, 50% more damage, and a strange habit you cannot choose.', (l) => `Costs ${l.mutateCost} gold.`),
  t('resonance', 'Resonance', 'resonance|resonating|resonator', 'Towers', 'resonance', C.tower, `A tower with a Resonance Crystal strengthens every other tower within 14m: ${RUNES.resonance ? 35 : 20}% more damage and 10% more fire rate for each.${RUNES.resonance ? '' : ' The tower that carries it deals 25% less.'}`),
  t('focus', 'Extra damage', 'Extra damage', 'Prisms', 'd-prism', EL.frost, `The extra damage a Prism adds to every shot that passes through it: ${pct(FOCUS)}, or ${pct(ATTUNED)} when the shot already has the Prism's element.`),
  t('attuned', 'Same element', 'Same element', 'Prisms', 'd-prism', EL.frost, `A shot that already has the Prism's own element. The Prism then adds ${pct(ATTUNED)} damage instead of ${pct(FOCUS)}.`),
  t('prism', 'Prism', 'Prism|Prisms', 'Weapon', 'd-prism', EL.frost, 'A tower that never fires. Other guns shoot at it, and it sends each shot on with its own element, its runes and more damage. Drag from a gun to a Prism to connect them.'),
  t('familiar', 'Familiar', 'familiar|familiars', 'Towers', 'd-summon', C.tower, 'A small creature made by a Familiar Kiln. It runs down enemies by itself and fades after a few bites.'),
  t('meteor', 'Meteor', 'meteor|meteors', 'Towers', 'a-meteorstorm', EL.fire, 'A rock that falls on a spot and hits everything in its blast.'),
  t('shards', 'Shards', 'shard|shards', 'Towers', 'x-shards', C.shot, 'Small splinters that fly outwards and hurt whatever they meet, with the element of the tower that made them.'),
  t('stack', 'Stack', 'stack|stacks', 'Status', 'm-hex', C.hurt, 'One layer of a status such as Bleed or Curse. Every new hit adds a layer, up to the number shown, and each layer makes it stronger.'),
  t('height', 'High ground', 'higher ground|high ground', 'Building', 'level', C.build, 'A tower on a hill sees further: 3% more range for each metre of height.'),

  // ---- the elements
  ...ALL_ELEMENTS.map((e): Term => {
    const g = ELEMENT_GUIDE[e], word: Record<ElementId, string> = {
      fire: 'Fire|fire tower|fire towers|fire damage|Ember', frost: 'frost|cold', lightning: 'lightning', gravity: 'gravity', poison: 'poisoned|poison', arcane: 'arcane', gold: 'Midas|gold tower|gold hit|forged of gold',
    };
    return t(`el:${e}`, cap(e), `${word[e]}|${ELEMENTS[e].lore}`, 'Element', `e-${e}`, EL[e], `${g.does}.`);
  }),

  // ---- prizes
  t('relic', 'Relic', 'relic|relics', 'Prize', 'r-whetstone', C.prize, 'A find that changes a rule for all your towers until the run ends. It works at once; there is nothing to place.', (l) => `You carry ${l.relics}.`),
  t('keystone', 'Keystone', 'Keystone|Keystones', 'Prize', 'core', C.prize, `A strong find with a price, offered after some waves and carried by one champion in each of the later acts. You choose one of three. Some go into one tower, others rule the whole run.`, (l) => l.keystones ? `${s(l.keystones, 'Keystone')} waiting to be set in a tower.` : ''),
  t('socket', 'Goes into one tower', 'Goes into one tower|go into one tower', 'Keystone', 'core', C.prize, `A Keystone that changes one tower. Select the tower, then click the Keystone in its panel. Each tower holds ${CORE_SLOTS}. Selling the tower gives them back.`, (l) => `You have ${l.keystones} to place.`),
  t('law', 'Rules the whole run', 'Rules the whole run|rule the whole run', 'Keystone', 'r-recursion', C.prize, 'A Keystone that changes the rules of the whole run, for better and for worse. It cannot be undone.', (l) => l.laws ? `${s(l.laws, 'rule')} in force.` : ''),
  t('draft', 'Reward cards', 'reward card|reward cards|reward|rewards', 'Prize', 'treasure', C.prize, 'The cards you choose from after each wave: runes, relics, gold, repairs or mana. Take one, reroll for new ones, or take gold instead.'),
  t('reroll', 'Reroll', 'reroll|rerolls|rerolled', 'Prize', 'reroll', C.prize, 'Deals new cards for gold. The price doubles each time and starts again after the next wave.', (l) => l.rerollCost ? `Next one: ${l.rerollCost} gold.` : 'The next one is free.'),
  t('rarity', 'Rarity', 'Common|Rare|Epic|Legendary', 'Prize', 'star', C.prize, 'How rare a card is: Common, Rare, Epic or Legendary. Rarer cards change more, and turn up more often in later waves.'),

  // ---- things you build on the field
  t('militia', 'Militia', 'militia|militia post|militia posts|spearmen', 'Your forces · key M', 'militia', C.build, `Three spearmen who hold a spot on the road. They come back 10 seconds after falling and heal between waves. At most ${MAX_POSTS} posts. They cannot reach flyers.`, (l) => `${l.militia} of ${MAX_POSTS} posted.${l.militia < MAX_POSTS ? ` The next costs ${l.militiaCost} gold.` : ''}`),
  t('palisade', 'Barricade', 'barricade|barricades', 'Your forces · key B', 'palisade', C.build, `A spiked wall across a road. Enemies have to break it down while your towers fire. It is mended after each wave. At most ${MAX_WALLS}. Flyers pass over it.`, (l) => `${l.palisades} of ${MAX_WALLS} built.${l.palisades < MAX_WALLS ? ` The next costs ${l.palisadeCost} gold.` : ''}`),
  t('smelter', 'Smelter', 'smelter|smelters', 'Your forces · key K', 'smelter', C.build, `A furnace on open ground that pays gold after every wave you clear, a little more each wave. At most ${MAX_SMELTERS}.`, (l) => `${l.smelters} of ${MAX_SMELTERS} built, ${l.smelterIncome} gold each.${l.smelters < MAX_SMELTERS ? ` The next costs ${l.smelterCost} gold.` : ''}`),
  t('interest', 'Interest', 'interest|treasury interest', 'Resource', 'treasure', C.money, `After each wave your savings earn ${pct(INTEREST)} more gold, at most ${INTEREST_MAX}.`, (l) => `Now worth ${Math.min(INTEREST_MAX, Math.floor(l.gold * INTEREST))}.`),

  // ---- things to do, which no card names: pages of the Field Guide (ui/book-pages.ts), never marked in a text
  t('build', 'Build a tower', '', 'Basics', 'd-bolt', C.tower, 'Pick a tower on the left, or press its number. Then click open ground beside a road. High ground sees further.'),
  t('win', 'The way to win', '', 'The run', 'crown', C.prize, `Survive ${TOTAL_WAVES} waves in three acts, and beat both Abyssal Warlords in the last. After that you may go on without end.`),
  t('early', 'Call the next wave', '', 'The run', 'early', C.money, 'Once a whole wave has arrived, you may start the next one on top of it. It pays gold at once. The reward cards wait for the next break. Only this wave’s interest is lost.'),
  t('mend', 'Heal the Heart', '', 'The run', 'repair', C.heart, `The Heart wins back ${MEND} lives after every wave, never more than it can hold. A Heart Mortar reward card gives more lives, and room for 10 more.`),
  t('sell', 'Sell a tower', '', 'Towers', 'sell', C.money, `Click the tower, then Sell. You get back ${pct(SELL_SHARE)} of everything you spent on it. Its Keystones come back to you, and its runes were always yours.`),
  t('move', 'Move a tower', '', 'Towers', 'follow', C.tower, `Between waves, click the tower, then Move. It costs ${pct(MOVE_SHARE)} of everything you spent on it. It keeps its level and its runes.`),
  t('silent', 'Why a tower stops', '', 'Towers', 'warning', C.hurt, 'A tower falls silent when it overheats (8 seconds), when a Warlord roars near it (3.5 seconds), or when enemies wreck it (until the wave ends). It also holds fire while smoke or steam hides the enemy. Click it: its panel says why.'),
  t('price', 'What a tower costs', '', 'Towers', 'gold', C.money, `The weapon, the element and every rune add to the price. Each rune after the first makes all of them ${pct(MOD_STEP)} dearer, and each tower of the same kind you own makes the next ${pct(COPY_STEP)} dearer.`),
  t('camera', 'Move the view', '', 'Controls', 'inspect', C.plain, 'Drag the ground to move, turn the wheel to zoom, and drag with the right button to turn and tilt. The view never moves by itself.'),
  t('losing', 'When you keep losing', '', 'Basics', 'heart', C.heart, 'Few strong towers beat many weak ones. Upgrade, hold the horde under your towers, and bring a second element.'),
  t('tutorial', 'First battles', '', 'Basics', 'road-ember', C.plain, 'Short battles that show one tool each. Find them on the title screen, and play any of them again.'),
  t('settings', 'Settings', '', 'Controls', 'settings', C.plain, 'Picture, sound and the size of the interface. Open the menu at the top right, then Settings.'),
  t('keys', 'Keys', '', 'Controls', 'help', C.plain, 'Every key and mouse control of the game.'),
  t('speed', 'Pause and speed', '', 'Controls', 'pause', C.plain, 'Space pauses the battle. You can still build and give orders. The button beside it runs the battle two or three times as fast.'),
  t('save', 'Save and leave', '', 'Controls', 'continue', C.plain, 'A siege saves by itself between waves. Leave when you like: Continue on the title screen takes you back. A wave you leave halfway starts again. The first battles are not saved: a level you leave starts from its first wave.'),
  t('inspect', 'Look at an enemy', '', 'Controls', 'inspect', C.plain, 'Click an enemy to see its health, what protects it and what hurts it. Tab goes from one strong enemy to the next.'),
  t('report', 'Tower report', '', 'Controls', 'swords', C.plain, 'After each wave it shows what every tower did, best first: damage, and damage for the gold it cost. Y colours the map by it.'),
  t('routes', 'Road marks', '', 'Controls', 'route', C.plain, 'Marks on the ground show where the next wave walks, and arcs show where it flies. P shows or hides them.'),
  t('reach', 'What a tower can hit', '', 'The field', 'target', C.build, 'What lights up is what it hits: hold a tower over open ground and that part of the road glows. Bridges are stone, so shots stop there. Hills never block.'),
  t('bridge', 'Bridges', '', 'The field', 'warning', C.build, 'Your Meteors break a bridge, and everyone on it falls. Towers only scratch it. The horde waits at the edge until it is rebuilt, 18 seconds later. Each time it comes back stronger.'),
  t('unlock', 'New tools and runes', '', 'Between runs', 'lock', C.meta, 'The first battles open the tools one by one. After that, Goals open new runes, Keystones and Masters. They count even when you lose.'),

  // ---- the field and the horde
  t('foe', 'Enemy', 'horde', 'The horde', 'skull', C.foe, 'Everything that marches on the Foundry Heart: from goblins by the thousand to the Abyssal Warlords. Click one to see what hurts it.'),
  t('wave', 'Wave', 'wave|waves', 'The run', 'begin', C.plain, `One attack by the horde. A run is ${TOTAL_WAVES} waves; after that you may go on for as long as you last.`, (l) => l.wave ? `This is wave ${l.wave}.` : ''),
  t('act', 'Act', 'act|acts', 'The run', 'codex', C.plain, `${WAVES_PER_ACT} waves in one land. Each act ends with a boss: a Warlord, then a great Juggernaut, then two Warlords.`, (l) => `You are in act ${l.act}.`),
  t('road', 'Oath', 'oath|Oath', 'The run', 'road-hollow', C.meta, `Chosen at the end of an act. It gives one thing and costs another for the next ${WAVES_PER_ACT} waves.`),
  t('gate', 'Gate', 'gate|gates', 'The field', 'shield', C.build, 'Where the roads end. Enemies that reach it hurt the Foundry Heart.'),
  t('chasm', 'Chasm', 'chasm|chasm edge|chasm edges', 'The field', 'warning', C.build, 'A drop beside the roads and under the bridges. Enemies pushed over it die at once and pay double gold.'),
  t('flyer', 'Flyers', 'flyer|flyers|flying enemies|fliers', 'The horde', 'air-yes', C.foe, 'Imps and wraiths. They ignore the roads and fly straight at the gate. Militia, barricades and burning ground cannot touch them.'),
  t('heavy', 'Heavy enemies', 'heavies|heavy enemies|heavy ones|heavy', 'The horde', 'armour', C.foe, 'Ogres, juggernauts and Warlords: too heavy to be thrown, and hard to stop.'),
  t('undead', 'Undead', 'undead', 'The horde', 'h-barrow', C.foe, 'Skeletons and wraiths. Poison barely hurts them, fire does not scare them and coins do not tempt them.'),
  t('champion', 'Champion', 'champion|champions', 'Elite', 'c-champion', C.foe, `${AFFIX_TEXT[AFFIX.champion]} Often has a second trait, such as Hasted or Shielded, and can drop a Keystone.`),
  t('affix', 'Champion traits', 'rare traits|champion traits', 'Elite', 'crown', C.foe, `A trait that makes one enemy an elite: ${list(Object.values(AFFIX_NAMES))}.`),
  ...Object.values(AFFIX).filter((b) => b !== AFFIX.champion).map((b) => t(`affix:${b}`, AFFIX_NAMES[b], AFFIX_NAMES[b], 'Elite', AFFIX_ICON[b], C.foe, AFFIX_TEXT[b])),
  t('ward', 'Ward', 'ward|wards|shields nearby', 'The horde', 'shield', C.foe, 'A glowing shield that takes damage before the enemy does. A Meteor Storm breaks it at once. Shamans give one to every enemy near them every few seconds. A champion’s own ward grows back when nothing hits it for four seconds, twice at most.'),
  t('armour', 'Armour', 'armour|armoured|armor', 'The horde', 'armour', C.foe, `Stops a share of every hit from a tower: 35% on a brute, 70% on a juggernaut. ${RUNES.sear ? 'Lightning ignores it; it stops burns, poison and bleeding half as well' : 'Lightning, burns, poison and bleeding ignore it'}; Lance Tip gets past half.`),
  t('resist', 'Resistance', 'resistance|resistances|resist|shrug off|shrugs off', 'The horde', 'shield', C.foe, 'Less damage from one element. Click an enemy to see what it resists.'),
  t('gear', 'Gear', 'gear|adapt|adapts', 'The horde', 'shield', C.foe, `When one element does most of the work, some enemies come dressed against it and take ${pct(VERB.traitResist)} less damage from it. Hit them with another element, or set a tower to aim at Gear wearers.`, (l) => l.adapted ? `They now dress against ${l.adapted}: ${TRAITS[l.adapted].name}.` : 'No gear yet.'),
  ...ALL_ELEMENTS.map((e) => t(`trait:${e}`, TRAITS[e].name, `${TRAITS[e].name}|${TRAITS[e].name}s`, `Gear against ${cap(e)}`, `e-${e}`, C.foe, `An enemy in this gear ${TRAITS[e].text}.`)),
  t('trait:wall', TRAIT_BY_ID[TRAIT_BULWARK]!.name, 'Shield-wall|shield-bearer|shield-bearers|tower shield|tower shields|phalanx', 'Gear against blasts', 'shield', C.foe, `Some enemies carry tower shields: ${TRAIT_BY_ID[TRAIT_BULWARK]!.text}. Hit them from behind, or with rails, beams or single strong shots.`),
  t('trait:smoke', CENSER_TRAIT.name, 'Censer-bearer|Censer-bearers|censer|censers|smoke|Smoke', 'Gear against far guns', 'warning', C.foe, `An enemy that ${CENSER_TRAIT.text}.`),
  ...(flags.strata ? [t('torch', 'Torch', 'torch|hill of the dead', 'The field', 'e-fire', C.build, 'The dead pile up on the road and slow the living, but legions of undead rise from them. One torch a wave: burn a road clean before the wave, or blow up one hill during it.')] : []),
  t('fork', 'Forked roads', '', 'The field', 'route', C.build, 'Where a road forks, close one way with a barricade and the horde takes the other. Close both, and they break through.'),
  t('twogates', 'The two gates', '', 'The field', 'route', C.build, 'One way is open, the other shut. After every wave they change over. Between waves you can swing them once more for gold.'),
  t('turn', 'Turn a tower', '', 'Controls', 'reroll', C.tower, 'Click a Spring Plate, a Boulder Cradle or a Wrecking Ball and press T. It throws, rolls or swings another way, and lights on the road show where. On other towers T changes whom they aim at.'),
  t('cover', 'Enemies who cover each other', 'company|companies', 'The horde', 'shield', C.foe, `Some enemies keep others alive. A Hex Shaman gives wards to all who are near. A shield-bearer stops blasts for those behind. Vampiric champions heal when others die near them.${PUSH.on ? ` From wave ${PUSH.from} on they come in companies of kinds that do this for each other.` : ''}`),
  ...(RUNES.volley && RUNES.halo ? [t('newrunes', 'Runes with new rules', '', 'Towers', 'm-split', C.prize, 'Volley, Longshot, Halo, Catalyst, Detonator, Conductor, Fracture, Ramjet, Seeker, Mitosis and the Resonance Crystal work differently from before. Each has a page with its rule of today.')] : []),
  t('laststand', 'Last Stand', 'Last Stand', 'The run', 'heart', C.heart, 'Once a run, when the Heart first falls to 35%, it erupts: every enemy near the gate is hurt and stunned, and all towers fire 60% faster for 15 seconds.'),
  ...ENEMY_TYPES.map((d): Term => {
    const w: Record<EnemyKind, string> = { goblin: 'goblin|goblins', orc: 'brute|brutes', skeleton: 'skeleton|skeletons|legionary|legionaries|legion', imp: 'imp|imps', ogre: 'ogre|ogres', burrower: 'burrower|burrowers', shaman: 'shaman|shamans', boss: 'boss|bosses|Warlord|Warlords|Abyssal Warlords', wraith: 'wraith|wraiths', juggernaut: 'juggernaut|juggernauts' };
    return t(`foe:${d.kind}`, d.name, `${w[d.kind]}|${d.name}`, d.undead ? 'The horde · undead' : 'The horde', d.flying ? 'air-yes' : 'skull', C.foe, d.blurb);
  }),

  // ---- between runs
  t('foundry', 'The Foundry', 'The Foundry|Foundry', 'Between runs', 'foundry', C.meta, 'Your home between runs: spend Essence on starting runes and Keepsakes, choose a Master.'),
  t('master', 'Master', 'Master|Masters|Foundry Masters', 'Between runs', 'forge', C.meta, 'Who leads the run. Each Master starts with other runes and blueprints and has a rule of their own. Won by completing Goals.'),
  t('keepsake', 'Keepsake', 'Keepsake|Keepsakes', 'Between runs', 'dice', C.meta, 'Bought once with Essence, taken into a run: it changes one rule in your favour.'),
  t('heat', 'Danger', 'Danger', 'Between runs', 'ascension', C.meta, `How hard a run is, from 0 to ${MAX_DANGER}. You choose it before the run. Each step adds one hardship and pays ${pct(DANGER_ESSENCE)} more Essence.`, (l) => l.danger ? `This run: ${l.danger}.` : ''),
  t('goal', 'Goal', 'Goal|Goals', 'Between runs', 'achievement', C.meta, 'A task that opens new runes, Keystones, Masters or rules. It counts even when you lose the run.'),
  t('sealed', 'Sealed', 'sealed|unseals|unsealed|unseal', 'Between runs', 'lock', C.meta, 'Not in the game yet: it cannot turn up on a card until you complete its Goal.'),
  t('chronicle', 'Chronicle', 'Chronicle', 'Between runs', 'codex', C.meta, 'The story of the Foundry. One page opens each time a run ends.'),
  t('daily', 'Daily Rite', 'Daily Rite', 'Between runs', 'daily', C.meta, 'The same battlefield, waves and cards for everyone today.'),
  t('seed', 'Seed', 'seed', 'The run', 'dice', C.meta, 'A number that decides the battlefield, the waves and the cards. The same seed gives the same run.'),
];

// ------------------------------------------------------------------------------------------------ everything with a proper name
const dot = (x: string) => (/[.!?…]$/.test(x) ? x : `${x}.`);
const named: Term[] = [
  ...ALL_DELIVERIES.filter((d) => d !== 'prism').map((d) => t(`part:delivery:${d}`, DELIVERIES[d].name, { bolt: 'Gatlings', cannon: 'Siege Orbs', beam: 'Focus Lenses', arc: 'Tesla|Tesla Coils', nova: 'Pulse Obelisks', mine: 'mine|mines', summon: 'Kiln|Familiar Kilns', meteor: 'Sky Anchors', harpoon: 'Harpoon Guns', boulder: 'Boulder Cradles', spring: 'Spring Plates|plate', wrecker: 'Wrecking Balls|ball', prism: '' }[d] + `|${DELIVERIES[d].name}`, 'Weapon', `d-${d}`, C.tower, dot(DELIVERIES[d].blurb))),
  ...ALL_MODS.map((m) => t(`part:mod:${m}`, MODS[m].name, m === 'serrated' ? `${MODS[m].name}|Serrated` : m === 'longshot' ? `${MODS[m].name}|Longshot` : MODS[m].name, 'Shot rune', `m-${m}`, C.shot, dot(partLine('mod', m).line))),
  ...ALL_WHEN.filter((w) => w !== 'none').map((w) => t(`part:when:${w}`, TRIGGER_WHEN[w].name, TRIGGER_WHEN[w].name, 'Trigger', `w-${w}`, C.tower, dot(partLine('when', w).line))),
  ...ALL_WHAT.map((x) => t(`part:what:${x}`, TRIGGER_WHAT[x].name, x === 'nova' ? 'Nova|novas' : TRIGGER_WHAT[x].name, 'Bonus effect', `x-${x}`, C.meta, dot(partLine('what', x).line))),
  ...RELICS.map((r) => t(`relic:${r.id}`, r.name, r.name, 'Relic', `r-${r.id}`, C.prize, r.blurb)),
  ...CORES.map((k) => t(`ks:${k.id}`, k.name, k.name, `Keystone · ${k.kind === 'law' ? 'rules the whole run' : 'goes into one tower'}`, k.ico, C.prize, `${k.blurb} Price: ${k.price.charAt(0).toLowerCase()}${k.price.slice(1)}`)),
  ...EVOLUTIONS.map((e) => t(`evo:${e.id}`, e.name, e.name, 'Evolution', 'evolution', C.prize, `${e.blurb} +25% damage.`)),
  ...MASTERS.map((m) => t(`master:${m.id}`, m.name, `${m.name}|${m.name.replace('The ', '')}`, 'Master', m.ico, C.meta, m.rule)),
];

export const TERMS: Term[] = [
  ...Object.entries(KW).map(([id, [words, icon, colour]]) => t(id, KEYWORDS[id].name, words, kwKind(id), icon, colour, KEYWORDS[id].text)),
  ...HAND, ...named,
];
export const TERM: Record<string, Term> = Object.fromEntries(TERMS.map((x) => [x.id, x]));

// ------------------------------------------------------------------------------------------------ marking text up
/** ordinary phrases that contain a glossary word but do not mean it; swallowed whole, never marked */
export const PLAIN_PHRASES = ['fire rate', 'fire the', 'fires a bonus', 'split in two', 'split on kills', 'chain reaction', 'holding fire', 'becomes a weapon', 'on the field', 'every goal', 'by the thousand'];

const exact = new Map<string, string>(), lower = new Map<string, string>();
/** two terms that both claim a word: the first keeps it (listed by the test) */
export const CLASHES: string[] = [];
for (const x of TERMS) for (const w of x.words.split('|')) {
  if (!w) continue;
  const m = w === w.toLowerCase() ? lower : exact;
  const had = m.get(w);
  if (had && had !== x.id) CLASHES.push(`${w}: ${had}, ${x.id}`); else m.set(w, x.id);
}
const re = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/'|’/g, "(?:'|’|&#39;)").replace(/ /g, '\\s+');
const all = [...new Set([...exact.keys(), ...lower.keys(), ...PLAIN_PHRASES])].sort((a, b) => b.length - a.length);
const WORD = new RegExp(`(?<![\\p{L}\\p{N}&#-])(?:${all.map(re).join('|')})(?![\\p{L}\\p{N}]|-\\p{L})`, 'giu');
const PLAIN = new Set(PLAIN_PHRASES.map((x) => x.toLowerCase()));
/** the term a run of text names, if any */
export function termOf(w: string): string | undefined {
  const k = w.replace(/\s+/g, ' ').replace(/&#39;/g, '’'), q = k.replace(/’/g, "'");
  return exact.get(k) ?? exact.get(q) ?? (PLAIN.has(k.toLowerCase()) ? undefined : lower.get(k.toLowerCase()));
}

export interface GlossOpts {
  /** terms already marked nearby: pass one set for all the texts of a card, so a word is marked once per card */
  seen?: Set<string>;
  /** the term this text explains: never marked inside its own explanation */
  self?: string;
}
/** plain text, escaped and marked: the one call for a line of text */
export const glossed = (text: string, o?: GlossOpts) => gloss(esc(text), o);
/** nothing is marked inside these: controls, headings, and whatever already has a tooltip */
const SHUT = /^<(a|button|kbd|h1|h2|h3|svg|script|style|textarea|select)\b|\sdata-tip=|\sclass="[^"]*\bgl\b/i;
const VOID = /^<(br|img|hr|input|wbr|meta|link)\b|\/>$/i;

/**
 * Marks the first mention of each glossary term in a piece of HTML (escaped text, or markup made of it).
 * Whole words, longest first, never inside a tag, a control, or something that has its own tooltip.
 */
export function gloss(html: string, o: GlossOpts = {}): string {
  if (o.seen) return marked(html, o, o.seen);
  // the same descriptions are shown again and again: each is searched for terms once
  const key = `${o.self ?? ''}|${html}`; let out = done.get(key);
  if (out === undefined) { if (done.size >= 600) done.clear(); done.set(key, (out = marked(html, o, new Set()))); }
  return out;
}
const done = new Map<string, string>();
function marked(html: string, o: GlossOpts, seen: Set<string>): string {
  let shut = 0, depth = 0, out = '';
  for (const part of html.split(/(<[^>]*>)/)) {
    if (part.startsWith('<')) {
      out += part;
      if (part.startsWith('</')) { if (shut && depth === shut) shut = 0; depth--; }
      else if (!VOID.test(part) && !part.startsWith('<!')) { depth++; if (!shut && SHUT.test(part)) shut = depth; }
      continue;
    }
    out += shut || !part ? part : part.replace(WORD, (w) => {
      const id = termOf(w);
      if (!id || id === o.self || seen.has(id)) return w;
      seen.add(id);
      return `<span class="gl" data-tip="kw:${id}" title="">${w}</span>`;
    });
  }
  return out;
}

/** the terms a text names, in reading order (keyboard focus shows them all) */
export function termsIn(html: string): string[] {
  const seen = new Set<string>();
  gloss(html, { seen });
  return [...seen];
}

// ------------------------------------------------------------------------------------------------ one explanation, and where it goes
const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export function liveOf(g: Game): Live | null {
  const r = g.run, w = g.world;
  if (!r || !w) return null;
  return {
    gold: w.gold, mana: r.mana, manaMax: 300, lives: w.lives, maxLives: w.maxLives, essence: g.meta.essence,
    greed: r.greed, menace: r.menace, wave: r.wave, act: g.act, danger: r.danger,
    smelters: w.smelters.length, smelterIncome: g.smelterIncome(), smelterCost: g.smelterCost(), militia: w.posts.length, militiaCost: g.postCost(), palisades: w.barricades.length, palisadeCost: g.barricadeCost(),
    graftCost: g.graftCost(), mutateCost: g.mutateCost(), rerollCost: g.rerollCost(),
    relics: r.relics.length, laws: r.laws.length, keystones: Object.values(r.cores ?? {}).reduce((a, b) => a + b, 0), evolutions: g.meta.evolutions.length,
    canSpecialise: w.towers.filter((t) => pendingSpecTier(t.level, t.specs) >= 0).length, adapted: r.adapted,
  };
}

/** one term's explanation; `deep` = its own words can be hovered too */
export function termHTML(id: string, live: Live | null, deep = true): string {
  const x = TERM[id];
  if (!x) return '';
  const now = live && x.now ? x.now(live) : '';
  return `<div class="wt-h"><i class="gi gi-${x.icon}"></i><span>${esc(x.name)}</span><small>${esc(x.kind)}</small></div><p>${deep ? gloss(esc(x.text), { self: id }) : esc(x.text)}</p>${now ? `<p class="now">${esc(now)}</p>` : ''}`;
}

/** in the Forge: under the rune, else over it, left of what the tower does (`out`). Too tall for both: beside the rune, all of it on screen */
export function forgeTip(b: Box, out: Box, w: number, h: number, H: number): { x: number; y: number } {
  const m = 6, x = Math.max(m, Math.min(b.left, out.left - w - m));
  if (b.bottom + m + h <= H - m) return { x, y: b.bottom + m };
  if (b.top - m - h >= m) return { x, y: b.top - m - h };
  return { x: b.right + m + w <= out.left - m || b.left - m - w < m ? b.right + m : b.left - m - w, y: Math.max(m, Math.min(b.top, H - h - m)) };
}

export interface Box { left: number; top: number; right: number; bottom: number }
/** where a w × h tooltip goes: beside what is being read (right, left), else under or over it, always on screen. Screen pixels. */
export function placeTip(word: Box, reading: Box, w: number, h: number, W: number, H: number): { x: number; y: number } {
  const gap = 10, m = 6;
  const cy = (y: number) => Math.max(m, Math.min(H - h - m, y)), cx = (x: number) => Math.max(m, Math.min(W - w - m, x));
  const top = cy(word.top - 14);
  if (reading.right + gap + w <= W - m) return { x: reading.right + gap, y: top };
  if (reading.left - gap - w >= m) return { x: reading.left - gap - w, y: top };
  const x = cx((word.left + word.right) / 2 - w / 2);
  if (reading.bottom + gap + h <= H - m) return { x, y: reading.bottom + gap };
  if (reading.top - gap - h >= m) return { x, y: reading.top - gap - h };
  // the text fills the screen: right under the word's own line, or right above it
  return word.bottom + 6 + h <= H - m ? { x, y: word.bottom + 6 } : { x, y: cy(word.top - 6 - h) };
}
