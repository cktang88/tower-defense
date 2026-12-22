// The Codex: chapters on the left, pictures in the middle, one entry large on the right. What you have not met is a black shape.
import type { Game } from '../game/game';
import { CORES, CORE_SLOTS } from '../sim/cores';
import { ENEMY_TYPES } from '../sim/enemies';
import { ALL_ELEMENTS, ELEMENTS } from '../sim/components';
import { ELEMENT_WORD, TRAITS, VERB } from '../sim/surface';
import { RELICS, EVOLUTIONS, ALL_PART_IDS, CAT_LABEL, partCategory, partInfo } from '../game/run';
import { LORE as STORY, MASTERS, keystonePool, prog, sealedBy } from '../game/meta';
import { LORE, HOMELANDS, HOMELAND_ORDER, bestiaryRank } from '../game/lore';
import { GOALS, PAGES } from '../game/goals';
import { ELEMENT_GUIDE, KEYWORDS, REACTIONS } from './forge-explain';
import { homelandThumb } from './homeland';
import { airBadge, airTableHTML } from './air';
import { partAir } from '../sim/air';
import { glossed } from './glossary';
import { foePic, partTile, towerPic } from './art';
import { MAX_POSTS, MAX_SMELTERS, MAX_WALLS } from '../game/powers';
import { SPEC_LEVELS } from '../sim/specs';

export const CHAPTERS = { rules: 'Rules', elements: 'Elements', runes: 'Weapons and runes', evolutions: 'Evolutions', enemies: 'Enemies', relics: 'Relics', keystones: 'Keystones', masters: 'Masters', story: 'Story' };
export type Chapter = keyof typeof CHAPTERS;
/** the entry open in each chapter */
export const codexAt: Partial<Record<Chapter, string>> = {};

interface Entry { id: string; name: string; pic: string; known: boolean; kind: string; body: string; group?: string }
const icon = (n: string) => `<i class="gi gi-${n}"></i>`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const art = (ico: string, field: string) => `<span class="art f-${field}">${icon(ico)}</span>`;
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1), p = (x: string) => `<p>${glossed(x)}</p>`;
const row = (label: string, x: string) => `<p><b>${label}</b> ${glossed(x)}</p>`;
const GROUP: Record<string, string> = { delivery: 'Weapons', element: 'Elements', mod: 'Modifiers', when: 'Triggers', what: 'Bonus effects' };

/** the rules, one thing a page: group, name, picture, one line, and two or three short sentences */
const built = (delivery: string, element: string) => `<span class="art f-${element}">${towerPic({ delivery, element })}</span>`;
const RULES: [group: string, name: string, pic: string, kind: string, ...text: string[]][] = [
  ['Towers', 'Build', built('bolt', 'fire'), 'Your blueprints, on the left', 'Pick a blueprint and click open ground.', 'High ground sees further: 3% more range for each metre.'],
  ['Towers', 'Level up', art('level', 'gold'), 'From kills, or for gold', 'Towers grow with every kill. Gold buys the next level at once.', `At levels ${SPEC_LEVELS.join(', ')} a tower specialises: pick one of three.`],
  ['Towers', 'Forge', art('forge', 'fire'), 'Key F', 'Combine a weapon, an element, modifiers and a trigger with its bonus effect. Everything fits with everything.', 'Some combinations are Evolutions: they get a name and +25% damage.'],
  ['Towers', 'Absorb', art('absorb', 'arcane'), 'Key J', 'One tower takes in another, with its element and runes.'],
  ['Towers', 'Overclock', art('overclock', 'fire'), 'In a tower\'s panel, under More', 'Doubles the fire rate. Heat builds until the tower overheats and stops for a while.'],
  ['Towers', 'Prism', built('prism', 'arcane'), 'A tower that never fires', 'Drag from a gun to a Prism. The shots take on its element and modifiers and at least +20% damage.', 'A Prism can feed another, up to four in a row.'],
  ['Rewards', 'Runes', art('greed', 'gold'), 'Key I', 'A rune you win is yours for the whole run. Put it in as many towers as you like.', 'Click a slot in a tower\'s panel to change what is in it.'],
  ['Rewards', 'Keystones', art('core', 'arcane'), 'From champions and bosses', `Strong, with a price. Choose one of three. Some go into one tower, which holds ${CORE_SLOTS}; others rule the whole run.`],
  ['Rewards', 'Greed', art('gold', 'gold'), 'In the wave panel', 'More enemies, more gold. Calling the next wave early pays too.'],
  ['Your tools', 'Barricades', art('palisade', 'poison'), 'Key B', `Enemies must break through before they walk on. They mend between waves. At most ${MAX_WALLS}.`],
  ['Your tools', 'Militia', art('militia', 'poison'), 'Key M', `Three spearmen hold the road, and return after falling. At most ${MAX_POSTS} posts.`],
  ['Your tools', 'Smelters', art('smelter', 'gold'), 'Key K', `Each pays gold after every wave, a little more each time. At most ${MAX_SMELTERS}.`],
  ['Your tools', 'Spells', art('a-meteorstorm', 'frost'), 'Keys Z, X, C and V', 'Kills give mana, and mana pays for spells.'],
  ['Enemies', 'Know them', art('inspect', 'frost'), 'Click an enemy', 'See what hurts it, what it resists and who walks with it. Tab goes from one strong enemy to the next.'],
  ['Enemies', 'They adapt', art('shield', 'golem'), 'Gear', 'Lean on one element and some of them come wearing gear against it. The wave panel warns you: use another element there.'],
  ['Enemies', 'The chasm', art('ev-bounty', 'gravity'), 'Double gold', 'Throw enemies in for double gold.', 'Big blasts break the bridges. The horde waits at the edge until a bridge is rebuilt.'],
  ['The run', 'The Heart', art('heart', 'fire'), 'Your lives', 'Enemies that reach the gate cost lives.', 'Once a run, when it first falls to 35%, it erupts: enemies near the gate are stunned and all towers fire 60% faster for 15s.'],
  ['The run', 'The way to win', art('crown', 'gold'), '21 waves in three acts', 'Beat the Abyssal Warlord in wave 21. Then you may go on without end.'],
];

