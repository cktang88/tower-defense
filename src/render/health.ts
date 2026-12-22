// Nothing on screen may fail in silence. Browsers report a shader they refuse only on the console, and the object it
// belonged to is simply not drawn. This listens to all of that, looks once at the picture itself, and steps down:
//
//   full ground  ->  plain ground  ->  WebGL2 instead of WebGPU  ->  WebGL2 on the lowest setting  ->  a plain message
//
// The two WebGL2 steps need a fresh page. The step that worked is remembered for this browser until the next version of
// the game. ?safe=0 forgets it, ?safe=1 and ?safe=2 ask for those steps, ?plainground=1 for the plain ground.
// Everything noticed is in the ?perf=1 report (perf/readout.ts) and in window.health.
import * as THREE from 'three/webgpu';
import type { Engine } from './engine';
import { flags } from '../flags';

type R = any; // renderer internals (three 0.186)
export interface Memory { step: number; plain: boolean; build: string; ua: string; why: string; since: number }
const KEY = 'foundry-graphics', LOST = 'foundry-lost', TOLD = 'foundry-switched', DAY = 864e5, WEEK = 7 * DAY;
/** false: what is seen in the picture is only reported, until it has been checked on real machines */
const ACT_ON_LOOKS: boolean = false;
const q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
/** a new version of the game has other file names: everything gets another try */
const build = (): string => (typeof window === 'undefined' ? [] : window.__code ?? []).map((f) => f[0]).join();
const ua = (): string => (typeof navigator === 'undefined' ? '' : navigator.userAgent);

/** What is remembered counts for this browser version and this version of the game, for a week: then the better mode gets another try. */
export function usable(saved: string | null, build: string, ua: string, now: number): Memory | null {
  try {
    const v = JSON.parse(saved ?? 'null') as Memory | null;
    return v && v.build === build && v.ua === ua && now - v.since < WEEK && now >= v.since ? { ...v, step: Math.max(0, Math.min(2, v.step | 0)) } : null;
  } catch { return null; }
}
/** the address after a step down. Without storage (a private window) the address has to carry the step, or the page would go round in circles */
export function nextAddress(href: string, step: number, plain: boolean, stored: boolean): string {
  const at = new URL(href);
  for (const k of ['safe', 'plainground']) at.searchParams.delete(k);
  if (!stored) { at.searchParams.set('safe', String(step)); if (plain) at.searchParams.set('plainground', '1'); }
  return at.href;
}
function recall(): Memory {
  const fresh: Memory = { step: 0, plain: false, build: build(), ua: ua(), why: '', since: Date.now() };
  let m = fresh;
  try { m = usable(localStorage.getItem(KEY), fresh.build, fresh.ua, Date.now()) ?? fresh; } catch { /* private window */ }
  if (q.get('safe') !== null) m = { ...fresh, step: Math.max(0, Math.min(2, Number(q.get('safe')) || 0)) };
  if (q.get('plainground') === '1') m = { ...m, plain: true };
  return m;
}
const mem = recall();
/** false: this browser does not let us remember */
const keep = (): boolean => { const t = JSON.stringify(mem); try { localStorage.setItem(KEY, t); return localStorage.getItem(KEY) === t; } catch { return false; } };

export type Verdict = 'ground' | 'shading' | 'step' | 'message' | 'note';
/** What to do about a shader the browser refused. `label` is the material's name, `failed` how many different ones did so far. */
export function verdict(label: string, s: { step: number; plain: boolean; failed: number }): Verdict {
  const worse: Verdict = s.step < 2 ? 'step' : 'message';
  if (/terrain/.test(label)) return s.plain ? worse : 'ground';
  // contact shading: refused, its target stays black and everything lit would be drawn almost black
  if (/ContactShading/i.test(label)) return 'shading';
  // the full-screen passes: without one of them there is no picture at all
  if (/RenderPipeline|PostProcessing|RTT|Bloom|FXAA|Output|Scene_?Pass/i.test(label)) return worse;
  return s.failed >= 4 ? worse : 'note';
}

