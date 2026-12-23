// One line that goes with an enemy over the battlefield, for a few seconds: what to do about this one.
import './foetag.css';

const SECS = 7;
export class FoeTag {
  private el = document.createElement('div');
  private left = 0; serial = -1;
  constructor(root: HTMLElement) { this.el.id = 'foetag'; root.appendChild(this.el); }
  say(html: string, serial: number): void { this.el.innerHTML = html; this.serial = serial; this.left = SECS; }
  /** `at`: where its head is on the glass in CSS px of the interface; null: gone or out of view */
  frame(dt: number, at: { x: number; y: number } | null): void {
    if (this.serial < 0) return;
    this.left -= dt;
    if (this.left <= 0) { this.serial = -1; this.el.classList.remove('on'); return; }
    this.el.classList.toggle('on', !!at);
    if (at) this.el.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px) translate(-50%, -100%)`;
  }
}
