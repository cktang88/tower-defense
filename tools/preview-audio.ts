// Audio preview: live buttons for each music state, plus an offline renderer used by scripts/audio-test.mjs.
import { Sfx, type MusicState } from '../src/audio';
import type { FxEvent } from '../src/sim/types';

declare global { interface Window { __ready?: boolean; __render?: typeof render; __wav?: (s: Float32Array[], sr: number) => string } }

type Plan = { state: MusicState; intensity?: number; lives?: number; at: number }[];

/** Render `seconds` of the music + optional SFX storm offline, advancing in 1/30 s "frames" like the game loop. */
async function render(plan: Plan, seconds: number, storm = 0, wav = false) {
  const sr = 44100, ctx = new OfflineAudioContext(2, Math.floor(sr * seconds), sr);
  const sfx = new Sfx();
  sfx.attach(ctx);
  sfx.setMusicVolume(0.6);
  const errors: string[] = [];
  const frame = 1 / 30;
  const evs: FxEvent[] = [];
  const kinds: FxEvent['t'][] = ['muzzle', 'arc', 'explode', 'death', 'shatter', 'gold', 'meteorWarn', 'cast', 'nova'];
  for (let f = 1; f * frame < seconds - 0.1; f++) {
    const t = f * frame;
    ctx.suspend(t).then(() => {
      try {
        let cur = plan[0];
        for (const p of plan) if (p.at <= t) cur = p;
        sfx.setMusic(cur.state, cur.intensity ?? 0, cur.lives ?? 1);
        evs.length = 0;
        for (let i = 0; i < storm; i++) {
          const k = kinds[i % kinds.length];
          const base = { x: 0, y: 0, z: 0, element: (['fire', 'frost', 'lightning', 'gravity'] as const)[i % 4] };
          if (k === 'muzzle') evs.push({ t: k, towerId: 1, delivery: (['bolt', 'cannon', 'arc', 'meteor'] as const)[i % 4], ...base });
          else if (k === 'arc') evs.push({ t: k, x0: 0, y0: 0, z0: 0, x1: 1, y1: 1, z1: 1, element: 'lightning' });
          else if (k === 'explode') evs.push({ t: k, radius: [3, 6, 10][i % 3], ...base });
          else if (k === 'death') evs.push({ t: k, type: 0, scale: 1, ...base });
          else if (k === 'shatter') evs.push({ t: k, x: 0, y: 0, z: 0, scale: 1 });
          else if (k === 'gold') evs.push({ t: k, x: 0, y: 0, z: 0, amount: 1 });
          else if (k === 'meteorWarn') evs.push({ t: k, radius: 5, delay: 0.8, ...base });
          else if (k === 'cast' && Math.random() < 0.02) evs.push({ t: k, spell: 'meteor', element: 'fire', x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0, power: 1 });
          else if (k === 'nova') evs.push({ t: k, radius: 9, ...base });
        }
        sfx.consume(evs, 0.6);
      } catch (e) { errors.push(String((e as Error)?.stack || e)); }
      ctx.resume();
    });
  }
  // initial frame
  sfx.setMusic(plan[0].state, plan[0].intensity ?? 0, plan[0].lives ?? 1);
  const t0 = performance.now();
  const buf = await ctx.startRendering();
  const ms = performance.now() - t0;
  const chans = [buf.getChannelData(0), buf.getChannelData(1)];
  let peak = 0, sum = 0;
  const win = Math.floor(sr * 0.5), rmsWin: number[] = [];
  let ws = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = (chans[0][i] + chans[1][i]) * 0.5;
    const a = Math.max(Math.abs(chans[0][i]), Math.abs(chans[1][i]));
    if (a > peak) peak = a;
    sum += v * v; ws += v * v;
    if ((i + 1) % win === 0) { rmsWin.push(Math.sqrt(ws / win)); ws = 0; }
  }
  return { peak, rms: Math.sqrt(sum / buf.length), minWinRms: Math.min(...rmsWin.slice(2)), rmsWin: rmsWin.map((x) => +x.toFixed(3)), ms, errors, wav: wav ? toWav(chans, sr) : '' };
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

window.__render = render;

// live controls
const live = new Sfx();
const ui = document.getElementById('ui')!;
let state: MusicState = 'menu', intensity = 0, lives = 1;
for (const s of ['menu', 'build', 'wave', 'boss', 'victory', 'defeat'] as MusicState[]) {
  const b = document.createElement('button'); b.textContent = s; b.onclick = () => { live.unlock(); state = s; }; ui.append(b);
}
const r = document.createElement('input'); r.type = 'range'; r.min = '0'; r.max = '1'; r.step = '0.01'; r.value = '0';
r.oninput = () => (intensity = +r.value); ui.append(' intensity ', r);
const lv = document.createElement('button'); lv.textContent = 'low lives'; lv.onclick = () => (lives = lives < 1 ? 1 : 0.15); ui.append(lv);
for (const k of ['meteor', 'void', 'crackle', 'shatter', 'thunder', 'bigboom'] as const) {
  const b = document.createElement('button'); b.textContent = k; b.onclick = () => { live.unlock(); live.play(k); }; ui.append(b);
}
const tickLive = () => { live.setMusic(state, intensity, lives); requestAnimationFrame(tickLive); };
requestAnimationFrame(tickLive);
window.__ready = true;