/** What to do when the graphics card is gone. WebGPU goes straight to WebGL2: for a week if it never drew a picture, for a day if
 *  it did (a driver restart, a laptop asleep). WebGL2 gets one more try before its lowest setting. */
export function afterLoss(s: { webgl: boolean; drawn: boolean; again: boolean }): 'reload' | 'step' | 'today' {
  if (s.webgl) return s.again ? 'step' : 'reload';
  return s.drawn && !s.again ? 'today' : 'step';
}

class Health {
  /** everything that went wrong, oldest first */
  readonly problems: string[] = [];
  /** what was found when looking at the picture */
  seen = 'not looked yet';
  /** plain facts about the browser and graphics card */
  facts: string[] = [];
  /** the game's part: put the plain ground in place, save the run before the page is loaded again */
  usePlainGround: () => void = () => {};
  save: () => void = () => {};
  usePlainShading: () => void = () => {};
  private onWebgl = false;
  private failed = new Set<string>();
  /** the material being compiled (WebGL2 names none in its errors) */
  private current = '';
  private leaving = false;
  private lost = false; private away = false; private drawn = false;
  private looks = 0; private at = 0;

  get webgl(): boolean { return mem.step >= 1; }
  get lowest(): boolean { return mem.step >= 2; }
  get plainGround(): boolean { return mem.plain; }

  note(text: string): void {
    const t = text.replace(/\n+\d+ candidate functions:[\s\S]*?(?=\n\n\s{2,}|$)/, '').replace(/\s*\n\s*/g, ' / ').slice(0, 500);
    if (this.problems.includes(t) || this.problems.length >= 40) return;
    this.problems.push(t);
  }

  /** before renderer.init() */
  attach(renderer: THREE.WebGPURenderer): void {
    const r = renderer as R;
    THREE.setConsoleFunction((type: string, message: string, ...rest: unknown[]) => {
      (console as unknown as Record<string, (...a: unknown[]) => void>)[type]?.(message.startsWith("THREE.") ? message : `THREE.${message}`, ...rest);
      if (type === 'error') this.heard(String(message), rest);
    });
    const fallback = r._getFallback as ((e: unknown) => unknown) | null;
    if (fallback) r._getFallback = (e: unknown) => { this.note(`WebGPU did not start: ${(e as Error)?.message ?? e}`); return fallback(e); };
    renderer.onDeviceLost = (info) => {
      if (this.lost) return;
      this.lost = true; (renderer as R)._isDeviceLost = true;
      this.note(`The graphics card connection was lost: ${info.message} ${info.reason ?? ''}`);
      // a browser may take the card away from a tab nobody looks at: that is no failure, start again when it is looked at
      if (document.hidden || this.away) { const back = (): void => { if (!document.hidden) this.reload(); }; document.addEventListener('visibilitychange', back); addEventListener('pageshow', back); return; }
      let last = 0, now = Date.now();
      try { last = Number(sessionStorage.getItem(LOST)) || 0; sessionStorage.setItem(LOST, String(now)); } catch { last = now; /* can't count: treat it as the second time */ }
      switch (afterLoss({ webgl: this.onWebgl, drawn: this.drawn, again: now - last < 6e5 })) {
        case 'reload': this.reload(); break;
        case 'step': this.stepDown('the graphics card connection was lost'); break;
        case 'today': this.stepDown('the graphics card connection was lost in play', DAY); break;
      }
    };
    addEventListener('pagehide', () => { this.away = true; }); addEventListener('pageshow', () => { this.away = false; });
    addEventListener('error', (e) => this.note(`Script error: ${e.message} (${(e.filename ?? '').split('/').pop()}:${e.lineno})`));
    addEventListener('unhandledrejection', (e) => this.note(`Unhandled: ${(e.reason as Error)?.message ?? e.reason}`));
  }

