// Who did what: the damage every tower really dealt, wave by wave. It only counts and never changes an outcome.
//
// Damage is health actually removed from an enemy: after armour, resistance and shields, and without overkill.
// So the rows always add up to all the health the horde lost. Row 0 is everything that is not a tower (militia,
// spells, relics). A tower keeps its row for the whole run, also after it is sold, because its burns outlive it.
//
// Help is counted beside damage, never inside it: the extra damage OTHER towers dealt because this one froze, cursed,
// lured or lifted their target, bent their shots through a Prism, or amplified them with a Resonance Crystal.
import { MAX_ENEMIES, type Tower } from './types';
import type { Recipe } from './components';
import { COMBO_IDS, COMBO_INDEX, type ComboCount, type ComboId } from './combos';

/** columns of a row; damage by element comes first, in ELEMENT_INDEX order */
export const COL = {
  el: 0, kills: 7, elite: 8, boss: 9, help: 10, slowed: 11, frozen: 12, shoved: 13, lured: 14, marked: 15,
  /** damage aimed (never more than the enemy had left) and how much of it resistance and gear ate */
  aimed: 16, lost: 17,
  /** seconds with enemies on the field, of those busy, of those out of action (overheated, silenced, wrecked) */
  live: 18, busy: 19, down: 20,
} as const;
export const COLS = 21;
const SHIFT = 5;
/** what ate most of a tower's damage: its element with GEAR, or an enemy type's own resistance */
export const GEAR = 31;
const NONE = 65535;

/** what a row was, for reports: a sold tower is remembered by its last recipe */
export interface RowInfo { id: number; recipe: Recipe; spent: number; x: number; z: number; level: number; evolution?: string; gone?: 'sold' | 'fused' }
/** one finished wave: `rows[r]` holds COLS numbers, or nothing when that tower had not been built */
export interface WaveRecord { wave: number; rows: (number[] | null)[]; spent: number[]; foe: number[]; roads: number[][]; /** how far each kind got */ kinds?: KindFate[]; /** what towers did together, most damage first */ combos?: ComboCount[]; /** those the player had never seen before */ fresh?: ComboId[] }
/** [kind (ENEMY_INDEX), how many came to an end, how far they got on average in % of the way, how many of them went through the gate] */
export type KindFate = [number, number, number, number];
export interface LedgerSave { v: 1; from: number; info: (RowInfo | null)[]; past: number[]; waves: WaveRecord[] }

/** metres of road in one bucket of the "where they died" count */
export const ROAD_BIN = 4;
const ROAD_BINS = 128, KEEP = 40;

export class Ledger {
  /** the wave being fought */
  cur = new Float64Array(64 << SHIFT);
  /** every finished wave added up */
  past = new Float64Array(64 << SHIFT);
  info: (RowInfo | null)[] = [null];
  waves: WaveRecord[] = [];
  /** first wave counted: more than 1 on a run saved before there was a ledger */
  from = 1;
  /** what resisted a row most (majority vote): type * 8 + element */
  private foe = new Int32Array(64);
  private foeW = new Float64Array(64);
  private rowOf: number[] = [];
  private prev = new Float64Array(64);
  /** enemies that died in each stretch of each road, and in the last bucket those that got through */
  roads: Float64Array[] = [];

  // who put what on an enemy: rows by enemy slot
  burnBy = new Uint16Array(MAX_ENEMIES); venomBy = new Uint16Array(MAX_ENEMIES); bleedBy = new Uint16Array(MAX_ENEMIES);
  chillBy = new Uint16Array(MAX_ENEMIES); iceBy = new Uint16Array(MAX_ENEMIES); blowBy = new Uint16Array(MAX_ENEMIES);
  curseBy = new Uint16Array(MAX_ENEMIES); lureBy = new Uint16Array(MAX_ENEMIES); shoveBy = new Uint16Array(MAX_ENEMIES);
  private venomW = new Float32Array(MAX_ENEMIES); private blowW = new Float32Array(MAX_ENEMIES);

  /** the Prisms the shot now landing went through (rows, packed) and how much of its damage is theirs */
  lens = 0; lensShare = 0;

  // combinations of the wave being fought: times, damage, and who mostly set them up and struck (majority vote)
  readonly comboN = new Float64Array(COMBO_IDS.length); private comboD = new Float64Array(COMBO_IDS.length);
  private comboSet = new Int32Array(COMBO_IDS.length); private comboHit = new Int32Array(COMBO_IDS.length); private comboW = new Float64Array(COMBO_IDS.length);

  constructor(roads: number) { for (let p = 0; p < roads; p++) this.roads.push(new Float64Array(ROAD_BINS + 1)); }

