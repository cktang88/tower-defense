// The game's sound. The effects are synthesised with WebAudio, but for a few recordings (tools/sounds); the music is recorded and lives in src/music.
//
//  SFX    — rate-limited per category plus a global voice budget so ten-thousand-goblin waves don't clip.
//  Music  — twelve orchestral pieces, streamed (src/music/player.ts); duck() makes them step back for a blast or a horn.
//  Master — effects: glue compressor → level; music joins behind it → brick-wall limiter → soft clipper (peak can never exceed ~0.88).
import { Music } from './music/player';
import type { FxEvent } from './sim/types';

type Kind =
  | 'bolt' | 'cannon' | 'zap' | 'boom' | 'bigboom' | 'shatter' | 'gold' | 'build' | 'leak' | 'levelup'
  | 'cataclysm' | 'void' | 'death' | 'land' | 'meteor' | 'whistle' | 'crackle' | 'nova' | 'thunder' | 'resist' | 'clank' | 'harpoon'
  | 'roll-land' | 'roll-knock' | 'roll-crunch' | 'roll-break'
  | 'plate-snap' | 'plate-crash' | 'plate-chip'
  | 'ball-hit' | 'ball-stop' | 'ball-swing'
  | 'siege' | 'siegehit' | 'slam' | 'click' | 'mine' | 'gatling' | 'kiln';

export type UiSting = 'deal' | 'charge2' | 'charge3' | 'flip0' | 'flip1' | 'flip2' | 'flip3' | 'pick' | 'burn' | 'land';

const GAP: Record<Kind, number> = {
  bolt: 0.045, cannon: 0.09, zap: 0.06, boom: 0.07, bigboom: 0.22, shatter: 0.07, gold: 0.08, build: 0.1,
  leak: 0.3, levelup: 0.2, cataclysm: 0.5, void: 0.6, death: 0.05, land: 0.1, meteor: 0.35, whistle: 0.4,
  crackle: 0.07, nova: 0.15, thunder: 0.8, resist: 0.6, clank: 0.2, harpoon: 0.12, 'roll-land': 0.15, 'roll-knock': 0.2, 'roll-crunch': 0.14, 'roll-break': 0.25, 'plate-snap': 0.12, 'plate-crash': 0.07, 'plate-chip': 0.06, 'ball-hit': 0.09, 'ball-stop': 0.3, 'ball-swing': 0.6, siege: 0.22, siegehit: 0.2, slam: 0.25, click: 0.07, mine: 0.09, gatling: 0.07, kiln: 0.16,
};
/** sounds that bypass the global voice budget (rare, important) */
const PRIORITY: Partial<Record<Kind, true>> = { 'roll-break': true, leak: true, levelup: true, cataclysm: true, meteor: true, void: true, thunder: true, build: true };

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/** how loud the war calls are beside the effects (measured: tools/warcalls/render.mts) */
const WAR_LEVEL = 0.66;
/** At 0.6, where the slider stands at first, a piece has the loudness of its cue (src/music/pieces.ts). 0.638: the limiter behind it adds
 *  3.9 dB to everything (a browser's compressor makes up for its own ceiling; measured with scripts/audio-test.mjs). */
const musicGain = (v: number) => 0.638 * (v / 0.6) ** 1.5;
/** loudness of the effects with the slider where it stands at first (0.6) */
const LEVEL = 0.6;

export class Sfx {
  ctx: BaseAudioContext | null = null;
  /** SFX bus (pre master) */
  master: GainNode | null = null;
  noise: AudioBuffer | null = null;
  private clips = new Map<string, AudioBuffer | null>();
  last: Partial<Record<Kind, number>> = {};
  volume = 0.6;
  musicVolume = 0.6;

  /** the effects' slider, over effects and horns alike */
  private level: GainNode | null = null;
  private mix: GainNode | null = null;
  private reverbIn: GainNode | null = null;
  private musicIn: GainNode | null = null;   // music volume
  private duckGain: GainNode | null = null;
  private heart: GainNode | null = null;
  readonly music = new Music((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/');
  /** the war calls at the start of a wave (src/warcall): under the effects volume, beside the music */
  warBus: GainNode | null = null;
  private voiceEnd = new Float64Array(56);
  private timer = 0;

  private lives = 1; private nextBeat = 0;

  // ------------------------------------------------------------------ setup
  unlock() {
    if (this.ctx) { if (this.ctx instanceof AudioContext && this.ctx.state !== 'running') void this.ctx.resume().catch(() => {}); return; }
    try {
      this.attach(new AudioContext({ latencyHint: 'playback' }));
      this.timer = window.setInterval(() => this.pump(), 120);
    } catch { this.ctx = null; }
  }

  /** Build the graph on any context (an OfflineAudioContext in tests). */
  attach(c: BaseAudioContext) {
    this.ctx = c;
    const sr = c.sampleRate;
    const len = Math.floor(sr * 2);
    this.noise = c.createBuffer(1, len, sr);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // master chain: effects × slider → glue comp → level → limiter → soft clip → out
    this.mix = c.createGain();
    const glue = c.createDynamicsCompressor();
    glue.threshold.value = -20; glue.knee.value = 12; glue.ratio.value = 3; glue.attack.value = 0.01; glue.release.value = 0.25;
    const out = c.createGain(); out.gain.value = LEVEL;
    const lim = c.createDynamicsCompressor();
    lim.threshold.value = -7; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.12;
    const clip = c.createWaveShaper();
    const n = 2048, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x);
      curve[i] = Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.34 * Math.tanh((a - 0.6) / 0.34));
    }
    clip.curve = curve;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 30; hp.Q.value = 0.6;
    this.mix.connect(hp).connect(glue).connect(out).connect(lim).connect(clip).connect(c.destination);

