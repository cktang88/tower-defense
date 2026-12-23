// The speed test's answer in plain words: what is slow, and what would help most. Numbers only, so tests can check it (tests/verdict.test.ts).

/** one zoom of the test, milliseconds a frame (middle of all frames) */
export interface Seen {
  zoom: number;
  /** as the screen shows it: from picture to picture, and the slowest twentieth. 0: not measured (the window was hidden) */
  gap: number; gap95: number;
  /** frame by frame, nothing overlapping: our own code, and the graphics card after it */
  code: number; card: number;
  /** what leaving a part out saves, ms, whole frame */
  saves: [string, number][];
}
/** 60 pictures a second */
export const BEAT = 1000 / 60;
const f = (v: number): string => v.toFixed(1);

/** the three shares of a shown picture. What neither our code nor the card explains is waiting: for the screen's beat, or the browser. */
export function shares(s: Seen): { code: number; card: number; wait: number } {
  return { code: s.code, card: s.card, wait: Math.max(0, s.gap - Math.max(s.code, s.card)) };
}
export function verdict(s: Seen): string {
  const { wait } = shares(s), out: string[] = [];
  const slowest = Math.max(s.code, s.card), late = s.gap > BEAT * 1.15;
  const who = s.card > s.code * 1.5 ? 'the graphics card' : s.code > s.card * 1.5 ? 'our own code' : 'both the graphics card and our own code';
  if (s.gap > 0) out.push(`${Math.round(1000 / s.gap)} pictures a second on the screen (${f(s.gap)} ms each, slowest twentieth ${f(s.gap95)})`);
  if (!late && s.gap > 0) out.push(`fast enough; closest to its limit: ${who}`);
  else if (slowest < s.gap * 0.6 && s.gap > 0) out.push('SLOW BECAUSE OF WAITING: neither our code nor the card fills the time (browser, screen, energy saving or another program)');
  else out.push(late || s.code + s.card > BEAT ? `SLOW BECAUSE OF ${who.toUpperCase()}` : `fast enough by itself; closest to its limit: ${who}`);
  out.push(`graphics card ${f(s.card)} ms, our own code ${f(s.code)} ms${s.gap > 0 ? `, waiting for neither ${f(wait)} ms` : ''}`);
  const top = s.saves.filter((x) => x[1] > 0.5).sort((a, b) => b[1] - a[1]).slice(0, 4);
  if (top.length) out.push(`dearest parts: ${top.map(([k, v]) => `${k} ${f(v)}`).join(', ')} ms`);
  return `ZOOM ${s.zoom}: ${out.join('; ')}`;
}

/** "Chrome 159 on Mac" from the long line browsers send */
export function browser(ua: string): string {
  const pick = [['Edge', /Edg\/(\d+)/], ['Opera', /OPR\/(\d+)/], ['Firefox', /Firefox\/(\d+)/], ['Chrome', /(?:Chrome|CriOS)\/(\d+)/], ['Safari', /Version\/(\d+[.\d]*).*Safari/]] as const;
  const b = pick.map(([n, r]) => [n, ua.match(r)?.[1]] as const).find((x) => x[1]);
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : 'an unknown system';
  return b ? `${b[0]} ${b[1]} on ${os}` : `an unknown browser on ${os}`;
}