  /** after renderer.init() */
  ready(renderer: THREE.WebGPURenderer): void {
    const b = renderer.backend as R;
    this.onWebgl = !!b.isWebGLBackend;
    if (b.isWebGLBackend) {
      const done = b._completeCompile;
      if (typeof done === 'function') b._completeCompile = (o: R, p: R) => { this.current = o?.material?.name || o?.material?.type || 'material'; try { return done.call(b, o, p); } finally { this.current = ''; } };
      const gl = b.gl as WebGL2RenderingContext, dbg = gl.getExtension('WEBGL_debug_renderer_info'), P = (k: number) => gl.getParameter(k);
      this.facts = [
        `WebGL2 on ${dbg ? P(dbg.UNMASKED_RENDERER_WEBGL) : P(gl.RENDERER)}`,
        `Limits: ${P(gl.MAX_TEXTURE_IMAGE_UNITS)} textures per shader, ${P(gl.MAX_FRAGMENT_UNIFORM_VECTORS)} fragment uniforms, ${P(gl.MAX_FRAGMENT_UNIFORM_BLOCKS)} blocks, ${P(gl.MAX_VARYING_VECTORS)} varyings, ${P(gl.MAX_DRAW_BUFFERS)} targets`,
        `Extensions: ${['EXT_color_buffer_float', 'EXT_color_buffer_half_float', 'OES_texture_float_linear', 'EXT_texture_filter_anisotropic', 'KHR_parallel_shader_compile', 'OES_draw_buffers_indexed'].map((e) => `${e.replace(/^[A-Z]+_/, '')} ${gl.getSupportedExtensions()?.includes(e) ? 'yes' : 'NO'}`).join(', ')}`,
      ];
    } else {
      // when the browser's graphics process dies it says "destroyed", as if we had asked for it, and three takes that for a goodbye.
      // We never destroy the device ourselves, so every loss counts
      (b.device.lost as Promise<{ reason: string; message: string }>).then((i) => { if (i.reason === 'destroyed') renderer.onDeviceLost({ api: 'WebGPU', message: i.message, reason: i.reason, originalEvent: i } as R); });
      const d = b.device as R, i = (d as R).adapterInfo ?? {}, L = d.limits as R;
      this.facts = [
        `WebGPU on ${[i.vendor, i.architecture, i.description].filter(Boolean).join(' ') || 'an unnamed card'}${b.compatibilityMode ? ' (compatibility mode)' : ''}, canvas ${(navigator as R).gpu?.getPreferredCanvasFormat?.()}`,
        `Limits: ${L.maxSampledTexturesPerShaderStage} textures, ${L.maxSamplersPerShaderStage} samplers, ${L.maxUniformBuffersPerShaderStage} uniform buffers, ${L.maxStorageBuffersPerShaderStage} storage, ${L.maxInterStageShaderVariables} varyings, ${L.maxVertexBuffers} vertex buffers, ${L.maxVertexAttributes} attributes, ${L.maxColorAttachmentBytesPerSample} bytes per sample`,
        `Features: ${[...d.features].join(' ')}`,
      ];
    }
    if (mem.step || mem.plain) this.facts.push(`Stepped down to ${[mem.plain ? 'plain ground' : '', mem.step === 1 ? 'WebGL2' : mem.step === 2 ? 'WebGL2, lowest setting' : ''].filter(Boolean).join(' and ')}${mem.why ? `, because: ${mem.why}` : ' (from the address: asked for, or this browser keeps no notes)'}`);
  }

  private heard(message: string, rest: unknown[]): void {
    const text = [message, ...rest.filter((x) => typeof x === 'string')].join(' ');
    const m = /pipeline creation failed \((?:renderPipeline_|computePipeline_)?(.+?)\):/.exec(text);
    const label = m ? m[1] : /WebGLProgram: Shader Error/.test(text) ? this.current || 'material' : '';
    this.note(label && !m ? `${label}: ${text}` : text);
    if (!label) return;
    this.failed.add(label.replace(/_\d+$/, ''));
    this.act(label, `${label}: ${text}`);
  }

