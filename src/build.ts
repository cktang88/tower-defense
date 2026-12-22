// Which build is this, and is there a newer one? The browser may show a kept page for ten minutes after a release, so the page
// asks for a small file that is never kept (written by vite.config.ts) and compares.
declare const __BUILD__: { commit: string; time: string } | undefined;
export const BUILD = typeof __BUILD__ === 'undefined' ? { commit: 'development', time: '' } : __BUILD__;

/** the newer build's commit, or null when this is the newest (or nobody can tell) */
export async function newerBuild(): Promise<string | null> {
  if (BUILD.commit === 'development') return null;
  try {
    const r = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
    const v = r.ok ? ((await r.json()) as { commit?: string }).commit : null;
    return v && v !== BUILD.commit ? v : null;
  } catch { return null; }
}
/** load the page again under an address the browser has not kept */
export function reloadTo(commit: string): void {
  const u = new URL(location.href);
  u.searchParams.set('build', commit.slice(0, 8));
  location.replace(u.href);
}
