// FX showcase: drives fake projectiles / fields / beams / events through FxRenderer.frame().
// ?scene=all|gatling|orbs|blackhole|frost|poison|beam|meteor|quake  ?t=SECONDS (fast-forward before first render)
// ?step=SECONDS (fixed sim step per rendered frame, for slow headless capture)  ?fast=1 (no rollshade/post)
// ?budget=0|1|2  ?cam=x,y,z,tx,ty,tz
import * as THREE from 'three/webgpu';
import { color, mx_fractal_noise_float, positionWorld, vec3, mix, smoothstep } from 'three/tsl';
import { createEngine } from '../src/render/engine';
import { FxRenderer } from '../src/render/fx';
import type { Projectile, Field, BeamDraw, FxEvent, DamageNumber } from '../src/sim/types';
import type { ElementId } from '../src/sim/components';

const q = new URLSearchParams(location.search);
const sceneName = q.get('scene') || 'all';
const fastForward = Number(q.get('t') || 0);
const fixedStep = Number(q.get('step') || 0);

const engine = await createEngine(document.getElementById('app')!);
const { scene, camera } = engine;
scene.background = new THREE.Color(0x0d0f14);
scene.fog = new THREE.Fog(0x0d0f14, 70, 170);

// ---- ground + lights ----
const groundMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
const n = mx_fractal_noise_float(positionWorld.mul(0.12), 4, 2.0, 0.5);
const n2 = mx_fractal_noise_float(positionWorld.mul(0.8), 2, 2.0, 0.5);
const road = smoothstep(3.2, 2.2, positionWorld.z.sub(positionWorld.x.mul(0.15)).abs());
groundMat.colorNode = mix(mix(color(0x23211d), color(0x2e2a22), n.mul(0.5).add(0.5)), color(0x3a3329), road.mul(0.7)).mul(n2.mul(0.15).add(0.9));
const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), groundMat);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
scene.add(new THREE.HemisphereLight(0x6a7890, 0x1a1410, 0.9));
const moon = new THREE.DirectionalLight(0xffd9a8, 1.4);
moon.position.set(-30, 50, 20);
scene.add(moon);
void vec3;

// ---- dummy horde (capsules) for scale ----
const DUMMIES = 260;
const dummyMat = new THREE.MeshStandardNodeMaterial({ color: 0x4a5a3a, roughness: 0.8 });
const dummies = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.35, 0.55, 3, 8), dummyMat, DUMMIES);
dummies.count = 0;
scene.add(dummies);
const dm = new THREE.Matrix4(), dq = new THREE.Quaternion(), dv = new THREE.Vector3(), ds = new THREE.Vector3(1, 1, 1), de = new THREE.Euler();
interface Dummy { x: number; y: number; z: number; ox: number; oz: number; spin: number; alive: boolean; respawn: number }
const horde: Dummy[] = [];
function setDummies() {
  let i = 0;
  for (const d of horde) {
    if (!d.alive || i >= DUMMIES) continue;
    de.set(d.spin, 0, d.spin * 0.7);
    dq.setFromEuler(de);
    dm.compose(dv.set(d.x, d.y + 0.65, d.z), dq, ds);
    dummies.setMatrixAt(i++, dm);
  }
  dummies.count = i;
  dummies.instanceMatrix.needsUpdate = true;
}
function spawnHorde(cx: number, cz: number, w: number, d: number, count: number) {
  for (let i = 0; i < count; i++) {
    const x = cx + (Math.random() - 0.5) * w, z = cz + (Math.random() - 0.5) * d;
    horde.push({ x, y: 0, z, ox: x, oz: z, spin: 0, alive: true, respawn: 0 });
  }
}

const fx = new FxRenderer(engine);
for (const name of (q.get('hide') || '').split(',')) { const o = name && scene.getObjectByName('fx-' + name); if (o) o.visible = false; }
fx.setBudget((Number(q.get('budget') || 0) as 0 | 1 | 2));

