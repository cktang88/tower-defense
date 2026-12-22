// First script on the page. Small on purpose: it runs the loading screen while the game's own code is still downloading.
import '@fontsource/cinzel/700.css';
import { LoadingScreen } from './load/screen';
import { fetchBytes, net } from './load/net';
import { CODE_SHARE } from './load/share';

/** the game's code files and their sizes in bytes, written into the page by the build (vite.config.ts) */
declare global { interface Window { __code?: [string, number][]; __screen?: LoadingScreen } }

const screen = (window.__screen = new LoadingScreen());
async function boot(): Promise<void> {
  const files = window.__code ?? [], total = files.reduce((a, f) => a + f[1], 0);
  screen.say('Heating the forge', 'Game code');
  if (total) {
    const tick = setInterval(() => screen.progress(CODE_SHARE * Math.min(1, net.bytes / total), `Game code, ${(Math.min(net.bytes, total) / 1e6).toFixed(1)} of ${(total / 1e6).toFixed(1)} MB`), 80);
    // into the browser's cache first, to count the bytes and to retry; import() then finds them there
    try { await Promise.all(files.map(([f]) => fetchBytes(f))); } finally { clearInterval(tick); }
  }
  screen.progress(CODE_SHARE);
  await import('./main');
}
boot().catch((e) => {
  console.error(e);
  screen.fail(net.failed.length ? 'The road to the Foundry is cut off' : 'The Foundry could not be lit', net.failed.length ? 'The game code could not be downloaded. Check the connection and try again.' : String(e?.message || e));
});
