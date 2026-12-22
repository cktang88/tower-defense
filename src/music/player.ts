// Plays what the director decides: streams the pieces, joins them on bar lines, loops them without a gap, and steps back when asked.
// A few audio nodes per eight seconds; decoding happens off the main thread. A file that will not load means silence, never an error.
import { Director, border, type Change } from './director';
import { CUES, FILES, FILE_LUFS, at, part, type FileId, type PartId, type Scene } from './pieces';
import { RUNUP, SLICE, Stream } from './stream';

/** seconds that are always scheduled ahead: more than a hidden page's timer or a long frame can swallow */
const AHEAD = 5;
const JOIN = 0.01;
const db = (d: number) => 10 ** (d / 20);
const rise = Float32Array.from({ length: 33 }, (_, i) => Math.sin((i / 32) * Math.PI / 2)), fall = rise.slice().reverse();

/** one stretch of a file without a jump: file second = audio time - zero */
interface Run { gain: GainNode; zero: number; from: number; to: number; k: number; busy: boolean; over: boolean }

/** one part, sounding: it goes round by itself until it is told to end */
class Voice {
  private inGain: GainNode; private outGain: GainNode; private runs: Run[] = [];
  private nodes = new Set<AudioScheduledSourceNode>();
  readonly end: number; ended = false; stopAt = Infinity;
  constructor(private ctx: BaseAudioContext, readonly id: PartId, private stream: Stream, out: AudioNode, level: number, t: number, from: number, blend: number) {
    const p = part(id), loop = p.back !== undefined;
    this.end = at(p.file, p.end);
    this.inGain = ctx.createGain(); this.outGain = ctx.createGain(); this.outGain.gain.value = level;
    this.inGain.gain.value = 0; this.inGain.gain.setValueCurveAtTime(rise, t, blend);
    this.inGain.connect(this.outGain).connect(out); this.level = level;
    this.run(t - from, from, loop ? this.end + p.blend! : this.end + 4);
  }
  private level: number;
  private run(zero: number, from: number, to: number) {
    const gain = this.ctx.createGain(); gain.connect(this.inGain);
    this.runs.push({ gain, zero, from, to, k: Math.floor(from / SLICE + 1e-9), busy: false, over: false });
  }
  /** second of the file at audio time t */
  pos(t: number) { let r = this.runs[0]; for (const q of this.runs) if (t >= q.zero + q.from) r = q; return t - r.zero; }
  /** audio time at which second `pos` of the file is reached, on the stretch that sounds at `t` */
  when(pos: number, t: number) { return t + pos - this.pos(t); }

  pump(now: number) {
    if (this.ended) return;
    const p = part(this.id), last = this.runs[this.runs.length - 1], seam = last.zero + this.end;
    if (p.back !== undefined && seam < now + AHEAD && seam < this.stopAt) { // round it goes: the old stretch fades while the new one begins on its bar line
      const from = at(p.file, p.back), t = Math.max(now, seam);
      this.run(seam - from, from, this.end + p.blend!);
      last.gain.gain.setValueCurveAtTime(fall, t, p.blend!); this.runs[this.runs.length - 1].gain.gain.setValueCurveAtTime(rise, t, p.blend!);
    }
    for (const r of this.runs) if (!r.busy && !r.over) {
      const from = Math.max(r.from, r.k * SLICE);
      if (from >= r.to || r.zero + from > this.stopAt) { r.over = true; continue; }
      if (r.zero + from < now + AHEAD) { r.busy = true; void this.stream.slice(r.k, this.ctx).then((b) => this.lay(r, b)); }
    }
    while (this.runs.length > 1 && this.runs[0].zero + this.runs[0].to < now - 1) this.runs.shift()!.gain.disconnect();
    const q = this.runs[this.runs.length - 1];
    if (now > this.stopAt + 0.1 || (q.over && now > q.zero + q.to)) this.stop();
  }
  private lay(r: Run, b: AudioBuffer | null) {
    r.busy = false; if (this.ended) return;
    if (!b) { r.over = true; r.to = Math.min(r.to, r.k * SLICE); return; }
    const c = this.ctx, now = c.currentTime, own = r.k * SLICE, end = Math.min(r.to, own + SLICE); let from = Math.max(r.from, own);
    const late = now + 0.02 - (r.zero + from); if (late > 0) from += late;
    r.k++;
    if (from >= end) return;
    const s = c.createBufferSource(), g = c.createGain(), t = r.zero + from, e = r.zero + end;
    s.buffer = b; s.connect(g).connect(r.gain);
    if (from > r.from) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + JOIN); }
    if (end - from > JOIN) { g.gain.setValueAtTime(1, e); g.gain.linearRampToValueAtTime(0, e + JOIN); }
    s.start(t, from - own + RUNUP, end - from + JOIN);
    this.nodes.add(s); s.onended = () => { this.nodes.delete(s); g.disconnect(); };
  }
  /** once: fade from audio time t on */
  fade(t: number, sec: number) {
    if (this.stopAt < Infinity) return;
    this.outGain.gain.setValueCurveAtTime(fall.map((v) => v * this.level), t, sec); this.stopAt = t + sec;
  }
  stop() {
    if (this.ended) return; this.ended = true;
    for (const s of this.nodes) { s.onended = null; try { s.stop(); } catch { /* not begun */ } }
    this.nodes.clear(); this.outGain.disconnect();
  }
}

