// How far loading is, 0..1. Each step owns a share of the bar equal to its measured cost and can never move it by more;
// the bar never goes back. No DOM here (tests/progress.test.ts).

export interface StepDef {
  id: string;
  /** measured cost in milliseconds on the reference machine (docs/design/loading.md): only the ratios matter */
  cost: number;
}

export class Progress {
  private done = new Map<string, number>();
  private readonly share = new Map<string, number>();
  private shown = 0;
  constructor(readonly steps: readonly StepDef[]) {
    const sum = steps.reduce((a, s) => a + s.cost, 0) || 1;
    for (const s of steps) { this.share.set(s.id, s.cost / sum); this.done.set(s.id, 0); }
  }
  shareOf(id: string): number { return this.share.get(id) ?? 0; }
  /** a step is `f` of the way through (0..1); going back is ignored */
  set(id: string, f: number): number {
    const was = this.done.get(id);
    if (was !== undefined && f > was) this.done.set(id, Math.min(1, f));
    return this.value;
  }
  finish(id: string): number { return this.set(id, 1); }
  get value(): number {
    let v = 0;
    for (const [id, f] of this.done) v += f * this.share.get(id)!;
    return (this.shown = Math.max(this.shown, Math.min(1, v)));
  }
}

/** Step costs corrected by how long each took last time on this computer, so the bar moves evenly there too. */
export function paced<T extends StepDef>(steps: readonly T[], last: Record<string, number>): T[] {
  const known = steps.filter((s) => last[s.id] !== undefined);
  const want = known.reduce((a, s) => a + s.cost, 0), took = known.reduce((a, s) => a + last[s.id], 0);
  if (!known.length || !(took > 0)) return [...steps];
  // put the measurements on the scale of the built-in costs, and never stray more than four times from them
  return steps.map((s) => (last[s.id] === undefined ? s : { ...s, cost: Math.min(s.cost * 4, Math.max(s.cost / 4, (last[s.id] * want) / took)) }));
}
