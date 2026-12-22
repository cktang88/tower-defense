// What a beginner means, for the Field Guide's search: their own words for things ("gun", "the big guy", "wont"), and pairs of
// ideas that together say what they want ("red" + "ball" is the Heart). Slips are forgiven here as well as in the pages' words.
import { slips, split, stem } from './book-words';

/** ideas, each with the words people use for it */
const IDEA: Record<string, string> = {
  tower: 'tower towers gun guns turret turrets cannon cannons weapon weapons thingy defence defences defense building buildings',
  foe: 'enemy enemies monster monsters guy guys dude dudes man men creature creatures mob mobs baddie baddies bad goblin goblins skeleton zombie zombies demon demons they them those people unit units army horde him he one ones it',
  not: 'not no dont doesnt wont isnt arent cant cannot couldnt wouldnt never didnt nothing none without stopped stops stop refuses useless hardly barely',
  shoot: 'shoot shoots shooting shot fire fires firing attack attacks attacking work works working',
  do: 'do does doing done', whom: 'him them enemy enemies monster monsters guy guys he they', self: 'i my me mine im',
  hurt: 'hurt hurts hurting damage damaging harm kill kills killing die dies dying hit hits hitting injure dent scratch effect care affect affected affects',
  far: 'other far away side reach across under behind over road distance close near',
  lose: 'lose losing loosing loose lost dying overrun overwhelmed fail failing failed defeated beaten impossible stuck hard difficult struggling unfair hopeless',
  red: 'red pink', blue: 'blue cyan', yellow: 'yellow gold golden orange', purple: 'purple violet magenta',
  round: 'ball orb circle bubble globe sphere bottle potion bar number counter meter liquid gauge thing',
  ring: 'ring circle glow glowing halo outline aura sparkle light round lit',
  arrow: 'arrow arrows chevron chevrons triangles lines line dots marks markers trail',
  hole: 'hole pit gap stuff river water fog smoke thing abyss canyon ravine bottomless void cliff edge drop area ground lava',
  fly: 'fly flys flies flying flyer flyers bat bats bird birds dragon dragons wings winged air airborne sky',
  boss: 'boss bosses warlord horns horned king demon giant final',
  beat: 'beat beating defeat kill destroy fight win against',
  view: 'camera view screen around map angle perspective closer',
  turn: 'move moving turn rotate spin look looking tilt zoom scroll pan see drag',
  quick: 'fast faster quick quicker quickly speed slow slower boring wait waiting forever ages long hurry',
  halt: 'pause paused pausing frozen freeze froze stopped stuck',
  game: 'game it everything time battle screen all go',
  shake: 'shake shakes shaking shaky wobble wobbly trembling jitter dizzy sick',
  noise: 'music sound sounds sfx volume mute unmute loud louder quiet quieter silent noise noisy audio song',
  text: 'text font letters writing words ui interface menu buttons', size: 'small smaller tiny big bigger large larger read readable see size blurry',
  save: 'save saved saves saving progress quit leave close exit resume', wrong: 'wrong mistake accident accidentally misclick misclicked bad oops',
  put: 'put place placed placing build buy building drop set plant', spot: 'spot place position where location somewhere there',
  drop: 'delete remove destroy rid undo demolish trash cancel', better: 'better stronger strong improve upgrade upgraded powerful power boost buff',
  change: 'change swap switch different customise customize modify edit replace make create design own', card: 'card cards rune runes reward rewards item items stone stones gem gems loot thing prize',
  where: 'where wheres lost gone find disappeared disappear vanished missing went', won: 'won got get picked chose choose chosen took take',
  anvil: 'anvil hammer blacksmith smith workshop', rock: 'rock stone boulder robot giant statue golem', person: 'man guy dude person giant monster hero character',
  sword: 'sword swords spear spears knight knights men soldiers soldier people troops', back: 'back again return returned revive revived rise resurrect respawn', life: 'life alive dead undead grave living',
  up: 'up more higher went increase increased increasing rise rising goes keep keeps', cost: 'cost costs price prices pricey expensive priced',
  money: 'money gold coin coins cash afford broke poor rich', want: 'not no dont cant need more get enough out how earn make',
  first: 'first start starting begin beginning now next supposed new', what: 'what wat whats how hows do does to',
  which: 'which what wich whats best', good: 'best good better buy pick choose use build strongest strong', next: 'next early another', call: 'start call begin skip send', wave: 'wave waves round rounds level levels',
  heal: 'heal healing repair fix restore recover regain regenerate mend', heart: 'heart hearts life lives health hp base castle',
  shiny: 'shiny glowing glow blue white bright', bubble: 'bubble shield shields ball barrier forcefield', huge: 'big bigger huge glowing name named special large crown different',
  block: 'stop stops block hold holds keep delay trap wall slow slows', join: 'join joined merge combine fuse together stack', two: 'two both 2 towers',
  dig: 'dig digs digging underground tunnel burrow burrowing buried worm worms mole moles dirt', ghost: 'ghost ghosts ghostly spirit spirits spooky transparent phantom',
  ice: 'ice frost cold freezing', hot: 'fire burn burning flames', split: 'split splits fork forks forked divides branches',
  teach: 'tutorial tutorials tutoral training lesson lessons practice learn teach instructions', many: 'many long much number total', end: 'end finish over win', skull: 'skull skulls',
  keep: 'keep carry lose stays permanent', die: 'die death dead over lose', opt: 'settings setting options option graphics fps lag laggy language resolution brightness colourblind colorblind',
  slow: 'slow slower slows slowly delay', broken: 'blow blew blown explode exploded broken breaks broke grey gray smoking wrecked destroyed dead gone ruined sparks burning', left: 'left', number: 'number numbers 1 2 3 4 5 6 buttons icons squares boxes',
  slot: 'slot slots', emerge: 'out up appear appears come comes pop pops popping under underneath below from', soil: 'ground earth floor soil dirt underground', seeing: 'see check find view where know tell', most: 'most stats statistics score performed performance doing kills least worst ranking', berserk: 'crazy mad super insane suddenly turbo', closeend: 'end last almost dying low', walk: 'walk walks walking pass past slip slips through run runs', cheap: 'cheap cheapest', furnace: 'furnace oven factory mine smelt',
  magic: 'spell spells magic power powers ability abilities cast casting ultimate superpower', notyet: 'grey greyed ready cooldown locked disabled unavailable', greens: 'green poison poisoned slime', still: 'moving stand standing still',
  strike: 'attack attacks attacking shooting shoot archers catapult break breaks breaking damage hurt', rightone: 'wrong choose choosing pick which who target targets priority aim aiming', high: 'height high higher hill hills cliff top', path: 'path paths specialization specialisation', three: 'three 3 choice choices option pick wrong undo',
  easy: 'easy easier mode difficulty', mixes: 'mix mixing mixed together combo combos combine synergy pair well match', element: 'element elements fire ice lightning poison frost water wet',
  mender: 'heals healer healing healed heal shaman', tiny: 'small tiny little fast', heavyset: 'big slow huge fat ogre troll ram', window: 'number numbers counter count top left many', enemy: 'enemy enemies monster monsters guy guys dude dudes creature creatures goblin goblins zombies mob mobs thing things', mytower: 'tower towers gun guns turret turrets cannon', spellword: 'q e r t f g h n o p u y z x c v b k j', few: 'few single only', named: 'name names named title bigger', some: 'some certain them', last: 'end last final', killed: 'killed kills kill beat died', dark: 'dark darker bright brighter brightness', shut: 'close shut hide panel window popup', above: 'over above floating heads popping', armoured: 'armor armour armored armoured metal plate tank tanky', click: 'click press tap select', room: 'room space', plays: 'work works working play played', too: 'too many', fence: 'wall walls barricade barricades fence', down: 'down lost gone lose less losing', over: 'over restart new again', begin: 'start restart new begin',
  hard: 'harder hard difficulty challenge', again: 'again replay after another', help: 'help stuck confused lost noob hopeless',
};
/** all of the first ideas and none of those after '-', then the page and how strongly it is meant */
const MEANS: [string, string, number][] = [
  ['red round', 'integrity', 16], ['blue round', 'mana', 16], ['yellow ring', 'spec', 14], ['yellow tower ring', 'spec', 6], ['arrow', 'routes', 12], ['arrow yellow', 'routes', 8], ['purple hole', 'chasm', 18],
  ['not shoot tower', 'silent', 12], ['not do tower - whom', 'silent', 9], ['not do whom', 'resist', 12], ['not shoot tower far', 'reach', 16], ['not hurt far tower', 'reach', 10], ['not hurt - lose heart', 'resist', 11], ['not hurt foe - lose heart', 'resist', 5],
  ['fly', 'flyer', 14], ['boss - fly', 'foe:boss', 13], ['boss fly', 'foe:imp', 12], ['boss beat', 'foe:boss', 14], ['lose - heart save card where', 'losing', 13], ['lose - not heart save card', 'losing', 5], ['help', 'losing', 8], ['lose heart - save', 'integrity', 8],
  ['quick game - whom hurt', 'speed', 11], ['halt game', 'speed', 11], ['view turn', 'camera', 13], ['view', 'camera', 6], ['shake', 'settings', 20], ['noise', 'settings', 20], ['text size', 'settings', 18], ['opt', 'settings', 16],
  ['save - money', 'save', 9], ['save game', 'save', 5], ['wrong tower', 'move', 14], ['wrong put', 'move', 12], ['drop tower', 'sell', 14], ['better tower - which', 'level', 10], ['change tower', 'forge', 10], ['change shoot', 'forge', 11], ['anvil', 'forge', 14],
  ['card where won', 'satchel', 8], ['card where - put', 'satchel', 12], ['card what - where', 'rune', 5], ['rock person', 'golem', 17], ['sword', 'militia', 12], ['back life - self', 'undead', 16], ['cost up', 'price', 14], ['cost', 'price', 6],
  ['money want', 'goldcoin', 11], ['money want - cost', 'goldcoin', 3], ['what first - wave', 'build', 11], ['put tower - which fence', 'build', 9], ['put not - fence', 'build', 7], ['which good tower', 'weapon', 17], ['call next wave', 'early', 16], ['heal heart', 'mend', 13],
  ['shiny bubble', 'ward', 16], ['huge foe - boss hurt', 'champion', 5], ['block foe - fly', 'palisade', 7], ['join two', 'graft', 12], ['dig', 'foe:burrower', 18], ['ghost', 'foe:wraith', 18], ['split foe', 'fork', 5], ['split far', 'fork', 12],
  ['slow whom', 'chill', 15], ['broken tower - drop', 'silent', 13], ['left number', 'blueprint', 14], ['save money', 'interest', 14], ['slot', 'modifier', 9], ['plays game what - tower save', 'build', 12], ['too foe', 'losing', 9], ['heal fence', 'palisade', 16],
  ['bubble', 'ward', 6], ['emerge soil enemy', 'foe:burrower', 18], ['seeing most mytower', 'report', 30], ['berserk closeend', 'laststand', 24], ['which good huge', 'weapon', 24], ['enemy walk - heart lose', 'losing', 9], ['mytower walk', 'reach', 8], ['cheap', 'price', 14], ['furnace', 'smelter', 14], ['magic', 'cataclysm', 14], ['magic notyet', 'mana', 18], ['spellword what', 'keys', 9], ['enemy blue', 'chill', 14], ['enemy greens', 'venom', 9],
  ['not still enemy', 'freeze', 11], ['enemy strike mytower - far', 'silent', 11], ['rightone shoot - put fence', 'target', 14], ['high mytower', 'height', 14], ['path three', 'spec', 14], ['path change', 'spec', 12], ['easy', 'ascension', 6], ['easy', 'losing', 7], ['mixes element', 'combos', 14], ['mixes what', 'combos', 12],
  ['mender enemy', 'foe:shaman', 14], ['ice magic', 'ab:zero', 20], ['tiny enemy - boss', 'foe:goblin', 5], ['heavyset enemy - boss', 'heavy', 6], ['window left enemy', 'wave', 14], ['three rightone what - path mytower', 'draft', 7], ['put fence', 'palisade', 18], ['fence', 'palisade', 5], ['named some', 'champion', 12], ['last huge', 'foe:boss', 12], ['few tower hurt', 'weapon', 13], ['dark', 'settings', 12], ['shut', 'keys', 9], ['number above', 'settings', 13], ['armoured', 'armour', 8], ['room', 'reach', 6], ['money down', 'price', 11], ['begin over', 'save', 12], ['which tower', 'weapon', 8], ['heal', 'mend', 6], ['teach', 'tutorial', 20], ['many wave', 'win', 14], ['beat game - boss', 'win', 8], ['skull', 'foe', 10], ['keep die', 'foundry', 9], ['hard again', 'ascension', 12],
];
const FORM = new Map<string, string[]>();
for (const [idea, xs] of Object.entries(IDEA)) for (const w of xs.split(' ')) FORM.set(w, [...(FORM.get(w) ?? []), idea]);
const LONG = [...FORM.keys()].filter((w) => w.length > 3);
/** the ideas in a question */
export function ideas(query: string, knownWord: (stemmed: string) => boolean): Set<string> {
  const out = new Set<string>();
  for (const w of split(query)) {
    let hit = FORM.get(w);
    if (!hit && w.length > 3 && !knownWord(stem(w))) { let best = 2; for (const v of LONG) { const d = slips(w, v, 1); if (d < best && (v[0] === w[0] || d === 1 && w.length > 4)) { best = d; hit = FORM.get(v); } } }
    for (const i of hit ?? []) out.add(i);
  }
  return out;
}
/** how much each page is meant by the question */
export function meant(query: string, knownWord: (stemmed: string) => boolean): Map<string, number> {
  const has = ideas(query, knownWord), out = new Map<string, number>();
  for (const [rule, page, much] of MEANS) {
    const [all, none = ''] = rule.split(' - ');
    if (all.split(' ').every((i) => has.has(i)) && !none.split(' ').some((i) => has.has(i))) out.set(page, (out.get(page) ?? 0) + much);
  }
  return out;
}
