'use client';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import {
  BLOCK, CELL, CITY, FLOOR_H, GRID, PALMS, ROOMS, ROOM_H, SITE, STREET, STREET_Y, TOWER_OUT, addSolids, district,
  type Building, type Solid,
} from '../../lib/world';

// Cidade modular com as peças do Downtown City MegaKit (Quaternius, CC0): fachadas montadas
// peça a peça (2 m × 3 m), calçadas com meio-fio e mobiliário urbano. Tudo instanciado: uma
// InstancedMesh por (peça, material). As fachadas só existem nos quarteirões perto da câmera;
// longe, fica o prédio-caixa com janelas em shader (City.tsx), que também serve de miolo/telhado.

const KIT_URL = 'models/city-kit.glb';
export const preloadKit = () => useGLTF.preload(KIT_URL);

type Part = { geo: THREE.BufferGeometry; mat: THREE.Material };

// O GLB vem quantizado (atributos inteiros normalizados): converte para float antes de assar o nó
export function toFloat(g: THREE.BufferGeometry) {
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) {
    const src = a as THREE.BufferAttribute;
    const arr = new Float32Array(src.count * src.itemSize);
    for (let i = 0; i < src.count; i++) for (let k = 0; k < src.itemSize; k++) arr[i * src.itemSize + k] = src.getComponent(i, k);
    out.setAttribute(name, new THREE.BufferAttribute(arr, src.itemSize));
  }
  if (g.index) out.setIndex(g.index.clone());
  return out;
}

const interiorMats = new WeakSet<THREE.Material>();
// Vidro de verdade (só nos prédios com interior): bem claro, para ver o salão de fora
const glassMat = new THREE.MeshStandardMaterial({ color: '#a9cfe0', transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.4, depthWrite: false });

// Cada peça existe em duas versões: a comum (janela com interior falso, sem vidro) e a
// "#open" (vidro transparente e nada atrás), usada nos andares que têm interior.
function useKit() {
  const { scene } = useGLTF(KIT_URL);
  return useMemo(() => {
    scene.updateMatrixWorld(true);
    const kit = new Map<string, Part[]>();
    for (const piece of scene.children) {
      const parts: Part[] = [], open: Part[] = [];
      piece.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const geo = toFloat(m.geometry).applyMatrix4(m.matrixWorld);
        geo.computeBoundingSphere();
        const mat = m.material as THREE.MeshStandardMaterial;
        if (mat.name === 'MI_Glass') { open.push({ geo, mat: glassMat }); return; }
        if (mat.name !== 'MI_FakeInterior') open.push({ geo, mat });
        if (mat.name === 'MI_FakeInterior' && !interiorMats.has(mat)) {
          // cada janela tem a própria luz: a cor da instância tinge o emissivo
          interiorMats.add(mat);
          mat.emissiveIntensity = 1.15;
          mat.roughness = 0.15; mat.metalness = 0.3;
          mat.onBeforeCompile = (sh) => {
            sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>',
              '#include <emissivemap_fragment>\n#if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)\n totalEmissiveRadiance *= vColor.rgb;\n#endif');
          };
        }
        parts.push({ geo, mat });
      });
      kit.set(piece.name, parts);
      kit.set(piece.name + '#open', open);
    }
    return kit;
  }, [scene]);
}

// ---------------------------------------------------------------------------------------------
// Layout das fachadas (dados puros, determinístico)
// ---------------------------------------------------------------------------------------------
type Put = (piece: string, x: number, y: number, z: number, ry: number, sx?: number) => void;
// room: o térreo (pé-direito duplo) é um salão aberto, com vitrines de vidro e porta larga na frente
type Facaded = Building & { room?: boolean };