// ---- fake sim state ----
const projectiles: Projectile[] = [];
const fields: Field[] = [];
let beams: BeamDraw[] = [];
let events: FxEvent[] = [];
let numbers: DamageNumber[] = [];
const P = (o: Partial<Projectile>): Projectile => Object.assign({
  active: true, element: 'fire', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0.5, life: 5, age: 0, kind: 'orb', gen: 0, towerId: 0, px: 0, py: 0, pz: 0,
} as Projectile, o);
function fire(p: Projectile) {
  const slot = projectiles.find((x) => !x.active);
  if (slot) Object.assign(slot, p); else projectiles.push(p);
}
function field(kind: Field['kind'], element: ElementId, x: number, z: number, radius: number, life: number) {
  const f: Field = { active: true, kind, element, x, y: 0, z, radius, life, maxLife: life, towerId: 0 };
  const slot = fields.findIndex((q2) => !q2.active);
  if (slot >= 0) fields[slot] = f; else fields.push(f);
}
function nearestDummy(x: number, z: number, maxD = 6): Dummy | null {
  let best: Dummy | null = null, bd = maxD * maxD;
  for (const d of horde) { if (!d.alive) continue; const q2 = (d.x - x) ** 2 + (d.z - z) ** 2; if (q2 < bd) { bd = q2; best = d; } }
  return best;
}
function dmg(x: number, y: number, z: number, amount: number, el: ElementId, crit = Math.random() < 0.12) {
  numbers.push({ x, y, z, amount: crit ? amount * 3 : amount, crit, element: el });
}
function kill(d: Dummy, el: ElementId, frozen = false) {
  d.alive = false; d.respawn = 2 + Math.random() * 2;
  if (frozen) events.push({ t: 'shatter', x: d.x, y: d.y, z: d.z, scale: 1 });
  else events.push({ t: 'death', x: d.x, y: d.y, z: d.z, type: Math.floor(Math.random() * 3), element: el, scale: 1 });
  if (Math.random() < 0.4) events.push({ t: 'gold', x: d.x, y: d.y, z: d.z, amount: 1 + Math.floor(Math.random() * 4) });
}

type Scene = { setup(): void; tick(t: number, dt: number): void; cam: [number, number, number, number, number, number] };
const timers: Record<string, number> = {};
function every(key: string, period: number, dt: number, fn: () => void) {
  timers[key] = (timers[key] ?? Math.random() * period) - dt;
  while (timers[key] <= 0) { timers[key] += period; fn(); }
}

// gatling: two towers hosing lightning bolts into a goblin column; crits chain arcs
function gatling(ox: number, oz: number): Scene {
  const towers = [{ x: ox - 16, z: oz + 6 }, { x: ox - 14, z: oz - 6 }];
  return {
    cam: [ox - 2, 30, oz + 34, ox + 1, 0, oz],
    setup() { spawnHorde(ox + 10, oz, 10, 14, 60); },
    tick(_t, dt) {
      for (const [i, tw] of towers.entries()) {
        every('g' + i, 1 / 16, dt, () => {
          const target = horde.filter((d) => d.alive && Math.abs(d.x - (ox + 10)) < 8)[Math.floor(Math.random() * 30)] ?? { x: ox + 10, z: oz };
          const sx = tw.x, sy = 6, sz = tw.z;
          const dx = target.x - sx, dy = 0.8 - sy, dz = target.z - sz; const l = Math.hypot(dx, dy, dz);
          const sp = 46;
          fire(P({ kind: 'bolt', element: 'lightning', x: sx, y: sy, z: sz, px: sx, py: sy, pz: sz, vx: dx / l * sp, vy: dy / l * sp, vz: dz / l * sp, size: 0.16, life: l / sp }));
          events.push({ t: 'muzzle', towerId: i, x: sx, y: sy, z: sz, element: 'lightning', delivery: 'bolt' });
        });
      }
    },
  };
}

