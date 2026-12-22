// Procedural sound: every effect and every note of music is synthesised with WebAudio (no audio files).
//
//  SFX   — rate-limited per category plus a global voice budget so ten-thousand-goblin waves don't clip.
//  Music — an adaptive dark-fantasy score: detuned-saw string pads through a breathing lowpass, a formant
//          "choir", taiko war drums, tolling bells, a D Phrygian / harmonic-minor motif and sparse plucked
//          arpeggios, all sent through a procedurally generated convolution hall.
//          States: menu / build / wave / boss / victory / defeat. Changes land on bar boundaries and the
//          layers crossfade; boss arrival, victory and defeat fire immediate stingers. A heartbeat layer
//          creeps in when the Foundry Heart is below 25 %.
//  Master — glue compressor → volume → brick-wall limiter → soft clipper (peak can never exceed ~0.88).
import type { FxEvent } from './sim/types';

type Kind =
  | 'bolt' | 'cannon' | 'zap' | 'boom' | 'bigboom' | 'shatter' | 'gold' | 'horn' | 'build' | 'leak' | 'levelup'
  | 'cataclysm' | 'void' | 'death' | 'land' | 'meteor' | 'whistle' | 'crackle' | 'nova' | 'thunder' | 'resist' | 'clank' | 'harpoon'
  | 'roll-land' | 'roll-knock' | 'roll-crunch' | 'roll-break'
  | 'plate-snap' | 'plate-crash' | 'plate-chip';

export type UiSting = 'deal' | 'charge2' | 'charge3' | 'flip0' | 'flip1' | 'flip2' | 'flip3' | 'pick' | 'burn' | 'land';

export type MusicState = 'menu' | 'build' | 'wave' | 'boss' | 'victory' | 'defeat';

const GAP: Record<Kind, number> = {
  bolt: 0.045, cannon: 0.09, zap: 0.06, boom: 0.07, bigboom: 0.22, shatter: 0.07, gold: 0.08, horn: 2, build: 0.1,
  leak: 0.3, levelup: 0.2, cataclysm: 0.5, void: 0.6, death: 0.05, land: 0.1, meteor: 0.35, whistle: 0.4,
  crackle: 0.07, nova: 0.15, thunder: 0.8, resist: 0.6, clank: 0.2, harpoon: 0.12, 'roll-land': 0.15, 'roll-knock': 0.2, 'roll-crunch': 0.14, 'roll-break': 0.25, 'plate-snap': 0.12, 'plate-crash': 0.07, 'plate-chip': 0.06,
};
/** sounds that bypass the global voice budget (rare, important) */
const PRIORITY: Partial<Record<Kind, true>> = { 'roll-break': true, horn: true, leak: true, levelup: true, cataclysm: true, meteor: true, void: true, thunder: true, build: true };

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

// ------------------------------------------------------------------ score data
type Chord = readonly number[]; // midi: [bass, n1, n2, n3]
const Dm: Chord = [38, 50, 53, 57], Eb: Chord = [39, 51, 55, 58], C: Chord = [36, 48, 52, 55], Bb: Chord = [34, 50, 53, 58];
const Gm: Chord = [43, 50, 55, 58], A: Chord = [33, 49, 52, 57], D: Chord = [38, 50, 54, 57], G: Chord = [43, 50, 55, 59];
const Dlow: Chord = [26, 38, 45, 50];

/** [step (16ths), midi, duration in steps] over a two-bar phrase */
type Motif = readonly (readonly [number, number, number])[];
const LAMENT: Motif = [[0, 62, 6], [6, 63, 2], [8, 62, 4], [12, 60, 4], [16, 58, 6], [22, 57, 2], [24, 57, 8]];
const RISE: Motif = [[0, 57, 4], [4, 58, 4], [8, 61, 4], [12, 62, 8], [20, 65, 4], [24, 63, 4], [28, 62, 4]];
const WAR: Motif = [[0, 50, 3], [3, 51, 3], [6, 50, 2], [8, 45, 6], [14, 49, 2], [16, 50, 8], [24, 53, 4], [28, 51, 4]];
const WAR2: Motif = [[0, 57, 2], [2, 58, 2], [4, 57, 4], [8, 53, 4], [12, 51, 4], [16, 50, 12]];
const TRIUMPH: Motif = [[0, 62, 4], [4, 66, 4], [8, 69, 8], [16, 74, 16]];

