// Sound preview: live buttons for each scene of the soundtrack, plus an offline renderer used by scripts/audio-test.mjs.
import { Sfx } from '../src/audio';
import { CUES, at, part, type PartId, type Scene } from '../src/music/pieces';
import { SLICE } from '../src/music/stream';
import type { FxEvent } from '../src/sim/types';

declare global { interface Window { __ready?: boolean; __render?: typeof render; __gapless?: typeof gapless } }

const breath = (ms: number) => new Promise((f) => setTimeout(f, ms));
/** what a fight sends to the sound in one frame */
function storm(n: number): FxEvent[] {
  const kinds: FxEvent['t'][] = ['muzzle', 'arc', 'explode', 'death', 'shatter', 'gold', 'nova'], evs: FxEvent[] = [];
  for (let i = 0; i < n; i++) {
    const k = kinds[i % kinds.length], base = { x: 0, y: 0, z: 0, element: (['fire', 'frost', 'lightning', 'gravity'] as const)[i % 4] };
    if (k === 'muzzle') evs.push({ t: k, towerId: 1, delivery: (['bolt', 'cannon', 'arc', 'meteor'] as const)[i % 4], ...base });
    else if (k === 'arc') evs.push({ t: k, x0: 0, y0: 0, z0: 0, x1: 1, y1: 1, z1: 1, element: 'lightning' });
    else if (k === 'explode') evs.push({ t: k, radius: [3, 4, 6][i % 3], ...base });
    else if (k === 'death') evs.push({ t: k, type: 0, scale: 1, ...base });
    else if (k === 'shatter') evs.push({ t: k, x: 0, y: 0, z: 0, scale: 1 });
    else if (k === 'gold') evs.push({ t: k, x: 0, y: 0, z: 0, amount: 1 });
    else if (k === 'nova') evs.push({ t: k, radius: 9, ...base });
  }
  return evs;
}
type Step = { at: number; scene?: Scene; quiet?: boolean; veiled?: boolean };
/** `seconds` of the game's sound, offline: the scenes of `plan`, and `shots` events per tick over it (`mute`: without the music) */
async function render(plan: Step[], seconds: number, shots = 0, mute = false) {
  const sr = 44100, ctx = new OfflineAudioContext(2, sr * seconds, sr), sfx = new Sfx(), errors: string[] = [], tick = 0.25;
  sfx.setMusicVolume(mute ? 0 : 0.6); sfx.attach(ctx);
  let scene: Scene = plan[0].scene!, veiled = false, i = 0;
  const step = async (t: number) => {
    try {
      for (; i < plan.length && plan[i].at <= t; i++) { const p = plan[i]; scene = p.scene ?? scene; veiled = p.veiled ?? veiled; if (p.quiet !== undefined) sfx.music.setQuiet(p.quiet); }
      sfx.music.set(scene, null, veiled); sfx.pump(); if (shots) sfx.consume(storm(shots), 0.6);
      await breath(25);
    } catch (e) { errors.push(String((e as Error)?.stack || e)); }
  };
  sfx.music.prepare(scene); await breath(1500); await step(0); await breath(800); await step(0);
  for (let t = tick; t < seconds - 0.1; t += tick) void ctx.suspend(t).then(() => step(t)).then(() => ctx.resume());
  const buf = await ctx.startRendering();
  return { log: sfx.music.log, errors, wav: toWav([buf.getChannelData(0), buf.getChannelData(1)], sr) };
}

/** the stream of eight-second stretches against the same file decoded whole: the loudest difference, 0..1 */
async function gapless(id: PartId, seconds: number) {
  const { Stream, RUNUP } = await import('../src/music/stream'), url = `/assets/music/${part(id).file}.mp3`, sr = 44100, ctx = new OfflineAudioContext(2, sr * seconds, sr);
  const whole = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer()), s = new Stream(url); await s.loaded;
  let worst = 0; const seams: number[] = [];
  for (let k = 0; (k + 1) * SLICE < seconds; k++) {
    const b = (await s.slice(k, ctx))!, from = Math.round((k * SLICE - RUNUP) * sr), x = b.getChannelData(0), y = whole.getChannelData(0); let d = 0;
    for (let n = Math.round((RUNUP + (k ? 0 : 0.055)) * sr); n < Math.round((RUNUP + SLICE + 0.01) * sr); n++) d = Math.max(d, Math.abs(x[n] - y[from + n]));
    seams.push(+d.toFixed(5)); worst = Math.max(worst, d);
  }
  return { worst, seams, length: [whole.duration, s.length] };
}

function toWav(ch: Float32Array[], sr: number) {
  const n = ch[0].length, b = new DataView(new ArrayBuffer(44 + n * 4));
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) b.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); b.setUint32(4, 36 + n * 4, true); w(8, 'WAVE'); w(12, 'fmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true);
  b.setUint16(22, 2, true); b.setUint32(24, sr, true); b.setUint32(28, sr * 4, true); b.setUint16(32, 4, true); b.setUint16(34, 16, true);
  w(36, 'data'); b.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) b.setInt16(44 + (i * 2 + c) * 2, Math.max(-1, Math.min(1, ch[c][i])) * 32767, true);
  const bytes = new Uint8Array(b.buffer);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

window.__render = render; window.__gapless = gapless;

// live controls
const live = new Sfx(), ui = document.getElementById('ui')!, says = document.getElementById('log')!;
let scene: Scene = 'title', veiled = false, quiet = false;
const button = (name: string, f: () => void) => { const b = document.createElement('button'); b.textContent = name; b.onclick = () => { live.unlock(); f(); }; ui.append(b); };
for (const s of Object.keys(CUES) as Scene[]) button(s, () => { scene = s; });
button('cards on the table', () => { veiled = !veiled; }); button('pause', () => { quiet = !quiet; }); button('duck', () => live.duck(0.6, 2));
for (const k of ['meteor', 'void', 'crackle', 'shatter', 'thunder', 'bigboom'] as const) button(k, () => live.play(k));
setInterval(() => {
  live.music.set(scene, null, veiled); live.music.setQuiet(quiet); const n = live.music.now;
  says.textContent = n ? `${n.part} ${n.pos.toFixed(1)} s of ${at(part(n.part).file, part(n.part).end).toFixed(1)}  (${n.scene})` : 'silence';
}, 200);
window.__ready = true;
