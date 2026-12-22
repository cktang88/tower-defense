// One message at a time over the battlefield, in one place. Every source hands its words to speak(), which lets the most
// important one through: something to do or an answer to a click > a warning > a combination just found > a tip for learners > news. The rest wait,
// and what lasts (a tower to specialise, a Keystone to place) is a row above Begin wave instead (todoHTML).
import type { Game } from '../game/game';
import { specTier } from '../game/stages';
import { urgent, type Toast } from '../game/notify';
import { foundHTML } from './combos';

const icon = (n: string) => `<i class="gi gi-${n}"></i>`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export type Voice = 'act' | 'warn' | 'found' | 'tip' | 'news';
export interface Said { by: Voice; html: string }
export interface Sources {
  /** the report, the reward, the Forge or a menu is open: silence, and nothing waiting grows old */
  reading: boolean;
  /** the heatmap, a big title or a rune on its way into a tower has the field: only answers to a click */
  busy: boolean;
  /** why the last press did nothing */
  refusal: string;
  /** a card that wants an answer: a tool just unlocked */
  card: string;
  tip: string;
  /** a goal reached or a gift; asked for only when there is room, because asking uses it up */
  plaque: () => string;
}

/** how long a new combination keeps the field */
export const FOUND_MS = 6000;
const line = (t: Toast): Said => {
  const by: Voice = t.tier === 'feedback' ? 'act' : urgent(t) ? 'warn' : 'news';
  return { by, html: `<div class="say ${by} ${t.kind}">${t.kind === 'bad' ? icon('warning') : t.kind === 'epic' ? icon('evolution') : ''}<span>${esc(t.text.replace(/^[^\p{L}\p{N}“"]+/u, ''))}${t.count > 1 ? ` <b>×${t.count}</b>` : ''}</span></div>` };
};

export function speak(g: Game, now: number, s: Sources): Said | null {
  const n = g.notifier;
  if (s.reading) { n.hold(now); return null; }
  const quiet = s.busy || !!s.refusal || !!s.card;
  if (quiet) n.hold(now); else n.pump(now, !!s.tip);
  const answer = n.visible.find((t) => t.tier === 'feedback' && now - t.t < 2600);
  if (s.refusal) return { by: 'act', html: `<div class="say act bad">${s.refusal}</div>` };
  if (answer) return line(answer);
  if (s.busy) return null;
  if (s.card) return { by: 'act', html: s.card };
  const t = n.visible[0];
  if (t && urgent(t)) return line(t);
  if (g.found) { // once, for a few seconds from when it is first drawn
    if (g.found.at < 0) g.found.at = now;
    if (now - g.found.at < FOUND_MS) return { by: 'found', html: foundHTML(g.found.id) };
    g.found = null;
  }
  if (g.first && !s.tip) {
    if (g.first.at < 0) g.first.at = now;
    if (now - g.first.at < FOUND_MS) return { by: 'tip', html: `<button class="say tip" data-act="book" data-arg="${g.first.page}"><span>${g.first.text}</span></button>` };
    g.first = null;
  }
  if (t && !s.tip) return line(t);
  if (s.tip) return { by: 'tip', html: `<div class="say tip"><span>${s.tip}</span></div>` };
  const p = s.plaque();
  return p ? { by: 'news', html: p } : null;
}

/** what waits for you and lasts: a row in the wave panel, not a message */
export function todoHTML(g: Game): string {
  const r = g.run, ready = g.world.towers.filter((t) => specTier(g, t) >= 0).length, ks = Object.values(r.cores ?? {}).reduce((a, b) => a + b, 0), s = (n: number) => (n > 1 ? 's' : '');
  const spec = ready ? `<button class="btn" data-act="nextspec" data-tip="bar:spec">${icon('spec')} ${ready} tower${s(ready)} can specialise</button>` : '';
  const place = ks ? `<button class="btn" data-act="satchel" title="Open your runes and pick a tower for ${ks > 1 ? 'them' : 'it'}">${icon('core')} ${ks} Keystone${s(ks)} to place</button>` : '';
  return spec || place ? `<div class="todo">${spec}${place}</div>` : '';
}
/** relics and rules this run has: under the Runes button, with their list as the tooltip */
export function inForceHTML(g: Game): string {
  const r = g.run, a = r.relics.length, b = r.laws.length;
  return a + b ? `<div class="inforce">${a ? `<span style="color:var(--gold-hi)" data-tip="relics:">${icon(`r-${r.relics[a - 1]}`)} ${a} relic${a > 1 ? 's' : ''}</span>` : ''}${b ? `<span style="color:#ffb3f7" data-tip="laws:">${icon('r-recursion')} ${b} rule${b > 1 ? 's' : ''}</span>` : ''}</div>` : '';
}
