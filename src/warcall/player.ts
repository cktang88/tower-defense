// When a wave begins its host is heard (docs/design/war-calls.md). The call is made ready in a worker while the player builds,
// so that starting it costs one buffer source. It only reads the wave plan; nothing here touches the sim.
import type { Game } from '../game/game';
import type { Sfx } from '../audio';
import { NEEDS, SR, callFor, type Call } from './plan';
import type { Rendered } from './score';
import type { WavePlan } from '../sim/waves';

type Form = 'full' | 'short';
export type Make = (call: Call, side2: number, short: boolean) => Promise<Rendered | null>;
interface Made extends Omit<Rendered, 'L' | 'R'> { buf: AudioBuffer }
interface Ready { key: string; call: Call; full?: Made | null; short?: Made | null }
interface Playing { r: Made; src: AudioBufferSourceNode | null; gain: GainNode; pan: StereoPannerNode; /** audio time at which the call's own second 0 lies */ zero: number; /** seconds played when it was held */ held: number | null; road: number; beat: number; full: boolean; size: number }

export interface World {
  /** where a road's gate lies on the screen now, -1 left .. 1 right */
  side(road: number): number;
  /** a heavy blow at a road's gate, 0..1: a puff of dust there, in time */
  beat(road: number, strength: number): void;
}

export class WarCalls {
  private ready: Ready[] = [];
  private playing: Playing | null = null;
  private seen = { run: '', wave: -1, phase: '' };
  private waiting: { key: string; call: Call; form: Form; until: number } | null = null;
  private since = 0;
  private past: { run: string; plans: WavePlan[] } = { run: '', plans: [] };
  private checked: { plan: WavePlan | null; run: string } = { plan: null, run: '' };

  constructor(private sfx: Sfx, private world: World, private make: Make = workshop()) {
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.hidden) this.hold(); });
  }

  /** the call of wave n of this run; `plan` when it is known better than the seed tells */
  callOf(g: Game, n: number, plan?: WavePlan): Call {
    const r = g.run, run = `${r.seed}|${r.level ?? ''}|${g.map.rifts}`;
    if (this.past.run !== run) this.past = { run, plans: [] };
    const p = this.past.plans; while (p.length < n - 1) p.push(g.planFor(p.length + 1, r.seed));
    return callFor([...p.slice(0, n - 1), plan ?? g.planFor(n, r.seed, r.greed)], r.seed);
  }
  private exists(g: Game, n: number) { return g.level ? n <= g.level.waves.length : g.run.endless || n <= 21; }

  /** once a frame; `on`: a battle is on the screen */
  frame(g: Game, on: boolean, dt: number) {
    const r = g.run, ctx = this.sfx.ctx;
    if (!on || !r || !ctx || this.sfx.volume <= 0) { if (this.playing) this.stop(0.25); this.waiting = null; if (r) this.seen = { run: `${r.seed}|${r.level ?? ''}`, wave: r.wave, phase: on ? r.phase : '' }; return; }
    this.since += dt;
    const run = `${r.seed}|${r.level ?? ''}`, was = this.seen, wave = r.phase === 'wave' && (was.phase !== 'wave' || was.wave !== r.wave || was.run !== run);
    if (wave) {
      const early = was.phase === 'wave' && was.run === run, call = this.callOf(g, r.wave, r.plan);
      const form: Form = early || g.resumed || (g.speed >= 3 && !call.first && !call.boss) ? 'short' : 'full';
      // a page that was only just opened may still be making it: a moment's patience, then the old horn
      this.waiting = { key: keyOf(call), call, form, until: ctx.currentTime + 0.25 }; this.since = 0; this.get(call, this.offset(call));
    }
    if (r.phase !== 'wave' && this.playing) this.stop(0.9); // won before the call was over
    this.seen = { run, wave: r.wave, phase: r.phase };
    if (this.waiting && !g.paused) {
      const w = this.waiting, e = this.ready.find((q) => q.key === w.key) ?? this.ready.find((q) => q.call.seed === w.call.seed && q.call.host === w.call.host), a = e?.[w.form];
      if (a) { this.waiting = null; this.start(a, e!.call, w.form === 'full'); } else if (a === null || ctx.currentTime > w.until) { this.waiting = null; this.sfx.play('horn'); }
    } else if (this.waiting) this.waiting.until = ctx.currentTime + 0.25;
    if (this.playing) { if (g.paused) this.hold(); else { if (this.playing.held !== null) this.go(this.playing, this.playing.held); this.beats(this.playing); } }
    // the next one, once this one is well under way
    const n = r.phase === 'wave' ? r.wave + 1 : r.phase === 'build' ? g.nextWaveNumber : 0;
    if (n && !this.waiting && this.since > (r.phase === 'wave' ? 6 : 1) && this.exists(g, n)) {
      const plan = r.phase === 'build' ? r.plan : null, id = `${run}|${n}|${r.phase}`;
      if (this.checked.plan !== plan || this.checked.run !== id) { this.checked = { plan, run: id }; const c = this.callOf(g, n, plan && plan.number === n ? plan : undefined); this.get(c, this.offset(c)); }
    }
  }

  private offset(c: Call) { return c.road2 === c.road ? 0 : Math.sign(this.world.side(c.road2) - this.world.side(c.road)); }
  private get(call: Call, side2: number) {
    const key = keyOf(call); if (this.ready.some((q) => q.key === key)) return;
    const e: Ready = { key, call }; this.ready.push(e); if (this.ready.length > 2) this.ready.shift();
    this.make(call, side2, true).then((r) => { e.short = made(r); }); this.make(call, side2, false).then((r) => { e.full = made(r); });
  }

  private start(r: Made, call: Call, full: boolean) {
    const c = this.sfx.ctx!, out = this.sfx.warBus!;
    if (this.playing) this.stop(0.5);
    const gain = c.createGain(), pan = c.createStereoPanner(); pan.pan.value = Math.max(-0.6, Math.min(0.6, this.world.side(call.road) * 0.6)); gain.connect(pan).connect(out);
    this.playing = { r, src: null, gain, pan, zero: 0, held: null, road: call.road, beat: 0, full, size: call.boss ? 1 : call.size }; this.go(this.playing, 0);
    this.ready = this.ready.filter((q) => q.call !== call); // four megabytes less
  }
  private go(p: Playing, from: number) {
    const c = this.sfx.ctx!, t = c.currentTime + 0.02;
    p.src = c.createBufferSource(); p.src.buffer = p.r.buf; p.src.connect(p.gain); p.src.onended = () => { if (this.playing === p && p.held === null) this.stop(0); };
    p.gain.gain.cancelScheduledValues(t); p.gain.gain.setValueAtTime(from > 0 ? 0 : 1, t); p.gain.gain.linearRampToValueAtTime(1, t + 0.06);
    p.src.start(t, from); p.zero = t - from; p.held = null;
    if (p.full && from < p.r.end - 0.3) this.sfx.hush(p.zero + p.r.end);
  }
  /** paused, or the page is hidden: the call waits where it is, and the band may play */
  private hold() {
    const p = this.playing, c = this.sfx.ctx; if (!p || !c || p.held !== null) return;
    p.held = Math.max(0.001, c.currentTime - p.zero); const s = p.src!; s.onended = null; this.drop(p, 0.1); s.stop(c.currentTime + 0.12); if (p.held > p.r.buf.duration) this.playing = null;
    if (p.full) this.sfx.hush(c.currentTime + 0.2);
  }
  private drop(p: Playing, sec: number) { const c = this.sfx.ctx!, g = p.gain.gain; g.cancelScheduledValues(c.currentTime); g.setValueAtTime(g.value, c.currentTime); g.linearRampToValueAtTime(0, c.currentTime + Math.max(0.01, sec)); }
  private stop(sec: number) {
    const p = this.playing, c = this.sfx.ctx; this.playing = null; if (!p || !c) return;
    if (p.src) p.src.onended = null;
    if (sec > 0) { this.drop(p, sec); if (p.held === null) p.src?.stop(c.currentTime + sec + 0.02); if (p.full && p.held === null && c.currentTime < p.zero + p.r.end) this.sfx.hush(c.currentTime + sec * 0.7); }
    setTimeout(() => p.pan.disconnect(), sec * 1000 + 100);
  }
  private beats(p: Playing) { const t = this.sfx.ctx!.currentTime - p.zero; while (p.beat < p.r.hits.length && p.r.hits[p.beat] <= t) { if (t - p.r.hits[p.beat] < 0.2) this.world.beat(p.road, (p.full ? 1 : 0.5) * (0.4 + 0.6 * p.size)); p.beat++; } }
}
function made(r: Rendered | null): Made | null {
  if (!r) return null;
  const buf = new AudioBuffer({ length: r.L.length, numberOfChannels: 2, sampleRate: SR });
  buf.copyToChannel(r.L as Float32Array<ArrayBuffer>, 0); buf.copyToChannel(r.R as Float32Array<ArrayBuffer>, 1);
  return { buf, end: r.end, hits: r.hits };
}
const keyOf = (c: Call) => `${c.seed}|${c.host}|${c.second}|${c.bars}|${c.variant}|${c.marks}|${c.road}|${c.road2}|${c.size.toFixed(2)}`;

