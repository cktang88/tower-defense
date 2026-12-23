// The first choice of a long siege: a leather satchel, a mage's pouch and an iron-bound box, three runes lying in front of each, and
// below them the player's own runes, one of which goes along (game/satchels.ts). It says what every rune does and nothing about what
// goes with what: that is for the player to find out. The pictures are models rendered by tools/ui/satchels.mts.
import type { UiSting } from '../audio';
import type { ModId } from '../sim/components';
import { partInfo } from '../game/run';
import type { DraftCard } from '../game/run';
import { MOD_JOB } from './art';
import './first-runes.css';

const BAGS = [['leather', 'Leather satchel'], ['pouch', 'Mage’s pouch'], ['box', 'Iron-bound box']] as const;
const name = (m: string) => partInfo(`mod:${m}`)!.name;
const stone = (m: string, i: number) => `<span class="fr-stone s${i % 3} f-job-${MOD_JOB[m as ModId]}"><i class="gi gi-m-${m}"></i></span>`;

/** `own`: runes bought in the Foundry that can go along, `taken`: the one that will */
export function firstRunesHTML(cards: readonly DraftCard[], own: readonly string[] = [], taken: string | null = null): string {
  const bag = (c: DraftCard, i: number) => { if (c.kind !== 'satchel') return ''; const runes = c.id.split('+');
    return `<button class="fr-bag" data-act="draft" data-arg="${i}" aria-label="${BAGS[i % 3][1]}: ${runes.map(name).join(', ')}"><i class="fr-pic ${BAGS[i % 3][0]}"></i>
      <span class="fr-runes">${runes.map((m, k) => `<span class="fr-rune" data-tip="part:mod:${m}">${stone(m, i + k)}<b>${name(m)}</b></span>`).join('')}</span><kbd>${i + 1}</kbd></button>`; };
  const mine = own.length ? `<div class="fr-own ${own.length > 9 ? 'many' : ''}"><h3>Add one rune of your own</h3><div>${own.map((m, k) => `<button class="fr-rune ${m === taken ? 'on' : ''}" data-act="ownrune" data-arg="${m}" data-tip="part:mod:${m}" aria-pressed="${m === taken}">${stone(m, k)}<b>${name(m)}</b></button>`).join('')}</div></div>` : '';
  return `<div class="panel parch fr-panel" data-screen><h1>Choose your first runes</h1>
    <p class="lore">Take one of the three. Its runes are yours for the whole run.</p>
    <div class="fr-row">${cards.map(bag).join('')}</div>${mine}</div>`;
}

/** the chosen bag shuts and flies to the Runes button. The choice itself is made by the usual click and keys, which this only watches */
export function bagsFly(root: HTMLElement, sting: (k: UiSting) => void) {
  const fly = (bag: HTMLElement) => {
    sting('pick');
    const pic = bag.querySelector<HTMLElement>('.fr-pic')!, to = root.querySelector<HTMLElement>('.btn.bag'), layer = document.getElementById('rw-layer');
    if (!to || !layer || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = pic.getBoundingClientRect(), z = r.width / pic.offsetWidth, t = to.getBoundingClientRect(), ghost = pic.cloneNode() as HTMLElement;
    ghost.classList.add('fr-ghost'); Object.assign(ghost.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${pic.offsetWidth}px`, height: `${pic.offsetHeight}px`, backgroundPositionX: getComputedStyle(pic).backgroundPositionX });
    layer.appendChild(ghost);
    const dx = t.left + t.width / 2 - (r.left + r.width / 2), dy = t.top + t.height / 2 - (r.top + r.height * 0.62), at = (x: number, y: number, k: number, turn = 0) => `translate(${x}px, ${y}px) scale(${z * k}) rotate(${turn}deg)`;
    ghost.animate([{ backgroundPositionX: getComputedStyle(pic).backgroundPositionX, easing: 'steps(4, end)' }, { backgroundPositionX: '0%' }], { duration: 170, fill: 'forwards' });
    ghost.animate([{ transform: at(0, 0, 1) }, { transform: at(0, 6, 0.98), offset: 0.26 }, { transform: at(0, -26, 1.05, -3), offset: 0.42 }, { transform: at(dx, dy, 0.13, 10), opacity: 0.35 }], { duration: 760, easing: 'cubic-bezier(.4,0,.7,.3)', fill: 'forwards' })
      .finished.then(() => { ghost.remove(); sting('land'); }, () => ghost.remove());
  };
  root.addEventListener('click', (e) => { const bag = (e.target as HTMLElement).closest<HTMLElement>('.fr-bag'); if (bag) fly(bag); }, true);
  window.addEventListener('keydown', (e) => {
    const n = /^Digit([1-3])$/.exec(e.code ?? '')?.[1] ?? e.key; if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !/^[1-3]$/.test(n)) return;
    const bag = root.querySelectorAll<HTMLElement>('.fr-bag')[Number(n) - 1]; if (bag?.offsetParent) fly(bag);
  }, true);
}