export class Music {
  readonly director = new Director();
  private ctx: BaseAudioContext | null = null;
  private bus!: GainNode; private shelf!: BiquadFilterNode; private veil!: BiquadFilterNode; private veilGain!: GainNode; private hushGain!: GainNode;
  private voices: Voice[] = []; private voice: Voice | null = null;
  private streams = new Map<FileId, Stream>();
  private want: Scene = 'title'; private boss: Scene | null = null; private ending: Scene | null = null;
  private quiet = false; private quietAt = 0; private veiled = false;
  /** what was sounding when the player paused */
  private held: Change | null = null;
  private lastStart = -1e9;
  /** for tests and the console: what begins, when */
  log: { t: number; scene: Scene; part: PartId; from: number }[] = [];

  constructor(private base: string, private open: (url: string) => Stream = (u) => new Stream(u)) {}

  attach(ctx: BaseAudioContext, out: AudioNode) {
    this.ctx = ctx;
    this.bus = ctx.createGain();
    this.shelf = ctx.createBiquadFilter(); this.shelf.type = 'lowshelf'; this.shelf.frequency.value = 120; this.shelf.gain.value = 0;
    this.veil = ctx.createBiquadFilter(); this.veil.type = 'lowpass'; this.veil.frequency.value = 20000; this.veil.Q.value = 0.5;
    this.veilGain = ctx.createGain(); this.hushGain = ctx.createGain(); this.hushGain.gain.value = this.quiet ? 0 : 1;
    this.bus.connect(this.shelf).connect(this.veil).connect(this.veilGain).connect(this.hushGain).connect(out);
  }

  private stream(f: FileId): Stream {
    let s = this.streams.get(f);
    if (s?.failed && performance.now() - s.lastUse > 60000) { this.streams.delete(f); s = undefined; } // perhaps the net is back
    if (!s) {
      s = this.open(`${this.base}assets/music/${f}.mp3`); this.streams.set(f, s); s.lastUse = performance.now();
      if (this.streams.size > 4) { // the ones nobody has asked for the longest
        const keep = new Set<FileId>([f, ...this.voices.map((v) => part(v.id).file)]);
        const old = [...this.streams].filter(([k]) => !keep.has(k)).sort((a, b) => a[1].lastUse - b[1].lastUse)[0]; if (old) this.streams.delete(old[0]);
      }
    }
    if (!s.failed) s.lastUse = performance.now();
    return s;
  }
  /** fetches the first piece, before there is any sound */
  prepare(s: Scene = this.want) { if (!this.quiet) this.stream(part(CUES[s].parts[0]).file); }

  /** what the game shows now; `boss`: the one that ends the next or running wave; `veiled`: cards on the table; `ending`: how the run may be over soon */
  set(scene: Scene, boss: Scene | null = null, veiled = false, ending: Scene | null = null) {
    this.want = scene; this.boss = boss; this.ending = ending;
    if (veiled === this.veiled || !this.ctx) return;
    this.veiled = veiled; const t = this.ctx.currentTime;
    this.veil.frequency.setTargetAtTime(veiled ? 900 : 20000, t, 0.5); this.veilGain.gain.setTargetAtTime(veiled ? 0.6 : 1, t, 0.5);
  }
  /** paused, muted, or the window is not the one in front: fade out, stop, and go on from there later */
  setQuiet(q: boolean) {
    if (q === this.quiet) return;
    this.quiet = q; if (!this.ctx) return;
    this.quietAt = this.ctx.currentTime; this.hushGain.gain.cancelScheduledValues(this.quietAt); this.hushGain.gain.setTargetAtTime(q ? 0 : 1, this.quietAt, 0.45);
  }
  /** the part that sounds, and the second of its file */
  get now() { const v = this.voice; return v && !v.ended && this.ctx ? { part: v.id, pos: v.pos(this.ctx.currentTime), scene: this.director.scene } : null; }