// orbs: cannons lob flaming orbs that split 3-ways recursively on impact
function orbs(ox: number, oz: number): Scene {
  return {
    cam: [ox, 30, oz + 34, ox + 2, 0, oz - 1],
    setup() { spawnHorde(ox + 6, oz, 14, 12, 50); },
    tick(_t, dt) {
      every('orb', 0.85, dt, () => {
        const sx = ox - 14, sy = 7, sz = oz + (Math.random() - 0.5) * 6;
        const tx = ox + 4 + Math.random() * 8, tz = oz + (Math.random() - 0.5) * 8;
        const T = 1.3, g = 22;
        fire(P({ kind: 'orb', element: Math.random() < 0.8 ? 'fire' : 'arcane', element2: 'fire', x: sx, y: sy, z: sz, px: sx, py: sy, pz: sz, vx: (tx - sx) / T, vy: (0 - sy) / T + 0.5 * g * T, vz: (tz - sz) / T, size: 0.7, life: 9, gen: 0 }));
        events.push({ t: 'muzzle', towerId: 0, x: sx, y: sy, z: sz, element: 'fire', delivery: 'cannon' });
      });
    },
  };
}

// black hole: singularity + gravity orbs feeding it, dummies lifted and spiralling in
function blackhole(ox: number, oz: number): Scene {
  let bh: Field | null = null;
  return {
    cam: [ox, 24, oz + 26, ox, 1.5, oz],
    setup() { spawnHorde(ox, oz, 22, 18, 70); },
    tick(_t, dt) {
      if (!bh || !bh.active) {
        field('singularity', 'gravity', ox, oz, 9, 6);
        bh = fields.find((f) => f.kind === 'singularity' && f.active && f.x === ox) ?? null;
        events.push({ t: 'explode', x: ox, y: 0.5, z: oz, element: 'gravity', radius: 4 });
      }
      every('gorb', 0.7, dt, () => {
        const sx = ox - 15, sy = 6, sz = oz + 8;
        const T = 1.0;
        fire(P({ kind: 'orb', element: 'gravity', x: sx, y: sy, z: sz, px: sx, py: sy, pz: sz, vx: (ox + (Math.random() - 0.5) * 4 - sx) / T, vy: (0 - sy) / T + 11, vz: (oz - sz) / T, size: 0.55, life: 9 }));
      });
      // drag dummies: spiral in, lifted
      if (bh && bh.active) {
        for (const d of horde) {
          if (!d.alive) continue;
          const dx = ox - d.x, dz = oz - d.z, r = Math.hypot(dx, dz);
          if (r > bh.radius * 1.4) continue;
          const pull = 6 / Math.max(1, r);
          d.x += (dx / r * pull * 1.2 - dz / r * 3) * dt;
          d.z += (dz / r * pull * 1.2 + dx / r * 3) * dt;
          d.y = Math.min(4, d.y + dt * (r < bh.radius ? 2.5 : 0));
          d.spin += dt * 4;
          if (r < 1.5) { kill(d, 'gravity'); }
        }
      }
    },
  };
}