function entries(g: Game, ch: Chapter): Entry[] {
  const m = g.meta, q = prog(m);
  switch (ch) {
    case 'rules': return RULES.map(([group, name, pic, kind, ...text]) => ({ id: name, group, name, pic, known: true, kind, body: text.map(p).join('') }));
    case 'elements': return [
      ...ALL_ELEMENTS.map((e) => ({ id: e, group: 'Elements', name: ELEMENT_WORD[e], pic: art(`e-${e}`, e), known: true, kind: `Rune: ${ELEMENTS[e].lore}`, body: p(`${ELEMENT_GUIDE[e].does}.`) + row('Where to build:', ELEMENT_GUIDE[e].spot) + row('Weak spot:', ELEMENT_GUIDE[e].weak) })),
      ...REACTIONS.map((r) => ({ id: r.kw, group: 'Two together', name: KEYWORDS[r.kw].name, pic: `<span class="art two f-${r.els[0]}">${icon(`e-${r.els[0]}`)}${icon(`e-${r.els[1]}`)}</span>`, known: true, kind: r.how, body: p(KEYWORDS[r.kw].text) })),
      ...ALL_ELEMENTS.map((e) => ({ id: `gear-${e}`, group: 'What enemies wear against them', name: TRAITS[e].name, pic: `<span class="art two f-golem">${icon('shield')}${icon(`e-${e}`)}</span>`, known: true, kind: `Gear against ${ELEMENT_WORD[e].toLowerCase()}`, body: p(`Takes ${Math.round(VERB.traitResist * 100)}% less damage from it. ${cap(TRAITS[e].text)}.`) })),
      { id: 'furious', group: 'Every enemy', name: KEYWORDS.furious.name, pic: art('warning', 'fire'), known: true, kind: 'Every enemy', body: p(KEYWORDS.furious.text) },
      { id: 'air', group: 'Every enemy', name: 'Flyers', pic: art('air-yes', 'frost'), known: true, kind: 'Imps and wraiths', body: `<p>They fly straight at the gate and ignore the road.</p>${airTableHTML()}` }];
    case 'runes': return ALL_PART_IDS.map((k) => { const x = partInfo(k)!, [c, id] = k.split(':'); return { id: k, group: GROUP[c], name: x.name, pic: partTile(c, id), known: true, kind: CAT_LABEL[partCategory(k)], body: `${p(x.blurb)}<p>${airBadge(partAir(c, id))}</p>` }; });
    case 'evolutions': return EVOLUTIONS.map((e) => { const known = m.evolutions.includes(e.id); return { id: e.id, name: e.name, pic: art('evolution', known ? 'gold' : 'golem'), known, kind: 'Evolution', body: known ? p(e.blurb) : '<p>Combine the right runes in one tower to find it.</p>' }; });
    case 'enemies': return HOMELAND_ORDER.flatMap((h) => HOMELANDS[h].kinds.map((k) => {
      const t = ENEMY_TYPES.findIndex((d) => d.kind === k), d = ENEMY_TYPES[t], L = LORE[k], n = (q.bestiary[t] ?? 0) + (g.world?.killsByType?.[t] ?? 0), rank = bestiaryRank(k, n), known = rank > 0 || q.inspected.includes(t);
      const res = Object.entries(d.resist).map(([e, v]) => `${ELEMENT_WORD[e as 'fire'].toLowerCase()} ${Math.round((v ?? 0) * 100)}%`).join(', ');
      const home = `<button class="best-head" style="--art:${homelandThumb(h)};--hc:${HOMELANDS[h].color}" data-act="homeland" data-arg="${h}">${icon(`h-${h}`)}<b>${esc(HOMELANDS[h].name)}</b><small>Visit ${icon('next')}</small></button>`;
      return { id: k, group: HOMELANDS[h].name, name: d.name, pic: known ? foePic(k) : `<span class="cx-shade">${foePic(k)}</span>`, known, kind: L.title, body: !known ? `<p>Defeat one to learn about it.</p>${home}` : `${p(rank >= 1 ? L.entry : L.line)}<ul class="cx-facts"><li>Health <b>${d.hp.toLocaleString()}</b></li><li>Speed <b>${d.speed} m/s</b></li><li>Armour <b>${d.armor}</b></li><li>Killed <b>${n.toLocaleString()}</b></li></ul>${res ? row('Resists:', res) : ''}${rank >= 2 ? row('Advice:', L.counsel) : ''}${home}` };
    }));
    case 'relics': return RELICS.map((r) => ({ id: r.id, name: r.name, pic: art(`r-${r.id}`, ['golem', 'frost', 'arcane', 'gold'][r.rarity]), known: true, kind: ['Common', 'Rare', 'Epic', 'Legendary'][r.rarity], body: p(r.blurb) }));
    case 'keystones': { const pool = keystonePool(m); return CORES.map((k) => { const known = q.seenKeystones.includes(k.id); return { id: k.id, group: k.kind === 'law' ? 'Rule the whole run' : 'Go into one tower', name: k.name, pic: art(k.ico, known ? 'arcane' : 'golem'), known, kind: k.kind === 'law' ? 'Rules the whole run' : 'Goes into one tower', body: known ? p(k.blurb) + row('Price:', k.price) : `<p>${pool.includes(k.id) ? 'It can appear in a run. You have not found it yet.' : `Win it with the goal ${esc(sealedBy(k.id)?.split(':')[0] ?? '')}.`}</p>` }; }); }
    case 'masters': return MASTERS.map((x) => { const known = q.masters.includes(x.id); return { id: x.id, name: x.name, pic: art(x.ico, known ? 'gold' : 'golem'), known, kind: x.title, body: known ? p(x.rule) : `<p>Win with the goal ${esc(sealedBy(x.id) ?? '')}.</p>` }; });
    case 'story': return [
      ...STORY.map((l, i) => { const known = i < q.lore; return { id: `s${i}`, group: 'The Foundry', name: l.title, pic: art('codex', known ? 'gold' : 'golem'), known, kind: 'A page of the Foundry', body: known ? `<p>${esc(l.text)}</p>` : `<p>${i === STORY.length - 1 ? 'Win a run to read the last page.' : 'One page opens each time a run ends.'}</p>` }; }),
      ...Object.entries(PAGES).map(([id, x]) => { const known = q.looks.includes(`page:${id}`), goal = GOALS.find((z) => z.rewards.some((r) => r.kind === 'page' && r.id === id)); return { id, group: 'Tales', name: x.title, pic: art('help', known ? 'gold' : 'golem'), known, kind: 'A tale', body: known ? `<p>${esc(x.text)}</p>` : `<p>Won with the goal ${esc(goal?.name ?? '')}.</p>` }; })];
    default: return [];
  }
}

