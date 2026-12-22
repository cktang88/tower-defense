// Runs inside the browser that tools/warcalls/render.mts opens: makes calls exactly as the game does, alone or through the game's own bus and music.
import { Sfx } from '../../src/audio';
import { CLIPS, score, sign, type Clip } from '../../src/warcall/score';
import { LOUD, loadClip, render, type Bank } from '../../src/warcall/render';
import type { Call } from '../../src/warcall/plan';

const bank: Bank = {};
async function call(c: Call, short: boolean, side = 0, side2 = 0) {
  for (const n of Object.keys(CLIPS) as Clip[]) bank[n] ??= await loadClip(`/assets/warcalls/${n}.mp3`);
  const s = short ? sign(c, side) : score(c, side, side2);
  return { s, b: await render(s, bank, short ? LOUD.sign : c.boss ? LOUD.large : LOUD.small + (LOUD.large - LOUD.small) * c.size) };
}
function wav(b: AudioBuffer) {
  const n = b.length, o = new DataView(new ArrayBuffer(n * 4)), L = b.getChannelData(0), R = b.getChannelData(1), q = (v: number) => Math.max(-1, Math.min(1, v)) * 32767;
  for (let i = 0; i < n; i++) { o.setInt16(i * 4, q(L[i]), true); o.setInt16(i * 4 + 2, q(R[i]), true); }
  let s = ''; const u = new Uint8Array(o.buffer); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return { pcm: btoa(s), rate: b.sampleRate };
}
const alone = async (c: Call, short: boolean) => { const { s, b } = await call(c, short); return { ...wav(b), end: s.end, hits: s.hits }; };
/** through the bus at the given volumes, 3 s after a build phase began; `music` 0: only the call */
async function ingame(c: Call, short: boolean, volume = 0.6, music = 0.6) {
  const { s, b } = await call(c, short), sec = Math.ceil(b.duration + 5), ctx = new OfflineAudioContext(2, 44100 * sec, 44100), sfx = new Sfx(); sfx.volume = volume; sfx.musicVolume = music; sfx.attach(ctx);
  const src = ctx.createBufferSource(); src.buffer = b; src.connect(sfx.warBus!); src.start(3);
  for (let f = 1; f / 20 < sec - 0.1; f++) ctx.suspend(f / 20).then(() => { const t = f / 20, on = t >= 3; if (on && t < 3 + s.end - 0.4 && Math.round((t - 3) * 20) % 16 === 0) { sfx.duck(short ? 0.4 : 0.8, Math.min(1.6, 3 + s.end - t)); } if (music > 0) { sfx.music.set(on ? (c.boss ? 'warlord' : 'light') : 'barrows'); sfx.pump(); } ctx.resume(); });
  if (music > 0) { sfx.music.set('barrows'); sfx.pump(); } return { ...wav(await ctx.startRendering()), end: s.end, hits: s.hits };
}
Object.assign(window, { __alone: alone, __ingame: ingame, __ready: true });