// frost: shards spray, ice fields, shatter chain reaction rippling outwards
function frost(ox: number, oz: number): Scene {
  return {
    cam: [ox, 28, oz + 30, ox, 0, oz],
    setup() { spawnHorde(ox, oz, 18, 14, 70); field('ice', 'frost', ox - 3, oz + 2, 6, 99); },
    tick(t, dt) {
      every('shard', 1 / 10, dt, () => {
        const sx = ox - 14, sy = 5, sz = oz - 4;
        const a = Math.random() * 0.9 - 0.45, sp = 30;
        const dirx = Math.cos(a), dirz = Math.sin(a);
        fire(P({ kind: 'shard', element: 'frost', x: sx, y: sy, z: sz, px: sx, py: sy, pz: sz, vx: dirx * sp, vy: -2.5, vz: dirz * sp, size: 0.3, life: 0.75 }));
      });
      every('chain', 2.6, dt, () => {
        // chain reaction: shatter waves expanding from a seed point
        const cx = ox + (Math.random() - 0.5) * 6, cz = oz + (Math.random() - 0.5) * 4;
        chainQueue.push({ x: cx, z: cz, at: t, gen: 0 });
        events.push({ t: 'nova', x: cx, y: 0, z: cz, radius: 5, element: 'frost' });
      });
      for (let i = chainQueue.length - 1; i >= 0; i--) {
        const c = chainQueue[i];
        if (t < c.at) continue;
        chainQueue.splice(i, 1);
        events.push({ t: 'shatter', x: c.x, y: 0, z: c.z, scale: 1.2 });
        const d = nearestDummy(c.x, c.z, 2); if (d) d.alive = false, d.respawn = 3;
        dmg(c.x, 1, c.z, 40 + Math.random() * 30, 'frost');
        if (c.gen < 4) for (let k = 0; k < 2; k++) {
          const a = Math.random() * 6.28, r = 2.2 + Math.random() * 1.5;
          chainQueue.push({ x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r, at: t + 0.12 + Math.random() * 0.1, gen: c.gen + 1 });
        }
      }
    },
  };
}
const chainQueue: { x: number; z: number; at: number; gen: number }[] = [];

// poison: venom clouds, lobbed globs, poison novas
function poison(ox: number, oz: number): Scene {
  return {
    cam: [ox, 26, oz + 28, ox, 0, oz],
    setup() { spawnHorde(ox, oz, 18, 14, 50); field('venom', 'poison', ox - 4, oz, 5, 99); field('venom', 'poison', ox + 5, oz + 3, 4, 99); field('static', 'lightning', ox + 3, oz - 5, 4, 99); },
    tick(_t, dt) {
      every('glob', 0.9, dt, () => {
        const sx = ox - 14, sy = 6, sz = oz + 6;
        const tx = ox + (Math.random() - 0.5) * 12, tz = oz + (Math.random() - 0.5) * 8, T = 1.1, g = 22;
        fire(P({ kind: 'orb', element: 'poison', x: sx, y: sy, z: sz, px: sx, py: sy, pz: sz, vx: (tx - sx) / T, vy: (0 - sy) / T + 0.5 * g * T, vz: (tz - sz) / T, size: 0.5, life: 9 }));
      });
      every('pnova', 3, dt, () => events.push({ t: 'nova', x: ox + 6, y: 0, z: oz - 2, radius: 6, element: 'poison' }));
    },
  };
}

// beam: two focus lenses sweeping across the horde, leaving burning ground
function beam(ox: number, oz: number): Scene {
  return {
    cam: [ox, 28, oz + 30, ox + 2, 0, oz],
    setup() { spawnHorde(ox + 6, oz, 12, 16, 60); },
    tick(t) {
      const sweeps: [ElementId, number, number, number][] = [['fire', -14, 5, 0], ['arcane', -12, -6, 2.1]];
      for (const [el, sx, sz, ph] of sweeps) {
        const a = Math.sin(t * 0.7 + ph) * 0.55;
        const tx = ox + 4 + sx * -0.3 + Math.cos(a) * 2, tz = oz + Math.sin(a) * 12 + sz * 0.6;
        const ramp = 0.6 + 0.4 * Math.sin(t * 2 + ph);
        beams.push({ x0: ox + sx, y0: 7, z0: oz + sz, x1: tx, y1: 0.9, z1: tz, width: 0.3 + ramp * 0.25, element: el, intensity: 0.7 + ramp * 0.6 });
        every('bdmg' + el, 0.12, 1 / 60, () => dmg(tx, 1, tz, 12 + ramp * 20, el));
        every('burn' + el, 0.5, 1 / 60, () => { if (el === 'fire') field('burn', 'fire', tx, tz, 2.4, 3); });
        const d = nearestDummy(tx, tz, 1.5); if (d && Math.random() < 0.05) kill(d, el);
      }
    },
  };
}

