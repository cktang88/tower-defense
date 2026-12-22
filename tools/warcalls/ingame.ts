// The war calls as the player gets them: through the game's bus, limiter and music (src/audio.ts), rendered offline in a browser.
// Serve with `npx vite`, open tools/warcalls/ingame.html, call __war('orc', 0) or __war('sting' | 'horn' | 'wave'); the answer is a WAV in base64.
import { Sfx } from '../../src/audio';
import { NEEDS, render, renderAnswer } from '../../src/warcall/score';
import { WarCalls, onset } from '../../src/warcall/player';
import { planWave } from '../../src/sim/waves';
import type { Game } from '../../src/game/game';
import { SR, type Bank } from '../../src/warcall/synth';
import type { EnemyKind } from '../../src/sim/enemies';

async function war(what: EnemyKind | 'sting' | 'horn' | 'wave', variant: 0 | 1 | 2 = 0, size = 0.8, seconds = 18, answer = false): Promise<string> {
  const ctx = new OfflineAudioContext(2, 44100 * seconds, 44100), sfx = new Sfx(), at = 3; sfx.attach(ctx); sfx.volume = 0.6; sfx.setMusicVolume(0.6);
  let buf: AudioBuffer | null = null, end = 0;
  if (what in NEEDS) {
    const host = what as EnemyKind, bank: Bank = {};
    for (const n of NEEDS[host]) bank[n] = onset((await new OfflineAudioContext(1, 1, SR).decodeAudioData(await (await fetch(`/assets/warcalls/${n}.mp3`)).arrayBuffer())).getChannelData(0));
    const c = { host, second: null, road: 0, road2: 0, bars: host === 'boss' ? 5 as const : 4 as const, size, variant, marks: 0, first: true, boss: host === 'boss', seed: 7 + variant }, r = answer ? renderAnswer(c, bank) : render(c, bank);
    buf = new AudioBuffer({ length: r.L.length, numberOfChannels: 2, sampleRate: SR }); buf.copyToChannel(r.L as Float32Array<ArrayBuffer>, 0); buf.copyToChannel(r.R as Float32Array<ArrayBuffer>, 1); end = r.end;
  }
  let done = false;
  for (let f = 1; f / 30 < seconds - 0.1; f++) ctx.suspend(f / 30).then(() => {
    const t = f / 30;
    if (t >= at && !done) { done = true; if (buf) { const s = ctx.createBufferSource(); s.buffer = buf; s.connect(sfx.warBus!); s.start(t + 0.02); if (end) sfx.hush(t + 0.02 + end); } else if (what === 'horn') sfx.play('horn'); }
    sfx.setMusic(t < at ? 'build' : what === 'sting' ? 'boss' : 'wave', 0.1); ctx.resume();
  });
  sfx.setMusic('build', 0); const out = await ctx.startRendering(), n = out.length, b = new DataView(new ArrayBuffer(n * 4)), L = out.getChannelData(0), R = out.getChannelData(1);
  for (let i = 0; i < n; i++) { b.setInt16(i * 4, L[i] * 32767, true); b.setInt16(i * 4 + 2, R[i] * 32767, true); }
  let s = ''; const u = new Uint8Array(b.buffer); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s);
}
/** the real player, worker and sound card with a game that is only wave plans: __live(seed).wave(1) */
function live(seed = 3) {
  const sfx = new Sfx(); sfx.unlock();
  const beats: number[] = [], calls = new WarCalls(sfx, { side: (r) => [-0.9, 0, 0.9][r] ?? 0, beat: () => beats.push(+sfx.ctx!.currentTime.toFixed(2)) });
  const planFor = (n: number) => planWave(n, seed), run = { seed, phase: 'build', wave: 0, greed: 0, endless: false, plan: planFor(1) };
  const g = { run, map: { rifts: 3 }, speed: 1, paused: false, resumed: false, planFor, get nextWaveNumber() { return run.wave + 1; } };
  let last = performance.now(), worst = 0; const tick = (t: number) => { const a = performance.now(); calls.frame(g as unknown as Game, true, (t - last) / 1000); worst = Math.max(worst, performance.now() - a); last = t; sfx.setMusic(run.phase as 'build', 0.1); requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  return { g, sfx, calls, beats, worst: () => { const w = worst; worst = 0; return w; }, wave: (n: number) => { run.wave = n; run.plan = planFor(n); run.phase = 'wave'; } };
}
Object.assign(window, { __war: war, __live: live, __ready: true });
