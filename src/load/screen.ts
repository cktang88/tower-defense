// The loading screen's moving parts. Its markup and style sit in index.html, so it is on screen before any script has
// loaded. Everything that moves is a CSS transform or opacity, which the browser animates off the main thread: it stays
// smooth while the game builds.
import { net } from './net';

/** quicker than this and the screen is not worth showing: it would only flash */
const FADE_MS = 420;

export class LoadingScreen {
  private el = document.getElementById('loading')!;
  private q = (s: string): HTMLElement => this.el.querySelector<HTMLElement>(s)!;
  private label = this.q('.ld-label'); private detail = this.q('.ld-detail'); private note = this.q('.ld-note'); private retry = this.q('.ld-retry');
  private watch = 0;
  private value = 0;
  up = true;
  constructor() { this.startWatch(); }

  /** cover the game; resolves once it can no longer be seen */
  async open(): Promise<void> {
    this.up = true;
    this.value = 0;
    this.el.classList.add('still'); // back to empty without an animation
    this.fill(0);
    void this.el.offsetWidth;
    this.el.classList.remove('still', 'gone');
    this.say('Regathering the world', '');
    this.startWatch();
    await wait(FADE_MS * 0.6);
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
