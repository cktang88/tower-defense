// Marks over towers that ask for the player's attention: one list, one mark a tower, one colour and shape per meaning.
// Drawn by render/markers.ts; the interface uses the same meanings and colours.
import type { Game } from './game';
import type { Tower } from '../sim/types';
import { open, specTier } from './stages';

export type Meaning = 'fit' | 'spec' | 'level' | 'keep' | 'eat';
/** colour, and the shape in words: never told apart by colour alone. `spec` is the interface's --gold-hi */
export const MEANING: Record<Meaning, { colour: number; shape: string }> = {
  fit: { colour: 0xcf9bff, shape: 'a violet diamond with a plus, and a dashed ring' },
  spec: { colour: 0xffdc86, shape: 'a gold coin with two chevrons, and a pulsing gold ring with four teeth' },
  level: { colour: 0xffdc86, shape: 'one small chevron, no ring' },
  keep: { colour: 0xffdc86, shape: 'a gold coin with a dot, and the gold ring: Absorb, the tower that stays' },
  eat: { colour: 0xcf9bff, shape: 'a violet diamond with a bar, and the dashed ring: Absorb, the tower that goes' },
};
export interface Marker { id: number; meaning: Meaning }

export interface MarkerView { /** towers a rune just won would help (the "Fit it now?" offer) */ fits: ReadonlySet<number> | null; hover: number | null; /** something is in hand or covers the field: leave out the quiet marks */ busy: boolean; /** Absorb in hand: only the two towers it is about are marked */ absorb?: { keep: number | null; eat: number | null } | null; /** how far a tower stands from the middle of the screen: only the nearest few that can specialise are marked, the wave panel's button has them all */ away?: (t: Tower) => number }
const SPEC_MARKS = 3;
/** what is marked now. The strongest meaning wins; the quiet one shows only between waves, or on the tower under the cursor */
export function towerMarkers(g: Game, v: MarkerView): Marker[] {
  const out: Marker[] = [], calm = g.run.phase === 'build' && !v.busy;
  if (v.absorb) {
    if (v.absorb.keep !== null) out.push({ id: v.absorb.keep, meaning: 'keep' });
    if (v.absorb.eat !== null) out.push({ id: v.absorb.eat, meaning: 'eat' });
    return out;
  }
  for (const t of g.world.towers) {
    if (t.wrecked) continue;
    if (v.fits?.has(t.id)) out.push({ id: t.id, meaning: 'fit' });
    else if (specTier(g, t) >= 0) out.push({ id: t.id, meaning: 'spec' });
    else if ((calm || v.hover === t.id) && t.level < 10 && open(g, 'upgrade') && g.world.gold >= g.levelCost(t)) out.push({ id: t.id, meaning: 'level' });
  }
  const ready = v.away ? out.filter((m) => m.meaning === 'spec') : [];
  if (ready.length <= SPEC_MARKS) return out;
  const far = new Map(ready.map((m) => [m.id, v.away!(g.world.towerById(m.id)!)])), keep = new Set(ready.sort((a, b) => far.get(a.id)! - far.get(b.id)!).slice(0, SPEC_MARKS));
  return out.filter((m) => m.meaning !== 'spec' || keep.has(m));
}
/** the next tower waiting for a specialisation, after the selected one, round and round */
export function nextSpec(g: Game, after: number | null): number | null {
  const ids = g.world.towers.filter((t) => specTier(g, t) >= 0).map((t) => t.id);
  return ids.length ? ids[(ids.indexOf(after ?? -1) + 1) % ids.length] : null;
}
