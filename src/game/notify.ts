// Notification budget: decides which game messages become on-screen toasts and which only reach the
// quiet Chronicle (run log). Pure and clock-injected so it can be unit tested.
//
// Tiers
//   0 log       never toasted: routine bookkeeping (wave cleared, interest, the relic you just clicked)
//   1 info      toasted only if the budget allows within a moment; otherwise just logged
//   2 major     decision-relevant: queued and shown at most one per TOAST_GAP_MS, merged with repeats
//   3 critical  boss beats, a Keystone found, an evolution: skips the queue gap and takes the place of lesser news
//   'feedback'  the answer to a player's own click ("Not enough gold"): shown at once, replaces the last one
//
// One is on screen at a time (ui/voice.ts decides whether it may speak at all).
// Repeats merge by key: three bridges collapsing inside a few seconds is one toast reading "×3".

export type ToastKind = 'info' | 'good' | 'bad' | 'epic';
export type Tier = 0 | 1 | 2 | 3 | 'feedback';

export interface Toast { text: string; kind: ToastKind; t: number; count: number; key: string; tier: Tier }

export const TOAST_GAP_MS = 2000;
export const MAX_VISIBLE = 1;
/** kept for after a pause; the rest is in the Chronicle */
const MAX_QUEUE = 4;
export const TOAST_LIFE_MS = 4500;
const FEEDBACK_LIFE_MS = 2600;
const INFO_PATIENCE_MS = 1500; // an info toast that cannot show this soon is dropped to the log
const MAJOR_PATIENCE_MS = 9000;
const MERGE_WINDOW_MS = 6000;
/** once a key has been on screen, repeats inside this window (by tier) only reach the log:
 *  five juggernauts roaring is one toast, a bridge collapsing every few seconds is one a minute */
export const KEY_COOLDOWN_MS: Record<string, number> = { 1: 60000, 2: 30000, 3: 12000, feedback: 0 };

export class Notifier {
  visible: Toast[] = [];
  queue: Toast[] = [];
  private lastShown = -1e9;
  private at = 0;
  private keyShown = new Map<string, number>();
  /** total toasts actually put on screen (merges do not count) */
  shown = 0;

  push(text: string, kind: ToastKind, tier: Tier, now: number, key = text) {
    if (tier === 0) return;
    // merge with a live or queued toast of the same key
    const live = this.visible.find((v) => v.key === key && now - v.t < MERGE_WINDOW_MS);
    if (live) { live.count++; live.text = text; live.t = Math.max(live.t, now - TOAST_LIFE_MS * 0.4); return; }
    const q = this.queue.find((v) => v.key === key);
    if (q) { q.count++; q.text = text; return; }
    if (now - (this.keyShown.get(key) ?? -1e9) < KEY_COOLDOWN_MS[tier]) return;
    const toast: Toast = { text, kind, t: now, count: 1, key, tier };
    if (tier === 'feedback') {
      this.visible = this.visible.filter((v) => v.tier !== 'feedback');
      this.show(toast, now, false);
      return;
    }
    this.queue.push(toast);
    this.queue.sort((a, b) => rank(b) - rank(a) || a.t - b.t);
    this.queue.length = Math.min(this.queue.length, MAX_QUEUE);
  }

  /** something else has the field: what is shown or waiting does not grow older. An answer to a click still goes by */
  hold(now: number): void {
    const dt = Math.max(0, now - this.at); this.at = now;
    for (const t of [...this.visible, ...this.queue]) if (t.tier !== 'feedback') t.t = Math.min(now, t.t + dt);
    this.visible = this.visible.filter((v) => v.tier !== 'feedback' || now - v.t < FEEDBACK_LIFE_MS);
  }

  /** expire old toasts and promote a queued one under the rate limit; returns what is on screen.
   *  `onlyUrgent`: a tip is showing, so plain news waits its moment and then stays in the Chronicle */
  pump(now: number, onlyUrgent = false): Toast[] {
    this.at = now;
    this.visible = this.visible.filter((v) => now - v.t < (v.tier === 'feedback' ? FEEDBACK_LIFE_MS : TOAST_LIFE_MS));
    this.queue = this.queue.filter((q) => now - q.t < (q.tier === 1 ? INFO_PATIENCE_MS : MAJOR_PATIENCE_MS));
    const next = this.queue[0], cur = this.visible[0];
    if (!next || (onlyUrgent && !urgent(next))) return this.visible;
    if (next.tier !== 3 && now - this.lastShown < TOAST_GAP_MS) return this.visible;
    if (cur && !(urgent(next) && rank(next) > rank(cur))) return this.visible;
    this.queue.shift();
    this.show(next, now, true);
    return this.visible;
  }

  private show(t: Toast, now: number, rated: boolean) {
    t.t = now;
    this.keyShown.set(t.key, now);
    const cut = this.visible[0]; if (cut && t.tier === 'feedback' && urgent(cut) && cut.tier !== 'feedback') this.queue.unshift(cut); // the warning comes back after the answer
    this.visible = [t];
    if (rated) this.lastShown = now;
    this.shown++;
  }

  /** what it said is no longer so */
  drop(key: string) { if (this.visible.some((v) => v.key === key)) this.visible = this.visible.filter((v) => v.key !== key); }

  clear() { this.visible = []; this.queue = []; this.keyShown.clear(); this.lastShown = -1e9; this.at = 0; }
}

const rank = (t: Toast): number => (t.tier === 'feedback' ? 4 : t.tier < 3 && t.kind === 'bad' ? 2.5 : t.tier);
/** a warning or a great moment: it may interrupt a tip */
export const urgent = (t: Toast): boolean => rank(t) > 2;

/** Tiers for the free-text announcements the simulation pushes (world.announcements). */
const WORLD_RULES: { re: RegExp; tier: Tier; key: string; kind: ToastKind }[] = [
  { re: /LAST STAND — the Foundry erupts/i, tier: 3, key: 'heart-stand', kind: 'epic' },
  { re: /Shield-wall!/, tier: 2, key: 'shield-wall', kind: 'info' },
  { re: /War Cry/i, tier: 2, key: 'warcry', kind: 'bad' },
  { re: /raises a Bone Shield/i, tier: 2, key: 'boss-stand', kind: 'bad' },
  { re: /bridge collapses/i, tier: 1, key: 'bridge', kind: 'bad' },
  { re: /tower has been wrecked/i, tier: 2, key: 'wrecked', kind: 'bad' },
  { re: /Golem has crumbled/i, tier: 2, key: 'golem-down', kind: 'bad' },
  { re: /barricade has been smashed/i, tier: 1, key: 'barricade', kind: 'bad' },
  { re: /rebuilt a bridge|reforms at the gate|reaches level/i, tier: 0, key: 'routine', kind: 'info' },
];

export function classifyAnnouncement(text: string): { tier: Tier; key: string; kind: ToastKind } {
  for (const r of WORLD_RULES) if (r.re.test(text)) return { tier: r.tier, key: r.key, kind: r.kind };
  return { tier: 2, key: text, kind: 'epic' };
}

/** default tier for a game.toast() call that did not name one */
export function defaultTier(kind: ToastKind): Tier {
  return kind === 'bad' ? 'feedback' : kind === 'epic' ? 2 : 1;
}