// meteor: rain of warned meteors + a rollshade cast when available
function meteor(ox: number, oz: number): Scene {
  return {
    cam: [ox, 32, oz + 36, ox, 0, oz - 2],
    setup() { spawnHorde(ox, oz, 22, 16, 80); },
    tick(_t, dt) {
      every('met', 0.9, dt, () => {
        const el: ElementId = Math.random() < 0.7 ? 'fire' : Math.random() < 0.5 ? 'frost' : 'arcane';
        events.push({ t: 'meteorWarn', x: ox + (Math.random() - 0.5) * 18, y: 0, z: oz + (Math.random() - 0.5) * 12, radius: 3 + Math.random() * 3, delay: 1.2, element: el });
      });
      every('cast', 4.5, dt, () => events.push({ t: 'cast', spell: 'meteor', element: 'fire', x0: ox - 12, y0: 8, z0: oz + 8, x1: ox + 4, y1: 0, z1: oz - 2, power: 2 }));
    },
  };
}

// quake: golem earth slams (quake events) + a leak at the gate
function quake(ox: number, oz: number): Scene {
  return {
    cam: [ox, 30, oz + 30, ox, 0, oz],
    setup() { spawnHorde(ox, oz, 20, 14, 50); },
    tick(_t, dt) {
      every('qk', 2.2, dt, () => events.push({ t: 'quake', x: ox + (Math.random() - 0.5) * 8, y: 0, z: oz + (Math.random() - 0.5) * 6, radius: 7 + Math.random() * 3 }));
      every('lk', 3.1, dt, () => events.push({ t: 'leak', x: ox + 14, y: 0, z: oz - 6, lives: 18 }));
    },
  };
}

// test grid: every decal kind, sprite shape and particle mode, for isolating shader issues
function grid(): Scene {
  const fxAny = fx as unknown as Record<string, { add: (...a: number[]) => void; emit: (...a: number[]) => void }>;
  return {
    cam: [0, 40, 34, 0, 0, 0],
    setup() { fx.debugHook = () => this.tick(simTime, 0); },
    tick(t, dt) {
      if (dt > 0) return;
      const gd = fxAny.glowDecals, dd = fxAny.darkDecals, sp = fxAny.sprites;
      for (let k = 0; k < 10; k++) gd.add(-22 + k * 5, 0.05, -10, 2.2, 1, 0.5, 0.15, 1.2, 9 - k, (t * 0.5) % 1, 0, 0.3);
      for (let k = 0; k < 4; k++) dd.add(-22 + k * 5, 0.05, -4, 2.2, 0.3, 0.05, 0.05, 1, k, 0, 0, 0.3);
      for (let k = 0; k < 8; k++) sp.add(-22 + k * 6, 3, 3, 3, 0.4, 0.6, 1, 1.2, k, 6, k === 2 ? 1.6 : 1, 0.3);
      const pa = fxAny.add, pl = fxAny.alpha;
      if (Math.random() < 0.3) for (let k = 0; k < 5; k++) pa.emit(-22 + k * 5, 6, 10, 0, 0.2, 0, 1.5, 1.6, 1.6, 0, 1, 1, 0.5, 0.2, 1, k, k === 0 ? 0.3 : 0);
      if (Math.random() < 0.3) for (let k = 0; k < 5; k++) pl.emit(5 + k * 5, 6, 10, 0, 0.2, 0, 1.5, 1.6, 1.6, 0, 1, 0.8, 0.6, 0.4, 1, k, k === 3 ? 0.3 : 0);
    },
  };
}

