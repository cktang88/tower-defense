// What's new: five short lines about the last big change, shown once to a player who comes back, over the title screen and
// never in a run. The title screen's foot opens it again. It says what changed, never which runes go together.
import { saveMeta, type Meta } from '../game/run';
import { LEVELS, wonWith } from '../game/levels';
import { PUSH } from '../sim/waves';
import { BASE_MOD_SLOTS } from '../sim/components';

const icon = (n: string) => `<i class="gi gi-${n}"></i>`;

/** count up when the lines are new */
export const NEWS = 1;
/** a player who has been here before and has not read these; whoever is new knows nothing else, and never sees them */
export function newsDue(m: Meta): boolean {
  if ((m.news ?? 0) >= NEWS) return false;
  if (m.runs > 0 || wonWith(m, LEVELS[0].id) !== undefined) return true;
  m.news = NEWS; return false; // saved with the first thing that is
}
export function newsRead(m: Meta) { m.news = NEWS; saveMeta(m); }

const LINES = (): [string, string][] => [
  ['heart', `<b>Every life counts.</b> The Heart begins a siege with ${PUSH.lives} lives. A siege you left keeps its own.`],
  ['warning', `<b>They come together.</b> From wave ${PUSH.from}, mixed companies march down every road at the same moment.`],
  ['j-one', '<b>Warlords and Juggernauts last longer.</b> Bring a weapon for one tough enemy.'],
  ['forge', `<b>A tower holds ${BASE_MOD_SLOTS + 2} runes.</b> Many of them do something new: read their cards again.`],
  ['core', '<b>Three relics and a Keystone do something new:</b> Plague Censer, Eternal Pyre, Twin Souls and Echo Chamber.'],
];
export const newsHTML = (): string => `<div class="panel parch news" data-screen><h2>What’s new</h2>
  <ul>${LINES().map(([i, t]) => `<li>${icon(i)}<span>${t}</span></li>`).join('')}</ul>
  <button class="btn primary" data-act="news-read">Good</button></div>`;
