// Words as the Field Guide's search compares them.
export const norm = (x: string) => x.toLowerCase().replace(/[’']/g, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const split = (x: string) => norm(x).match(/[\p{L}\p{N}]+/gu) ?? [];
/** one form for slow, slows, slowed, slowing; armor and armour */
export const stem = (w: string) => { let x = w.replace(/our$/, 'or').replace(/our(s|ed)$/, 'or'); if (x.length > 4) x = x.replace(/(ies)$/, 'y').replace(/(ing|ed|es|s)$/, (e, _g, k) => (k >= 3 ? '' : e)); if (x.length > 4 && /([bdfgklmnprt])\1$/.test(x) && !/(ll|ss)$/.test(x)) x = x.slice(0, -1); return x.length > 3 ? x.replace(/e$/, '') : x; };
/** one or two slips: a letter wrong, missing, too many, or two swapped */
export function slips(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let p2: number[] = [], p = Array.from({ length: b.length + 1 }, (_, k) => k);
  for (let i = 1; i <= a.length; i++) {
    const c = [i]; let least = i;
    for (let j = 1; j <= b.length; j++) { let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1); c.push(v); least = Math.min(least, v); }
    if (least > most) return most + 1;
    p2 = p; p = c;
  }
  return p[b.length];
}
