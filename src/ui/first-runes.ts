// The first choice of a long siege: three leather satchels on the table, three runes lying in front of each (game/satchels.ts).
// It says what every rune does and nothing about what goes with what: that is for the player to find out.
import { partInfo } from '../game/run';
import type { DraftCard } from '../game/run';
import { partTile } from './art';
import './first-runes.css';

/** sack, flap, strap and buckle; the leather itself is the texture under it (first-runes.css) */
const BAG = `<svg viewBox="0 0 280 190" aria-hidden="true"><path class="edge" d="M40 60 C22 92 10 128 14 158 C17 180 34 187 60 187 L220 187 C246 187 263 180 266 158 C270 128 258 92 240 60 Z"/>
  <path class="handle" d="M92 34 C96 6 184 6 188 34"/><path class="flap" d="M34 58 C38 34 60 28 84 28 L196 28 C220 28 242 34 246 58 C250 84 226 116 140 122 C54 116 30 84 34 58 Z"/>
  <path class="seam" d="M45 60 C49 42 66 38 86 38 L194 38 C214 38 231 42 235 60 C238 80 216 106 140 111 C64 106 42 80 45 60 Z"/>
  <path class="strap" d="M127 74 h26 v64 l-13 9 l-13 -9 Z"/><rect class="buckle" x="121" y="94" width="38" height="28" rx="5"/><path class="pin" d="M140 94 v28"/></svg>`;

export function firstRunesHTML(cards: readonly DraftCard[]): string {
  const bag = (c: DraftCard, i: number) => c.kind !== 'satchel' ? '' : `<button class="fr-bag" data-act="draft" data-arg="${i}" aria-label="Satchel ${i + 1}: ${c.id.split('+').map((m) => partInfo(`mod:${m}`)!.name).join(', ')}">
      <span class="fr-sack">${BAG}</span><span class="fr-runes">${c.id.split('+').map((m) => `<span class="fr-rune" data-tip="part:mod:${m}">${partTile('mod', m)}<b>${partInfo(`mod:${m}`)!.name}</b></span>`).join('')}</span><kbd>${i + 1}</kbd></button>`;
  return `<div class="panel parch fr-panel" data-screen><h1>Choose your first runes</h1>
    <p class="lore">You take one satchel to this siege. The runes in it are yours for the whole run.</p>
    <div class="fr-row">${cards.map(bag).join('')}</div></div>`;
}
