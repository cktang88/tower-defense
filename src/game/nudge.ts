// After a lost run: at most one line about a kind of combination the player never used although half of it stood there.
// It says what did not happen, never what to build; what the battles counted decides (sim/ledger.ts).
import type { Game } from './game';
import type { TowerRow } from './towerstats';
import type { ComboId } from '../sim/combos';
import { together } from './combos';

export function nudge(g: Game, rows: readonly TowerRow[]): string {
  if (g.run.wave < 3 || rows.length < 2) return '';
  const times = new Map(together(g.world.led.waves).combos.map((c) => [c[0], c[1]] as const)), n = (...ids: ComboId[]) => ids.reduce((s, id) => s + (times.get(id) ?? 0), 0);
  const all = rows.reduce((s, r) => s + r.dealt, 0) || 1, of = (f: (r: TowerRow) => boolean) => rows.filter(f).reduce((s, r) => s + r.dealt, 0) / all, waves = g.run.wave;
  const blast = (r: TowerRow) => r.info.recipe.delivery === 'cannon' || r.info.recipe.mods.includes('explosive');
  const frozen = rows.reduce((s, r) => s + r.frozen, 0);
  if (frozen > 10 * waves && n('shatter') < waves) return 'Many enemies froze and thawed again. Nothing broke them while they stood still.';
  if (of(blast) > 0.3 && n('anvil', 'packed') < waves) return 'Nothing held them in place while your blasts fell.';
  const kinds = new Set(rows.filter((r) => r.dealt > all * 0.08).map((r) => r.info.recipe.element));
  if (kinds.size < 2) return 'All your towers did the same thing. None of them finished what another had begun.';
  if (n('steam', 'flashfire', 'livewire', 'grounding', 'gauss', 'marked', 'ailing', 'cashin', 'bait', 'shatter') < waves) return 'Your towers fought side by side, but not together. None made the next one stronger.';
  if (!times.has('anvil') && !times.has('blackice') && !times.has('packed')) return 'The horde never had to stop or turn. The ground was on nobody\'s side.';
  return '';
}
