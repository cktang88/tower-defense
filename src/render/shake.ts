// Camera shake with a memory. A lone blast kicks the camera; the same blast twenty times a second is weather, and the
// view must hold still through it. Every jolt tires the camera, and it takes a few seconds of quiet to feel the next in full.
/** below this a jolt is routine (a critical hit, a small splash) and never moves the camera */
const ROUTINE = 0.05;
const TIRE = 1.6, REST = 5, CALM = 5.5;

export class Shake {
  /** 0..2, read by the camera rig */
  value = 0;
  private tired = 0;

  /** `rare`: a boss falling or a life lost, which always lands in full */
  jolt(amount: number, rare = false): void {
    if (amount < ROUTINE) return;
    const got = rare ? amount : amount * Math.max(0, 1 - this.tired);
    this.value = Math.min(rare ? 1.5 : Math.max(this.value, 0.7), this.value + got);
    this.tired = Math.min(1, this.tired + amount * TIRE);
  }

  update(dt: number): void {
    this.value = Math.max(0, this.value * Math.exp(-dt * CALM) - dt * 0.02);
    this.tired *= Math.exp(-dt / REST);
  }
}