// misc: every death type, shatter, gold, level-up, overheat, leak, nova, muzzles
function misc(): Scene {
  fx.towerLookup = (id) => ({ x: -10 + id * 10, y: 0, z: -8, muzzleY: 6 });
  return {
    cam: [0, 26, 26, 0, 0, -2],
    setup() {
      for (let k = 0; k < 4; k++) fire(P({ kind: 'mine', element: (['arcane', 'fire', 'frost', 'poison'] as ElementId[])[k], x: -6 + k * 3, y: 0.1, z: 9, size: 0.5, life: 999 }));
      for (let k = 0; k < 3; k++) fire(P({ kind: 'familiar', element: (['fire', 'frost', 'arcane'] as ElementId[])[k], x: 8 + k * 2.5, y: 1.5, z: 8, vx: 0.01, size: 0.5, life: 999 }));
    },
    tick(_t, dt) {
      every('deaths', 0.6, dt, () => {
        for (let k = 0; k < 10; k++) {
          const el: ElementId = (['fire', 'frost', 'lightning', 'gravity', 'poison', 'arcane', 'gold'] as ElementId[])[k % 7];
          events.push({ t: 'death', x: -18 + k * 4, y: 0, z: 4, type: k, element: el, scale: 1 });
        }
      });
      every('shat', 0.9, dt, () => events.push({ t: 'shatter', x: -14 + Math.random() * 6, y: 0, z: -2, scale: 1.3 }));
      every('fell', 0.5, dt, () => events.push({ t: 'death', x: 14, y: 0, z: -2, type: 0, element: 'gravity', scale: 1, fell: true }));
      every('gold', 0.7, dt, () => events.push({ t: 'gold', x: -4, y: 0, z: -2, amount: 1 + Math.floor(Math.random() * 30) }));
      every('lvl', 2.5, dt, () => events.push({ t: 'levelup', towerId: 0 }));
      every('ovh', 3.0, dt, () => events.push({ t: 'overheat', towerId: 1, x: 0, y: 0, z: -10 }));
      every('leak', 3.5, dt, () => events.push({ t: 'leak', x: 10, y: 0, z: -12, lives: 3 }));
      every('nova', 1.7, dt, () => events.push({ t: 'nova', x: 6, y: 0, z: -2, radius: 4, element: 'arcane' }));
      every('mz', 0.25, dt, () => {
        const d = (['bolt', 'cannon', 'beam', 'arc', 'nova', 'mine', 'summon', 'meteor'] as const);
        d.forEach((dl, k) => events.push({ t: 'muzzle', towerId: k, x: -14 + k * 4, y: 6, z: -14, element: 'fire', delivery: dl }));
      });
    },
  };
}

// stress: thousands of projectiles + explosions to measure FxRenderer.frame() CPU cost
function stress(n: number): Scene {
  return {
    cam: [0, 70, 60, 0, 0, 0],
    setup() {},
    tick(_t, dt) {
      const alive = projectiles.filter((p) => p.active).length;
      for (let k = alive; k < n; k++) {
        const kind = k % 5 === 0 ? 'orb' : k % 7 === 0 ? 'shard' : 'bolt';
        const el: ElementId = (['fire', 'frost', 'lightning', 'gravity', 'poison', 'arcane', 'gold'] as ElementId[])[k % 7];
        const x = (Math.random() - 0.5) * 80, z = (Math.random() - 0.5) * 60;
        const a = Math.random() * 6.28;
        fire(P({ kind, element: el, x, y: 4, z, px: x, py: 4, pz: z, vx: Math.cos(a) * 30, vy: kind === 'orb' ? 8 : -1, vz: Math.sin(a) * 30, size: kind === 'orb' ? 0.5 : 0.2, life: 1 + Math.random(), gen: 3 }));
      }
      every('sx', 1 / 40, dt, () => events.push({ t: 'explode', x: (Math.random() - 0.5) * 80, y: 0, z: (Math.random() - 0.5) * 60, element: 'fire', radius: 3 }));
      every('sd', 1 / 200, dt, () => events.push({ t: 'death', x: (Math.random() - 0.5) * 80, y: 0, z: (Math.random() - 0.5) * 60, type: Math.floor(Math.random() * 10), element: 'fire', scale: 1 }));
      every('sn', 1 / 300, dt, () => numbers.push({ x: (Math.random() - 0.5) * 80, y: 0, z: (Math.random() - 0.5) * 60, amount: 10 + Math.random() * 100, crit: Math.random() < 0.1, element: 'fire' }));
    },
  };
}

