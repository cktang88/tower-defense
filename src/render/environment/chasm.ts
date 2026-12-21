// The gorge: glowing abyss layers (or a flowing lava river), rising mist / embers.
import * as THREE from 'three/webgpu';
import {
  float, vec2, vec3, vec4, uv, attribute, mix, sin, cos, pow, abs, fract, hash, instanceIndex, positionWorld, length,
} from 'three/tsl';
import { CHASM_FLOOR, type MapData } from '../../sim/map';
import type { Layout } from './layout';
import type { BiomeStyle } from './biomes';
import { nz, col, envTime, ss, chasmZNode, type N } from './tsl';

export interface ChasmParts {
  objects: THREE.Object3D[];
  dispose(): void;
}

/** Ribbon following the gorge at height y with half width hw(x). aV = 0..1 across, aLayer per ribbon. */
function ribbon(L: Layout, map: MapData, layers: { y: number; widen: number; layer: number }[]): THREE.BufferGeometry {
  const pos: number[] = [], av: number[] = [], al: number[] = [];
  const idx: number[] = [];
  const ACROSS = 6;
  for (const ly of layers) {
    const base = pos.length / 3;
    let cols = 0;
    for (let x = -97; x <= 97; x += 1) {
      const cz = map.chasmZ(x);
      const hw = L.chasmHalfWidth(x) - 1.5 + ly.widen;
      for (let j = 0; j <= ACROSS; j++) {
        const v = j / ACROSS;
        pos.push(x, ly.y, cz + (v * 2 - 1) * hw);
        av.push(v, (x + 97) / 194);
        al.push(ly.layer);
      }
      cols++;
    }
    for (let i = 0; i < cols - 1; i++) for (let j = 0; j < ACROSS; j++) {
      const a = base + i * (ACROSS + 1) + j, b = a + 1, c = a + ACROSS + 1, d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aUV', new THREE.Float32BufferAttribute(av, 2));
  g.setAttribute('aLayer', new THREE.Float32BufferAttribute(al, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

export function buildChasm(L: Layout, map: MapData, S: BiomeStyle): ChasmParts {
  const objects: THREE.Object3D[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const P: N = positionWorld;

  // ---------- lava river (inferno) or glowing abyss floor
  if (S.lava) {
    const g = ribbon(L, map, [{ y: CHASM_FLOOR + 3.2, widen: 2.5, layer: 0 }]);
    const m = new THREE.MeshStandardNodeMaterial();
    const flow: N = vec2(P.x.add(envTime.mul(1.6)), P.z);
    const warp: N = nz(P.xz.add(vec2(envTime.mul(0.7), 0)), 23).x.sub(0.5).mul(4);
    const crust: N = nz(flow.add(vec2(warp, warp.mul(0.5))), 9, 0.2);
    const crust2: N = nz(flow.mul(0.6).add(vec2(warp.mul(0.7), 3)), 17, 1.1);
    const heat: N = ss(0.03, 0.2, crust.y).mul(ss(0.02, 0.18, crust2.y)); // plates
    const glow: N = float(1).sub(heat);
    const pulse: N = sin(envTime.mul(2.1).add(crust.z.mul(20))).mul(0.15).add(0.9);
    const hot: N = mix(col(0xff3a08), col(0xffc860), pow(glow, float(3)));
    m.colorNode = mix(col(0x2a0c06), col(0x120808), crust.w).mul(heat);
    m.roughnessNode = float(0.7);
    m.emissiveNode = hot.mul(pow(glow, float(3)).mul(5).add(0.12)).mul(pulse).add(col(0xff2a00).mul(heat.mul(0.06)));
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'lava';
    mesh.receiveShadow = false;
    objects.push(mesh);
    geos.push(g); mats.push(m);
  }

  // ---------- additive glow / mist layers through the depth of the gorge
  {
    const layers = S.lava
      ? [{ y: CHASM_FLOOR + 5, widen: 3.5, layer: 1 }, { y: CHASM_FLOOR + 9, widen: 4.5, layer: 2 }, { y: CHASM_FLOOR + 14, widen: 5.5, layer: 3 }]
      : [{ y: CHASM_FLOOR + 2.5, widen: 2.0, layer: 0 }, { y: CHASM_FLOOR + 6, widen: 3.0, layer: 1 }, { y: CHASM_FLOOR + 10.5, widen: 4.2, layer: 2 },
        { y: CHASM_FLOOR + 15, widen: 5.2, layer: 3 }];
    const g = ribbon(L, map, layers);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    m.fog = false;
    const auv: N = attribute('aUV', 'vec2');
    const layer: N = attribute('aLayer', 'float');
    const across: N = sin(auv.x.mul(Math.PI));
    const drift: N = vec2(envTime.mul(layer.mul(0.4).add(0.6)), envTime.mul(0.25));
    const n1: N = nz(P.xz.add(drift).add(vec2(layer.mul(31), layer.mul(17))), 34, 0.5).x;
    const n2: N = nz(P.xz.sub(drift.mul(1.7)), 13, 1.9).x;
    const wisps: N = ss(0.3, 1.0, n1.mul(0.65).add(n2.mul(0.45))).pow(1.5);
    const fadeUp: N = pow(float(1).sub(layer.div(4)), float(1.6));
    const ends: N = ss(0.0, 0.04, auv.y).mul(ss(1.0, 0.96, auv.y));
    const base: N = mix(col(S.abyssB), col(S.abyssA).mul(2.5), layer.div(3).clamp(0, 1).mul(0.7));
    const floorGlow: N = layer.lessThan(0.5).select(float(0.9), float(0));
    const rift: N = pow(across, float(10)).mul(n2.mul(0.8).add(0.5)).mul(floorGlow).mul(2.2);
    const inten: N = wisps.mul(0.55).add(floorGlow.mul(n2.mul(0.6).add(0.15))).mul(pow(across, float(2))).add(rift).mul(fadeUp).mul(ends).mul(S.abyssIntensity * 0.24);
    m.colorNode = vec4(base.mul(inten), 1);
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'abyss-mist';
    mesh.renderOrder = 5;
    objects.push(mesh);
    geos.push(g); mats.push(m);
  }

  // ---------- rising particles: mist wisps (barrows/frost) or embers (inferno)
  {
    const COUNT = S.lava ? 1400 : 900;
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    m.fog = false;
    const i: N = instanceIndex.toFloat();
    const h1: N = hash(i), h2: N = hash(i.add(77.1)), h3: N = hash(i.add(191.7)), h4: N = hash(i.add(311.3));
    const x: N = h1.mul(188).sub(94);
    const cz: N = chasmZNode(x, map.seed);
    const speed: N = S.lava ? h4.mul(2.5).add(1.5) : h4.mul(0.6).add(0.35);
    const life: N = fract(envTime.mul(speed).div(26).add(h3));
    const rise = S.lava ? 30 : 24;
    const y: N = float(CHASM_FLOOR + 1).add(life.mul(rise));
    const wob: N = sin(envTime.mul(h2.mul(2).add(0.5)).add(h1.mul(40))).mul(S.lava ? 0.8 : 1.6);
    const spread: N = float(8).add(life.mul(4));
    m.positionNode = vec3(x.add(wob), y, cz.add(h2.sub(0.5).mul(2).mul(spread)).add(cos(envTime.mul(0.7).add(h3.mul(30))).mul(0.6)));
    const size: N = S.lava ? h4.mul(0.25).add(0.12).mul(float(1).sub(life.mul(0.6))) : h4.mul(3).add(2.5).mul(life.mul(1.2).add(0.6));
    m.scaleNode = vec2(size, size);
    const d: N = length(uv().sub(0.5)).mul(2);
    const soft: N = S.lava ? ss(1.0, 0.0, d).pow(2) : ss(1.0, 0.0, d).pow(2.5);
    const lifeFade: N = ss(0.0, 0.12, life).mul(ss(1.0, 0.55, life));
    const flick: N = S.lava ? sin(envTime.mul(13).add(h1.mul(70))).mul(0.3).add(0.8) : float(1);
    const inten = S.lava ? 6 : 0.11;
    const pc: N = S.lava ? mix(col(0xff5a10), col(0xffd080), h2) : col(S.particle);
    m.colorNode = vec4(pc.mul(soft).mul(lifeFade).mul(flick).mul(inten), 1);
    const sprite = new THREE.Sprite(m);
    (sprite as any).count = COUNT;
    sprite.frustumCulled = false;
    sprite.name = S.lava ? 'embers' : 'abyss-wisps';
    sprite.renderOrder = 6;
    objects.push(sprite);
    mats.push(m);
  }

  void abs; void fract;
  return {
    objects,
    dispose() { for (const g of geos) g.dispose(); for (const m of mats) m.dispose(); },
  };
}
