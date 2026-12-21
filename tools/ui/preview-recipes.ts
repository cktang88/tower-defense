import type { Recipe } from '../../src/sim/components';
// a few varied blueprints so the rack, tower panel and analytics show different icons
export const DEFAULT_RECIPES: Recipe[] = [
  { delivery: 'bolt', element: 'fire', mods: ['split', 'chain'], when: 'kill', what: 'nova' },
  { delivery: 'cannon', element: 'frost', mods: ['explosive'], when: 'none', what: 'recast' },
  { delivery: 'arc', element: 'lightning', mods: ['bounce', 'rapid'], when: 'crit', what: 'chain' },
  { delivery: 'beam', element: 'arcane', mods: ['orbit'], when: 'none', what: 'recast' },
  { delivery: 'nova', element: 'poison', mods: ['lingering'], when: 'timer', what: 'singularity' },
  { delivery: 'meteor', element: 'gravity', mods: ['giant', 'vortex'], when: 'none', what: 'recast' },
] as Recipe[];