// ------------------------------------------------------------------ the worker and its recordings
/** makes calls in a worker, with the recordings its hosts need; null when that is impossible here */
function workshop(): Make {
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/', loaded = new Map<string, Promise<void>>(), open = new Map<number, (r: Rendered | null) => void>();
  let w: Worker | null = null, id = 0, dead = false;
  const fail = () => { dead = true; for (const f of open.values()) f(null); open.clear(); };
  const load = (n: string) => loaded.get(n) ?? loaded.set(n, (async () => {
    try {
      const raw = await (await fetch(`${base}assets/warcalls/${n}.mp3`)).arrayBuffer(), x = (await new OfflineAudioContext(1, 1, SR).decodeAudioData(raw)).getChannelData(0);
      w?.postMessage({ bank: { [n]: onset(x) } });
    } catch { /* the coded part of the instrument plays alone */ }
  })()).get(n)!;
  return async (call, side2, short) => {
    if (dead || typeof Worker === 'undefined') return null;
    try { w ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); } catch { fail(); return null; }
    w.onerror = fail; w.onmessage = ({ data }) => { open.get(data.id)?.(data.r); open.delete(data.id); };
    const names = [...new Set([...NEEDS[call.host], ...(call.second && !short ? NEEDS[call.second] : []), ...(call.marks && !short ? ['anvil'] : [])])];
    await Promise.race([Promise.all(names.map(load)), new Promise((d) => setTimeout(d, 5000))]);
    return new Promise((done) => { if (dead) return done(null); open.set(++id, done); w!.postMessage({ id, call, side2, short }); });
  };
}
/** from its first sound on: MP3 puts a little silence in front, and every browser a different amount */
export function onset(x: Float32Array): Float32Array {
  let p = 0; for (const v of x) p = Math.max(p, Math.abs(v));
  let i = 0; while (i < x.length && Math.abs(x[i]) < p * 0.02) i++;
  return x.slice(Math.max(0, i - 32));
}