  /** a few times a second */
  pump() {
    const c = this.ctx; if (!c || (typeof AudioContext !== 'undefined' && c instanceof AudioContext && c.state !== 'running')) return;
    const now = c.currentTime;
    if (this.quiet && now - this.quietAt > 2.2) {
      const v = this.voice, d = this.director;
      if (v && !v.ended && d.scene && d.playing === v.id && v.stopAt === Infinity) this.held = { scene: d.scene, part: v.id, from: Math.max(at(part(v.id).file, FILES[part(v.id).file].first), v.pos(now) - 1), blend: 1 };
      for (const q of this.voices) q.stop(); this.voices = []; this.voice = null; return;
    }
    for (const v of this.voices) v.pump(now);
    this.voices = this.voices.filter((v) => !v.ended); if (this.voice?.ended) this.voice = null;
    if (this.quiet) return;
    const v = this.voice;
    if (this.held) { const h = this.held; if (h.scene !== this.want) { this.director.leave(h.from); this.held = null; } else { if (this.begin(h, now)) this.held = null; return; } }
    const next = this.director.next(this.want, now, !v);
    if (next) { this.begin(next, now); return; }
    if (!v) { const a = this.director.after(); if (a) this.begin(a, now); return; } // the next one was not here in time
    // the part ends by itself: the next one begins on its last bar line
    if (v.stopAt === Infinity) { const a = this.director.after(); if (a) { const left = v.end - v.pos(now); if (left < 30) this.stream(part(a.part).file); if (left < 4 && left > 0.2) this.begin(a, now, v.end); } }
    this.ahead(now);
  }
  /** fetches what is probably next: one file at a time, once the present one is well under way */
  private ahead(now: number) {
    if (now - this.lastStart < 5 || (navigator as unknown as { connection?: { saveData?: boolean } }).connection?.saveData) return;
    for (const s of this.streams.values()) if (s.length === Infinity && !s.failed) return;
    for (const p of this.director.soon(this.want, this.boss, this.ending).slice(0, 2)) if (!this.streams.has(part(p).file)) { this.stream(part(p).file); return; }
  }

  private ready: { key: string; ok: boolean | null } = { key: '', ok: null };
  /** starts it on the next bar line of what sounds, as soon as its first seconds are there; true when it has been laid */
  private begin(c: Change, now: number, on?: number): boolean {
    const ctx = this.ctx!, file = part(c.part).file, s = this.stream(file), first = at(file, FILES[file].first), key = `${c.scene}|${c.part}|${c.from}`;
    const v = this.voice, cue = CUES[c.scene], blend = c.blend, lead = v ? Math.min(blend / 2, Math.max(0, c.from - first)) : 0;
    if (this.ready.key !== key) { const r = (this.ready = { key, ok: null as boolean | null }); void s.slice(Math.floor((c.from - lead) / SLICE), ctx).then((b) => { r.ok = !!b; }); }
    if (this.ready.ok === null) return false;
    this.ready.key = '';
    if (!this.ready.ok) { this.director.leave(v?.pos(now)); this.director.skip(c.scene, now); v?.fade(now + 0.05, 3); this.voice = null; return true; }
    let t = now + 0.05, left: number | undefined;
    if (v) {
      const p = v.pos(now), b = on ?? border(v.id, p, lead + 0.1, cue.now || cue.battle ? 1 : 2);
      t = v.when(b, now); left = on === undefined ? b : undefined;
      if (on === undefined) v.fade(Math.max(now + 0.02, t - lead), blend); else v.fade(t, 3.9); // at its own end it may ring out
    }
    const n = new Voice(ctx, c.part, s, this.bus, db(cue.lufs - FILE_LUFS), Math.max(now + 0.02, t - lead), c.from - lead, blend);
    this.voices.push(n); this.voice = n; this.lastStart = now; this.director.took(c, now, left); n.pump(now);
    this.log.push({ t, scene: c.scene, part: c.part, from: c.from }); if (this.log.length > 50) this.log.shift();
    this.shelf.gain.setTargetAtTime(cue.battle ? -5 : 0, t, 0.6);
    return true;
  }
}
