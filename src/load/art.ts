// Card and Codex pictures (those of the maps come when their screen opens), fetched and decoded one at a time while nothing else needs the connection, so no card is
// ever turned over before its picture is in.
import { fine } from '../ui/scale';
import { SATCHELS } from '../game/satchels';
import { jobs, PRI } from '../perf/scheduler';

const BASE = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
/** the first offers are drawn from these (skin.css names both resolutions; the browser picks one) */
const CARDS = ['card-full-r0', 'card-full-r1', 'card-back', 'foil', 'rays', 'crest', 'card-full-r2', 'card-full-r3', 'scene-forge', 'scene-peaks', 'scene-rift', 'scene-frost', 'scene-inferno', 'burn-mask', 'burn-edge'];
const HOMES = ['warrens', 'tuskhold', 'barrow', 'hellgate', 'anvilwrack'];

const load = async (src: string): Promise<void> => { const i = new Image(); i.src = src; await i.decode().catch(() => {}); held.push(i); };
/** kept, or the browser may throw the decoded pictures away */
const held: HTMLImageElement[] = [];

export function preloadArt(): void {
  const x = fine() ? '@2x' : '', one = (name: string, src: string, priority: number): void => { jobs.add(`picture: ${name}`, () => load(src), { priority, lane: 'art' }); };
  one('towers', `${BASE}assets/ui/towers${x}.webp`, PRI.normal); // the build bar's pictures
  if (SATCHELS.on) for (const c of ['satchel-leather', 'satchel-pouch', 'satchel-box', 'rune-stones']) one(c, `${BASE}assets/ui/${c}${x}.webp`, PRI.normal); // the first thing a siege shows
  for (const c of CARDS) one(c, `${BASE}assets/ui/${c}${c.startsWith('card-') ? '@2x' : x}.webp`, PRI.idle); // the cards themselves are always drawn larger than their 1x files
  for (const h of HOMES) one(h, `${BASE}assets/ui/key/home-${h}-small.webp`, PRI.idle + 5);
}
