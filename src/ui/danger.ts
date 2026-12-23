// Danger on the battlefield screen. Read in a second: the step you are on, what it pays, what you face now and what the next step adds.
// Steps that are far off are not drawn: only those that are open and the one after them.
import type { Meta } from '../game/run';
import { LADDER, MAX_DANGER, DANGER_ESSENCE } from '../game/danger';
import { dangerOpen, dangerPick } from '../game/meta';

const icon = (name: string) => `<i class="gi gi-${name}"></i>`;
const pays = (n: number) => `${icon('essence')} +${Math.round(DANGER_ESSENCE * 100 * n)}% Essence`;

export function dangerHTML(m: Meta): string {
  const open = dangerOpen(m), at = dangerPick(m);
  if (!open) return '';
  const go = (to: number, sign: string, name: string) => `<button class="btn dg-go ${to < 0 || to > open ? 'disabled' : ''}" data-act="danger" data-arg="${Math.max(0, Math.min(open, to))}" aria-label="${name}">${sign}</button>`;
  const step = (n: number) => {
    const x = LADDER[n - 1], shut = n > open;
    return `<button class="sock dg-step ${n && n <= at ? 'in' : ''} ${n === at ? 'sel' : ''} ${shut ? 'off' : ''}" ${shut ? 'aria-disabled="true"' : `data-act="danger" data-arg="${n}" aria-pressed="${n === at}"`} title="${n ? `${n}. ${x.name}: ${x.blurb}` : 'The normal game'}"><span class="ico">${icon(shut ? 'lock' : x?.ico ?? 'shield')}</span><span class="cost">${n}</span></button>`;
  };
  const steps = Array.from({ length: Math.min(MAX_DANGER, open + 1) + 1 }, (_, n) => step(n)).join('');
  const now = at ? `${LADDER[at - 1].blurb}${at > 1 ? ` <em>And the ${at === 2 ? 'step' : `${at - 1} steps`} before it.</em>` : ''}` : 'No hardships. Press + for a harder run that pays more.';
  const next = at === MAX_DANGER ? '' : at < open ? `${LADDER[at].blurb} <i>${pays(at + 1)}</i>` : `Opens when you hold the first act at Danger ${open}.`;
  return `<div class="dg"><div class="dg-at">${go(at - 1, '−', 'Easier')}<div><b data-tip="kw:heat">Danger ${at}</b><small>${at ? pays(at) : 'The normal game'}</small></div>${go(at + 1, '+', 'Harder')}</div>
    <div class="dg-steps">${steps}</div>
    <p><b>Now</b><span>${now}</span></p>${next ? `<p class="next"><b>${at < open ? `Next, ${at + 1}` : `${icon('lock')} ${open + 1}`}</b><span>${next}</span></p>` : ''}</div>`;
}