function mulberry(a: number) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const STYLE = {
  brick: { ground: 'Trim_FirstFloor_Window_001', door: 'DoorFrame_Trim', upper: ['Brick_Window_Square_Single', 'Brick_Window_Trim'], plain: 'Brick_Plain_3', cornice: 'Cornice_Trim_Center', col: 'Brick_CornerColumn', band: 'Brick_Ornament_Horizontal' },
  redwhite: { ground: 'Metal_FirstFloor_Window', door: 'DoorFrame_Metal_Single', upper: ['Brick_RedWhite_DoubleWindow', 'Brick_Inset_Window'], plain: 'Brick_Plain_3', cornice: 'Cornice_Brick_Center', col: 'Brick_CornerColumn', band: 'Brick_Ornament_Horizontal' },
  metal: { ground: 'Metal_FirstFloor_Window', door: 'DoorFrame_Metal_Single', upper: ['Metal_FullWindow', 'Metal_Window_Half'], plain: 'Metal_Plain_3', cornice: 'Cornice_Metal_Center', col: 'Metal_Column', band: null },
  trim: { ground: 'Trim_FirstFloor_Window_001', door: 'DoorFrame_Trim', upper: ['Trim_Window', 'Trim_Window'], plain: 'Trim_Plain_3', cornice: 'Cornice_Trim_Center', col: 'Trim_Column', band: null },
} as const;
const WIDE = new Set(['Brick_RedWhite_DoubleWindow', 'Brick_Inset_Window']); // peças de 4 m

const SIDE_RY = [0, Math.PI / 2, Math.PI, -Math.PI / 2];

function facade(b: Facaded, put: Put, rnd: () => number) {
  const S = STYLE[b.facade];
  const openFloors = b.room ? ROOM_H / FLOOR_H : 0;
  const tower = b.style === 'tower';
  const out = tower ? TOWER_OUT : 0; // nas torres, o embasamento fica por fora da caixa
  const upper = S.upper[b.hue < 0.3 ? 1 : 0];
  for (let k = 0; k < 4; k++) {
    const ry = SIDE_RY[k], c = Math.cos(ry), s = Math.sin(ry);
    const L = k % 2 === 0 ? b.w : b.d, D = (k % 2 === 0 ? b.d : b.w) / 2 + out;
    const n = Math.round(L / 2);
    // (t ao longo da fachada, y, profundidade) → mundo
    const door = Math.floor(n / 2);
    let open = false;
    const at = (piece: string, t: number, y: number, dz = 0) => put(open ? piece + '#open' : piece, b.x + t * c + (D + dz) * s, y, b.z - t * s + (D + dz) * c, ry);
    for (let f = 0; f < b.floors; f++) {
      const y = f * FLOOR_H;
      open = f < openFloors;
      for (let i = 0; i < n; i++) {
        const t = -L / 2 + 1 + 2 * i;
        if (f === 0) {
          if (b.room && k === 0 && (i === door - 1 || i === door)) {
            at('Metal_FirstFloor_Wall_1', t, 2.2); // verga sobre a porta de vidro (Interiors.tsx)
          } else if (i === door && k % 2 === 0) {
            at(S.door, t, y);
            if (S.door === 'DoorFrame_Metal_Single') at('Door_2', t + 0.5, y, -0.08);
          } else at(i === 0 || i === n - 1 ? (b.facade === 'metal' || b.facade === 'redwhite' ? 'Metal_FirstFloor_Wall' : 'Trim_FirstFloor_Wall') : S.ground, t, y);
          continue;
        }
        const edge = i === 0 || i === n - 1;
        if (WIDE.has(upper)) {
          // peças de 4 m em pares; sobra vira parede lisa
          const pairs = Math.floor(n / 2), lead = (n - pairs * 2) > 0 ? 1 : 0;
          if (i < lead) { at(S.plain, t, y); continue; }
          if ((i - lead) % 2 === 0 && i + 1 < n) at(upper, t + 1, y);
          continue;
        }
        const plain = edge || (upper === 'Brick_Window_Trim' && i % 2 === 1) || (b.facade === 'trim' && i % 3 === 2);
        if (plain) {
          at(S.plain, t, y);
          if (!tower && rnd() < 0.18) at('Prop_ACUnit', t + 0.2, y + 0.9);
        } else at(upper, t, y);
      }
    }
    // faixa ornamental sobre o térreo e cornija no topo
    open = false;
    for (let i = 0; i < n; i++) {
      const t = -L / 2 + 1 + 2 * i;
      if (S.band && b.floors > 2) at(S.band, t, FLOOR_H);
      at(S.cornice, t, b.floors * FLOOR_H);
    }
  }
  // colunas de canto
  const corners: [number, number, number][] = [[b.w / 2, b.d / 2, 0], [b.w / 2, -b.d / 2, Math.PI / 2], [-b.w / 2, -b.d / 2, Math.PI], [-b.w / 2, b.d / 2, -Math.PI / 2]];
  for (const [cx, cz, ry] of corners) {
    const ox = Math.sign(cx) * out, oz = Math.sign(cz) * out;
    for (let f = 0; f < b.floors; f++) {
      const part = f === 0 ? '_Bottom' : f === b.floors - 1 ? '_Top' : '_Center';
      put(S.col + part, b.x + cx + ox, f * FLOOR_H, b.z + cz + oz, ry);
    }
  }
}

