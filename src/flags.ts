// URL flags: ?fast=1 (no post/rollshade/shadows, for headless tests), ?quality=low|high|ultra,
// ?seed=N, ?layout=N (map layout index, see MAP_LAYOUTS), ?wave=N (start at wave N), ?demo=NAME (auto-build a showcase), ?biome=barrows|frost|inferno,
// ?webgl=1 (force WebGL2 backend), ?nofx=1, ?noshadows=1, ?paused=1, ?cam=x,y,z,tx,ty,tz
const q = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
const b = (k: string) => q.get(k) === '1' || q.get(k) === 'true';

export const flags = {
  fast: b('fast'),
  /** ?perf=1: on-screen readout of the worst frame and what caused it (perf/readout.ts) */
  perf: b('perf') || b('bench'),
  /** ?bench=1: the game measures itself and shows results to copy (perf/bench.ts) */
  bench: b('bench'),
  quality: q.get('quality') || '',
  seed: Number(q.get('seed') || 0) || (b('bench') ? 3 : 0),
  layout: q.get('layout') !== null && Number.isFinite(Number(q.get('layout'))) ? Number(q.get('layout')) : undefined,
  wave: Number(q.get('wave') || 0) || (b('bench') ? 19 : 0),
  demo: q.get('demo') || '',
  biome: q.get('biome') || '',
  webgl: b('webgl'),
  nofx: b('nofx'),
  noshadows: b('noshadows'),
  paused: b('paused'),
  /** ?strata=1: the Corpse Strata prototype, in grey boxes (docs/design/new-dimension.md) */
  strata: b('strata'),
  cam: q.get('cam') || '',
  /** ?terrain=full: work the ground out anew for every pixel instead of painting it once per map */
  terrain: q.get('terrain') || '',
  /** ?fresh=1: play as if this were the first visit, without touching what is saved (nothing is saved while it is on) */
  fresh: b('fresh'),
  skipMenu: b('play') || b('bench') || !!q.get('demo') || (b('fast') && !b('fresh')), // a first visit begins at the title
  speed: Number(q.get('speed') || 1) || 1,
  /** ?procedural=1: keep the procedural horde meshes instead of the sculpted, mocap-driven models */
  procedural: b('procedural'),
  /** ?sculpt=all | ?sculpt=goblin,orc: which horde types use their sculpted model (default: the reviewed set) */
  sculpt: q.get('sculpt'),
};