/** drum hit: [step, kind, min intensity] — 'X' heavy taiko, 'x' taiko, 't' tom, 'r' rim */
type Hit = readonly [number, 'X' | 'x' | 't' | 'r', number];
const WAVE_KIT: Hit[] = [
  [0, 'X', 0], [8, 'x', 0], [6, 'x', 0.3], [11, 'x', 0.55], [14, 't', 0.3], [15, 't', 0.45], [12, 't', 0.7], [3, 'x', 0.8],
  ...[2, 6, 10, 14].map((s) => [s, 'r', 0.5] as Hit), ...[1, 5, 9, 13].map((s) => [s, 'r', 0.85] as Hit),
];
const BOSS_KIT: Hit[] = [
  [0, 'X', 0], [2, 'x', 0], [3, 'X', 0], [6, 'x', 0], [8, 'X', 0], [10, 'x', 0], [11, 'X', 0], [13, 't', 0], [14, 't', 0], [15, 't', 0],
  ...[1, 4, 5, 7, 9, 12].map((s) => [s, 'r', 0] as Hit),
];
const MENU_KIT: Hit[] = [[0, 'x', 0]];

interface Style {
  tempo: readonly [number, number];   // bpm at intensity 0 / 1
  prog: readonly Chord[];
  chordBars: number;
  pad: number; choir: number; drums: number; bells: number; lead: number; arp: number;
  cutoff: readonly [number, number];  // pad lowpass at intensity 0 / 1
  bellEvery: number; bellNote: number;
  leadEvery: number; motifs: readonly Motif[]; horn: boolean;
  kit: readonly Hit[] | null; drumEvery: number;
  arpDensity: readonly [number, number];
}

const STYLES: Record<MusicState, Style> = {
  menu: {
    tempo: [56, 56], prog: [Dm, Bb, Gm, A], chordBars: 2, pad: 0.9, choir: 0.55, drums: 0.5, bells: 0.8, lead: 0.7, arp: 0.5,
    cutoff: [850, 850], bellEvery: 4, bellNote: 50, leadEvery: 4, motifs: [LAMENT, RISE], horn: false, kit: MENU_KIT, drumEvery: 2, arpDensity: [0.12, 0.12],
  },
  build: {
    tempo: [62, 62], prog: [Dm, Eb, Dm, C], chordBars: 2, pad: 0.7, choir: 0.2, drums: 0, bells: 0.65, lead: 0.6, arp: 0.6,
    cutoff: [950, 950], bellEvery: 4, bellNote: 57, leadEvery: 4, motifs: [LAMENT, RISE], horn: false, kit: null, drumEvery: 1, arpDensity: [0.18, 0.18],
  },
  wave: {
    tempo: [80, 98], prog: [Dm, Bb, C, A, Dm, Eb, Dm, A], chordBars: 1, pad: 0.75, choir: 0.3, drums: 1, bells: 0.5, lead: 0.7, arp: 0.7,
    cutoff: [800, 2000], bellEvery: 8, bellNote: 50, leadEvery: 2, motifs: [WAR, RISE, WAR2, LAMENT], horn: true, kit: WAVE_KIT, drumEvery: 1, arpDensity: [0.15, 0.55],
  },
  boss: {
    tempo: [108, 116], prog: [Dm, Eb, Dm, A, Bb, Eb, Gm, A], chordBars: 1, pad: 0.85, choir: 1, drums: 1.15, bells: 0.8, lead: 0.9, arp: 0.6,
    cutoff: [1500, 2600], bellEvery: 2, bellNote: 45, leadEvery: 2, motifs: [WAR, WAR2], horn: true, kit: BOSS_KIT, drumEvery: 1, arpDensity: [0.5, 0.7],
  },
  victory: {
    tempo: [64, 64], prog: [D, G, D, A], chordBars: 2, pad: 0.8, choir: 0.6, drums: 0, bells: 0.7, lead: 0.6, arp: 0.5,
    cutoff: [1100, 1100], bellEvery: 4, bellNote: 62, leadEvery: 8, motifs: [TRIUMPH], horn: false, kit: null, drumEvery: 1, arpDensity: [0.2, 0.2],
  },
  defeat: {
    tempo: [48, 48], prog: [Dlow, Eb, Dlow, Bb], chordBars: 2, pad: 0.7, choir: 0.45, drums: 0, bells: 0.6, lead: 0, arp: 0,
    cutoff: [420, 420], bellEvery: 4, bellNote: 38, leadEvery: 8, motifs: [LAMENT], horn: false, kit: null, drumEvery: 1, arpDensity: [0, 0],
  },
};

