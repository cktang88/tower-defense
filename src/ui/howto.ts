// How to Play: four pictures. Everything else a player may want to look up is the Codex's Rules page.
import { towerPic, foePic } from './art';

const icon = (n: string) => `<i class="gi gi-${n}"></i>`;
const tower = (delivery: string, element: string) => towerPic({ delivery, element });

export function howToHTML(assets: string): string {
  const step = (n: number, art: string, title: string, text: string) => `<li><div class="ht-art ht-${n}">${art}</div><h2><em>${n}</em>${title}</h2><p>${text}</p></li>`;
  return `<div class="panel howto" data-screen><button class="btn small close" data-act="screen" data-arg="menu" title="Back (Esc)">${icon('close')}</button>
    <h1>How to Play</h1>
    <ol>${step(1, `<i class="ht-map" style="background-image:url('${assets}assets/ui/maps/map-0@2x.webp')"></i>${tower('bolt', 'fire')}`, 'Build', 'Choose a tower on the left. Place it beside a road.')}
      ${step(2, `${tower('arc', 'lightning')}${foePic('skeleton')}${foePic('orc')}`, 'Fight', 'Begin the wave. Enemies that reach the gate cost you lives.')}
      ${step(3, `<b class="ht-card">${icon('m-split')}</b><i class="ht-to">▶</i>${tower('bolt', 'frost')}`, 'Win a rune', 'Choose a reward after each wave. Put the rune in a tower.')}
      ${step(4, `${icon('e-fire')}<i class="ht-to">+</i>${icon('m-chain')}<i class="ht-to">▶</i>${tower('cannon', 'fire')}`, 'Forge', 'Combine a weapon, an element and runes into your own tower.')}</ol>
    <p class="ht-goal">Survive 21 waves and beat the Abyssal Warlord.</p>
    <div class="btnrow"><button class="btn" data-act="rules">${icon('codex')} All the rules</button></div></div>`;
}
