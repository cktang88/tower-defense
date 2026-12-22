// How to Play: four pictures. Everything else a player may want to look up is the Codex's Rules page.
import { towerPic, foePic } from './art';
import { gloss } from './glossary';
import { airTableHTML } from './air';
import { ALL_ELEMENTS, ELEMENTS } from '../sim/components';
import { ELEMENT_WORD, VERB } from '../sim/surface';
import { ELEMENT_GUIDE } from './forge-explain';

const icon = (n: string) => `<i class="gi gi-${n}"></i>`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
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

export function rulesHTML(): string {
  return gloss(`<ul class="codex-item wide ht-rules">
    <li><b>Blueprints</b> (left) are tower recipes. Pick one and click open ground to build. Higher ground = more range (+3%/m).</li>
    <li><b>Arcane Forge (F)</b>: combine a <b>Weapon</b> (Gatling, Siege Orb, Focus Lens, Tesla Coil, Pulse Obelisk, mines, familiars or meteors), an <b>Element</b>, <b>Modifiers</b> (split, chain, pierce and many more) and a <b>Trigger</b> that fires a <b>Bonus effect</b>. No combination is off limits.</li>
    <li><b>Runes</b> you win are yours for the whole run: put each in as many towers as you like. Right after a win, click a marked tower. Later, click a slot on any tower, or open your satchel (<b>I</b>).</li>
    <li>Some combinations are <b>Evolutions</b>, such as Stormgun or Cluster Sun: they get a name, +25% damage and a page in the Codex.</li>
    <li><b>Prism</b>: it never fires. Guns shoot through it, and every shot leaves with the Prism's element, its modifiers and at least +20% damage, aimed by the Prism. <b>Drag from a gun to a Prism</b> (or select it and press <b>Route</b>). Prisms can feed other Prisms, up to four in a row.</li>
    <li>Towers <b>level up</b> from kills. <b>Overclock</b> doubles fire rate, but heat builds until the tower overheats and stops. <b>Absorb (J)</b> lets one tower take in another, with its element and runes. <b>Mutate</b> adds a random modifier, 50% damage and a strange habit.</li>
    <li>After each wave you choose one <b>reward card</b>: a rune, a relic, gold, lives or mana. The horde <b>adapts</b>: rely on one element and part of one road arrives wearing gear against it. The wave preview names the gear; set a tower to shoot <b>Gear wearers</b> first, or use another element there.</li>
    <li><b>Elements</b> change the battlefield, not just the damage: ${ALL_ELEMENTS.map((e) => `<b>${esc(ELEMENT_WORD[e].charAt(0).toUpperCase() + ELEMENT_WORD[e].slice(1))}</b> (${esc(ELEMENTS[e].name)}) ${esc(ELEMENT_GUIDE[e].does.charAt(0).toLowerCase() + ELEMENT_GUIDE[e].does.slice(1))}`).join('; ')}. See the Codex for where to build each.</li>
    <li><b>Destruction:</b> big blasts crack the stone bridges. A collapsed span drops everything on it into the chasm (double gold) and the horde piles up at the edge until the golems rebuild it.</li>
    <li><b>Last Stand</b>: once per run, when the Heart first falls to 35%, it erupts: every enemy near the gate is hurt and stunned, and all towers fire 60% faster for 15s.</li>
    <li><b>Smelters (K)</b>: build on open ground; each pours gold after every wave (more each wave). Max 4.</li>
    <li><b>Militia (M)</b>: click a road to post three spearmen who hold the line and return after falling.</li>
    <li><b>Barricades (B)</b>: click a road to build a spiked wall. Enemies must break through it while your towers fire. Walls mend between waves; each one costs more.</li>
    <li>Elites and bosses sometimes drop a <b>Keystone</b> (about one a wave): choose one of three. some <b>go into one tower</b> (two per tower), others <b>rule the whole run</b>, and each has a price. At levels 3/6/9 towers <b>specialise</b>.</li>
    <li><b>Greed</b> summons extra enemies for more gold. <b>Call early</b> for bonus gold. Kills give <b>mana</b>, which pays for your four <b>spells</b> (Z X C V): Meteor Storm, Collapse, Tempest, Absolute Zero.</li>
    <li><b>Click a monster</b> to see what hurts it, what it resists, who marches with it and where it comes from. <b>Tab</b> walks through the elites.</li>
    <li><b>Flyers</b> (imps and wraiths) ignore the road and fly straight at the gate, along the winged arc shown between waves.${airTableHTML()}</li>
    <li>Throw enemies into the <b>chasm</b> for double gold. An enemy held up for too long turns <b>Furious</b> and cannot be stopped for ${VERB.furyTime}s.</li>
    <li>Survive 21 waves over three acts (Barrows → Frostbitten Wastes → Infernal Rift) and the Abyssal Warlords. Then go endless.</li>
  </ul>`);
}