type Layer = 'pad' | 'choir' | 'drums' | 'bells' | 'lead' | 'arp';
const LAYERS: readonly Layer[] = ['pad', 'choir', 'drums', 'bells', 'lead', 'arp'];
/** the loudest call comes out a little under the sting of an arriving boss (measured: tools/warcalls/ingame.mjs) */
const WAR_LEVEL = 0.66;
const LAYER_TRIM: Record<Layer, number> = { pad: 0.14, choir: 0.15, drums: 0.55, bells: 0.15, lead: 0.17, arp: 0.1 };

export class Sfx {
  ctx: BaseAudioContext | null = null;
  /** SFX bus (pre master) */
  master: GainNode | null = null;
  noise: AudioBuffer | null = null;
  last: Partial<Record<Kind, number>> = {};
  volume = 0.6;
  musicVolume = 0.6;

  private out: GainNode | null = null;       // master volume
  private mix: GainNode | null = null;
  private reverbIn: GainNode | null = null;
  private musicIn: GainNode | null = null;   // music volume
  private duckGain: GainNode | null = null;
  private layer = {} as Record<Layer, GainNode>;
  private heart: GainNode | null = null;
  private sting: GainNode | null = null;
  /** the war calls at the start of a wave (src/warcall): under the effects volume, beside the music */
  warBus: GainNode | null = null;
  private hushed = 0;
  private padFilter: BiquadFilterNode | null = null;
  private choirIn: GainNode | null = null;
  private vibrato: GainNode | null = null;
  private voiceEnd = new Float64Array(56);
  private timer = 0;

  // music sequencer state
  private state: MusicState | null = null;
  private want: MusicState = 'menu';
  private intensity = 0;
  private wantIntensity = 0;
  private lives = 1;
  private nextT = 0;
  private stepDur = 0.25;
  private step = 0;
  private bar = 0;
  private chord = 0;
  private motif = 0;
  private seed = 12345;

