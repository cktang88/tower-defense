// What a change on trial (RUNES in src/sim/components.ts, docs/design/runes.md) does, switched off -> on, against the enemies the card is for:
//   node --import tsx tools/balance/switch.mts <switch[+switch]> <rune> <weapons,> [seeds] [elements,]     alone/beside two common runes; way: metres
//   node --import tsx tools/balance/switch.mts <switch> relic|core|path <id> [enemies,]                    a relic, Keystone or path
import { cardGain, gain, judge, meantFor, worksOn, CARDS, type CardKind, type Result, type Row } from './contracts.mts';
import { RUNES } from '../../src/sim/components';
import { CONTRACTS } from '../../tests/rune-contracts';
const [, , key, what, a, b, c = ''] = process.argv as any[];
const set = (on: boolean) => { for (const k of key.split('+')) { if (!(k in RUNES)) throw new Error(`no switch ${k}: ${Object.keys(RUNES).join(' ')}`); (RUNES as any)[k] = on; } };
if (what in CARDS) for (const f of b ? b.split(',') : CARDS[what as CardKind][a].against) {
  const out = [false, true].map((on) => { set(on); const g = cardGain(what, a, f, 6, 2); return `${g.x.toFixed(2)} way ${g.way.toFixed(1)}`; });
  console.log(a, f, out.join('  ->  '));
} else for (const d of a.split(',')) if (worksOn(what, d)) {
  const out: string[] = [], K = CONTRACTS[what as 'chain'];
  let hard = new Map<string, number>(), base = new Map<string, Result[]>();
  for (const on of [false, true]) {
    set(on); const rows: Row[] = [];
    if (process.env.FRESH) { hard = new Map(); base = new Map(); } // the switch changes the bare tower as well: measure that again
    for (const e of c ? c.split(',') : K.elements ?? ['fire', 'arcane']) for (const company of [false, true]) for (const f of meantFor(what, d)) rows.push(gain(what, d, e, 5, company, f, K.gain === 'group', +(b ?? 2), hard, base));
    const v = judge(rows, what, d); out.push(`${v.alone.toFixed(2)}/${v.beside.toFixed(2)} way ${v.way.toFixed(1)} [${rows.map((r) => r.x.toFixed(2)).join(' ')}]`);
  }
  console.log(what, d, out.join('  ->  '));
}
