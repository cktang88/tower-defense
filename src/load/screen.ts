// The loading screen's moving parts. Its markup and style sit in index.html, so it is on screen before any script has
// loaded. Everything that moves is a CSS transform or opacity, which the browser animates off the main thread: it stays
// smooth while the game builds.
import { net } from './net';
import { PAINTINGS } from '../ui/paintings';
import { widthsFor } from './pictures';

/** length of the fade in and out (index.html has the same number) */
const FADE_MS = 420;

const BASE = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';

export class LoadingScreen {
  private el = document.getElementById('loading')!;
  private q = (s: string): HTMLElement => this.el.querySelector<HTMLElement>(s)!;
  private label = this.q('.ld-label'); private detail = this.q('.ld-detail'); private note = this.q('.ld-note'); private retry = this.q('.ld-retry');
  private watch = 0;
  private value = 0;
  up = true;
  constructor() { this.startWatch(); }

  /** cover the game; resolves once it can no longer be seen. `picture`: a battle's (ui/gallery.ts, loadingPicture), else the title's */
  async open(picture?: string): Promise<void> {
    this.up = true;
    this.art(picture);
    this.value = 0;
    this.el.classList.add('still'); // back to empty without an animation
    this.fill(0);
    void this.el.offsetWidth;
    this.el.classList.remove('still', 'gone');
    this.say('Regathering the world', '');
    this.startWatch();
    await wait(FADE_MS * 0.6);
  }
  private title = this.q('.ld-art').innerHTML; private shown = '';
  /** its blurred copy is in the code and stands there at once; the sharp one fades in over it */
  private art(level = ''): void {
    const n = `battle-${level}`, p = (PAINTINGS as Record<string, { widths: readonly number[]; blur?: string }>)[n], box = this.q('.ld-art');
    if (this.shown === (p ? n : '')) return;
    this.shown = p ? n : ''; this.el.classList.toggle('battle', !!p);
    box.style.backgroundImage = p?.blur ? `url('data:image/webp;base64,${p.blur}')` : '';
    const at = (w: number, t = 'avif') => `${BASE}assets/ui/key/${n}-0-${w}.${t}`;
    box.innerHTML = p ? `<picture><source type="image/avif" media="(max-width: 900px), (max-height: 480px)" srcset="${at(1280)}"><source type="image/avif" srcset="${widthsFor(p.widths).map((w) => `${at(w)} ${w}w`).join(', ')}" sizes="max(100vw, 177.7vh)"><img src="${at(1920, 'webp')}" alt="" fetchpriority="low" onload="this.decode().then(()=>this.className='in')"></picture>` : this.title;
  }
  /** fade out over the first drawn frame */
  async close(): Promise<void> {
    if (!this.up) return;
    this.up = false;
    this.fill(1);
    clearInterval(this.watch);
    this.note.textContent = '';
    this.el.classList.add('gone');
    await wait(FADE_MS);
  }
  say(label: string, detail: string): void { if (this.label.textContent !== label) this.label.textContent = label; this.detail.textContent = detail; }
  progress(v: number, detail?: string): void {
    if (v > this.value) this.fill(v);
    if (detail !== undefined) this.detail.textContent = detail;
  }
  private fill(v: number): void {
    this.value = v;
    this.el.style.setProperty('--p', v.toFixed(4));
    this.el.setAttribute('aria-valuenow', String(Math.round(v * 100)));
  }
  /** something the game can't do without never came: say so and offer another try */
  fail(text: string, why = ''): void {
    clearInterval(this.watch);
    this.el.classList.add('failed');
    this.say(text, why);
    this.note.textContent = '';
    this.retry.onclick = () => location.reload();
  }
  /** say when the network, not the game, is what we are waiting for */
  private startWatch(): void {
    clearInterval(this.watch);
    let last = net.bytes, slow = 0;
    this.watch = window.setInterval(() => {
      const got = net.bytes - last;
      last = net.bytes;
      slow = net.active > 0 && got < 150e3 ? slow + 1 : 0;
      this.note.textContent = slow > 3 ? (got > 0 ? `Slow connection: ${(net.bytes / 1e6).toFixed(1)} MB received, still arriving` : 'Waiting for the connection…')
        : net.failed.length ? `${net.failed.length === 1 ? 'One file' : `${net.failed.length} files`} could not be fetched: simpler shapes stand in` : '';
    }, 1000);
  }
}
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