  // ------------------------------------------------------------------ setup
  unlock() {
    if (this.ctx) { if (this.ctx instanceof AudioContext && this.ctx.state === 'suspended') this.ctx.resume(); return; }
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

    // master chain: mix → glue comp → volume → limiter → soft clip → out
    this.mix = c.createGain();
    const glue = c.createDynamicsCompressor();
    glue.threshold.value = -20; glue.knee.value = 12; glue.ratio.value = 3; glue.attack.value = 0.01; glue.release.value = 0.25;
    this.out = c.createGain(); this.out.gain.value = this.volume;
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
    this.mix.connect(hp).connect(glue).connect(this.out).connect(lim).connect(clip).connect(c.destination);

    // hall reverb (procedural impulse response)
    const verb = c.createConvolver();
    verb.buffer = this.impulse(3.6);
    this.reverbIn = c.createGain(); this.reverbIn.gain.value = 1;
    const verbOut = c.createGain(); verbOut.gain.value = 0.55;
    this.reverbIn.connect(verb).connect(verbOut).connect(this.mix);

    // SFX bus
    this.master = c.createGain(); this.master.gain.value = 0.55;
    this.master.connect(this.mix);
    const sfxSend = c.createGain(); sfxSend.gain.value = 0.12;
    this.master.connect(sfxSend).connect(this.reverbIn);

    this.warBus = c.createGain(); this.warBus.gain.value = WAR_LEVEL; this.warBus.connect(this.mix);

    // music bus
    this.musicIn = c.createGain(); this.musicIn.gain.value = this.musicVolume;
    this.duckGain = c.createGain();
    this.musicIn.connect(this.duckGain).connect(this.mix);
    const mSend = c.createGain(); mSend.gain.value = 0.5;
    this.duckGain.connect(mSend).connect(this.reverbIn);
    for (const l of LAYERS) { const g = c.createGain(); g.gain.value = 0; g.connect(this.musicIn); this.layer[l] = g; }
    this.heart = c.createGain(); this.heart.gain.value = 0; this.heart.connect(this.musicIn);
    this.sting = c.createGain(); this.sting.gain.value = 0.5; this.sting.connect(this.musicIn);

    // pads: shared breathing lowpass
    this.padFilter = c.createBiquadFilter();
    this.padFilter.type = 'lowpass'; this.padFilter.frequency.value = 700; this.padFilter.Q.value = 0.8;
    const lfo = c.createOscillator(), lg = c.createGain();
    lfo.frequency.value = 0.07; lg.gain.value = 260;
    lfo.connect(lg).connect(this.padFilter.frequency); lfo.start();
    this.padFilter.connect(this.layer.pad);

    // choir: saw voices through a dark "oh/ah" formant bank, slowly morphing
    this.choirIn = c.createGain();
    const fm = c.createOscillator(), fmg = c.createGain();
    fm.frequency.value = 0.05; fmg.gain.value = 140; fm.connect(fmg); fm.start();
    for (const [f, q, g] of [[480, 5, 1.6], [880, 7, 0.9], [2500, 9, 0.35]] as const) {
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      if (f < 1000) fmg.connect(bp.frequency);
      const gg = c.createGain(); gg.gain.value = g;
      this.choirIn.connect(bp).connect(gg).connect(this.layer.choir);
    }
    const body = c.createBiquadFilter(); body.type = 'lowpass'; body.frequency.value = 300;
    const bodyG = c.createGain(); bodyG.gain.value = 0.25;
    this.choirIn.connect(body).connect(bodyG).connect(this.layer.choir);
    // shared vibrato (cents) for choir & lead
    const vib = c.createOscillator(); vib.frequency.value = 5.1;
    this.vibrato = c.createGain(); this.vibrato.gain.value = 9;
    vib.connect(this.vibrato); vib.start();

    this.nextT = c.currentTime + 0.1;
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

  // ------------------------------------------------------------------ public music API
  /** Call every frame; cheap when nothing changed. intensity 0..1, lives = fraction of max lives. */
  setMusic(state: MusicState, intensity = 0, lives = 1) {
    if (!this.ctx) return;
    this.wantIntensity = intensity < 0 ? 0 : intensity > 1 ? 1 : intensity;
    this.lives = lives;
    if (state !== this.want) {
      const prev = this.want;
      this.want = state;
      const t = this.ctx.currentTime + 0.03;
      if (state === 'boss' && prev !== 'boss' && t > this.hushed) this.bossSting(t); // his own horn has just announced him
      if (state === 'victory' || state === 'defeat') {
        // stingers don't wait for the bar line: kill the band, play the sting, restart the clock
        for (const l of LAYERS) this.fade(this.layer[l], 0, t, 0.15);
        if (state === 'victory') this.victorySting(t); else this.defeatSting(t);
        this.nextT = t + 2.6; this.step = 0;
      }
    }
    this.pump();
  }

  /** the band falls silent and comes back in on a new bar at `until` (audio clock): a war call has the field */
  hush(until: number) {
    if (!this.ctx) return;
    for (const l of LAYERS) this.fade(this.layer[l], 0, this.ctx.currentTime, 0.35);
    this.hushed = until; this.nextT = until; this.step = 0; this.state = null;
  }

  setMusicVolume(v: number) {
    if (v === this.musicVolume) return;
    this.musicVolume = v;
    if (this.musicIn && this.ctx) this.musicIn.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1);
  }