export function codexHTML(g: Game, ch: Chapter): string {
  const nav = (Object.keys(CHAPTERS) as Chapter[]).map((c) => `<button class="${c === ch ? 'on' : ''}" data-act="codextab" data-arg="${c}">${CHAPTERS[c]}</button>`).join('');
  const list = entries(g, ch), at = list.find((e) => e.id === codexAt[ch]) ?? list.find((e) => e.known) ?? list[0], known = list.filter((e) => e.known).length;
  let group = '';
  const tiles = list.map((e) => { const head = e.group && e.group !== group ? `<h3>${esc(group = e.group)}</h3>` : ''; return `${head}<button class="cx-tile ${e.known ? '' : 'unknown'} ${e === at ? 'on' : ''}" data-act="codexpick" data-arg="${esc(e.id)}" aria-label="${e.known ? esc(e.name) : 'Not found yet'}">${e.pic}<span>${e.known ? esc(e.name) : '?'}</span></button>`; }).join('');
  const body = `<div class="cx-list">${tiles}</div>${at ? `<div class="cx-one ${at.known ? '' : 'unknown'}"><div class="cx-pic">${at.pic}</div><h2>${at.known ? esc(at.name) : 'Not found yet'}</h2><small>${esc(at.known ? at.kind : ch === 'enemies' ? at.group! : '')}</small>${at.body}</div>` : ''}`;
  return `<div class="panel codex" data-screen><button class="btn small close" data-act="screen" data-arg="menu" title="Back (Esc)">${icon('close')}</button>
    <div class="cx-nav"><h1>Codex</h1>${nav}${list.length && known < list.length ? `<p>${known} of ${list.length} found</p>` : ''}</div>${body}</div>`;
}
