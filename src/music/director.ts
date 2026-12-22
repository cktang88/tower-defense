// Decides what plays next and on which bar. Pure: it knows no audio, only the clock it is given (tests/music.test.ts).
import { CUES, FILES, at, barOf, part, type PartId, type Scene } from './pieces';

/** a scene is heard for at least this long, unless something important happens */
export const HOLD = 20;

export interface Change { scene: Scene; part: PartId; /** second of the file */ from: number; blend: number }

/** the bar line of the playing file that comes `ahead` seconds after `pos` or later; `every`: only every so many bars */
export function border(p: PartId, pos: number, ahead: number, every = 1): number {
  const q = part(p), bar = barOf(q.file), n = Math.ceil((pos + ahead - at(q.file, q.enter)) / (bar * every) - 1e-6);
  return at(q.file, q.enter) + n * bar * every;
}
/** the bar line at or before `pos`, on the grid of four bars its phrases have */
function phrase(p: PartId, pos: number): number {
  const q = part(p), step = barOf(q.file) * 4, t0 = at(q.file, FILES[q.file].first);
  return Math.max(at(q.file, q.enter), t0 + Math.floor((pos - t0) / step + 1e-6) * step);
}

export class Director {
  scene: Scene | null = null;
  playing: PartId | null = null;
  private since = -1e9;
  private asked: Scene | null = null; private askedAt = 0;
  /** which of a scene's parts was the last one, and where every part stopped */
  private turn: Partial<Record<Scene, number>> = {};
  private stopped: Partial<Record<PartId, number>> = {};

  /** what should follow now, or null. It stays due until `took` or `skip` says that it happened. `silent`: nothing sounds, so nothing is cut short */
  next(want: Scene, now: number, silent = false): Change | null {
    if (want !== this.asked) { this.asked = want; this.askedAt = now; }
    if (want === this.scene) return null;
    const c = CUES[want];
    if (this.scene && now - this.askedAt < (c.settle ?? 0)) return null;
    // leaving the title or an ending is the player's own step: no waiting there either
    if (this.scene && !silent && !c.now && !(CUES[this.scene].now && !CUES[this.scene].battle) && now - this.since < HOLD) return null;
    return this.open(want);
  }
  private open(s: Scene): Change {
    const c = CUES[s], id = c.parts[(c.fresh ? 0 : this.turn[s] ?? 0) % c.parts.length];
    return { scene: s, part: id, from: this.place(id, !!c.fresh), blend: c.blend };
  }
  private place(id: PartId, fresh: boolean) {
    const q = part(id), start = at(q.file, q.enter), end = at(q.file, q.end); const was = fresh ? undefined : this.stopped[id];
    if (was !== undefined && q.back !== undefined) return phrase(id, was < end ? was : was - end + at(q.file, q.back));
    // so near its end that it would only say goodbye: from the top
    return was === undefined || was > end - 12 ? start : phrase(id, was);
  }
  /** what comes when the playing part ends by itself; null: it goes round, or silence follows */
  after(): Change | null {
    if (!this.scene || !this.playing || part(this.playing).back !== undefined) return null;
    const c = CUES[this.scene], i = c.parts.indexOf(this.playing) + 1, last = i >= c.parts.length;
    if (last && (c.fresh || c.parts.length < 2)) return null;
    const id = c.parts[i % c.parts.length];
    return { scene: this.scene, part: id, from: this.place(id, false), blend: Math.min(c.blend, 2) };
  }
  /** a change has begun; `left`: where the part before it was at that moment */
  took(c: Change, now: number, left?: number) {
    this.leave(left);
    if (c.scene !== this.scene) this.since = now;
    this.scene = c.scene; this.playing = c.part; this.turn[c.scene] = CUES[c.scene].parts.indexOf(c.part);
  }
  /** the part has played to its end (undefined) or was stopped at `pos` */
  leave(pos?: number) { if (this.playing) this.stopped[this.playing] = pos; }
  /** there is no file for it: the scene stays silent */
  skip(s: Scene, now: number) { this.scene = s; this.since = now; this.playing = null; }

  /** what the player will probably hear next, the most likely first */
  soon(s: Scene, boss: Scene | null, ending: Scene | null = null): PartId[] {
    const first = (q: Scene) => this.open(q).part, list: PartId[] = [];
    const add = (...q: (Scene | null)[]) => { for (const x of q) if (x && !list.includes(first(x))) list.push(first(x)); };
    if (ending && s !== ending) add(ending);
    if (s === 'barrows' || s === 'frost' || s === 'inferno' || s === 'forge') add(boss ?? 'light');
    else if (s === 'light') add(boss, 'heavy', 'last');
    else if (s === 'heavy' || s === 'last') add(boss, 'last');
    const a = this.after(); if (a) list.push(a.part);
    return list;
  }
}

/** what the game shows, reduced to what the music needs */
export interface Look {
  screen: string; book: boolean; forge: boolean;
  phase: 'draft' | 'build' | 'wave' | 'victory' | 'defeat' | string;
  biome: 'barrows' | 'frost' | 'inferno';
  /** a boss walks: his kind */ boss: 'boss' | 'juggernaut' | null;
  alive: number; /** enemies still to come */ coming: number; total: number;
  /** lives lost in this wave, as a share of all */ lost: number;
}
/** this many on the field at once are a crowd, by land */
const CROWD = { barrows: 120, frost: 450, inferno: 1700 };
export function sceneOf(l: Look, was: Scene | null): Scene {
  if (l.screen === 'maps' || l.screen === 'campaign') return 'map';
  if (l.screen !== 'game') return l.book ? 'guide' : 'title';
  if (l.phase === 'victory' || l.phase === 'defeat') return l.phase;
  if (l.phase !== 'wave') return l.forge ? 'forge' : l.biome;
  if (l.boss) return l.boss === 'boss' ? 'warlord' : 'boss';
  if (!l.coming && l.alive <= Math.max(3, l.total * (was === 'last' ? 0.15 : 0.08))) return 'last';
  return l.alive > CROWD[l.biome] * (was === 'heavy' ? 0.45 : 1) || l.lost >= 0.12 ? 'heavy' : 'light';
}