const scenes: Record<string, () => Scene[]> = {
  grid: () => [grid()],
  misc: () => [misc()],
  stress: () => [stress(Number(q.get('n') || 3000))],
  gatling: () => [gatling(0, 0)], orbs: () => [orbs(0, 0)], blackhole: () => [blackhole(0, 0)], frost: () => [frost(0, 0)],
  poison: () => [poison(0, 0)], beam: () => [beam(0, 0)], meteor: () => [meteor(0, 0)], quake: () => [quake(0, 0)],
  all: () => [gatling(-34, -16), orbs(0, -18), blackhole(34, -16), frost(-34, 14), poison(0, 14), meteor(34, 14), beam(0, 40)],
};
const active = (scenes[sceneName] ?? scenes.all)();
const camSpec = q.get('cam')?.split(',').map(Number);
const cam = camSpec && camSpec.length === 6 ? camSpec : sceneName === 'all' ? [0, 95, 75, 0, 0, 2] : active[0].cam;
camera.position.set(cam[0], cam[1], cam[2]);
const camTarget = new THREE.Vector3(cam[3], cam[4], cam[5]);
camera.lookAt(camTarget);
const camBase = camera.position.clone();
for (const s of active) s.setup();

// ---- fake projectile physics + impacts ----
function stepProjectiles(dt: number) {
  for (const p of projectiles) {
    if (!p.active) continue;
    p.px = p.x; p.py = p.y; p.pz = p.z;
    if (p.kind === 'orb') p.vy -= 22 * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.age += dt;
    const hitGround = p.y <= 0.3 && p.kind !== 'mine';
    if (p.age >= p.life || hitGround) {
      p.active = false;
      const y = Math.max(0, p.y);
      if (p.kind === 'orb') {
        const R = 1.2 + p.size * 3;
        events.push({ t: 'explode', x: p.x, y: 0, z: p.z, element: p.element, radius: R });
        dmg(p.x, 1, p.z, 60 * (p.gen === 0 ? 1 : 0.5 ** p.gen), p.element);
        for (const d of horde) if (d.alive && (d.x - p.x) ** 2 + (d.z - p.z) ** 2 < R * R * 0.5) kill(d, p.element);
        if (p.element === 'gravity') { /* feeds the hole */ }
        else if (p.gen < 3 && p.element !== 'poison') {
          for (let k = 0; k < 3; k++) {
            const a = Math.random() * 6.28, sp = 3 + Math.random() * 3;
            fire(P({ kind: 'orb', element: p.element, element2: p.element2, x: p.x, y: 0.5, z: p.z, px: p.x, py: 0.5, pz: p.z, vx: Math.cos(a) * sp, vy: 7 + Math.random() * 3, vz: Math.sin(a) * sp, size: p.size * 0.6, life: 9, gen: p.gen + 1 }));
          }
        }
        if (p.element === 'poison') { field('venom', 'poison', p.x, p.z, 3, 3); }
      } else if (p.kind === 'bolt') {
        events.push({ t: 'hit', x: p.x, y, z: p.z, element: p.element, size: 0.4, crit: Math.random() < 0.1 });
        dmg(p.x, 1, p.z, 7 + Math.random() * 4, p.element);
        const d = nearestDummy(p.x, p.z, 3);
        if (d && Math.random() < 0.25) {
          // chain arc to 2 more
          let from = d;
          for (let k = 0; k < 2; k++) {
            const to = horde[Math.floor(Math.random() * horde.length)];
            if (!to.alive || Math.hypot(to.x - from.x, to.z - from.z) > 7) continue;
            events.push({ t: 'arc', x0: from.x, y0: 1, z0: from.z, x1: to.x, y1: 1, z1: to.z, element: 'lightning' });
            dmg(to.x, 1, to.z, 5, 'lightning');
            from = to;
          }
          if (Math.random() < 0.3) kill(d, 'lightning');
        }
      } else if (p.kind === 'shard') {
        events.push({ t: 'hit', x: p.x, y, z: p.z, element: p.element, size: 0.5, crit: false });
        dmg(p.x, 1, p.z, 9, p.element);
      }
    }
  }
}

