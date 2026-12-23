// How many sparks are due in this picture. Whatever is let off again and again goes by the time that passes in the battle, never by
// the picture: a fast screen would get many times the sparks of a slow one, and a battle that stands still would fill up with light.
/** `per60`: how many one picture lets off at sixty pictures a second (0.3: three in ten). None while time stands still; after a hitch at most a tenth of a second's worth */
export function due(per60: number, dt: number): number {
  const n = per60 * 60 * Math.min(Math.max(dt, 0), 0.1), whole = Math.floor(n);
  return whole + (Math.random() < n - whole ? 1 : 0);
}
