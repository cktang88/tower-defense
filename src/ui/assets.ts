/**
 * Absolute URL of the folder that holds `assets/`. Needed wherever a url() goes into a CSS custom property: the
 * browser resolves those against the stylesheet that uses them (assets/index-*.css in a build), not the page, so a
 * './assets/…' path turns into assets/assets/… and 404s.
 */
const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
export const ASSET_ROOT = typeof document === 'undefined' || !document.baseURI ? base : new URL(base, document.baseURI).href;
