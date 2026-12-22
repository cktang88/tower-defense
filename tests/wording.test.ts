// One word for one thing: docs/design/wording.md. Reads every string a player can see (from the source, with the TypeScript
// parser) and fails when one uses a word the guide replaced. Then checks that every word on a card or part is either in the
// glossary (src/ui/glossary.ts) or on the list of plain words (tests/plain-words.txt).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import { TERMS, gloss } from '../src/ui/glossary';
import { ABILITIES, ASCENSIONS, EVENTS, EVOLUTIONS, RELICS, ROADS } from '../src/game/run';
import { KEEPSAKES, MASTERS, PACTS } from '../src/game/meta';
import { ALL_DELIVERIES, ALL_MODS, DELIVERIES, ELEMENTS, MODS, TARGET_MODES, TRIGGER_WHAT, TRIGGER_WHEN } from '../src/sim/components';
import { GOALS, TITLES } from '../src/game/goals';
import { POWERS } from '../src/game/powers';
import { ENEMY_TYPES } from '../src/sim/enemies';
import { CORES } from '../src/sim/cores';
import { SPECS, SIGNATURE_SPECS } from '../src/sim/specs';
import { describeRecipe } from '../src/sim/recipe';
import { KEYWORDS, callouts, explain, partLine } from '../src/ui/forge-explain';

/** [never write this, write this instead] */
const BANNED: [RegExp, string][] = [
  [/\bintegrity\b/i, 'lives (the Heart), health (everything else)'],
  [/\b(hp|hit points)\b/i, 'health'],
  [/\bcataclysm charge\b|\bcataclysms\b|\bnot enough charge\b/i, 'mana, or spells'],
  [/\bfoes?\b/i, 'enemy, enemies (foe only in lore)'],
  [/\b(paper )?dps\b|\bdmg\b/i, 'damage per second, damage'],
  [/\bcrits?\b/i, 'critical hit'],
  [/\bvenom(ous)?\b|\bplague ground\b|\binfected ground\b/i, 'poison'],
  [/\bpalisades?\b/i, 'barricade'],
  [/\bbonus (casts?|spells?)\b|\btrigger casts\b/i, 'bonus effect'],
  [/\bsockets?\b|\bsocketed\b|\blaws? (sworn|binds?)\b|\bsworn laws\b/i, '"goes into one tower", "rules the whole run"'],
  [/\bStones\b|\bKeystone Runes?\b|\b(Gatling|Overgrowth) Rune\b|\bRune Layer\b|\bRunes \{\} of\b/, 'Keystones; rune only for a part you win; Modifiers for the modifier slots'],
  [/\bentomb(ed|s)?\b/i, 'freeze, frozen, statue'],
  [/\bearthshatter\b/i, 'Slam'],
  [/\brefract(s|ed|ion)?\b/i, 'bend, bent'],
  [/\bdelivery\b/i, 'weapon'],
  [/\b(hurl|fling|flung|shove)(s|ed)?\b/i, 'knock back, throw'],
  [/\babyss\b|\bledges?\b/i, 'chasm'],
  [/\baffix(es|ed)?\b/i, 'champion traits'],
  [/\bspoils\b|\bdrafts?\b/i, 'reward cards'],
  [/\bgraft(s|ed|ing)?\b/i, 'absorb'],
  [/\brecurse\b|\bgenerations?\b/i, 'steps deeper'],
  [/\bcounter-(gear|trait)s?\b|\bequipped against\b/i, 'gear'],
  [/\b(Prism|Glacier) Lens\b(?!.*Keystone)|\battuned\b/, 'Prism, same element'],
];
/** names and lines that may keep an old word */
const ALLOWED = [/^Law of Refraction$/, /^Brood Law$/, /^Glacier Lens$/];