  // ---------------------------------------------------------------- rows
  /** the tower of a row, 0 when none */
  owner(r: number): number { return r > 0 ? this.info[r]?.id ?? 0 : 0; }
  row(id: number): number { return id > 0 ? this.rowOf[id] ?? 0 : 0; }
  add(t: Tower) {
    const r = this.info.length;
    if (r >= 4095) { this.rowOf[t.id] = 0; return; } // four thousand towers in one run: count the rest as "other"
    this.info.push({ id: t.id, recipe: t.recipe, spent: 0, x: t.x, z: t.z, level: t.level });
    this.rowOf[t.id] = r;
    if (r >= this.foe.length) this.grow();
  }
  private grow() {
    const n = this.foe.length * 2, f = (a: Float64Array, k: number) => { const b = new Float64Array(k); b.set(a); return b; };
    this.cur = f(this.cur, n << SHIFT); this.past = f(this.past, n << SHIFT); this.prev = f(this.prev, n); this.foeW = f(this.foeW, n);
    const foe = new Int32Array(n); foe.set(this.foe); this.foe = foe;
  }
  /** remember what a tower is now; reports and groups go by this */
  note(t: Tower) {
    const q = this.info[this.row(t.id)];
    if (q) { q.recipe = t.recipe; q.level = t.level; q.x = t.x; q.z = t.z; q.evolution = t.evolution; }
  }
  spend(id: number, gold: number) { const q = this.info[this.row(id)]; if (q) q.spent += gold; }
  /** tower b went into tower a: a now stands for the gold of both and for what both have done. Finished waves stay as they were */
  fuse(a: number, b: number, fee: number) {
    const ra = this.row(a), rb = this.row(b), q = this.info[rb];
    if (!q || !ra) return;
    q.gone = 'fused'; this.spend(a, q.spent + fee);
    for (const page of [this.past, this.cur]) for (let c = 0; c < COLS; c++) { page[(ra << SHIFT) + c] += page[(rb << SHIFT) + c]; page[(rb << SHIFT) + c] = 0; }
    this.rowOf[b] = ra; // shots of b still in the air
  }
  gone(t: Tower, how: 'sold' | 'fused' = 'sold') { this.note(t); const q = this.info[this.row(t.id)]; if (q) { q.gone = how; q.recipe = { ...q.recipe, mods: [...q.recipe.mods] }; } }

  // ---------------------------------------------------------------- counting (hot: no allocations)
  /** `dealt` health removed from an enemy; rank 0 plain, 1 elite, 2 boss or juggernaut */
  hit(row: number, el: number, dealt: number, rank: number) {
    const o = row << SHIFT, c = this.cur;
    c[o + el] += dealt;
    if (rank) c[o + COL.elite + rank - 1] += dealt;
    if (this.lens !== 0) this.combo('glass', this.lens % 4096, row, dealt);
    if (this.lens !== 0) for (let q = this.lens, n = this.lenses(q); q >= 1; q = Math.floor(q / 4096)) c[((q % 4096) << SHIFT) + COL.help] += dealt * this.lensShare / n;
  }
  private lenses(q: number) { let n = 0; for (; q >= 1; q = Math.floor(q / 4096)) n++; return n; }
  /** resistance or gear ate `share` of a blow; `who` = enemy type, or GEAR */
  resisted(row: number, el: number, aimed: number, share: number, who: number) {
    const lost = aimed * share, key = who * 8 + el;
    this.cur[(row << SHIFT) + COL.lost] += lost;
    if (this.foe[row] === key) this.foeW[row] += lost;
    else if ((this.foeW[row] -= lost) < 0) { this.foe[row] = key; this.foeW[row] = -this.foeW[row]; }
  }
  /** `set` made it possible, `hit` profited */
  combo(id: ComboId, set: number, hit: number, dealt = 0, times = 1) {
    if (this.mute) return;
    const k = COMBO_INDEX[id], w = dealt + 1;
    this.comboN[k] += times; this.comboD[k] += dealt;
    if (this.comboSet[k] === set && this.comboHit[k] === hit) this.comboW[k] += w;
    else if ((this.comboW[k] -= w) < 0) { this.comboSet[k] = set; this.comboHit[k] = hit; this.comboW[k] = -this.comboW[k]; }
  }
  /** the Heart's Last Stand is nobody's combination */
  mute = false;
  combos(): ComboCount[] {
    return COMBO_IDS.map((id, k): ComboCount => [id, this.comboN[k], round(this.comboD[k]), this.comboSet[k], this.comboHit[k]]).filter((c) => c[1] > 0).sort((a, b) => b[2] - a[2] || b[1] - a[1]);
  }
  aimed(row: number, dmg: number) { this.cur[(row << SHIFT) + COL.aimed] += dmg; }
  /** a status of `owner` multiplied someone else's `dealt` by `mul` */
  helped(owner: number, row: number, dealt: number, mul: number, combo?: ComboId) {
    if (owner === row) return;
    this.cur[(owner << SHIFT) + COL.help] += dealt * (1 - 1 / mul);
    if (combo) this.combo(combo, owner, row, dealt);
  }
  count(row: number, col: number) { this.cur[(row << SHIFT) + col]++; }