// Calçadas (anel de 3 m com meio-fio) e mobiliário: iguais para todo quarteirão que não é praia
function streetscape(put: Put, rnd: () => number) {
  const T = 3, inner = BLOCK - 2 * T, n = Math.round(inner / T), step = inner / n;
  for (let gx = -GRID; gx <= GRID; gx++) for (let gz = -GRID; gz < GRID; gz++) {
    const cx = gx * CELL, cz = gz * CELL, e = BLOCK / 2 - T / 2;
    for (let k = 0; k < 4; k++) {
      const ry = SIDE_RY[k], c = Math.cos(ry), s = Math.sin(ry);
      const at = (piece: string, t: number, d: number, y = 0, sx = 1, r = ry) => put(piece, cx + t * c + d * s, y, cz - t * s + d * c, r, sx);
      for (let i = 0; i < n; i++) at('Sidewalk_Straight_3m', -inner / 2 + step / 2 + i * step, e, 0, step / T);
      at('Sidewalk_Corner_Round_3m', inner / 2 + T / 2, e);
      // balizadores na esquina e bueiro junto ao meio-fio
      for (const t of [inner / 2 - 1.2, inner / 2 + 0.3]) at('Prop_Bollard', t, BLOCK / 2 - 0.35);
      at('Prop_Drain', 0, BLOCK / 2 + 0.45, STREET_Y);
      if (district(gx, gz) === 'downtown' && rnd() < 0.7) at('Prop_Planter_Single', -inner / 4, e - 0.3);
    }
  }
  // faixas de pedestre nas esquinas e linha tracejada no meio das ruas (decalques do kit,
  // que já vêm um meio-fio abaixo do zero, na altura do asfalto)
  const ARM = STREET / 2 + 2.9;
  for (let i = -GRID - 1; i <= GRID; i++) for (let j = -GRID - 1; j < GRID; j++) {
    const X = i * CELL + CELL / 2, Z = j * CELL + CELL / 2;
    for (const t of [-5.4, 0, 5.4]) {
      put('Decal_Crosswalk', X + t, 0.012, Z - ARM, Math.PI / 2, 1.18);
      put('Decal_Crosswalk', X + t, 0.012, Z + ARM, Math.PI / 2, 1.18);
      put('Decal_Crosswalk', X - ARM, 0.012, Z + t, 0, 1.18);
      put('Decal_Crosswalk', X + ARM, 0.012, Z + t, 0, 1.18);
    }
    // meio das ruas: trechos de 6 m entre as faixas
    for (let k = -2; k <= 2; k++) {
      if (i < GRID) put('Decal_BrokenLine_Straight', X + CELL / 2 + k * 6.6, 0.012, Z, 0);
      if (j < GRID - 1) put('Decal_BrokenLine_Straight', X, 0.012, Z + CELL / 2 + k * 6.6, Math.PI / 2);
    }
  }
  // tampas de bueiro no meio das ruas
  for (let i = -GRID; i <= GRID; i++) for (let j = -GRID; j < GRID; j++) {
    put('Prop_ManholeCover', i * CELL + CELL / 2, STREET_Y + 0.005, j * CELL + 7, 0);
    put('Prop_ManholeCover', i * CELL - 9, STREET_Y + 0.005, j * CELL + CELL / 2, 0);
  }
  // canteiro na base das palmeiras que estão sobre a calçada
  for (const p of PALMS) {
    const lx = p.x - Math.round(p.x / CELL) * CELL, lz = p.z - Math.round(p.z / CELL) * CELL;
    const ax = Math.abs(lx), az = Math.abs(lz);
    if (Math.max(ax, az) > BLOCK / 2 || Math.max(ax, az) < BLOCK / 2 - T) continue;
    put('Sidewalk_Planter', p.x, 0, p.z, ax > az ? Math.PI / 2 : 0);
  }
}