  private act(label: string, why: string): void {
    switch (verdict(label, { step: mem.step, plain: mem.plain, failed: this.failed.size })) {
      case 'ground': mem.plain = true; mem.why = why.slice(0, 300); mem.since = Date.now(); keep(); this.usePlainGround(); break;
      case 'shading': this.usePlainShading(); break;
      case 'step': this.stepDown(why); break;
      case 'message': this.tell('Your browser could not draw this world'); break;
      case 'note': break;
    }
  }

  /** `for how long` a step is remembered: a week, or a day after an accident in play */
  private stepDown(why: string, keepFor = WEEK): void {
    if (this.leaving) return;
    if (mem.step >= 2) { this.tell('Your browser could not draw this world'); return; }
    if (flags.bench) return; // the speed test is never interrupted: it reports what went wrong instead
    mem.step = Math.max(mem.step, this.onWebgl ? 1 : 0) + 1; mem.why = why.slice(0, 300); mem.since = Date.now() - (WEEK - keepFor); mem.plain = false; // the other path may well draw the full ground
    try { sessionStorage.setItem(TOLD, '1'); } catch { /* it will go without a word */ }
    this.reload();
  }
  private reload(): void {
    if (this.leaving || flags.bench) return;
    this.leaving = true;
    try { this.save(); } catch { /* the last autosave stands */ }
    const stored = keep();
    location.replace(nextAddress(location.href, mem.step, mem.plain, stored));
  }

  /** once a frame, straight after drawing: a few looks at the picture in the first seconds of a world */
  frame(engine: Engine): void {
    if (!this.drawn) { this.drawn = true; this.explain(); }
    if (this.looks >= 3 || ++this.at < [8, 90, 400][this.looks]) return;
    this.looks++;
    void this.look(engine).catch((e) => { this.seen = `could not look: ${(e as Error)?.message ?? e}`; });
  }
  /** after a step down, once the game is on screen again: one line about what happened, gone after ten seconds */
  private explain(): void {
    try { if (!sessionStorage.getItem(TOLD)) return; sessionStorage.removeItem(TOLD); } catch { return; }
    const el = document.createElement('div'); el.id = 'redrawn'; el.setAttribute('role', 'status');
    el.textContent = 'The graphics stopped working, so the game now draws in a simpler way. Your last save is safe.';
    el.style.cssText = 'position:fixed;left:50%;bottom:22%;transform:translateX(-50%);z-index:290;max-width:min(34em,90vw);padding:12px 20px;background:#14100df2;color:#f2e3c0;border:2px solid #a8916a;border-radius:8px;font:18px/1.4 Georgia,serif;text-align:center;pointer-events:none';
    document.body.appendChild(el); setTimeout(() => el.remove(), 10000);
  }
  /** a new world: look again */
  again(): void { this.looks = 0; this.at = 0; }