  clear(i: number) {
    this.burnBy[i] = this.venomBy[i] = this.bleedBy[i] = this.chillBy[i] = this.iceBy[i] = this.blowBy[i] = this.curseBy[i] = this.lureBy[i] = 0;
    this.shoveBy[i] = NONE; this.venomW[i] = this.blowW[i] = 0;
  }
  /** venom adds up from several towers: it belongs to whoever put in most (majority vote) */
  venom(i: number, row: number, dps: number, had: number) {
    if (had <= 0) { this.venomBy[i] = row; this.venomW[i] = dps; }
    else if (this.venomBy[i] === row) this.venomW[i] += dps;
    else if ((this.venomW[i] -= dps) < 0) { this.venomBy[i] = row; this.venomW[i] = -this.venomW[i]; }
  }
  /** so do the blows a statue holds back until its ice breaks */
  blow(i: number, row: number, dmg: number, held: number) {
    if (held <= 0) { this.blowBy[i] = row; this.blowW[i] = dmg; }
    else if (this.blowBy[i] === row) this.blowW[i] += dmg;
    else if ((this.blowW[i] -= dmg) < 0) { this.blowBy[i] = row; this.blowW[i] = -this.blowW[i]; }
  }
  shove(i: number, row: number) { this.shoveBy[i] = row; this.cur[(row << SHIFT) + COL.shoved]++; }
  /** who threw this body, or else `row` */
  thrower(i: number, row: number) { const s = this.shoveBy[i]; return s === NONE ? row : s; }

  /** how far enemies of each kind got: how many fell, the sum of their shares of the way to the gate, how many went through */
  readonly fateN = new Float64Array(16); private fateFar = new Float64Array(16); private fateOut = new Float64Array(16);
  fate(type: number, share: number, through: boolean) { this.fateN[type]++; this.fateFar[type] += share; if (through) this.fateOut[type]++; }
  died(path: number, s: number) { if (path >= 0) this.roads[path][Math.max(0, Math.min(ROAD_BINS - 1, (s / ROAD_BIN) | 0))]++; }
  leaked(path: number) { if (path >= 0) this.roads[path][ROAD_BINS]++; }

  /** once a tick: is each tower working, waiting for someone to shoot at, or out of action */
  clock(towers: readonly Tower[], enemies: number, dt: number) {
    if (enemies === 0) return;
    for (let k = 0; k < towers.length; k++) {
      const t = towers[k], r = this.row(t.id);
      if (!r) continue;
      const o = r << SHIFT, c = this.cur;
      c[o + COL.live] += dt;
      if (t.disabled > 0) { c[o + COL.down] += dt; continue; }
      const d = t.recipe.delivery;
      let busy: boolean;
      if (d === 'prism') busy = (t.lensTarget ?? -1) >= 0;
      else if (d !== 'beam') busy = t.cooldown > 0; // reloading: it has just fired. With nobody in range the clock runs out and stays there
      else if (!t.stats.orbit) busy = t.beamTarget >= 0;
      else { let s = 0; for (let e = 0; e < 7; e++) s += c[o + e]; busy = s !== this.prev[r]; this.prev[r] = s; } // a sweeping beam never stops: it works while it hurts someone
      if (busy) c[o + COL.busy] += dt;
    }
  }