/** strings a player can read: not imports, ids, class names, selectors or lore */
function strings(file: string): { at: string; text: string }[] {
  const sf = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true), out: { at: string; text: string }[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n) || ts.isRegularExpressionLiteral(n) || (ts.isThrowStatement(n))) return;
    if (ts.isVariableDeclaration(n) && /^(LORE|WORLD_RULES|PAGES|TITLES)$/.test(n.name.getText(sf))) return;
    if (ts.isPropertyAssignment(n) && /^(words|lore|title)$/.test(n.name.getText(sf)) && file.endsWith('meta.ts')) return;
    if (ts.isCallExpression(n) && /^(console\.\w+|performance\.\w+|.*querySelector(All)?|.*closest|.*matches|.*addEventListener)$/.test(n.expression.getText(sf))) return;
    let s = '';
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) s = n.text;
    else if (ts.isTemplateExpression(n)) s = n.head.text + n.templateSpans.map((x) => '\u0000' + x.literal.text).join('');
    if (s) {
      const shown = [...s.matchAll(/\b(?:title|aria-label|placeholder)="([^"]*)"/g)].map((m) => m[1]).join(' . ') + ' ' + s.replace(/<[^>]*>/g, ' ').replace(/^[^<]*"[^<]*>/, ' ').replace(/<[^>]*$/, ' ');
      const v = shown.replace(/\u0000/g, '{}').replace(/\s+/g, ' ').trim();
      // an id or a list of class names is all lower case without a sentence in it
      if (/[A-Za-z]{3}/.test(v) && (/^[^a-z]*[A-Z]/.test(v) || /\b(a|an|the|of|to|and|more|every|per|in|with|your|into)\b|[+−%×]|\{\} [a-z]/.test(v)) && !/[{};=]\s*$|^[.#[]|\bvar\(|=>|::/.test(v)) out.push({ at: `${file}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`, text: v });
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}
const dir = (d: string, skip: RegExp = /^$/) => fs.readdirSync(d).filter((f) => f.endsWith('.ts') && !skip.test(f)).map((f) => `${d}/${f}`);
// book-asked holds what players type, never what they read
const files = ['src/main.ts', ...dir('src/ui', /glossary|icon-names|preview|book-asked/), ...dir('src/game', /lore/), ...dir('src/sim', /muzzles/), ...dir('src/load', /steps/)];

describe('wording', () => {
  it('leaves it to the player to find out which runes suit a specialisation', () => {
    const names = [ELEMENTS, MODS, TRIGGER_WHEN].flatMap((t) => Object.values(t).map((p) => p.name));
    for (const s of [...SPECS, ...SIGNATURE_SPECS]) { assert.doesNotMatch(s.blurb, /works? (well|best)|pairs? with|best with/i, s.id); for (const n of names) assert.ok(!s.blurb.includes(n), `${s.id} names ${n}`); }
  });

  it('never gives two things the same name', () => {
    const spells = new Set(ABILITIES.map((a) => a.id as string)), seen = new Map<string, string>(), twice: string[] = [];
    const named: Record<string, { name: string }[]> = {
      weapon: Object.values(DELIVERIES), element: Object.values(ELEMENTS), modifier: Object.values(MODS), trigger: Object.values(TRIGGER_WHEN), 'bonus effect': Object.values(TRIGGER_WHAT),
      evolution: EVOLUTIONS, specialisation: [...SPECS, ...SIGNATURE_SPECS], spell: ABILITIES, 'battlefield power': POWERS.filter((p) => !spells.has(p.id)),
      Keystone: CORES, relic: RELICS, enemy: ENEMY_TYPES,
    };
    const add = (kind: string, name: string) => {
      const k = name.toLowerCase().replace(/^the /, '').replace(/s$/, ''), had = seen.get(k); // "The Pack", "Packs" and "Pack" read as one name
      if (had) twice.push(`${name}: ${had} and ${kind}`); else seen.set(k, kind);
    };
    for (const [kind, list] of Object.entries(named)) for (const x of list) add(kind, x.name);
    const goals = new Set(GOALS.map((g) => g.name)); // a title may carry the name of the goal it is won with
    for (const t of Object.values(TITLES)) if (!goals.has(t)) add('title', t);
    assert.deepEqual(twice, [], 'rename one of each pair (the shown name only, never the id)');
  });
  it('never calls a tower a rune', () => {
    for (const d of Object.values(DELIVERIES)) assert.doesNotMatch(d.name, /rune/i);
  });
  it('uses one word for one thing in everything a player reads', () => {
    const bad: string[] = [];
    for (const f of files) for (const { at, text } of strings(f)) {
      if (ALLOWED.some((a) => a.test(text))) continue;
      for (const [re, use] of BANNED) { const m = re.exec(text); if (m) bad.push(`${at}  "${m[0]}" -> ${use}\n      ${text.slice(0, 160)}`); }
    }
    for (const x of TERMS) for (const [re, use] of BANNED) { const m = re.exec(`${x.name}. ${x.kind}. ${x.text}`); if (m && !ALLOWED.some((a) => a.test(x.name))) bad.push(`glossary ${x.id}  "${m[0]}" -> ${use}\n      ${x.text}`); }
    assert.equal(bad.length, 0, `see docs/design/wording.md\n  ${bad.join('\n  ')}`);
  });

  it('builds its sentences with the same words', () => {
    for (const d of ALL_DELIVERIES) for (const m of ALL_MODS) for (const element of ['frost', 'lightning'] as const) {
      const r = { delivery: d, element, mods: [m, 'chain' as const], when: 'crit' as const, what: 'nova' as const };
      const said = [explain(r).sentence, describeRecipe(r), ...callouts(r).map((c) => `${c.title}. ${c.text}`)].join(' ');
      assert.doesNotMatch(said, /enemys|copys/);
      for (const [re, use] of BANNED) assert.doesNotMatch(said, re, `${d} + ${m}: use ${use}`);
    }
  });

  it('has no word on a card or part that is neither explained nor plain', () => {
    const plain = new Set(fs.readFileSync('tests/plain-words.txt', 'utf8').split(/\s+/).filter(Boolean));
    const texts: string[] = [
      ...[DELIVERIES, ELEMENTS, MODS, TRIGGER_WHEN, TRIGGER_WHAT, TARGET_MODES].flatMap((t) => Object.values(t).map((p) => p.blurb)),
      ...RELICS.map((r) => r.blurb), ...CORES.flatMap((k) => [k.blurb, k.price]), ...ABILITIES.map((a) => a.blurb), ...ASCENSIONS.map((a) => a.blurb),
      ...Object.values(ROADS).map((r) => r.blurb), ...Object.values(EVENTS).map((r) => r.blurb), ...PACTS.map((p) => p.blurb), ...KEEPSAKES.map((k) => k.blurb),
      ...MASTERS.map((m) => m.rule), ...GOALS.map((g) => g.desc(String(g.marks[0]))), ...[...SPECS, ...SIGNATURE_SPECS].map((s) => s.blurb), ...Object.values(KEYWORDS).map((k) => k.text),
      ...(['delivery', 'element', 'mod', 'when', 'what'] as const).flatMap((c) => Object.keys({ delivery: DELIVERIES, element: ELEMENTS, mod: MODS, when: TRIGGER_WHEN, what: TRIGGER_WHAT }[c]).map((id) => partLine(c, id).line)),
    ];
    const missing = new Map<string, string>();
    for (const t of texts) {
      // every mention counts here, so each sentence piece gets a fresh set of marks
      const rest = t.split(/[.;:,()]/).map((x) => gloss(x).replace(/<span class="gl"[^>]*>[^<]*<\/span>/g, ' ')).join(' ');
      for (const w of rest.toLowerCase().replace(/’/g, "'").match(/[a-z][a-z'-]*[a-z]/g) ?? []) if (!plain.has(w) && !missing.has(w)) missing.set(w, t);
    }
    assert.equal(missing.size, 0, `explain these in src/ui/glossary.ts, use a plainer word, or add them to tests/plain-words.txt:\n  ${[...missing].map(([w, t]) => `${w}   (${t})`).join('\n  ')}`);
  });
});