function stepHorde(dt: number) {
  for (const d of horde) {
    if (!d.alive) { d.respawn -= dt; if (d.respawn <= 0) { d.alive = true; d.x = d.ox; d.z = d.oz; d.y = 0; d.spin = 0; } continue; }
    if (d.y > 0 && !fields.some((f) => f.active && f.kind === 'singularity' && Math.hypot(f.x - d.x, f.z - d.z) < f.radius)) {
      d.y = Math.max(0, d.y - dt * 9); d.spin *= 0.9;
      if (d.y === 0) events.push({ t: 'land', x: d.x, y: 0, z: d.z, heavy: false });
    }
  }
}

let simTime = 0;
function simStep(dt: number) {
  simTime += dt;
  beams = []; events = []; numbers = [];
  for (const s of active) s.tick(simTime, dt);
  stepProjectiles(dt);
  stepHorde(dt);
  for (const f of fields) if (f.active) { f.life -= dt; if (f.life <= 0) f.active = false; }
  const t0 = performance.now();
  // ?boss=1: pretend a boss stands at the scene origin (boss clearance test)
  const bosses = q.get('boss') ? [{ x: active[0].cam[3], y: 0, z: active[0].cam[5], r: 2.5 }] : undefined;
  fx.frame({ projectiles, fields, beams, events, numbers, dt, time: simTime, bosses });
  frameMs = frameMs * 0.9 + (performance.now() - t0) * 0.1;
  (window as unknown as { __fxms: number }).__fxms = frameMs;
}
let frameMs = 0;

// fast-forward (no rendering) so screenshots land mid-action
for (let t = 0; t < fastForward; t += 1 / 30) simStep(1 / 30);
setDummies();

const hud = document.getElementById('hud')!;
let frames = 0, last = performance.now(), fpsT = 0, fpsN = 0, fps = 0;
engine.renderer.setAnimationLoop(() => {
  const now = performance.now();
  const realDt = Math.min(0.05, (now - last) / 1000); last = now;
  const dt = fixedStep || realDt;
  simStep(dt);
  setDummies();
  // camera shake from fx.shake
  const s = fx.shake * 0.35;
  camera.position.set(camBase.x + (Math.random() - 0.5) * s, camBase.y + (Math.random() - 0.5) * s, camBase.z + (Math.random() - 0.5) * s);
  camera.lookAt(camTarget);
  engine.render();
  frames++; fpsT += realDt; fpsN++;
  if (fpsT > 0.5) { fps = fpsN / fpsT; fpsT = 0; fpsN = 0; }
  hud.textContent = `scene=${sceneName} t=${simTime.toFixed(1)} fps=${fps.toFixed(0)} proj=${projectiles.filter((p) => p.active).length} fields=${fields.filter((f) => f.active).length} shake=${fx.shake.toFixed(2)} fxcpu=${frameMs.toFixed(2)}ms ${engine.fx ? 'rollshade' : 'fast'}`;
  if (frames === 2) (window as unknown as { __ready: boolean }).__ready = true;
});