// ---------------------------------------------------------------------------------------------
// Instâncias: matrizes agrupadas por peça e por quarteirão
// ---------------------------------------------------------------------------------------------
type Bucket = { m: number[]; c: number[] };
type Layout = Map<string, Map<string, Bucket>>; // peça → quarteirão → instâncias

// Peças no chão que barram o avatar além da caixa do prédio: colunas de canto (saem da quina),
// frades e floreiras. A colisão usa o contorno real da peça no kit.
const SOLID_PIECES = new Set([
  'Prop_Bollard', 'Prop_Planter_Single', 'Sidewalk_Planter',
  'Brick_CornerColumn_Bottom', 'Metal_Column_Bottom', 'Trim_Column_Bottom',
]);
type Placed = { piece: string; x: number; z: number; ry: number; sx: number };

function useKitSolids(placed: Placed[], kit: Map<string, Part[]>) {
  useEffect(() => {
    const bounds = new Map<string, THREE.Box3>();
    for (const name of SOLID_PIECES) {
      const b = new THREE.Box3();
      for (const { geo } of kit.get(name) ?? []) { geo.computeBoundingBox(); b.union(geo.boundingBox!); }
      bounds.set(name, b);
    }
    const list: Solid[] = placed.map(({ piece, x, z, ry, sx }) => {
      const b = bounds.get(piece)!, cx = ((b.min.x + b.max.x) / 2) * sx, cz = (b.min.z + b.max.z) / 2;
      const c = Math.cos(ry), s = Math.sin(ry);
      return { x: x + cx * c + cz * s, z: z - cx * s + cz * c, w: (b.max.x - b.min.x) * sx, d: b.max.z - b.min.z, ry };
    });
    return addSolids(list);
  }, [placed, kit]);
}

const blockKey = (x: number, z: number) => `${Math.round(x / CELL)},${Math.round(z / CELL)}`;

// Prédios dos marcos revestidos com as mesmas peças; ficam sempre visíveis (são poucos e são pontos de referência)
const ALWAYS = 'always';
const LANDMARK_BUILDINGS: Facaded[] = [
  { ...SITE.garage.house, floors: 2, facade: 'trim', style: 'loft', hue: 0.7, crown: 0 },
  ...ROOMS.map((r): Facaded => ({ ...r, style: 'loft', hue: r.facade === 'redwhite' ? 0.2 : 0.6, crown: 0, room: true })),
];
// luz de cada janela: maioria quente, algumas frias/neon e muitas apagadas
const WINDOW_LIGHTS = ['#ffd9a8', '#ffcf8a', '#ffe8c8', '#c8e6ff', '#ff9ad8', '#7fffe8', '#1c1c24', '#2a2632', '#16161c', '#5a4a40', '#ffd9a8', '#24202a'];

