// Downloads with retries. Every deferred asset comes through here, so the loading screen can say how much has arrived,
// that the connection is slow, or which file could not be fetched.

export const net = {
  /** bytes received so far, and files finished / asked for */
  bytes: 0, done: 0, asked: 0,
  /** downloads running now */
  active: 0,
  /** performance.now() of the last byte */
  lastByte: 0,
  /** files given up on after every retry: the game runs on their stand-ins */
  failed: [] as string[],
  /** every path asked for, in order (tests and the loading trace) */
  log: [] as string[],
};

/** waits between tries, ms */
export const RETRY_WAITS = [400, 1500, 4000];
/** a download that receives nothing for this long is started again */
export const STALL_MS = 15000;

const clock = (): number => performance.now();
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Fetch a file. Tries again when the connection drops or stalls; a missing file (404) fails at once. */
export async function fetchBytes(url: string, waits: readonly number[] = RETRY_WAITS): Promise<ArrayBuffer> {
  net.asked++; net.active++; net.log.push(url);
  try {
    for (let attempt = 0; ; attempt++) {
      try { const b = await once(url); net.done++; return b; }
      catch (e) {
        if ((e as { fatal?: boolean }).fatal || attempt >= waits.length) { net.failed.push(url); throw e; }
        await sleep(waits[attempt]);
      }
    }
  } finally { net.active--; }
}

async function once(url: string): Promise<ArrayBuffer> {
  const ac = new AbortController();
  let timer = setTimeout(() => ac.abort(), STALL_MS), got = 0;
  const alive = (n: number): void => { got += n; net.bytes += n; net.lastByte = clock(); clearTimeout(timer); timer = setTimeout(() => ac.abort(), STALL_MS); };
  try {
    const r = await fetch(url, { signal: ac.signal });
    if (!r.ok) throw Object.assign(new Error(`${url}: HTTP ${r.status}`), { fatal: r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429 });
    alive(0);
    if (!r.body) { const b = await r.arrayBuffer(); alive(b.byteLength); return b; }
    const parts: Uint8Array[] = [], rd = r.body.getReader();
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); alive(value.byteLength); }
    const out = new Uint8Array(got);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.byteLength; }
    return out.buffer;
  } catch (e) { net.bytes -= got; throw e; } finally { clearTimeout(timer); }
}
