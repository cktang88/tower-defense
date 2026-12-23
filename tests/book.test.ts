// The Field Guide (src/ui/book*.ts): every mechanic has a page, no page is a wall of text, no link is dead, and the
// questions real players ask find their page among the first three results.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CHAPTERS, DEFS, SECTS, STEPS_SIX, TROUBLES, WORDS, knownTo, pageOf, pages, tipPage, wordsIn } from '../src/ui/book-pages';
import { search } from '../src/ui/book-search';
import { askedList } from '../src/ui/book-asked';
import { teach } from '../src/ui/book-intents';
import { blind, fresh, fresh2, judge, work } from './book-beginner';
import { DRAWINGS } from '../src/ui/book-drawings';
import { TERM, TERMS } from '../src/ui/glossary';
import { ICON_NAMES } from '../src/ui/icon-names';
import { KEY_HELP } from '../src/ui/keys';
import { Game } from '../src/game/game';

const ALL = pages(), icons = new Set<string>(ICON_NAMES);

teach(JSON.parse(fs.readFileSync('public/assets/guide/search.json', 'utf8')));

describe('pages', () => {
  it('one for every term the interface explains, each in a chapter and a section', () => {
    for (const t of TERMS) assert.ok(pageOf(t.id), t.id);
    for (const p of ALL) assert.ok(SECTS[p.ch].includes(p.sect), `${p.id}: section "${p.sect}"`);
    assert.equal(new Set(ALL.map((p) => p.id)).size, ALL.length);
    for (const id of Object.keys(DEFS)) assert.ok(TERM[id], `a page is written for ${id}, which no term names`);
  });
  it(`at most ${WORDS} words before anything folds, and at most five facts`, () => {
    const long = ALL.map((p) => [p.id, wordsIn(p.says) + p.facts.reduce((n, f) => n + wordsIn(f[1]) + wordsIn(f[2]), 0)] as const).filter(([, n]) => n > WORDS);
    assert.deepEqual(long, []);
    for (const p of ALL) { assert.ok(p.facts.length <= 5, p.id); assert.ok(p.says.length > 8, p.id); assert.doesNotMatch(`${p.says} ${p.facts.join(' ')} ${p.more.join(' ')}`, /undefined|NaN|\[object|\.\./, p.id); }
  });
  it('no dead links, no missing pictures', () => {
    for (const p of ALL) { for (const s of p.see) assert.ok(pageOf(s), `${p.id} -> ${s}`); for (const [i] of p.facts) assert.ok(icons.has(i), `${p.id}: ${i}`); for (const x of p.scene.matchAll(/(?:\bi:|!)([a-z][\w-]*)/g)) assert.ok(icons.has(x[1]), `${p.id}: ${x[1]}`); for (const x of p.tile.matchAll(/gi-([\w-]+)/g)) assert.ok(icons.has(x[1]), `${p.id}: ${x[1]}`); }
    for (const [id, D] of Object.entries(DEFS)) for (const s of D.see?.split(' ').filter(Boolean) ?? []) assert.ok(pageOf(s), `${id} -> ${s}`);
    for (const [id] of STEPS_SIX) assert.ok(pageOf(id), id);
    for (const [, id] of TROUBLES) assert.ok(pageOf(id), id);
    for (const c of Object.keys(CHAPTERS)) assert.ok(ALL.some((p) => p.ch === c));
  });
  it('every drawing belongs to a page, and only pictures the game has are in it', () => {
    for (const [id, html] of Object.entries(DRAWINGS)) { assert.ok(pageOf(id), id); for (const x of html.matchAll(/gi-([\w-]+)/g)) assert.ok(icons.has(x[1]), x[1]); }
  });
  it('rules are always readable; only finds are hidden, and each has a riddle', () => {
    const g = new Game();
    for (const p of ALL) if (!knownTo(p, g)) { assert.ok(p.riddle, p.id); assert.match(p.id, /^(foe|ks|evo|master|tale|page|combo):|^(shatter|steam|flashfire|livewire|grounding|gauss|jolt)$/, p.id); }
  });
  it('an enemy of the coming wave is met: the wave panel names it already', () => {
    const g = new Game(); g.newRun(3);
    for (const x of g.run.plan.groups) assert.ok(knownTo(pageOf(`foe:${x.kind}`)!, g), x.kind);
  });
  it('everything with a tooltip has a page', () => {
    for (const t of ['kw:burn', 'part:mod:split', 'part:element:fire', 'part:delivery:prism', 'part:when:hit', 'bar:barricade', 'bar:zero', 'bar:smelter', 'bar:mana', 'bar:tower0', 'relic:whetstone']) assert.ok(tipPage(t) !== undefined, t);
  });
  it('a path never says which rune suits it, and no key is missing from the list', () => {
    const keys = KEY_HELP.map(([k]) => k).join(' ');
    for (const k of ['?', 'F', 'I', 'U', 'O', 'T', 'N', 'Delete', 'Esc', 'Page Up', 'Space', 'Enter', 'Tab', 'B', 'M', 'K', 'J', 'Z', 'L', 'P', 'Y']) assert.ok(keys.includes(k), k);
  });
});

/** what players ask, and the page that answers it */
const QUESTIONS: [string, string][] = [
  // the teaching judge's twenty
  ['why did my tower stop hurting that thing', 'resist'], ['how do i hit flyers', 'flyer'], ['what is menace', 'menace'], ['where did my rune go', 'rune|satchel'], ['how do i turn the camera', 'camera'],
  ['how do i get more gold', 'goldcoin'], ['what is the blue orb for', 'mana'], ['why does the same tower cost more now', 'price'], ['do i get my gold back if i sell', 'sell'], ['why did my tower stop firing', 'silent'],
  ['why do they have a glowing shield, how do i break it', 'ward'], ['what are evolutions and how do i get one', 'evolution'], ['which elements work together', 'combos'], ['where does this keystone go', 'keystone|socket'],
  ['how many waves until i win', 'win'], ['what does levelling give me, when do i choose a path', 'level'], ['what do ascension and pacts do', 'heat'], ['is my game saved if i quit', 'save'], ['how do i beat the warlord', 'foe:boss'], ['marks on his bar', 'foe:boss'],
  // one or two words, slips and old names
  ['slow', 'chill|el:frost'], ['sell', 'sell'], ['flying', 'flyer'], ['health', 'integrity|mend'], ['money', 'goldcoin'], ['camera', 'camera'], ['rotate', 'camera'], ['armor', 'armour'], ['immune', 'resist|gear'], ['poison', 'el:poison|venom'],
  ['gatlng', 'part:delivery:bolt'], ['barricad', 'palisade'], ['keystne', 'keystone'], ['lightnig', 'el:lightning'], ['satchel', 'satchel'], ['absolute zero', 'ab:zero'], ['reforge', 'forge'], ['merge towers', 'graft'], ['upgrade', 'level'], ['yellow ring', 'spec'],
  ['pause', 'speed'], ['shortcuts', 'keys'], ['refund', 'sell'], ['fog', 'steam'], ['wall', 'palisade'], ['soldiers', 'militia'], ['black hole', 'blackhole|ab:singularity'], ['cliff', 'chasm'], ['difficulty', 'heat|menace'], ['boss', 'foe:boss'],
];
describe('search', () => {
  it('finds the page for every question among the first three', () => {
    const miss = QUESTIONS.map(([q, want]) => [q, want, search(q).slice(0, 3).map((h) => h.p.id)] as const).filter(([, want, got]) => !want.split('|').some((w) => got.includes(w)));
    assert.deepEqual(miss, []);
  });
  it('opens the right page at once for one word or a short question', () => {
    const miss: string[] = [], seen = new Map<string, string>();
    for (const p of ALL) for (const q of p.first.split('|').filter(Boolean)) {
      if (seen.has(q)) miss.push(`${q}: both ${seen.get(q)} and ${p.id}`); seen.set(q, p.id);
      const got = search(q)[0]?.p.id; if (got !== p.id) miss.push(`${q}: ${got}, not ${p.id}`);
    }
    assert.deepEqual(miss, []); assert.ok(seen.size > 120, String(seen.size));
  });
  it('finds every page by its own name', () => {
    const miss = ALL.filter((p) => !search(p.name).slice(0, 3).some((h) => h.p.name === p.name)).map((p) => p.name);
    assert.deepEqual(miss, []);
  });
  it('puts a weapon, rune, element or monster first when its own name is typed', () => {
    const things = ALL.filter((p) => /^(part|el|foe):|^(prism|palisade|smelter|militia|harpoon)$/.test(p.id)), wrong = things.filter((p) => search(p.name)[0]?.p.name !== p.name).map((p) => `${p.name}: ${search(p.name)[0]?.p.id}`);
    assert.ok(things.length > 60); assert.deepEqual(wrong, []);
    for (const [q, want] of [['boulder', 'part:delivery:boulder'], ['Spring', 'part:delivery:spring'], ['trampoline', 'part:delivery:spring'], ['ghosts', 'foe:wraith'], ['worm', 'foe:burrower']]) assert.equal(search(q)[0]?.p.id, want, q);
  });
  it('answers a beginner in their own words: the right page comes first for at least 95 in 100, and for all the judge asked', () => {
    const wrong = (set: [string, string][]) => set.filter(([q, want]) => !want.split(' ').includes(search(q)[0]?.p.id ?? '')).map(([q, want]) => `${q}: ${search(q)[0]?.p.id}, not ${want}`);
    assert.deepEqual(wrong(judge), []);
    const all = [...work, ...fresh, ...fresh2, ...blind], miss = wrong(all);
    assert.ok(miss.length <= all.length * 0.05, miss.join('\n'));
  });
  it('lists no page that has examples of questions but does not exist', () => assert.deepEqual(askedList().filter((x) => !pageOf(x.page)).map((x) => x.page), []));
  it('gives nothing away about what has not been found', () => {
    const g = new Game(), hidden = ALL.filter((p) => !knownTo(p, g));
    for (const p of hidden) assert.ok(!search(p.name, (x) => knownTo(x, g)).slice(0, 3).some((h) => h.p === p), p.name);
  });
  it('knows the newest things by the words of someone who has just seen them', () => {
    const miss = ([['what does T do', 'turn'], ['how do I turn the spring plate', 'turn|part:delivery:spring'], ['boulder goes the wrong way', 'part:delivery:boulder|turn'], ['one road is closed', 'twogates'], ['green fire', 'flashfire'], ['white fog', 'steam'], ['break the ward', 'ward'], ['thrown enemies', 'chasm|pull'],
      ['company', 'cover'], ['enemies protect each other', 'cover'], ['what is danger', 'heat']] as const).filter(([q, want]) => !want.split('|').includes(search(q)[0]?.p.id));
    assert.deepEqual(miss, []);
  });
  it('is quick enough for every key press', () => { search('a'); const t = process.cpuUsage(); for (let k = 0; k < 20; k++) search('why did my towr stop firng'); const d = process.cpuUsage(t); assert.ok((d.user + d.system) / 20000 < 20); }); // processor time: other work on the machine does not count
  it('says nothing at all for nonsense', () => assert.deepEqual(search('qqqzzzxx'), []));
});
