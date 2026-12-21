// Bit-exact, faster replacements for V8's Math.hypot (which is a slow variadic builtin).
// They follow V8's algorithm (scale by the max, Kahan-summed squares) so results match
// Math.hypot to the last bit in Node/Chrome; this keeps seeded runs reproducible.

export function hypot2(a: number, b: number): number {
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
