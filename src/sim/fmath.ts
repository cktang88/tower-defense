// Bit-exact, faster replacements for V8's Math.hypot (which is a slow variadic builtin).
// They follow V8's algorithm (scale by the max, Kahan-summed squares) so results match
// Math.hypot to the last bit in Node/Chrome; this keeps seeded runs reproducible.

export function hypot2(a: number, b: number): number {
  if (a < 0) a = -a; if (b < 0) b = -b;
  const t = a + b;
  // the larger one over itself is exactly 1, so one division does; zeroes, NaN and Infinity go the long way round
  if (t > 0 && t < Infinity) { if (a > b) { const q = b / a; return Math.sqrt(1 + q * q) * a; } const q = a / b; return Math.sqrt(q * q + 1) * b; }
  return oddHypot2(a, b);
}
function oddHypot2(a: number, b: number): number {
  a = Math.abs(a); b = Math.abs(b);
  if (a === Infinity || b === Infinity) return Infinity;
  const m = a > b ? a : b;
  if (a !== a || b !== b) return NaN;
  if (m === 0) return 0;
  const x = a / m, y = b / m;
  return Math.sqrt(x * x + y * y) * m;
}

export function hypot3(a: number, b: number, c: number): number {
  a = Math.abs(a); b = Math.abs(b); c = Math.abs(c);
  if (a === Infinity || b === Infinity || c === Infinity) return Infinity;
  if (a !== a || b !== b || c !== c) return NaN;
  let m = a > b ? a : b; if (c > m) m = c;
  if (m === 0) return 0;
  const x = a / m, y = b / m, z = c / m;
  let sum = x * x, comp = 0;
  let s2 = y * y - comp, pre = sum + s2; comp = (pre - sum) - s2; sum = pre;
  s2 = z * z - comp; pre = sum + s2; sum = pre;
  return Math.sqrt(sum) * m;
}

/**
 * Tells the engine that these fields will hold fractions. A field that has only ever held whole numbers is stored in another way, and
 * the first fraction in it changes the object's shape: every function that touches the object is then compiled anew, in the middle
 * of a battle. For the world and its towers, which all the hot code touches. The values stay as they are.
 */
export function asFractions<T extends object>(o: T, ...keys: (keyof T)[]): void {
  for (const k of keys) { const v = o[k]; if (typeof v !== 'number') continue; (o as Record<keyof T, unknown>)[k] = 0.5; o[k] = v; }
}