function buildLayout(kind: 'facades' | 'street') {
  const L: Layout = new Map(), solids: Placed[] = [];
  const o = new THREE.Object3D();
  const rnd = mulberry(kind === 'facades' ? 911 : 4242);
  const col = new THREE.Color();
  let group: string | null = null;
  const put: Put = (piece, x, y, z, ry, sx = 1) => {
    if (y < 0.5 && SOLID_PIECES.has(piece)) solids.push({ piece, x, z, ry, sx });
    o.position.set(x, y, z); o.rotation.set(0, ry, 0); o.scale.set(sx, 1, 1); o.updateMatrix();
    let byBlock = L.get(piece); if (!byBlock) L.set(piece, (byBlock = new Map()));
    const key = group ?? (kind === 'facades' ? blockKey(x, z) : ALWAYS);
    let b = byBlock.get(key); if (!b) byBlock.set(key, (b = { m: [], c: [] }));
    b.m.push(...o.matrix.elements);
    col.set(WINDOW_LIGHTS[Math.floor(rnd() * WINDOW_LIGHTS.length)]);
    b.c.push(col.r, col.g, col.b);
  };
  if (kind === 'facades') {
    for (const b of CITY) facade(b, put, rnd);
    group = ALWAYS;
    for (const b of LANDMARK_BUILDINGS) facade(b, put, rnd);
  } else streetscape(put, rnd);
  return { layout: L, solids };
}

type Batch = { mesh: THREE.InstancedMesh; blocks: Map<string, Bucket> };

function useBatches(layout: Layout, kit: Map<string, Part[]>) {
  return useMemo(() => {
    const out: Batch[] = [];
    for (const [piece, blocks] of layout) {
      const parts = kit.get(piece);
      if (!parts) { console.warn('peça ausente no kit:', piece); continue; }
      let total = 0; for (const b of blocks.values()) total += b.m.length / 16;
      for (const p of parts) {
        const mesh = new THREE.InstancedMesh(p.geo, p.mat, total);
        if (interiorMats.has(p.mat)) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(total * 3), 3);
        mesh.count = 0; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
        out.push({ mesh, blocks });
      }
    }
    return out;
  }, [layout, kit]);
}

function fill(batches: Batch[], active: (key: string) => boolean) {
  for (const { mesh, blocks } of batches) {
    const arr = mesh.instanceMatrix.array as Float32Array, carr = mesh.instanceColor?.array as Float32Array | undefined;
    let n = 0;
    for (const [key, b] of blocks) {
      if (!active(key)) continue;
      arr.set(b.m, n * 16);
      if (carr) carr.set(b.c, n * 3);
      n += b.m.length / 16;
    }
    mesh.count = n; mesh.visible = n > 0;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
}

function Batches({ batches }: { batches: Batch[] }) {
  return <>{batches.map((b, i) => <primitive key={i} object={b.mesh} />)}</>;
}

// Fachadas: só os quarteirões a até `reach` células da câmera
export function ModularFacades() {
  const kit = useKit();
  const { layout, solids } = useMemo(() => buildLayout('facades'), []);
  const batches = useBatches(layout, kit);
  useKitSolids(solids, kit);
  const reach = useMemo(() => (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches ? 1 : 2), []);
  const st = useMemo(() => ({ key: '' }), [batches]);
  useFrame(({ camera }) => {
    const gx = Math.round(camera.position.x / CELL), gz = Math.round(camera.position.z / CELL);
    const key = `${gx},${gz}`;
    if (key === st.key) return;
    st.key = key;
    fill(batches, (k) => {
      if (k === ALWAYS) return true;
      const [x, z] = k.split(',').map(Number);
      return Math.max(Math.abs(x - gx), Math.abs(z - gz)) <= reach;
    });
  });
  return <Batches batches={batches} />;
}

export function Streetscape() {
  const kit = useKit();
  const { layout, solids } = useMemo(() => buildLayout('street'), []);
  const batches = useBatches(layout, kit);
  useKitSolids(solids, kit);
  useEffect(() => { fill(batches, () => true); }, [batches]);
  return <Batches batches={batches} />;
}

// Texturas de asfalto/concreto do kit, para o chão
export function useKitTexture(material: string) {
  const { scene } = useGLTF(KIT_URL);
  return useMemo(() => {
    let tex: THREE.Texture | null = null;
    scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (!tex && m?.name === material && m.map) tex = m.map;
    });
    return tex as THREE.Texture | null;
  }, [scene, material]);
}
