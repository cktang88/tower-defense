// What the title says about the player: who they are, what they carry, how far along the road they are. The rest of the menus is in late.ts.
import type { Game } from '../game/game';
import type { Meta } from '../game/run';
import { KEEPSAKE_BY_ID, MASTERS, MASTER_BY_ID, dangerPick, prog, titleOf } from '../game/meta';
import { LEVELS, wonWith } from '../game/levels';

const icon = (name: string) => `<i class="gi gi-${name}"></i>`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** how far along the road: said on the title and over the map */
export const roadSoFar = (m: Meta): string => `${LEVELS.filter((l) => wonWith(m, l.id) !== undefined).length} of ${LEVELS.length} battles won`;
export const titleHTML = (m: Meta) => { const t = titleOf(m); return t ? `<small class="gm-title">${esc(t)}</small>` : ''; };
export function menuLoadoutHTML(g: Game): string {
  const p = prog(g.meta), m = MASTER_BY_ID[p.master] ?? MASTERS[0];
  const danger = dangerPick(g.meta);
  const ks = p.equipped.map((k) => KEEPSAKE_BY_ID[k]?.name).filter(Boolean).join(', ');
  return `<div class="mt-loadout" data-act="screen" data-arg="foundry" title="Change in The Foundry">${icon(m.ico)} <span><b style="color:${m.color}">${esc(m.name)}</b>${titleHTML(g.meta)}${danger ? ` · Danger ${danger}` : ''}${ks ? ` · ${esc(ks)}` : ''}</span></div>`;
}
