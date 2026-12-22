// Questions people ask, by the page that answers them. The search compares a new question with these by the words and ideas
// they share, so it need not be asked the same way. Write them as a tired beginner would; one line a page.
import { ideas } from './book-intents';
import { split, stem } from './book-words';

const ASKED = `
build: what do i do first; how do i place a tower; where can i build; cant place it here; why is the spot red; how do i start; how does this game work; what am i supposed to do; put down a tower
integrity: what is the red ball; what is the building i have to protect; health bar is low; how much health do i have left; why am i losing health; what happens when they reach the end; what happens if enemies get through; base health
leak: one got through; some enemies slipped past; how do i stop them getting through; they reached the gate
win: how do i win; how many waves are there; how long is the game; how many levels; when does it end; what happens after the last wave
wave: the skull number at the top of the screen; what comes next; which enemies are coming next wave; how many enemies left; how do i start the wave; begin wave button; where is the start button
early: next wave while enemies are still alive; call next wave early; bonus for starting the wave quickly; skip the waiting between waves; start sooner for more gold
mend: how do i heal the heart; get health back; repair the base; restore lives; heal the castle
laststand: towers go crazy when im almost dead; tower goes faster at the end when health is low; everything shoots faster when im about to lose
menace: what is menace; more elites and ogres for more reward; danger level
greed: what is greed; more money for more danger; plus and minus button next to the wave; make the wave harder for more gold
losing: i keep losing; i always die; it is much too hard for me; how do i get further; any tips; overrun every time; they are too strong for me; what am i doing wrong
tutorial: is there a tutorial; show me how to play; training; play the lessons again; practice levels
goldcoin: how do i get more money; how to earn gold; no money left; cant afford anything; where does gold come from; coins
interest: money for not spending; should i save my gold; do coins grow if i keep them; bonus for keeping gold
price: why does it cost more every time; towers cost too much; price goes up; how much is a tower; cheapest tower; how many towers can i have
mana: what is the blue ball; blue stuff ran out; how do i get mana back; mana doesnt fill up; not enough mana for a spell
height: does high ground matter; tower on a hill; build higher up; is it better on top of the cliff
chasm: what is the purple hole; throw them in the pit; push enemies off the edge; knock them into the hole; throw them off
reach: how far does it shoot; see the range of a tower; big green circle; tower cant reach the other road; shoot the far road; it is too far away; they walk past out of range
bridge: bridge collapsed; can i break the bridge; the bridge is cracking; drop them with the bridge; rebuild the bridge
fork: the road splits; two roads which one do they take; send them the other way; enemies split up at the crossing; make them take the long road
routes: curved coloured lines in the air; what are the arrows on the road; where do they walk; which way are they coming; hide the lines on the ground; coloured lines; where do flying ones go
settings: turn the sound off; music too loud; text too small; buttons are tiny; too much shaking; hide damage numbers; game is laggy; my computer is slow; change language; too dark; delete my save; bigger letters
keys: what are the shortcuts; which key does what; keyboard controls; mouse controls; close the window; cancel what im holding; hotkeys
camera: how do i move the view; turn the camera; zoom in; look around; see from the side; screen moves by itself; rotate
speed: make it go faster; fast forward; pause the game; slow it down; the game is so slow; stop time
save: does it save; can i quit and come back; game crashed did i lose my progress; continue later; start over; restart the run; go back to the menu
inspect: click on an enemy; see enemy health; info about a monster; look at a tower closely; what is that enemy called
report: which tower did the most damage; who killed the most; which tower is doing nothing; is my tower any good; tower stats; best tower this wave; how much damage does it do; compare my towers
level: what does upgrade do; how do i make my tower stronger; tower level; is it better to upgrade or build more; how does it gain experience; number on the tower
spec: yellow ring around a tower; choose a path; three choices on the tower; picked the wrong path; change my path; glowing tower wants something; what is a specialisation
forge: how do i make my own tower; design a tower; change the weapon; change what it shoots; what does the anvil do; customise a tower; create new tower type
blueprint: numbers on the left; save my tower design; the tower cards at the left; keep a design for later; delete a design; what are the six towers on the side
graft: combine two towers; one tower eats another; what does absorb do; merge towers; put two towers together
overclock: too hot so it stopped shooting; double speed button; my tower overheated; tower is too hot; make a tower shoot twice as fast; tower stopped and is smoking hot; heat bar
mutate: random change to a tower; mutate button; strange quirk; what is an experiment
target: who does the tower shoot first; aim at the strongest; shoot the closest one; it shoots the wrong enemy; focus the big one; change target
move: move a tower; put it in the wrong place; tower is in the wrong spot; how much does moving cost; pick it up and place elsewhere
sell: sell a tower; how much do i get back; remove a tower; get a refund; delete tower; do i lose the runes if i sell
silent: tower doesnt shoot; tower shut down; tower stopped working; tower is broken; my tower blew up; why is it not firing; tower turned grey; tower was destroyed
weapon: which tower is best; which tower should i buy; good against one big enemy; good against crowds; types of towers; single target or many; what tower for groups; only hits a few of them
prism: the glass tower; what is the prism for; mirror tower; the tower that shoots nothing; bend the shot; crystal tower
route: connect a tower to a prism; send shots into the prism; link towers
combos: what goes well together; mix elements; fire and ice together; do elements work together; two elements on one enemy; chain reactions; best combo
attuned: two elements in one tower; second element; tower with fire and lightning
steam: fire on frozen enemies; fire and ice make a cloud; what is steam
shatter: break frozen enemies; frozen ones explode; smash the ice
livewire: wet enemies; lightning on wet enemies; what does wet do; water and electricity
burn: what does burning do; set them on fire; enemies on fire; damage over time
ab:zero: ice spell; the ice power; freeze everything button
chill: slow them down; make them slower; enemies turned blue; slow enemies with ice
freeze: stop them from moving; enemies stopped moving; frozen solid
stun: dizzy enemies; stars over their heads; stunned
venom: poison them; green enemies; what does poison do
bleed: bleeding; blood damage; hurts more when they walk
curse: cursed enemies; purple mark on an enemy; take more damage
knockback: push enemies back; shove them; knock them away
pull: suck them together; pull enemies in; pile them up
crit: lucky hits; big orange numbers; double damage hit; critical
pierce: go through enemies; shot passes through; hit a whole line
chain: jumps from enemy to enemy; lightning bounces between enemies
area: explosion size; hit many at once; splash damage; bigger blast
rune: what are runes; what do cards do; put a rune in a tower; how do i use a rune; the round stones; where do runes come from; take a rune out
satchel: where did my card go; what is in the bag; where are my runes; i won a card but cant find it; unused runes; the bag button
modifier: can i put the same rune in twice; how many runes fit; more slots; what does a modifier do; change how it shoots
trigger: do something when it kills; cast a spell on kill; when this happens
bonus: small stat runes; plus damage rune; what is a bonus rune
draft: choose one of three cards; which card should i pick; reward after a wave; three cards; how do i get more cards; when do i get new runes
reroll: i dont like these cards; new cards please; other cards; swap the reward cards; get different choices
rarity: purple card; golden card; what do the card colours mean; rare cards; is orange better; legendary
relic: what is a relic; gift that works for everything; bonus for all towers
keystone: what is a keystone; the special big stone; the strongest runes; changes the rules of a tower
socket: the empty circles on a tower; rune wont fit; where do i put runes; swap runes between towers; plus signs in the tower panel; put rune in tower
law: rune has a drawback; bad side of a keystone; what does it cost me
armour: enemies wearing metal; knights in plate; arrows do nothing; small hits do nothing; big armoured guy; tank enemy; little numbers
resist: my shots do nothing; enemies dont take damage; immune to fire; why does he not die; ice doesnt work on them; bounces off; wrong element
gear: enemies carry things; shields and helmets; what is he holding; different equipment
trait:wall: they hide behind the one with the big shield; shield wall; standing in a group behind shields
ward: blue bubble around enemies; shield bubble; how do i break the shield; shiny shield; magic shield on them
foe: what enemies are there; list of monsters; what does the skull mean; which enemy is which; enemy types
flyer: bats fly over my wall; flying enemies; birds; which tower hits flying things; air; tower cant shoot up; they fly past
heavy: ogre wont get pushed; too heavy to throw; big ones dont move; cant knock back the big guy
undead: corpses get up again; a corpse on the ground; they come back to life; the dead rise again; skeletons stand up again; zombies; poison doesnt work on skeletons
furious: enemies got angry; enemy turned red; red glowing enemies run faster; why are they running; rage
elite: enemy with a crown; stronger version; gold outline on an enemy; elite
champion: enemy with a name; bigger than the others; special enemy; mini boss; name over his head
golem: what is the rock guy; the big stone man; how do i control the golem; golem wont move; golem died; is the golem useful; send the giant
earthshatter: smash the ground; slam button; golem jump attack; big guy hits the ground
hold: shield button; golem stands still and blocks; make the golem block the road; golem holds them back
palisade: build a wall; block the road; they broke my barricade; where can i put a wall; wooden fence; walls keep breaking; stop them on the road
militia: little soldiers; get some soldiers; my soldiers die; guys with spears; men on the road; are soldiers useful
smelter: the building that makes money; gold mine; furnace; make gold every wave
cataclysm: how do i use spells; the big powers; buttons at the bottom right; cast a spell; meteor button; greyed out in the bar; my abilities
foundry: what do i keep when i die; permanent upgrades; what carries over; the shop on the title screen; upgrades for every game; get stronger between games
essence: currency after losing; purple points; what do i spend essence on; how do i get essence
master: choose a character; different heroes; who do i play as; new master
pact: deal with a price; choose before the run starts; pact
ascension: harder mode; play again but harder; what after i win; difficulty levels; easy mode
goal: achievements; quests; trophies; things to do; list of tasks
sealed: locked things; why is this locked; padlock; not available yet
unlock: how do i unlock more; new weapons; get more towers; open new stuff
daily: daily challenge; same run for everybody; run of the day
chronicle: read the story; what happened in the battle; history; who are these people; lore
foe:goblin: small fast ones; little green guys; there are so many tiny ones
foe:orc: big guy with an axe; armoured brute
foe:skeleton: walking bones; skeletons; bone soldiers
foe:imp: red flying demon; little flying devil; small one with wings and horns
foe:ogre: huge fat one; big slow giant; ogre throws my golem
foe:burrower: comes out of the ground; digs under my towers; worm; mole; goes underground; cant hit it in the dirt
foe:shaman: witch doctor; enemy that heals; enemy that shields the others; the one with a staff; magic guy; drum guy
foe:boss: final boss; the big one at the end; how do i beat the boss; red giant with horns; last enemy; warlord
foe:wraith: like a ghost; shots go through him; floating spirit; transparent enemy
foe:juggernaut: metal thing on wheels smashes walls; battering ram; walking machine; siege tower; metal monster on the road
`;
const tokens = (q: string) => {
  const out = new Map<string, number>();
  for (const w of split(q)) { const s = stem(w); if (s) out.set(s, THIN.has(w) ? 0.25 : 1); }
  for (const i of ideas(q, () => true)) if (!BROAD.has(i)) out.set(`@${i}`, IW);
  return out;
};
const THIN = new Set('a an the i im my me is are was be do does did to of in on it its they them that this and or with for at how what why when can you your he his him so just get got one some up out there'.split(' '));
const MIX = 0.5, IW = 0.25;
const BROAD = new Set('what who which do game foe self whom enemy up put round good want seeing first three rightone second some last few'.split(' '));
let list: { page: string; q: string; t: Map<string, number> }[] | null = null, rare = new Map<string, number>();
export const askedList = () => ASKED.trim().split('\n').flatMap((l) => { const m = /^(\S+): (.*)$/.exec(l)!; return m[2].split('; ').map((q) => ({ page: m[1], q })); });
function build() {
  list = askedList().map((x) => ({ ...x, t: tokens(x.q) }));
  const n = new Map<string, Set<string>>(); for (const x of list) for (const k of x.t.keys()) n.set(k, (n.get(k) ?? new Set()).add(x.page));
  rare = new Map([...n].map(([k, s]) => [k, Math.log(1 + 90 / s.size)]));
}
/** pages asked for in a like way, 0 to 1. `skip` leaves one example out, for the test. */
export function alike(query: string, skip = ''): Map<string, number> {
  if (!list) build();
  const q = tokens(query), out = new Map<string, number>(); if (!q.size) return out;
  const val = (k: string, w: number) => w * (rare.get(k) ?? 3);
  let all = 0; for (const [k, w] of q) all += val(k, w);
  const one = new Map<string, number>(), held = new Map<string, Set<string>>();
  for (const x of list!) {
    if (x.q === skip) continue;
    const h = held.get(x.page) ?? new Set<string>(); held.set(x.page, h);
    let both = 0, own = 0; for (const [k, w] of x.t) { const v = val(k, w); own += v; if (q.has(k)) { both += v; h.add(k); } }
    const s = both / (0.55 * all + 0.45 * own); if (s > (one.get(x.page) ?? 0)) one.set(x.page, s);
  }
  // half for the one most like it, half for how much of the question the page's examples cover together
  for (const [page, h] of held) { let c = 0; for (const k of h) c += val(k, q.get(k)!); if (c) out.set(page, MIX * (one.get(page) ?? 0) + (1 - MIX) * c / all); }
  return out;
}
