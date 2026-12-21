// Procedural sound: every effect is synthesised with WebAudio (no audio files).
// Rate-limited per category so ten thousand goblins don't melt the speakers.
import type { FxEvent } from './sim/types';

type Kind = 'bolt' | 'cannon' | 'zap' | 'boom' | 'bigboom' | 'shatter' | 'gold' | 'horn' | 'build' | 'leak' | 'levelup' | 'cataclysm' | 'void' | 'death' | 'land';

export class Sfx {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  noise: AudioBuffer | null = null;
  last: Partial<Record<Kind, number>> = {};
  volume = 0.6;
  drone: OscillatorNode[] = [];

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume * 0.5;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -18; comp.ratio.value = 6;
      this.master.connect(comp).connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 1.5;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.startDrone();
    } catch { this.ctx = null; }
  }

  private startDrone() {
    const c = this.ctx!, g = c.createGain();
    g.gain.value = 0.035;
    const f = c.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 320;
    for (const [freq, det] of [[55, 0], [82.4, 4], [110, -6]] as const) {
      const o = c.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = freq; o.detune.value = det;
      o.connect(f); o.start();
      this.drone.push(o);
    }
    const lfo = c.createOscillator(), lg = c.createGain();
    lfo.frequency.value = 0.07; lg.gain.value = 160;
    lfo.connect(lg).connect(f.frequency); lfo.start();
    f.connect(g).connect(this.master!);
  }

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

  private burst(dur: number, vol: number, f: number, q = 1, type: BiquadFilterType = 'lowpass', delay = 0) {
    const c = this.ctx!, t = c.currentTime + delay;
    const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; fl.type = type; fl.frequency.setValueAtTime(f, t); fl.frequency.exponentialRampToValueAtTime(Math.max(40, f * 0.15), t + dur); fl.Q.value = q;
    this.env(g, t, 0.004, vol, dur);
    s.connect(fl).connect(g).connect(this.master!);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }

  play(k: Kind) {
    if (!this.ctx || !this.master || this.volume <= 0) return;
    const now = this.ctx.currentTime;
    const gap: Record<Kind, number> = { bolt: 0.045, cannon: 0.09, zap: 0.06, boom: 0.07, bigboom: 0.25, shatter: 0.08, gold: 0.08, horn: 2, build: 0.1, leak: 0.3, levelup: 0.2, cataclysm: 0.5, void: 0.6, death: 0.05, land: 0.1 };
    if (now - (this.last[k] ?? -9) < gap[k]) return;
    this.last[k] = now;
    switch (k) {
      case 'bolt': this.tone('square', 900 + Math.random() * 300, 240, 0.06, 0.05); break;
      case 'cannon': this.burst(0.35, 0.35, 900); this.tone('sine', 120, 40, 0.3, 0.3); break;
      case 'zap': this.burst(0.12, 0.18, 6000, 4, 'bandpass'); this.tone('sawtooth', 1400, 300, 0.1, 0.04); break;
      case 'boom': this.burst(0.5, 0.4, 1600); this.tone('sine', 90, 30, 0.45, 0.35); break;
      case 'bigboom': this.burst(1.2, 0.7, 2400); this.tone('sine', 70, 20, 1.1, 0.6); break;
      case 'shatter': this.burst(0.25, 0.2, 7000, 2, 'highpass'); this.tone('triangle', 2400, 1800, 0.15, 0.05); break;
      case 'gold': this.tone('triangle', 1320, 1320, 0.08, 0.06); this.tone('triangle', 1760, 1760, 0.12, 0.05, 0.06); break;
      case 'horn': this.tone('sawtooth', 98, 92, 1.6, 0.18); this.tone('sawtooth', 147, 140, 1.6, 0.1, 0.05); this.burst(1.5, 0.08, 500); break;
      case 'build': this.burst(0.18, 0.25, 2200); this.tone('square', 220, 180, 0.12, 0.08); break;
      case 'leak': this.tone('sine', 180, 60, 0.7, 0.35); this.burst(0.5, 0.2, 800); break;
      case 'levelup': [523, 659, 784, 1046].forEach((f, i) => this.tone('triangle', f, f, 0.18, 0.08, i * 0.07)); break;
      case 'cataclysm': this.tone('sawtooth', 60, 30, 2, 0.4); this.burst(2, 0.5, 3000); break;
      case 'void': this.tone('sine', 300, 30, 1.6, 0.3); this.tone('sine', 40, 25, 2, 0.4); break;
      case 'death': this.burst(0.08, 0.06, 1800, 1, 'bandpass'); break;
      case 'land': this.burst(0.15, 0.15, 500); break;
    }
  }

  consume(events: FxEvent[], volume: number) {
    if (!this.ctx || !this.master) return;
    if (volume !== this.volume) { this.volume = volume; this.master.gain.value = volume * 0.5; }
    for (const e of events) {
      switch (e.t) {
        case 'muzzle': this.play(e.delivery === 'cannon' || e.delivery === 'meteor' ? 'cannon' : e.delivery === 'arc' ? 'zap' : 'bolt'); break;
        case 'arc': this.play('zap'); break;
        case 'explode': this.play(e.radius > 7 ? 'bigboom' : 'boom'); if (e.element === 'gravity' && e.radius > 4) this.play('void'); break;
        case 'shatter': this.play('shatter'); break;
        case 'gold': this.play('gold'); break;
        case 'leak': this.play('leak'); break;
        case 'levelup': this.play('levelup'); break;
        case 'overheat': this.play('bigboom'); break;
        case 'death': this.play('death'); break;
        case 'land': if (e.heavy) this.play('land'); break;
      }
    }
  }
}
