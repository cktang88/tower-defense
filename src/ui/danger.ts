// The row of Danger on the battlefield screen: every step a run can have, the chosen ones lit, and in words what the last one adds.
import type { Meta } from '../game/run';
import { LADDER, MAX_DANGER, dangerEssence } from '../game/danger';
import { dangerOpen, dangerPick } from '../game/meta';

const icon = (name: string) => `<i class="gi gi-${name}"></i>`;

export function dangerHTML(m: Meta): string {
  const open = dangerOpen(m), at = dangerPick(m);
  if (!open) return '';
  const steps = LADDER.map((x, i) => { const n = i + 1, shut = n > open;
    return `<button class="sock dg-step ${n <= at ? 'in' : ''} ${n === at ? 'sel' : ''} ${shut ? 'off' : ''}" ${shut ? 'aria-disabled="true"' : `data-act="danger" data-arg="${n}" aria-pressed="${n === at}"`} title="${n}. ${x.name}: ${x.blurb}${shut ? ' Not open yet.' : ''}"><span class="ico">${icon(shut ? 'lock' : x.ico)}</span><span class="cost">${n}</span></button>`; }).join('');
  const now = at ? LADDER[at - 1] : null, before = at - 1;
  const next = open < MAX_DANGER ? `Hold the first act at Danger ${open} to open ${open + 1}.` : 'Every step is open.';
  return `<div class="dg"><div class="dg-row"><b class="dg-name">Danger ${at}</b><button class="sock dg-step dg-none ${at ? '' : 'sel'}" data-act="danger" data-arg="0" aria-pressed="${!at}" title="No hardships"><span class="ico">${icon('shield')}</span><span class="cost">0</span></button>${steps}</div>
    <p class="dg-say">${now ? `<b>${now.name}.</b> ${now.blurb}${before ? ` <span>And the ${before === 1 ? 'one' : before} before it.</span>` : ''}` : 'The normal game. Each step adds one hardship and pays more Essence.'}<em>${at ? `${icon('essence')} +${Math.round((dangerEssence(at) - 1) * 100)}% Essence` : ''}</em><small>${next}</small></p></div>`;
}