  private bad = 0;
  private async look(engine: Engine): Promise<void> {
    const r = engine.renderer as R, canvas = r.domElement as HTMLCanvasElement;
    // the finished picture. Only valid in the same task as the draw
    const c = document.createElement('canvas'); c.width = 32; c.height = 18;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(canvas, 0, 0, 32, 18);
    const px = g.getImageData(0, 0, 32, 18).data;
    let lo = 255, hi = 0;
    for (let i = 0; i < px.length; i += 4) { const v = Math.max(px[i], px[i + 1], px[i + 2]); lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const blank = hi - lo < 4;
    // the scene before the lens effects: `mask` holds (actor, lit), so lit and no actor is land, bridges and props
    let land = -1, broken = 0;
    const rt = engine.post?.scenePass?.renderTarget as THREE.RenderTarget | undefined, k = rt ? rt.textures.findIndex((t) => t.name === 'mask') : -1;
    if (rt && k >= 0 && rt.width > 8) {
      const W = rt.width, H = rt.height, out = Math.max(0, rt.textures.findIndex((t) => t.name === 'output'));
      let lit = 0, n = 0;
      const half = (v: number, a: ArrayLike<number>): number => (a instanceof Uint16Array ? THREE.DataUtils.fromHalfFloat(v) : a instanceof Uint8Array ? v / 255 : v);
      for (const y of [0.35, 0.5, 0.65]) { // three rows across the middle of the view
        const row = Math.floor(H * y), m = await r.readRenderTargetPixelsAsync(rt, 0, row, W, 1, k), o = await r.readRenderTargetPixelsAsync(rt, 0, row, W, 1, out);
        for (let x = 0; x < W; x += 4) {
          n++;
          if (half(m[x * 4 + 1], m) > 0.5 && half(m[x * 4], m) < 0.1) lit++;
          if (o.length < W * 4) continue; // packed colours
          const v = half(o[x * 4], o) + half(o[x * 4 + 1], o) + half(o[x * 4 + 2], o);
          if (!Number.isFinite(v)) broken++;
        }
      }
      land = lit / n; broken /= n;
    }
    this.seen = `${blank ? 'BLANK picture' : 'picture drawn'}${land >= 0 ? `, land on ${(land * 100).toFixed(0)}% of the middle of the view${land < 0.08 ? ' (MISSING)' : ''}` : ''}${broken > 0.02 ? `, ${(broken * 100).toFixed(0)}% BROKEN colours` : ''}`;
    const wrong = blank ? 'the picture came out blank' : land >= 0 && land < 0.08 ? 'the ground was not drawn, and the browser gave no error' : broken > 0.3 ? 'most of the picture came out as broken colours' : '';
    this.bad = wrong ? this.bad + 1 : 0;
    if (this.bad < 2) return; // one odd frame proves nothing
    this.bad = 0; this.note(`${wrong} (${this.seen})`);
    if (!ACT_ON_LOOKS) return;
    if (!blank && land < 0.08 && !mem.plain) { this.act('terrain', wrong); this.again(); } else if (mem.step >= 2 || engine.quality === 'low') this.tell('Your browser could not draw this world'); else this.stepDown(wrong);
  }

  report(): string[] {
    return [...this.facts, `Looked at the picture: ${this.seen}`, this.problems.length ? `Graphics problems (${this.problems.length}):` : 'No graphics problems reported', ...this.problems.map((p) => `  ${p}`)];
  }

  /** nothing left to try: say so, and hand over what is needed to fix it */
  tell(title: string): void {
    if (flags.bench) return;
    if (document.getElementById('nodraw')) return;
    const el = document.createElement('div'); el.id = 'nodraw';
    el.style.cssText = 'position:fixed;inset:0;z-index:300;display:grid;place-content:center;justify-items:center;gap:14px;padding:24px;background:#070506ee;color:#d8c7a0;font:18px/1.5 Georgia,serif;text-align:center';
    const h = document.createElement('div'), p = document.createElement('div'), row = document.createElement('div');
    h.textContent = title; h.style.cssText = 'font-size:26px;color:#f2d27a';
    p.textContent = 'The game tried every simpler way of drawing it. An up-to-date Chrome, Edge or Safari on a computer with a graphics card should work.'; p.style.maxWidth = '34em';
    const button = (text: string, f: (b: HTMLButtonElement) => void): void => { const b = document.createElement('button'); b.textContent = text; b.style.cssText = 'margin:0 6px;padding:10px 22px;font:inherit;color:#f2d27a;background:#2a1a10;border:2px solid #8a5a2b;cursor:pointer'; b.onclick = () => f(b); row.append(b); };
    button('Try again', () => { try { localStorage.removeItem(KEY); } catch { /* ignore */ } location.reload(); });
    button('Copy details', (b) => { void navigator.clipboard?.writeText([navigator.userAgent, ...this.report()].join('\n')).then(() => { b.textContent = 'Copied'; }); });
    button('Play anyway', () => el.remove());
    el.append(h, p, row); document.body.appendChild(el);
  }
}

export const health = new Health();
declare global { interface Window { health?: Health } }
if (typeof window !== 'undefined') window.health = health;
