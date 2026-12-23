// The way to ./screens.ts, which comes in as a download of its own once the title stands. Its functions keep their names here, so whoever
// calls them need not know; UI.bring() (ui.ts) sees to it that nothing calls them before they are there: a click waits, and so does a run.
import type { UiSting } from '../audio';
import type { HeatBy } from './summary';

export type Screens = typeof import('./screens');
let got: Screens | null = null, coming: Promise<Screens> | null = null;
export const screensHere = (): boolean => !!got;
/** at once, and only once; after a failed download the next call tries again */
export const loadScreens = (): Promise<Screens> => (coming ??= import('./screens').then((s) => (got = s)).catch((e) => { coming = null; throw e; }));

type Fn = { [K in keyof Screens]: Screens[K] extends (...a: never[]) => unknown ? K : never }[keyof Screens];
const late = <K extends Fn>(k: K): Screens[K] => ((...a: unknown[]) => {
  if (!got) throw new Error(`${k} before the screens are here`);
  return (got[k] as (...a: unknown[]) => unknown)(...a);
}) as Screens[K];

export const goalPlaqueHTML = late('goalPlaqueHTML');
export const chronicleHTML = late('chronicleHTML'), foundryHTML = late('foundryHTML'), handleMetaAct = late('handleMetaAct'), keystoneModalHTML = late('keystoneModalHTML'), metaTipHTML = late('metaTipHTML'), spendTab = late('spendTab');
export const campaignHTML = late('campaignHTML'), stepStop = late('stepStop'), levelEndHTML = late('levelEndHTML');
export const forgeAct = late('forgeAct'), forgeHTML = late('forgeHTML'), forgeKey = late('forgeKey'), openForge = late('openForge'), previewRecipe = late('previewRecipe'), unchanged = late('unchanged');
export const endHTML = late('endHTML'), rewardCardsHTML = late('rewardCardsHTML'), dangerHTML = late('dangerHTML'), settingsHTML = late('settingsHTML'), onSlide = late('onSlide');
export const doingHTML = late('doingHTML'), toggleDoing = late('toggleDoing'), showHomeland = late('showHomeland'), homelandPicture = late('homelandPicture'), hideHomeland = late('hideHomeland');
export const goHTML = late('goHTML'), wavePanelHTML = late('wavePanelHTML'), firstRunesHTML = late('firstRunesHTML');
/** asked every frame and on every key, also on the title */
export const homelandOpen = (): boolean => !!got?.homelandOpen();

// what stands in for the three that are asked before they are there: closed, silent, and deaf to every key. Whoever holds one of them types it
// as "the stand-in or the real one", so tsc refuses whatever the stand-in cannot do.
const no = (..._: unknown[]): boolean => false, nothing = (..._: unknown[]): void => {};
export const noReport = { open: false, holds: false, heatOn: false, heatBy: 'damage' as HeatBy, onTower: (_id: number): void => {}, render: nothing, begin: nothing, toggleHeat: nothing, act: no, key: no, tip: (..._: unknown[]) => '' };
export const noFx = { onSting: undefined as ((k: UiSting) => void) | undefined, scan: nothing, evolution: nothing };
export const noInspector = { open: false, weFroze: false, buried: false, follow: false, idx: -1, serial: 0, type: 0, close: nothing, inspect: nothing, update: nothing, focus: () => null, setLive: nothing, enter: no, portraitRect: () => null };