    this.level = c.createGain(); this.level.gain.value = this.volume / LEVEL; this.level.connect(this.mix);

    // hall reverb (procedural impulse response)
    const verb = c.createConvolver();
    verb.buffer = this.impulse(3.6);
    this.reverbIn = c.createGain(); this.reverbIn.gain.value = 1;
    const verbOut = c.createGain(); verbOut.gain.value = 0.55;
    this.reverbIn.connect(verb).connect(verbOut).connect(this.level);

    // SFX bus
    this.master = c.createGain(); this.master.gain.value = 0.55;
    this.master.connect(this.level);
    const sfxSend = c.createGain(); sfxSend.gain.value = 0.12;
    this.master.connect(sfxSend).connect(this.reverbIn);

    this.warBus = c.createGain(); this.warBus.gain.value = WAR_LEVEL; this.warBus.connect(this.level);

    // music: behind the glue, so that a blast makes it step back only as far as duck() says
    this.duckGain = c.createGain(); this.musicIn = c.createGain(); this.musicIn.gain.value = musicGain(this.musicVolume);
    this.duckGain.connect(this.musicIn).connect(lim); this.music.attach(c, this.duckGain);
    this.heart = c.createGain(); this.heart.gain.value = 0.35; this.heart.connect(this.level);
  }

  /** stereo exponentially decaying noise that darkens over time — a stone hall */
  private impulse(sec: number) {
    const c = this.ctx!, sr = c.sampleRate, len = Math.floor(sr * sec);
    const b = c.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const k = 0.9 - 0.85 * t; // one-pole coefficient: bright early, dark tail
        lp += k * ((Math.random() * 2 - 1) - lp);
        const early = i < sr * 0.08 && Math.random() < 0.004 ? (Math.random() * 2 - 1) * 2 : 0;
        d[i] = (lp + early) * Math.pow(1 - t, 2.2) * (i < sr * 0.012 ? i / (sr * 0.012) : 1);
      }
    }
    return b;
  }

  dispose() {
    if (this.timer) clearInterval(this.timer);
    if (this.ctx instanceof AudioContext) this.ctx.close();
    this.ctx = null;
  }

  // ------------------------------------------------------------------ music

  setMusicVolume(v: number) {
    if (v === this.musicVolume) return;
    this.musicVolume = v;
    if (this.musicIn && this.ctx) this.musicIn.gain.setTargetAtTime(musicGain(v), this.ctx.currentTime, 0.1);
  }

  /** the Heart beats aloud while less than a quarter of its lives is left; 1 when nothing is at stake */
  setLives(share: number) { this.lives = share; }

  /** a few times a second, off a timer of its own: the music, and the heartbeat ahead of the clock */
  pump() {
    const c = this.ctx; if (!c) return;
    this.music.pump();
    if (!(this.lives > 0 && this.lives < 0.25) || this.volume <= 0) return;
    if (this.nextBeat < c.currentTime) this.nextBeat = c.currentTime + 0.05;
    if (this.nextBeat < c.currentTime + 0.3) { this.heartbeat(this.nextBeat, Math.min(1, 0.5 + (0.25 - this.lives) * 2)); this.nextBeat += 1 - (0.25 - this.lives); }
  }

  // ------------------------------------------------------------------ instruments
  /** tolling bell: inharmonic additive partials with long decays */
  private bell(t: number, midi: number, vel: number, dest: AudioNode) {
    const c = this.ctx!, f = mtof(midi);
    const parts = [[0.5, 0.7, 7], [1, 1, 5], [1.19, 0.45, 3.5], [1.5, 0.35, 3], [2, 0.3, 2.4], [2.52, 0.18, 1.8], [2.67, 0.16, 1.5], [3.01, 0.1, 1.1], [4.07, 0.06, 0.7]] as const;
    for (const [r, a, d] of parts) {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.value = f * r * (1 + (Math.random() - 0.5) * 0.002);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(a * vel * 0.35, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(dest); o.start(t); o.stop(t + d + 0.05);
    }
    // strike transient
    this.noiseHit(t, 0.05, 0.12 * vel, 3000, 'bandpass', 2, dest);
  }

  private heartbeat(t: number, v: number) {
    const c = this.ctx!;
    for (const [dt, a] of [[0, 1], [0.2, 0.65]] as const) {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.setValueAtTime(62, t + dt); o.frequency.exponentialRampToValueAtTime(38, t + dt + 0.16);
      g.gain.setValueAtTime(0.0001, t + dt);
      g.gain.exponentialRampToValueAtTime(a * v, t + dt + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.22);
      o.connect(g).connect(this.heart!); o.start(t + dt); o.stop(t + dt + 0.25);
    }
  }

  private noiseHit(t: number, dur: number, vol: number, f: number, type: BiquadFilterType, q: number, dest: AudioNode) {
    const c = this.ctx!;
    const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl).connect(g).connect(dest);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.02);
  }

  /** sub-bass boom: a falling sine you feel more than hear */
  private sub(t: number, dur: number, vol: number, dest: AudioNode) {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(58, t); o.frequency.exponentialRampToValueAtTime(24, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }

  // ------------------------------------------------------------------ SFX helpers
  private env(g: GainNode, t: number, a: number, peak: number, dec: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  }

  /** a recording from public/assets/sounds, loaded when it is first wanted (that one blow stays silent) */
  private clip(name: string, vol: number, rate = 1) {
    const c = this.ctx!, had = this.clips.get(name);
    if (had === undefined) {
      this.clips.set(name, null);
      const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
      void fetch(`${base}assets/sounds/${name}.mp3`).then((r) => r.arrayBuffer()).then((b) => c.decodeAudioData(b)).then((b) => this.clips.set(name, b)).catch(() => {});
      return;
    }
    if (!had) return;
    const s = c.createBufferSource(), g = c.createGain();
    s.buffer = had; s.playbackRate.value = rate; g.gain.value = vol;
    s.connect(g).connect(this.master!); s.start();
  }
  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0) {
    const c = this.ctx!, t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    this.env(g, t, 0.005, vol, dur);
    o.connect(g).connect(this.master!);
    o.start(t); o.stop(t + dur + 0.05);
  }

  private burst(dur: number, vol: number, f: number, q = 1, type: BiquadFilterType = 'lowpass', delay = 0, fEnd = f * 0.15) {
    const c = this.ctx!, t = c.currentTime + delay;
    const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; fl.type = type; fl.frequency.setValueAtTime(f, t); fl.frequency.exponentialRampToValueAtTime(Math.max(40, fEnd), t + dur); fl.Q.value = q;
    this.env(g, t, 0.004, vol, dur);
    s.connect(fl).connect(g).connect(this.master!);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }

  /** noise that swells in (reverse envelope) — the "suck" of a singularity / incoming meteor */
  private swell(dur: number, vol: number, f0: number, f1: number, q: number, delay = 0) {
    const c = this.ctx!, t = c.currentTime + delay;
    const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; fl.type = 'bandpass'; fl.Q.value = q;
    fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.92); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl).connect(g).connect(this.master!);
    s.start(t, Math.random() * 0.3); s.stop(t + dur + 0.02);
  }

  private stone: { gain: GainNode; low: BiquadFilterNode; grind: GainNode; heave: OscillatorNode } | null = null; private stoneAt = 0;
  /** a boulder on the road, by its speed in m/s (0: none): rock grinding on rock, deeper and quieter as it tires, with a heave for every turn it makes */
  rolling(speed: number) {
    if (Math.abs(speed - this.stoneAt) < 0.4 && (speed > 0 || this.stoneAt === 0) || !this.ctx || !this.master) return;
    const c = this.ctx, t = c.currentTime;
    if (!this.stone) {
      const s = c.createBufferSource(), low = c.createBiquadFilter(), mid = c.createBiquadFilter(), grind = c.createGain(), heave = c.createOscillator(), sway = c.createGain(), a = c.createGain(), gain = c.createGain();
      s.buffer = this.noise; s.loop = true; low.type = 'lowpass'; low.Q.value = 3; low.frequency.value = 80; mid.type = 'bandpass'; mid.frequency.value = 420; mid.Q.value = 0.8;
      grind.gain.value = 0; gain.gain.value = 0; a.gain.value = 0.75; sway.gain.value = 0.32; heave.frequency.value = 1.5;
      heave.connect(sway).connect(a.gain); s.connect(low).connect(a); s.connect(mid).connect(grind).connect(a); a.connect(gain).connect(this.master);
      s.start(0, 0.2); heave.start(); this.stone = { gain, low, grind, heave };
    }
    this.stoneAt = speed;
    const k = Math.min(1, speed / 18), S = this.stone;
    S.gain.gain.setTargetAtTime(speed > 0 ? 0.3 + 0.55 * k : 0, t, speed > 0 ? 0.12 : 0.25);
    S.low.frequency.setTargetAtTime(65 + 130 * k, t, 0.15); S.grind.gain.setTargetAtTime(0.05 + 0.22 * k * k, t, 0.15);
    S.heave.frequency.setTargetAtTime(Math.max(0.6, speed / (2 * Math.PI * 1.5)) * 2, t, 0.15); // twice a turn: no boulder is round
  }

  private ray: { gain: GainNode; tones: OscillatorNode[]; open: BiquadFilterNode; hiss: GainNode; beat: OscillatorNode } | null = null; private rayAt = 0;
  /** the hottest Focus Lens, 0 (none burns) to 1 (fully built up): a low hum that climbs an octave and a half and opens up while it stays on one enemy, with the hiss of what it melts. One hum, however many burn */
  lens(heat: number) {
    if (Math.abs(heat - this.rayAt) < 0.02 && (heat > 0 || this.rayAt === 0) || !this.ctx || !this.master) return;
    const c = this.ctx, t = c.currentTime;
    if (!this.ray) {
      const open = c.createBiquadFilter(), sway = c.createGain(), beat = c.createOscillator(), depth = c.createGain(), s = c.createBufferSource(), band = c.createBiquadFilter(), hiss = c.createGain(), gain = c.createGain();
      open.type = 'lowpass'; open.Q.value = 2.5; open.frequency.value = 200; band.type = 'bandpass'; band.frequency.value = 3100; band.Q.value = 0.9; hiss.gain.value = 0; gain.gain.value = 0;
      sway.gain.value = 0.8; depth.gain.value = 0.2; beat.frequency.value = 5; beat.connect(depth).connect(sway.gain);
      const tones = [1, 1.006, 2.004].map((k, i) => { const o = c.createOscillator(), a = c.createGain(); o.type = i === 2 ? 'triangle' : 'sawtooth'; o.frequency.value = 62 * k; a.gain.value = i === 2 ? 0.5 : 0.3; o.connect(a).connect(open); o.start(); return o; });
      s.buffer = this.noise; s.loop = true; s.connect(band).connect(hiss).connect(sway); open.connect(sway).connect(gain).connect(this.master); s.start(0, 0.4); beat.start();
      this.ray = { gain, tones, open, hiss, beat };
    }
    this.rayAt = heat;
    const R = this.ray, f = 62 * Math.pow(2, 1.5 * heat);
    R.gain.gain.setTargetAtTime(heat > 0 ? 0.045 + 0.04 * heat : 0, t, heat > 0 ? 0.08 : 0.18);
    R.tones.forEach((o, i) => o.frequency.setTargetAtTime(f * [1, 1.006, 2.004][i], t, 0.12));
    R.open.frequency.setTargetAtTime(210 + 1500 * heat * heat, t, 0.12); R.hiss.gain.setTargetAtTime(0.1 + 0.5 * heat * heat, t, 0.12); R.beat.frequency.setTargetAtTime(5 + 13 * heat, t, 0.12);
  }

  private ducked = { depth: 0, until: 0 };
  /** The music steps back for something important (a blast, the horns at the start of a wave): by `amount` of its level, 0 to 1, for `seconds`, then it comes back
   *  by itself. A smaller or shorter one never lifts a deeper one that is still running. */
  duck(amount: number, seconds: number) {
    if (!this.duckGain || !this.ctx) return;
    const t = this.ctx.currentTime, d = this.ducked, on = t < d.until, p = this.duckGain.gain;
    const depth = on ? Math.max(d.depth, amount) : amount, until = on ? Math.max(d.until, t + seconds) : t + seconds;
    if (on && depth === d.depth && until === d.until) return;
    this.ducked = { depth, until };
    p.cancelScheduledValues(t);
    p.setTargetAtTime(1 - Math.min(1, depth), t, seconds > 1.5 ? 0.15 : 0.03);
    p.setTargetAtTime(1, until, 0.5);
  }

  /** global voice budget: true if there is room for another sound lasting `dur` */
  private reserve(now: number, dur: number, priority: boolean) {
    const v = this.voiceEnd;
    let free = -1, busy = 0;
    for (let i = 0; i < v.length; i++) { if (v[i] > now) busy++; else if (free < 0) free = i; }
    if (free < 0 || (!priority && busy > v.length * 0.7)) return priority;
    v[free] = now + dur;
    return true;
  }

  play(k: Kind, delay = 0) {
    if (!this.ctx || !this.master || this.volume <= 0) return;
    const now = this.ctx.currentTime;
    if (now - (this.last[k] ?? -9) < GAP[k]) return;
    if (!this.reserve(now, k === 'bigboom' || k === 'meteor' || k === 'cataclysm' ? 1.2 : 0.3, !!PRIORITY[k])) return;
    const rest = Math.min(1, (now - (this.last[k] ?? -9)) / 1.5); // 1: nothing of its kind was heard for a while
    this.last[k] = now;
    const r = Math.random();
    switch (k) {
      case 'bolt': this.tone('square', 900 + r * 300, 240, 0.06, 0.04); break;
      case 'cannon': this.burst(0.35, 0.3, 900); this.tone('sine', 120, 40, 0.3, 0.3); break;
      case 'siege': { // the Siege Orb leaves: a deep thump one feels, breath behind it, and the hill answers. A battery of them stays bearable: each soon after another is softer
        const v = 0.45 + 0.55 * rest, p = 0.86 + r * 0.28;
        this.burst(0.05, 0.22 * v, 2600 * p, 0.8);
        this.tone('sine', 98 * p, 27, 0.75, 0.5 * v); this.tone('triangle', 150 * p, 40, 0.16, 0.2 * v);
        this.burst(0.7, 0.3 * v, 620 * p, 0.7, 'lowpass', 0, 60);
        if (rest > 0.6) this.burst(1.1, 0.07, 300 * p, 0.6, 'lowpass', 0.28 + r * 0.12, 60);
        break;
      }
      case 'siegehit': { // it lands: a short crack, a long low boom, earth and stones coming down again
        const v = 0.45 + 0.55 * rest, p = 0.84 + r * 0.32;
        this.burst(0.05, 0.26 * v, 3800 * p, 0.7);
        this.tone('sine', 76 * p, 23, 1.15, 0.55 * v); this.tone('triangle', 124 * p, 34, 0.3, 0.2 * v);
        this.burst(1.0, 0.42 * v, 1300 * p, 0.7, 'lowpass', 0, 60);
        const n = 2 + Math.floor(Math.random() * 4); for (let i = 0; i < n; i++) this.burst(0.05, 0.05 * v, 700 + Math.random() * 1300, 3, 'bandpass', 0.45 + Math.random() * 0.75);
        break;
      }
      case 'gatling': { // one shot of the rattle: a dry snap, a short knock behind it and the bolt of the gun going back. Steady fire is softer than the first shot
        const v = 0.5 + 0.5 * rest, p = 0.92 + r * 0.16;
        this.burst(0.018, 0.17 * v, 3400 * p, 0.7, 'highpass'); this.burst(0.06, 0.2 * v, 1250 * p, 1, 'lowpass', 0, 260); this.tone('sine', 172 * p, 66, 0.065, 0.17 * v);
        this.burst(0.01, 0.045 * v, 5200 * p, 6, 'bandpass', 0.04); break;
      }
      case 'kiln': { // the door of the oven claps open, a breath of fire, and something small and alive hops out
        const v = 0.6 + 0.4 * rest, p = 0.9 + r * 0.2;
        this.tone('triangle', 235 * p, 128, 0.1, 0.17 * v); this.burst(0.05, 0.16 * v, 950 * p, 5, 'bandpass'); this.swell(0.42, 0.17 * v, 260 * p, 1150 * p, 0.8, 0.02);
        this.tone('sine', 430 * p, 790 * p, 0.1, 0.05 * v, 0.16); this.tone('sine', 610 * p, 980 * p, 0.09, 0.04 * v, 0.27); break;
      }
      case 'click': // a boot on a plate: two small dry ticks of steel
        this.burst(0.016, 0.7, 4200 + r * 500, 5, 'bandpass'); this.tone('square', 1900 + r * 200, 1500, 0.02, 0.07); this.burst(0.016, 0.55, 2700 + r * 400, 5, 'bandpass', 0.055); break;
      case 'mine': { // short and dry: a crack, a knock in the ground, gone; then a few crumbs
        const v = 0.55 + 0.45 * rest, p = 0.85 + r * 0.3;
        this.burst(0.022, 0.42 * v, 4600 * p, 0.8, 'highpass'); this.burst(0.11, 0.42 * v, 1900 * p, 1.1, 'bandpass', 0.004, 420); this.tone('sine', 165 * p, 48, 0.13, 0.34 * v);
        for (let i = 0; i < 3; i++) this.burst(0.02, 0.05 * v, 1800 + Math.random() * 1800, 5, 'bandpass', 0.28 + Math.random() * 0.35);
        break;
      }
      case 'slam': { // a Sky Anchor's stone: no boom that rolls away, one dry blow that stops dead, stone ringing under it, then the crater hisses
        const v = 0.5 + 0.5 * rest, p = 0.9 + r * 0.2;
        this.burst(0.03, 0.5 * v, 6500 * p, 0.8, 'highpass'); this.burst(0.16, 0.6 * v, 1500 * p, 0.9, 'lowpass', 0, 90);
        this.tone('sine', 128 * p, 21, 0.42, 0.7 * v); this.tone('triangle', 247 * p, 236 * p, 0.5, 0.06 * v, 0.02); this.tone('triangle', 391 * p, 377 * p, 0.32, 0.035 * v, 0.02);
        if (rest > 0.4) { this.burst(1.9, 0.05, 5200, 0.7, 'highpass', 0.22, 2600); for (let i = 0; i < 4; i++) this.burst(0.025, 0.05, 2400 + Math.random() * 2600, 5, 'bandpass', 0.4 + Math.random() * 1.4); }
        this.duck(0.4, 0.4);
        break;
      }
      case 'harpoon': // a heavy thud of gas, steel ringing, then the chain running out
        this.burst(0.16, 0.34, 1300); this.tone('sine', 105, 38, 0.32, 0.34);
        this.tone('triangle', 1240 + r * 120, 1130, 0.5, 0.05, 0.05); this.tone('triangle', 2090 + r * 160, 1980, 0.34, 0.03, 0.05);
        for (let i = 0; i < 7; i++) this.burst(0.02, 0.05 - i * 0.005, 3800 + Math.random() * 1800, 7, 'bandpass', 0.1 + i * 0.045);
        break;
      case 'roll-land': // onto the road: a blow felt more than heard, gravel after it
        this.tone('sine', 82, 27, 0.6, 0.5); this.burst(0.22, 0.4, 520); this.burst(0.7, 0.16, 1500, 0.8, 'lowpass', 0.06, 240);
        for (let i = 0; i < 4; i++) this.burst(0.03, 0.05, 1600 + Math.random() * 1600, 4, 'bandpass', 0.12 + Math.random() * 0.4);
        break;
      case 'roll-knock': this.tone('sine', 110, 44, 0.3, 0.32); this.burst(0.1, 0.24, 1100); this.burst(0.35, 0.08, 1900, 1, 'lowpass', 0.05, 300); break;
      case 'roll-crunch': // bones and shields under it
        this.tone('sine', 95 + r * 20, 45, 0.16, 0.2); this.burst(0.09, 0.2, 900 + r * 500);
        for (let i = 0; i < 4; i++) this.burst(0.02 + Math.random() * 0.02, 0.09, 1300 + Math.random() * 2200, 5, 'bandpass', Math.random() * 0.11);
        break;
      case 'roll-break': // it cracks, bursts, and the pieces come down one after another
        this.burst(0.05, 0.5, 5200, 1, 'highpass'); this.burst(0.9, 0.55, 2000, 0.8, 'lowpass', 0.01, 90); this.tone('sine', 74, 26, 1, 0.55); this.tone('triangle', 160, 48, 0.35, 0.22);
        for (let i = 0; i < 9; i++) { const d = 0.18 + Math.random() * 0.9; this.burst(0.06, 0.17 * (1.1 - d), 500 + Math.random() * 1200, 2, 'bandpass', d); }
        break;
      case 'ball-hit': this.clip('ball-hit', 0.42 + 0.16 * rest, 0.9 + r * 0.2); break;
      case 'ball-stop': this.clip('ball-stop', 0.75, 0.94 + r * 0.12); this.tone('sine', 74, 30, 0.5, 0.3); break;
      case 'ball-swing': this.clip('ball-swing', 0.1 + 0.05 * rest, 0.9 + r * 0.16); break;
      case 'plate-snap': // the pawl lets go, the counterweight drops, timber slams against iron, and the chain runs out after it
        this.burst(0.025, 0.2, 3100, 5, 'bandpass'); this.tone('square', 640, 410, 0.03, 0.035);
        this.tone('sine', 118, 34, 0.42, 0.5, 0.03); this.burst(0.13, 0.42, 620, 1.4, 'bandpass', 0.03); this.tone('triangle', 196 + r * 20, 88, 0.12, 0.2, 0.03);
        this.burst(0.5, 0.13, 1700, 0.8, 'lowpass', 0.05, 200);
        for (let i = 0; i < 8; i++) this.burst(0.022, 0.09 - i * 0.008, 2300 + Math.random() * 1500, 6, 'bandpass', 0.09 + i * 0.038 + Math.random() * 0.012);
        break;
      case 'plate-crash': // a body in armour comes down
        this.tone('sine', 104 + r * 26, 42, 0.17, 0.26); this.burst(0.09, 0.2, 820 + r * 300);
        for (let i = 0; i < 3; i++) this.burst(0.03, 0.05, 1700 + Math.random() * 1700, 5, 'bandpass', 0.02 + Math.random() * 0.12);
        break;
      case 'plate-chip': this.burst(0.035, 0.12, 2100 + r * 900, 3, 'bandpass'); this.tone('triangle', 380 + r * 90, 210, 0.05, 0.05); break;
      case 'zap': this.burst(0.12, 0.16, 6000, 4, 'bandpass'); this.tone('sawtooth', 1400 + r * 400, 300, 0.1, 0.03); break;
      case 'crackle': // chain lightning: a fistful of random high clicks + a buzzy zap
        for (let i = 0; i < 6; i++) this.burst(0.02 + Math.random() * 0.03, 0.12 + Math.random() * 0.1, 3000 + Math.random() * 6000, 6, 'bandpass', Math.random() * 0.14);
        this.tone('sawtooth', 2200 + r * 800, 500, 0.12, 0.025);
        this.burst(0.18, 0.1, 9000, 1, 'highpass');
        break;
      case 'boom': this.burst(0.5, 0.35, 1600); this.tone('sine', 90, 30, 0.45, 0.32); break;
      case 'bigboom':
        this.burst(1.2, 0.55, 2400); this.tone('sine', 70, 20, 1.1, 0.5);
        this.tone('sine', 55, 28, 1.4, 0.4); // sub
        this.duck(0.35, 0.4);
        break;
      case 'meteor': // impact: crack, sub boom, rumble tail, debris patter
        this.burst(0.08, 0.5, 6000, 1, 'highpass');
        this.burst(1.6, 0.6, 1800, 0.7, 'lowpass', 0, 80);
        this.tone('sine', 62, 30, 1.6, 0.55);
        this.tone('triangle', 110, 35, 0.6, 0.3);
        this.burst(2.4, 0.25, 260, 0.5, 'lowpass', 0.15, 60);
        for (let i = 0; i < 5; i++) this.burst(0.05, 0.06, 2500 + Math.random() * 2000, 3, 'bandpass', 0.25 + Math.random() * 0.6);
        this.duck(0.5, 0.6);
        break;
      case 'whistle': { // incoming meteor: a falling whistle that grows louder until it strikes, and a roar swelling in under it
        const c = this.ctx, d = Math.max(0.3, delay), g = c.createGain(), o = c.createOscillator(), shake = c.createOscillator(), wide = c.createGain();
        o.frequency.setValueAtTime(2300 + r * 250, now); o.frequency.exponentialRampToValueAtTime(520, now + d); shake.frequency.value = 7; wide.gain.value = 18; shake.connect(wide).connect(o.frequency);
        g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(0.018, now + d * 0.12); g.gain.exponentialRampToValueAtTime(0.06, now + d * 0.93); g.gain.exponentialRampToValueAtTime(0.0001, now + d);
        o.connect(g).connect(this.master); o.start(now); shake.start(now); o.stop(now + d + 0.02); shake.stop(now + d + 0.02);
        this.swell(d, 0.25, 400, 1800, 0.8);
        break;
      }
      case 'shatter': // frost shatter: glassy tinkle of random high partials + crunch
        this.burst(0.2, 0.18, 7000, 2, 'highpass');
        for (let i = 0; i < 5; i++) {
          const f = 2200 + Math.random() * 3800;
          this.tone('sine', f, f * 0.98, 0.25 + Math.random() * 0.35, 0.035, i * 0.025 + Math.random() * 0.03);
        }
        break;
      case 'gold': this.tone('triangle', 1320, 1320, 0.08, 0.05); this.tone('triangle', 1760, 1760, 0.12, 0.04, 0.06); break;
      case 'build': this.burst(0.18, 0.22, 2200); this.tone('square', 220, 180, 0.12, 0.06); this.tone('sine', 140, 60, 0.2, 0.2); break;
      case 'leak': this.tone('sine', 180, 60, 0.7, 0.35); this.burst(0.5, 0.2, 800); this.duck(0.25, 0.3); break;
      case 'levelup': [523, 659, 784, 1046].forEach((f, i) => this.tone('triangle', f, f, 0.18, 0.07, i * 0.07)); break;
      case 'cataclysm': this.tone('sine', 60, 24, 2, 0.6); this.burst(2, 0.45, 3000, 0.7, 'lowpass', 0, 120); this.swell(0.5, 0.2, 300, 3000, 1); this.duck(0.5, 1); break;
      case 'thunder': this.burst(0.06, 0.5, 8000, 1, 'highpass'); this.burst(2.2, 0.5, 900, 0.6, 'lowpass', 0.03, 60); this.tone('sine', 55, 25, 1.5, 0.45); this.duck(0.4, 0.8); break;
      case 'void': // singularity: whoosh sucked inward, then a deep implosion
        this.swell(0.9, 0.35, 5000, 180, 2);
        this.tone('sine', 420, 40, 1.4, 0.2);
        this.tone('sine', 45, 24, 2, 0.5, 0.85);
        this.burst(0.6, 0.2, 400, 1, 'lowpass', 0.85, 60);
        break;
      case 'nova': this.swell(0.18, 0.12, 600, 3000, 1); this.burst(0.4, 0.14, 2500, 0.8, 'lowpass', 0.17); break;
      case 'death': this.burst(0.08, 0.05, 1800, 1, 'bandpass'); break;
      case 'land': this.burst(0.15, 0.15, 500); break;
      case 'clank': this.tone('triangle', 520 + r * 90, 430, 0.05, 0.035); this.burst(0.03, 0.03, 2600); break;
      case 'resist': this.tone('sine', 165 + r * 20, 92, 0.1, 0.07); this.burst(0.06, 0.05, 420); break; // a dead knock: no ring, no top end
    }
  }

  /** reward-screen stingers (src/ui/reward.ts): deal, rarity build-up, a flip per rarity, pick, burn, land */
  uiSting(k: UiSting) {
    if (!this.ctx || !this.master || this.volume <= 0) return;
    const c = this.ctx, t = c.currentTime + 0.01, m = this.master;
    switch (k) {
      case 'deal': this.burst(0.09, 0.05, 5200, 0.9, 'highpass', 0, 2600); break; // card slide
      case 'charge2': this.swell(0.45, 0.06, 900, 4200, 3); break;
      case 'charge3': // rising shimmer and a held low drone under it
        this.swell(0.9, 0.1, 500, 6000, 4); this.tone('sine', 98, 98, 1.1, 0.12);
        for (let i = 0; i < 6; i++) this.tone('sine', 2000 + i * 350, 2000 + i * 350, 0.12, 0.012, 0.15 * i);
        break;
      case 'flip0': this.burst(0.05, 0.08, 2400, 2, 'bandpass'); this.tone('triangle', 660, 640, 0.12, 0.05); break;
      case 'flip1': // two-note chime
        this.burst(0.05, 0.08, 3000, 2, 'bandpass');
        this.tone('triangle', 880, 880, 0.35, 0.06); this.tone('triangle', 1318, 1318, 0.45, 0.05, 0.08);
        break;
      case 'flip2': // three-note arpeggio with a glassy shimmer
        this.burst(0.06, 0.1, 3600, 2, 'bandpass');
        [784, 988, 1319].forEach((f, i) => this.tone('triangle', f, f, 0.5, 0.06, i * 0.06));
        this.burst(0.7, 0.05, 9000, 1, 'highpass', 0.1, 6000);
        break;
      case 'flip3': { // legendary: bell, choir swell, sub hit, sparkle tinkles
        this.bell(t, 74, 1, m); this.bell(t + 0.02, 62, 0.7, m);
        this.sub(t, 1.4, 0.45, m);
        const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05, t + 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
        g.connect(m);
        for (const n of [62, 66, 69, 74, 78]) for (const det of [-7, 7]) {
          const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(n); o.detune.value = det;
          const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
          o.connect(lp).connect(g); o.start(t); o.stop(t + 2.7);
        }
        for (let i = 0; i < 9; i++) { const f = 2600 + Math.random() * 3200; this.tone('sine', f, f, 0.3, 0.02, 0.12 + i * 0.07 + Math.random() * 0.04); }
        this.duck(0.45, 1.2);
        break;
      }
      case 'pick': this.tone('sine', 150, 50, 0.25, 0.22); this.burst(0.12, 0.12, 1400); this.tone('triangle', 1760, 1760, 0.15, 0.05, 0.08); break;
      case 'burn': this.burst(0.5, 0.06, 1800, 0.7, 'lowpass', 0, 300); for (let i = 0; i < 4; i++) this.burst(0.03, 0.04, 2500 + Math.random() * 2500, 4, 'bandpass', Math.random() * 0.4); break;
      case 'land': this.tone('triangle', 1320, 1320, 0.08, 0.05); this.tone('triangle', 1980, 1980, 0.14, 0.04, 0.05); break;
    }
  }

  setVolume(v: number) {
    if (v === this.volume) return;
    this.volume = v; if (this.level && this.ctx) this.level.gain.setTargetAtTime(v / LEVEL, this.ctx.currentTime, 0.05);
  }

  consume(events: FxEvent[], volume: number) {
    if (!this.ctx || !this.master) return;
    this.setVolume(volume);
    for (const e of events) {
      switch (e.t) {
        case 'muzzle': this.play(e.delivery === 'cannon' ? 'siege' : e.delivery === 'harpoon' ? 'harpoon' : e.delivery === 'meteor' ? 'cannon' : e.delivery === 'arc' ? (e.element === 'lightning' ? 'crackle' : 'zap') : e.delivery === 'bolt' ? 'gatling' : e.delivery === 'summon' ? 'kiln' : 'bolt'); break;
        case 'arc': if (e.sky) this.play('thunder'); this.play(e.element === 'lightning' ? 'crackle' : 'zap'); break;
        case 'explode':
          if (e.mine) { this.play('mine'); break; }
          if (e.slam) { this.play(e.slam >= 1 ? 'slam' : 'boom'); break; }
          if (e.siege) { this.play(e.siege >= 0.7 ? 'siegehit' : 'boom'); break; }
          this.play(e.radius >= 5.2 ? 'meteor' : 'boom');
          if (e.radius > 9) this.play('bigboom');
          if (e.element === 'gravity' && e.radius > 4) this.play('void');
          break;
        case 'spring': this.play(e.at === 'snap' ? 'plate-snap' : e.at === 'crash' ? 'plate-crash' : 'plate-chip'); break;
        case 'wrecker': this.play(e.at === 'pass' ? 'ball-swing' : e.force >= 0.55 && e.heavy ? 'ball-stop' : 'ball-hit'); break;
        case 'boulder': this.play(e.at === 'thud' ? 'roll-land' : e.at === 'bump' ? 'roll-knock' : e.at === 'crunch' ? 'roll-crunch' : 'roll-break'); break;
        case 'meteorWarn': this.play('whistle', e.delay); break;
        case 'click': this.play('click'); break;
        case 'nova': this.play('nova'); break;
        case 'cast':
          if (e.slam) break; // the whistle, then the blow
          if (e.spell === 'meteor' || e.spell === 'explosion') this.play('meteor');
          else if (e.spell === 'storm' || e.spell === 'pillar') this.play('thunder');
          else this.play('cataclysm');
          break;
        case 'shatter': this.play('shatter'); break;
        case 'gold': this.play('gold'); break;
        case 'leak': this.play('leak'); break;
        case 'levelup': this.play('levelup'); break;
        case 'overheat': this.play('bigboom'); break;
        case 'death': this.play('death'); break;
        case 'resist': this.play('resist'); break;
        case 'armour': if (!e.through) this.play('clank'); break;
        case 'land': if (e.heavy) this.play('land'); break;
      }
    }
  }
}
