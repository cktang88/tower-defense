// Everything the title can stand without, as one download: the screens behind its buttons and the big panels of a run.
// Only ./late.ts imports this file, and only with import(): a direct import from anywhere else puts it all back into the first download.
// the styles of a run stand here too, also those of modules that are in the first download
import './panels.css';
import './forge.css';
import './fit.css';
import './first-runes.css';
import './powerbar.css';
import './runes.css';
import './wave.css';
import './coach.css';
import './circuit.css';
import './air.css';
import './end.css';
import './danger.css';
import './goals.css';
import './collection.css';
import './settings.css';
import './voice.css';
import './combos.css';
import './edge.css';

export { goalPlaqueHTML } from './goals';
export { chronicleHTML, foundryHTML, handleMetaAct, keystoneModalHTML, metaTipHTML, spendTab } from './meta';
export { campaignHTML, levelEndHTML, stepStop } from './campaign';
export { forgeAct, forgeHTML, forgeKey, openForge, previewRecipe, unchanged } from './forge';
export { endHTML } from './end';
export { rewardCardsHTML, RewardFX } from './reward';
export { dangerHTML } from './danger';
export { settingsHTML, onSlide } from './settings';
export { Summary, doingHTML, toggleDoing } from './summary';
export { Inspector } from './inspector';
export { hideHomeland, homelandOpen, homelandPicture, showHomeland } from './homeland';
export { goHTML, wavePanelHTML } from './wave';
export { bagsFly, firstRunesHTML } from './first-runes';
import './small.css'; // last: what a phone does otherwise