  // ---------------------------------------------------------------- waves
  /** put the finished wave away and start a clean page */
  close(wave: number, towers: readonly Tower[]) {
    for (const t of towers) this.note(t);
    const help = resonanceHelp(this.cur, towers, (id) => this.row(id));
    for (const [r, v] of help) this.cur[(r << SHIFT) + COL.help] += v;
    const rows: (number[] | null)[] = [], n = this.info.length;
    for (let r = 0; r < n; r++) {
      const o = r << SHIFT, row: number[] = [];
      let any = 0;
      for (let c = 0; c < COLS; c++) { const v = this.cur[o + c]; this.past[o + c] += v; any += v; row.push(round(v)); }
      rows.push(any > 0 ? row : null);
    }
    this.waves.push({ wave, rows, spent: this.info.map((q) => q?.spent ?? 0), foe: Array.from(this.foe.subarray(0, n)), roads: this.roads.map((r) => trim(r)), combos: this.combos(), kinds: this.fates() });
    if (this.waves.length > KEEP) this.waves.shift();
    this.cur.fill(0); this.prev.fill(0); this.foe.fill(0); this.foeW.fill(0);
    this.comboN.fill(0); this.comboD.fill(0); this.comboSet.fill(0); this.comboHit.fill(0); this.comboW.fill(0);
    for (const r of this.roads) r.fill(0);
    this.fateN.fill(0); this.fateFar.fill(0); this.fateOut.fill(0);
  }
  private fates(): KindFate[] { return Array.from(this.fateN, (n, k): KindFate => [k, n, Math.round((100 * this.fateFar[k]) / Math.max(1, n)), this.fateOut[k]]).filter((q) => q[1] > 0); }
  /** the wave being fought, in the shape of a finished one (allocates: for panels, not for ticks) */
  live(wave: number, towers: readonly Tower[]): WaveRecord {
    const help = resonanceHelp(this.cur, towers, (id) => this.row(id));
    return {
      wave, spent: this.info.map((q) => q?.spent ?? 0), foe: Array.from(this.foe.subarray(0, this.info.length)), roads: this.roads.map((r) => trim(r)), combos: this.combos(),
      rows: this.info.map((_, r) => { const a = Array.from(this.cur.subarray(r << SHIFT, (r << SHIFT) + COLS)); a[COL.help] += help.get(r) ?? 0; return a; }),
    };
  }
  /** the whole run so far; `foe` is the last wave's, because gear changes from wave to wave */
  run(wave: number, towers: readonly Tower[]): WaveRecord {
    const L = this.live(wave, towers), last = this.waves[this.waves.length - 1];
    L.rows.forEach((a, r) => { for (let c = 0; c < COLS; c++) a![c] += this.past[(r << SHIFT) + c]; });
    L.foe = L.foe.map((f, r) => f || (last?.foe[r] ?? 0));
    for (const w of this.waves) w.roads.forEach((road, p) => { const q = L.roads[p]; if (q) road.forEach((v, k) => { if (k === 0) q[0] += v; else q[k] = (q[k] ?? 0) + v; }); });
    return L;
  }

  save(): LedgerSave {
    return { v: 1, from: this.from, info: this.info, past: Array.from(this.past.subarray(0, this.info.length << SHIFT), round), waves: this.waves };
  }
  /** `s` is missing on saves from before the ledger: the towers placed so far then start with an empty page */
  load(s: LedgerSave | undefined, towers: readonly Tower[], wave: number) {
    this.rowOf.length = 0;
    this.info = [null]; this.waves = []; this.past.fill(0); this.cur.fill(0); this.from = wave + 1;
    if (!s || s.v !== 1) { for (const t of towers) this.add(t); return; }
    this.from = s.from;
    this.info = s.info.map((q) => (q ? { ...q } : null)); this.waves = s.waves;
    while (this.info.length >= this.foe.length) this.grow();
    this.past.set(s.past);
    this.info.forEach((q, r) => { if (q && !q.gone) this.rowOf[q.id] = r; });
    for (const t of towers) if (!this.row(t.id)) this.add(t);
    for (const t of towers) this.note(t);
  }
}

const round = (v: number) => (v < 1e4 ? Math.round(v * 100) / 100 : Math.round(v));
/** a road's buckets without the empty tail; the first number is how many got through */
function trim(r: Float64Array): number[] {
  let n = ROAD_BINS;
  while (n > 0 && r[n - 1] === 0) n--;
  return [r[ROAD_BINS], ...r.subarray(0, n)];
}

/** Resonance Crystals: the part of each tower's damage that its amplified strength and speed account for, shared by the crystals in reach */
function resonanceHelp(cur: Float64Array, towers: readonly Tower[], row: (id: number) => number): Map<number, number> {
  const out = new Map<number, number>();
  for (const t of towers) {
    const n = t.resonance ?? 0;
    if (!n) continue;
    const o = row(t.id) << SHIFT;
    let dealt = 0;
    for (let e = 0; e < 7; e++) dealt += cur[o + e];
    if (!dealt) continue;
    const extra = dealt * (1 - 1 / ((1 + 0.2 * n) * (1 + 0.1 * n))) / n;
    for (const q of towers) {
      if (q === t || (q.x - t.x) ** 2 + (q.z - t.z) ** 2 > RESONANCE_R ** 2) continue;
      for (const m of q.recipe.mods) if (m === 'resonator') out.set(row(q.id), (out.get(row(q.id)) ?? 0) + extra);
    }
  }
  return out;
}
/** reach of a Resonance Crystal (World uses the same number) */
export const RESONANCE_R = 14;
/** all damage in a row */
export function dealtBy(a: readonly number[] | null | undefined): number { let s = 0; if (a) for (let e = 0; e < 7; e++) s += a[e]; return s; }