  /** schedule notes up to a short horizon ahead of the audio clock */
  pump() {
    const c = this.ctx;
    if (!c || this.musicVolume <= 0 && this.state !== null) return;
    const now = c.currentTime;
    if (this.nextT < now) { this.nextT = now + 0.05; this.step = 0; } // stalled (tab hidden): resync on a fresh bar
    // ease intensity toward target so drums build up rather than jump
    this.intensity += (this.wantIntensity - this.intensity) * 0.02;
    const horizon = now + 0.3;
    while (this.nextT < horizon) {
      this.tick(this.nextT);
      this.nextT += this.stepDur;
      this.step = (this.step + 1) & 15;
    }
  }

  private rnd() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }

  private fade(g: GainNode, v: number, t: number, tc: number) {
    g.gain.cancelScheduledValues(t);
    g.gain.setTargetAtTime(v, t, tc);
  }

  private tick(t: number) {
    const s = this.step;
    if (s === 0) this.barStart(t);
    const st = STYLES[this.state!];
    const I = this.intensity;
    // drums
    if (st.kit && st.drums > 0 && this.bar % st.drumEvery === 0) {
      const di = this.state === 'boss' ? 1 : I;
      for (const [hs, k, min] of st.kit) if (hs === s && di >= min) this.drum(k, t, this.state === 'boss');
    }
    // arpeggio
    if (st.arp > 0 && (s & 1) === 0) {
      const dens = st.arpDensity[0] + (st.arpDensity[1] - st.arpDensity[0]) * I;
      if (this.rnd() < dens) {
        const ch = st.prog[this.chord % st.prog.length];
        const n = ch[1 + Math.floor(this.rnd() * 3)] + 12 + (this.rnd() < 0.25 ? 12 : 0);
        this.pluck(t, n, 0.5 + this.rnd() * 0.5);
      }
    }
    // heartbeat when the Heart is failing
    if ((s & 3) === 0 && this.lives < 0.25 && this.lives > 0 && this.state !== 'menu' && this.state !== 'victory' && this.state !== 'defeat') {
      const v = 0.5 + (0.25 - this.lives) * 2;
      this.heartbeat(t, Math.min(1, v));
    }
  }

  private barStart(t: number) {
    this.bar++;
    // state change only on the bar line → crossfade
    if (this.state !== this.want) {
      const first = this.state === null;
      this.state = this.want;
      this.bar = 0; this.chord = -1;
      const st = STYLES[this.state];
      for (const l of LAYERS) this.fade(this.layer[l], st[l] * LAYER_TRIM[l], t, first ? 0.4 : 0.9);
    }
    const st = STYLES[this.state!];
    const I = this.intensity;
    // tempo follows intensity, only at bar lines
    const bpm = st.tempo[0] + (st.tempo[1] - st.tempo[0]) * I;
    this.stepDur = 60 / bpm / 4;
    const barLen = this.stepDur * 16;
    // layer levels breathe with intensity in battle
    if (this.state === 'wave') {
      this.layer.drums.gain.setTargetAtTime(st.drums * LAYER_TRIM.drums * (0.55 + 0.45 * I), t, 0.8);
      this.layer.choir.gain.setTargetAtTime(st.choir * LAYER_TRIM.choir * (0.4 + 1.2 * I), t, 1.2);
    }
    this.padFilter!.frequency.setTargetAtTime(st.cutoff[0] + (st.cutoff[1] - st.cutoff[0]) * I, t, 1.5);
    this.heart!.gain.setTargetAtTime(this.lives < 0.25 && this.lives > 0 ? 0.6 : 0, t, 0.5);

    // harmony
    if (this.bar % st.chordBars === 0) {
      this.chord++;
      const ch = st.prog[this.chord % st.prog.length];
      const dur = barLen * st.chordBars;
      if (st.pad > 0) this.pad(t, ch, dur);
      if (st.choir > 0) this.choir(t, ch, dur);
    }
    if (st.bells > 0 && this.bar % st.bellEvery === 0) this.bell(t, st.bellNote, 1);
    if (this.state === 'boss' && this.bar % 2 === 1) this.bell(t + barLen * 0.5, st.bellNote + 7, 0.5);
    // melody — sparse in calm, every phrase in battle; skip some phrases so it never nags
    if (st.lead > 0 && this.bar % st.leadEvery === 0 && (this.state === 'boss' || this.rnd() < 0.75)) {
      const m = st.motifs[this.motif++ % st.motifs.length];
      for (const [ms, note, md] of m) {
        const nt = t + ms * this.stepDur;
        if (st.horn) this.hornNote(nt, note, md * this.stepDur, this.state === 'boss' ? 1 : 0.7 + 0.3 * I);
        else this.flute(nt, note, md * this.stepDur);
      }
    }
  }

  // ------------------------------------------------------------------ instruments
  private pad(t: number, ch: Chord, dur: number) {
    const c = this.ctx!, end = t + dur;
    for (let i = 0; i < ch.length; i++) {
      const f = mtof(ch[i]);
      const g = c.createGain();
      const lvl = i === 0 ? 0.4 : 0.34;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(lvl, t + Math.min(1.6, dur * 0.4));
      g.gain.setValueAtTime(lvl, end);
      g.gain.exponentialRampToValueAtTime(0.0001, end + 2.2);
      g.connect(this.padFilter!);
      for (const det of [-8, 7]) {
        const o = c.createOscillator();
        o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det + (this.rnd() - 0.5) * 4;
        o.connect(g); o.start(t); o.stop(end + 2.3);
      }
    }
  }

  private choir(t: number, ch: Chord, dur: number) {
    const c = this.ctx!, end = t + dur;
    for (let i = 1; i < ch.length; i++) {
      const f = mtof(ch[i] + (this.state === 'boss' || this.state === 'defeat' ? 0 : 12));
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.3, t + Math.min(1.8, dur * 0.5));
      g.gain.setValueAtTime(0.3, end);
      g.gain.exponentialRampToValueAtTime(0.0001, end + 2.5);
      g.connect(this.choirIn!);
      for (const det of [-13, 0, 12]) {
        const o = c.createOscillator();
        o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
        this.vibrato!.connect(o.detune);
        o.connect(g); o.start(t); o.stop(end + 2.6);
      }
    }
  }

  /** tolling bell: inharmonic additive partials with long decays */
  private bell(t: number, midi: number, vel: number, dest: AudioNode = this.layer.bells) {
    const c = this.ctx!, f = mtof(midi);
    const parts = [[0.5, 0.7, 7], [1, 1, 5], [1.19, 0.45, 3.5], [1.5, 0.35, 3], [2, 0.3, 2.4], [2.52, 0.18, 1.8], [2.67, 0.16, 1.5], [3.01, 0.1, 1.1], [4.07, 0.06, 0.7]] as const;
    for (const [r, a, d] of parts) {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.value = f * r * (1 + (this.rnd() - 0.5) * 0.002);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(a * vel * 0.35, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(dest); o.start(t); o.stop(t + d + 0.05);
    }
    // strike transient
    this.noiseHit(t, 0.05, 0.12 * vel, 3000, 'bandpass', 2, dest);
  }

  private flute(t: number, midi: number, dur: number) {
    const c = this.ctx!, f = mtof(midi), end = t + Math.max(0.2, dur);
    const g = c.createGain(), lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 1800;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.35, t + 0.09);
    g.gain.setValueAtTime(0.3, end - 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, end + 0.6);
    for (const [type, mul, amp] of [['triangle', 1, 1], ['sine', 2, 0.18]] as const) {
      const o = c.createOscillator(), og = c.createGain();
      o.type = type; o.frequency.value = f * mul; og.gain.value = amp;
      this.vibrato!.connect(o.detune);
      o.connect(og).connect(lp); o.start(t); o.stop(end + 0.7);
    }
    this.noiseHit(t, 0.12, 0.05, 2200, 'bandpass', 1.2, lp); // breath
    lp.connect(g).connect(this.layer.lead);
  }

  /** low brass / cello section: filtered detuned saws with a swelling filter envelope */
  private hornNote(t: number, midi: number, dur: number, vel: number) {
    const c = this.ctx!, end = t + Math.max(0.15, dur);
    const g = c.createGain(), lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = 1.5;
    lp.frequency.setValueAtTime(250, t);
    lp.frequency.linearRampToValueAtTime(700 + 900 * vel, t + 0.12);
    lp.frequency.setTargetAtTime(500 + 400 * vel, t + 0.15, 0.3);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.32 * vel, t + 0.06);
    g.gain.setValueAtTime(0.28 * vel, end);
    g.gain.exponentialRampToValueAtTime(0.0001, end + 0.5);
    for (const [m, det] of [[midi, -6], [midi, 6], [midi + 12, 0]] as const) {
      const o = c.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det;
      o.connect(lp); o.start(t); o.stop(end + 0.6);
    }
    lp.connect(g).connect(this.layer.lead);
  }

  private pluck(t: number, midi: number, vel: number) {
    const c = this.ctx!, f = mtof(midi);
    const g = c.createGain(), lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(3200, t); lp.frequency.exponentialRampToValueAtTime(500, t + 0.4);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.4 * vel, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    for (const [type, mul, det] of [['triangle', 1, 0], ['sawtooth', 1, 5], ['sine', 2, 0]] as const) {
      const o = c.createOscillator();
      o.type = type; o.frequency.value = f * mul; o.detune.value = det;
      o.connect(lp); o.start(t); o.stop(t + 1);
    }
    lp.connect(g).connect(this.layer.arp);
  }

  /** taiko: pitched sine body + skin noise; heavy hits add a sub tail */
  private drum(k: 'X' | 'x' | 't' | 'r', t: number, boss: boolean, dest: AudioNode = this.layer.drums, vel = 1) {
    const c = this.ctx!;
    if (k === 'r') { this.noiseHit(t, 0.05, 0.14 * vel, 2400, 'bandpass', 3, dest); return; }
    const [f0, f1, dec, amp] = k === 'X' ? [120, 46, boss ? 0.9 : 0.75, 1] : k === 'x' ? [140, 62, 0.45, 0.6] : [230, 150, 0.3, 0.45];
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(f0 * (1 + (this.rnd() - 0.5) * 0.04), t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dec * 0.5);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(amp * vel, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
    o.connect(g).connect(dest); o.start(t); o.stop(t + dec + 0.05);
    this.noiseHit(t, k === 'X' ? 0.12 : 0.07, (k === 'X' ? 0.5 : 0.3) * amp * vel, k === 't' ? 1400 : 700, 'lowpass', 1, dest);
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

  // ------------------------------------------------------------------ stingers
  bossSting(t = this.ctx ? this.ctx.currentTime + 0.03 : 0) {
    if (!this.ctx) return;
    const d = this.sting!;
    this.drum('X', t, true, d, 1.2);
    this.sub(t, 1.8, 0.9, d);
    this.bell(t, 38, 1.3, d);
    this.bell(t + 0.02, 51, 0.6, d);
    // dissonant brass stab D + Eb, then a choir cluster swell
    for (const m of [38, 50, 51]) this.hornNoteTo(t, m, 1.3, 1, d);
    const c = this.ctx, g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.5, t + 1.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 4);
    g.connect(this.choirIn!);
    for (const m of [62, 63, 69]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m);
      this.vibrato!.connect(o.detune); o.connect(g); o.start(t); o.stop(t + 4.1);
    }
    this.layer.choir.gain.setTargetAtTime(LAYER_TRIM.choir, t, 0.2);
    for (let i = 0; i < 6; i++) this.drum('x', t + 1.4 + i * 0.11, true, d, 0.4 + i * 0.12);
  }

  private victorySting(t: number) {
    const d = this.sting!;
    this.sub(t, 1.2, 0.5, d);
    for (let i = 0; i < 10; i++) this.drum('x', t + i * 0.07, false, d, 0.25 + i * 0.07);
    this.drum('X', t + 0.75, false, d, 1);
    [62, 66, 69, 74].forEach((m, i) => this.hornNoteTo(t + 0.75 + i * 0.28, m - 12, 1.6 - i * 0.2, 0.9, d));
    this.bell(t + 0.75, 62, 1, d); this.bell(t + 1.6, 69, 0.8, d);
    for (const m of [50, 54, 57]) this.hornNoteTo(t + 1.6, m, 2.6, 0.45, d);
  }

  private defeatSting(t: number) {
    const d = this.sting!;
    this.drum('X', t, true, d, 1.2);
    this.sub(t, 2.5, 1, d);
    this.bell(t, 33, 1.4, d);
    this.bell(t + 1.4, 32, 1, d);
    [57, 53, 51, 50].forEach((m, i) => this.hornNoteTo(t + 0.3 + i * 0.5, m - 12, 0.6, 0.7 - i * 0.08, d));
  }

  private hornNoteTo(t: number, midi: number, dur: number, vel: number, dest: AudioNode) {
    const c = this.ctx!, end = t + dur;
    const g = c.createGain(), lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = 2;
    lp.frequency.setValueAtTime(300, t); lp.frequency.linearRampToValueAtTime(1600 * vel, t + 0.08); lp.frequency.setTargetAtTime(600, t + 0.1, 0.4);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.22 * vel, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, end + 0.6);
    for (const det of [-9, 0, 9]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(midi); o.detune.value = det;
      o.connect(lp); o.start(t); o.stop(end + 0.7);
    }
    lp.connect(g).connect(dest);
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
    this.last[k] = now;
    const r = Math.random();
    switch (k) {
      case 'bolt': this.tone('square', 900 + r * 300, 240, 0.06, 0.04); break;
      case 'cannon': this.burst(0.35, 0.3, 900); this.tone('sine', 120, 40, 0.3, 0.3); break;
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
      case 'whistle': // incoming meteor: falling doppler whistle + roar swelling in
        this.tone('sine', 2400, 500, Math.max(0.3, delay), 0.05);
        this.swell(Math.max(0.3, delay), 0.25, 400, 1800, 0.8);
        break;
      case 'shatter': // frost shatter: glassy tinkle of random high partials + crunch
        this.burst(0.2, 0.18, 7000, 2, 'highpass');
        for (let i = 0; i < 5; i++) {
          const f = 2200 + Math.random() * 3800;
          this.tone('sine', f, f * 0.98, 0.25 + Math.random() * 0.35, 0.035, i * 0.025 + Math.random() * 0.03);
        }
        break;
      case 'gold': this.tone('triangle', 1320, 1320, 0.08, 0.05); this.tone('triangle', 1760, 1760, 0.12, 0.04, 0.06); break;
      case 'horn': // war horn: filtered so it doesn't rasp
        this.hornNoteTo(now, 43, 1.5, 1, this.master); this.hornNoteTo(now + 0.05, 50, 1.4, 0.6, this.master); this.burst(1.5, 0.06, 500); break;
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

  consume(events: FxEvent[], volume: number) {
    if (!this.ctx || !this.master) return;
    if (volume !== this.volume) { this.volume = volume; this.out!.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.05); }
    for (const e of events) {
      switch (e.t) {
        case 'muzzle': this.play(e.delivery === 'cannon' ? 'cannon' : e.delivery === 'harpoon' ? 'harpoon' : e.delivery === 'meteor' ? 'cannon' : e.delivery === 'arc' ? (e.element === 'lightning' ? 'crackle' : 'zap') : 'bolt'); break;
        case 'arc': this.play(e.element === 'lightning' ? 'crackle' : 'zap'); break;
        case 'explode':
          this.play(e.radius >= 5.2 ? 'meteor' : 'boom');
          if (e.radius > 9) this.play('bigboom');
          if (e.element === 'gravity' && e.radius > 4) this.play('void');
          break;
        case 'spring': this.play(e.at === 'snap' ? 'plate-snap' : e.at === 'crash' ? 'plate-crash' : 'plate-chip'); break;
        case 'boulder': this.play(e.at === 'thud' ? 'roll-land' : e.at === 'bump' ? 'roll-knock' : e.at === 'crunch' ? 'roll-crunch' : 'roll-break'); break;
        case 'meteorWarn': this.play('whistle', e.delay); break;
        case 'nova': this.play('nova'); break;
        case 'cast':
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
