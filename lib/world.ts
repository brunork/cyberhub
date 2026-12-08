// Layout da cidade + colisão. Determinístico (mesma seed = mesma cidade para todos).
// Neo-Califórnia: centro de torres a leste, campus de VC a noroeste, bairro misto no meio,
// orla com pier ao sul e espaços de comunidade (marcos) espalhados pelos quarteirões.
import { FOOT, LAYOUTS, SEAT, type RoomId } from './interiors';

export const BLOCK = 44; // tamanho de cada quarteirão
export const STREET = 16; // largura das ruas
export const CELL = BLOCK + STREET;
export const GRID = 4; // quarteirões de -GRID..GRID em cada eixo → 9x9 = mundo de ~540m
export const HALF = GRID * CELL + BLOCK / 2 + STREET;
export const SHORE = GRID * CELL + BLOCK / 2; // onde a areia encontra o mar (z)

export type Box = { x: number; z: number; w: number; d: number };
export type Platform = Box & { h: number };
export type Disc = { x: number; z: number; r: number; h?: number };
export type BuildingStyle = 'tower' | 'campus' | 'loft';
// Fachada modular (peças de 2 m × 3 m do Downtown City MegaKit). Torres usam só no embasamento.
export type Facade = 'brick' | 'redwhite' | 'metal' | 'trim';
export const FLOOR_H = 3;
export const PODIUM_FLOORS = 3;
export const STREET_Y = -0.15; // a rua fica um meio-fio abaixo das calçadas e quarteirões
export type Building = Box & {
  h: number;
  floors: number; // andares da fachada modular (torres: só o embasamento)
  facade: Facade;
  hue: number; // 0..1, varia tom e detalhes
  style: BuildingStyle;
  crown: number; // altura do recuo no topo (torres)
  sign?: { text: string; color: string; face: 0 | 1 | 2 | 3 };
};
export type Zone = { id: string; name: string; x: number; z: number; r: number; color: string };
export type Palm = { x: number; z: number; h: number; lean: number; dir: number };

function mulberry32(a: number) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- marcos: quarteirões com espaços feitos à mão ----------
export const LANDMARKS = {
  plaza: [0, 0], cafe: [1, 0], garage: [-1, 0], arena: [0, -1],
  park: [-2, -2], market: [-3, 1], house: [-1, 2], labs: [1, -3], cowork: [1, 1],
} as const;
export type LandmarkId = keyof typeof LANDMARKS;
export const lm = (id: LandmarkId) => ({ x: LANDMARKS[id][0] * CELL, z: LANDMARKS[id][1] * CELL });

function landmarkAt(gx: number, gz: number): LandmarkId | null {
  for (const k in LANDMARKS) {
    const [x, z] = LANDMARKS[k as LandmarkId];
    if (x === gx && z === gz) return k as LandmarkId;
  }
  return null;
}
export const isBeachRow = (gz: number) => gz === GRID;
export const isOpenBlock = (gx: number, gz: number) => landmarkAt(gx, gz) !== null || isBeachRow(gz);
export const district = (gx: number, gz: number) => (gx >= 2 ? 'downtown' : gx <= -3 && gz <= -1 ? 'sandhill' : 'mixed');

const P = lm('plaza'), C = lm('cafe'), G = lm('garage'), A = lm('arena'), K = lm('park'), M = lm('market'), H = lm('house'), L = lm('labs'), W = lm('cowork');

// O coworking entrou num quarteirão que antes era procedural. Para o resto da cidade não mudar,
// o gerador ainda sorteia esse quarteirão (mesma sequência aleatória) e só descarta o resultado.
const addedLater = (gx: number, gz: number) => landmarkAt(gx, gz) === 'cowork';

// Geometria dos marcos que importa para colisão/altura. Landmarks.tsx desenha a partir disto.
export const SITE = {
  plaza: { pedestal: { x: P.x, z: P.z, r: 7, h: 0.6 }, pillar: { x: P.x, z: P.z, r: 1.4 }, board: { x: P.x, z: P.z - 19, w: 22 } },
  cafe: { shop: { x: C.x + 9, z: C.z - 10, w: 24, d: 14, h: 6.5 } },
  garage: {
    house: { x: G.x - 9, z: G.z - 8, w: 18, d: 14, h: 7 },
    garage: { x: G.x + 9, z: G.z - 8, w: 12, d: 12, h: 5 },
  },
  arena: {
    stage: { x: A.x, z: A.z - 14, w: 22, d: 8, h: 1.1 },
    screen: { x: A.x, z: A.z - 19.5, w: 26, d: 1 },
    tiers: [0, 1, 2, 3].map((i) => ({ x: A.x, z: A.z - 3 + i * 2.6, w: 32, d: 2.6, h: 0.45 * (i + 1) })),
    speakers: [-12.5, 12.5].map((dx) => ({ x: A.x + dx, z: A.z - 14, w: 2, d: 2 })),
  },
  park: { pond: { x: K.x + 6, z: K.z + 4, r: 7 }, truck: { x: K.x - 15, z: K.z + 12, w: 3.4, d: 7.5 } },
  market: {
    booths: [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => ({ x: M.x + i * 13, z: M.z + j * 12 - 2 }))),
  },
  house: {
    main: { x: H.x, z: H.z - 10, w: 28, d: 12, h: 6.5 },
    pool: { x: H.x + 2, z: H.z + 6, w: 16, d: 7 },
  },
  labs: {
    main: { x: L.x + 7, z: L.z - 8, w: 28, d: 18, h: 16 },
    racks: { x: L.x - 16, z: L.z - 6, w: 3, d: 18 },
    core: { x: L.x - 2, z: L.z + 12, r: 3, h: 0.5 },
  },
  cowork: { hall: { x: W.x, z: W.z - 8, w: 32, d: 18, h: 9.5 } },
  pier: [
    { x: 0, z: SHORE + 36, w: 10, d: 84, h: 1.4 }, // passarela
    { x: 0, z: SHORE + 86, w: 42, d: 18, h: 1.4 }, // cabeça do pier, com a roda-gigante
  ] as Platform[],
  // degraus da areia até a passarela
  pierSteps: [0, 1, 2].map((i) => ({ x: 0, z: SHORE - 6 - 0.6 - (2 - i) * 0.7, w: 10, d: 0.7, h: (i + 1) * 0.35 })) as Platform[],
};

const BOOTH_SOLIDS: Box[] = SITE.market.booths.flatMap((b) => [
  { x: b.x, z: b.z - 2, w: 8, d: 0.5 }, // parede do fundo
  { x: b.x, z: b.z + 1.2, w: 7, d: 0.9 }, // balcão
]);

// ---------- prédios procedurais ----------
const SIGNS = [
  'SHIP IT', 'MRR+', 'DEPLOY', 'API', 'CAFÉ.JS', 'GIT PUSH', 'MICRO-SAAS', 'LGTM', 'NO-CODE', 'BOOTSTRAPPED',
  'OPEN SOURCE', 'WAITLIST', 'BETA', 'DEVTOOLS', '404 BAR', 'NOODLES', 'HOTEL CACHE', 'RAMEN PROFITABLE', 'HACKATHON', 'PIVOT',
];
const VC_SIGNS = ['VENTURE', 'SEED', 'SERIES A', 'ANGELS', 'TERM SHEET', 'FUND III', 'DEMO DAY', 'ACCELERATOR'];
const SIGN_COLORS = ['#3DF58A', '#E8317A', '#5BC0FF', '#FFB547', '#8A7DFF', '#FF5E5E'];

export function generateCity(seed = 1337) {
  const rnd = mulberry32(seed);
  const buildings: Building[] = [];
  for (let gx = -GRID; gx <= GRID; gx++) {
    for (let gz = -GRID; gz <= GRID; gz++) {
      if (isOpenBlock(gx, gz) && !addedLater(gx, gz)) continue;
      const cx = gx * CELL, cz = gz * CELL;
      const dist = Math.hypot(gx, gz);
      const dis = district(gx, gz);
      // divide o quarteirão em 1, 2 ou 4 lotes
      const split = rnd() < 0.35 ? 1 : rnd() < 0.5 ? 2 : 4;
      const lots: [number, number, number, number][] = [];
      const m = 3; // calçada (as palmeiras ficam nela)
      if (split === 1) lots.push([cx, cz, BLOCK - m * 2, BLOCK - m * 2]);
      else if (split === 2) {
        const w = (BLOCK - m * 3) / 2;
        lots.push([cx - w / 2 - m / 2, cz, w, BLOCK - m * 2], [cx + w / 2 + m / 2, cz, w, BLOCK - m * 2]);
      } else {
        const w = (BLOCK - m * 3) / 2;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) lots.push([cx + sx * (w / 2 + m / 2), cz + sz * (w / 2 + m / 2), w, w]);
      }
      for (const [x, z, w, d] of lots) {
        const r = rnd();
        const style: BuildingStyle = dis === 'downtown' ? 'tower' : dis === 'sandhill' ? 'campus' : r < 0.45 ? 'loft' : r < 0.8 ? 'campus' : 'tower';
        const floors = style === 'tower' ? PODIUM_FLOORS : style === 'campus' ? 3 + Math.floor(rnd() * 3) : 4 + Math.floor(rnd() * 6);
        const h = style === 'tower'
          ? (dis === 'downtown' ? 45 + rnd() * 110 * (1.2 - dist / 8) : 28 + rnd() * 36)
          : floors * FLOOR_H + 0.5;
        const hue = rnd();
        // largura e fundo em múltiplos de 2 m, para as peças da fachada fecharem certinho
        const even = (v: number) => Math.max(8, 2 * Math.floor(v / 2));
        const b: Building = {
          x, z, h, style, hue, floors,
          facade: style === 'tower' ? 'metal' : style === 'campus' ? (hue < 0.55 ? 'metal' : 'trim') : hue < 0.55 ? 'brick' : 'redwhite',
          w: even(w * (0.84 + rnd() * 0.16)), d: even(d * (0.84 + rnd() * 0.16)),
          crown: style === 'tower' && rnd() < 0.6 ? h * (0.1 + rnd() * 0.15) : 0,
        };
        if (rnd() < (dis === 'downtown' ? 0.85 : 0.45)) {
          const list = dis === 'sandhill' ? VC_SIGNS : SIGNS;
          b.sign = {
            text: list[Math.floor(rnd() * list.length)],
            color: SIGN_COLORS[Math.floor(rnd() * SIGN_COLORS.length)],
            face: Math.floor(rnd() * 4) as 0 | 1 | 2 | 3,
          };
        }
        if (!addedLater(gx, gz)) buildings.push(b);
      }
    }
  }
  return buildings;
}

export const CITY = generateCity();

// ---------- palmeiras: calçadas do bairro, orla e marcos ----------
function generatePalms(seed = 7) {
  const rnd = mulberry32(seed);
  const out: Palm[] = [];
  const add = (x: number, z: number, h = 7 + rnd() * 5) => out.push({ x, z, h, lean: 0.04 + rnd() * 0.14, dir: rnd() * Math.PI * 2 });
  for (let gx = -GRID; gx <= GRID; gx++) for (let gz = -GRID; gz < GRID; gz++) {
    if (district(gx, gz) === 'downtown' || (isOpenBlock(gx, gz) && !addedLater(gx, gz))) continue;
    const cx = gx * CELL, cz = gz * CELL, e = BLOCK / 2 - 1.4;
    for (const o of [-12, 12]) { add(cx + o, cz - e); add(cx + o, cz + e); add(cx - e, cz + o); add(cx + e, cz + o); }
  }
  // orla
  for (let x = -HALF + 14; x < HALF - 10; x += 22) if (Math.abs(x) > 9) add(x + rnd() * 4, GRID * CELL - BLOCK / 2 + 9, 9 + rnd() * 5);
  // praça: anel
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    if (Math.sin(a) < -0.8) continue; // deixa livre a frente do painel de lançamentos
    add(P.x + Math.cos(a) * 19, P.z + Math.sin(a) * 19, 9 + rnd() * 3);
  }
  // parque (fora do lago e do food truck)
  const { pond, truck } = SITE.park;
  for (let i = 0; i < 18; i++) {
    const a = i * 2.39, r = 10 + (i % 4) * 3, x = K.x + Math.cos(a) * r, z = K.z + Math.sin(a) * r;
    if (Math.hypot(x - pond.x, z - pond.z) < pond.r + 1.5) continue;
    if (Math.abs(x - truck.x) < 4 && Math.abs(z - truck.z) < 6) continue;
    add(x, z);
  }
  // garagem, hacker house, café, feira, labs
  for (const [x, z] of [[-18, 14], [-4, 16], [16, 18], [-19, -19]]) add(G.x + x, G.z + z);
  for (const [x, z] of [[-17, 4], [-17, 16], [18, 16], [18, 2]]) add(H.x + x, H.z + z, 10 + rnd() * 3);
  for (const [x, z] of [[-18, -18], [-18, 18], [19, 19]]) add(C.x + x, C.z + z);
  for (const [x, z] of [[-20, -20], [20, -20], [-20, 20], [20, 20]]) add(M.x + x, M.z + z);
  for (const [x, z] of [[-19, 19], [19, 19]]) add(L.x + x, L.z + z);
  return out;
}
export const PALMS = generatePalms();

// ---------- espaços com interior ----------
// Térreo de pé-direito duplo, porta de vidro de 4 m no centro da fachada sul (+z), paredes que
// colidem e mobília de lib/interiors.ts. O resto do prédio continua por cima.
export const ROOM_H = 2 * FLOOR_H;
export const DOOR_W = 4;
export type Room = Box & { id: RoomId; name: string; h: number; floors: number; facade: Facade };
export const ROOMS: Room[] = [
  { id: 'cafe', name: 'Café Commit', ...SITE.cafe.shop, floors: 2, facade: 'brick' },
  { id: 'cowork', name: 'Coworking Monorepo', ...SITE.cowork.hall, floors: 3, facade: 'redwhite' },
  { id: 'labs', name: 'AI Labs', ...SITE.labs.main, floors: 5, facade: 'metal' },
  { id: 'house', name: 'Hacker House', ...SITE.house.main, floors: 2, facade: 'trim' },
];

export type Seat = { x: number; z: number; ry: number; h: number };
const WALL = 0.3;

function roomSolids(r: Room): Box[] {
  const out: Box[] = [];
  const x0 = r.x - r.w / 2, x1 = r.x + r.w / 2, z0 = r.z - r.d / 2, z1 = r.z + r.d / 2;
  out.push({ x: r.x, z: z0 + WALL / 2, w: r.w, d: WALL }); // fundo
  out.push({ x: x0 + WALL / 2, z: r.z, w: WALL, d: r.d }, { x: x1 - WALL / 2, z: r.z, w: WALL, d: r.d });
  const side = (r.w - DOOR_W) / 2; // frente, com o vão da porta
  out.push({ x: x0 + side / 2, z: z1 - WALL / 2, w: side, d: WALL }, { x: x1 - side / 2, z: z1 - WALL / 2, w: side, d: WALL });
  const L = LAYOUTS[r.id];
  for (const [m, x, z, ry = 0] of L.items) {
    const f = FOOT[m]; if (!f) continue;
    const turned = Math.abs(Math.sin((ry * Math.PI) / 180)) > 0.5;
    out.push({ x: r.x + x, z: r.z + z, w: turned ? f[1] : f[0], d: turned ? f[0] : f[1] });
  }
  for (const g of [...L.glass, ...L.solid]) out.push({ x: r.x + g.x, z: r.z + g.z, w: g.w, d: g.d });
  return out;
}

function roomSeats(r: Room): Seat[] {
  const out: Seat[] = [];
  for (const [m, x, z, deg = 0] of LAYOUTS[r.id].items) {
    const s = SEAT[m]; if (!s) continue;
    const ry = (deg * Math.PI) / 180, n = s.n ?? 1, span = (FOOT[m]?.[0] ?? 0.8) / n;
    for (let i = 0; i < n; i++) {
      const t = (i - (n - 1) / 2) * span; // ao longo da largura da peça
      out.push({ x: r.x + x + t * Math.cos(ry), z: r.z + z - t * Math.sin(ry), ry, h: s.h });
    }
  }
  return out;
}

export const SEATS: Seat[] = ROOMS.flatMap(roomSeats);

// Sala em que (x, z) está, contando só o lado de dentro das paredes
export function roomAt(x: number, z: number): Room | null {
  for (const r of ROOMS) if (Math.abs(x - r.x) < r.w / 2 - WALL && Math.abs(z - r.z) < r.d / 2 - WALL) return r;
  return null;
}

// ---------- mobiliário urbano com posição fixa ----------
// Postes de luz: duas esquinas opostas de cada quarteirão (City.tsx desenha)
export const STREET_LIGHTS: { x: number; z: number; ry: number }[] = [];
for (let i = -GRID; i <= GRID; i++) for (let j = -GRID; j < GRID; j++) {
  const x = i * CELL, z = j * CELL, e = BLOCK / 2 - 0.8;
  STREET_LIGHTS.push({ x: x - e, z: z - e, ry: -Math.PI * 0.75 }, { x: x + e, z: z + e, ry: Math.PI * 0.25 });
}

// Estações de patinete elétrico: na calçada sul (+z) do quarteirão, a t metros do centro,
// com os patinetes encaixados de frente para a rua. Uma em cada marco e algumas no caminho.
export const DOCK_W = 2.6, DOCK_D = 1.1, DOCK_REACH = 2.4;
const DOCK_AT: [number, number, number][] = [
  [0, 0, 4], [1, 0, -10.5], [-1, 0, 4], [0, -1, 4], [-2, -2, 13], [-3, 1, 4], [-1, 2, 4], [1, -3, 4], [1, 1, 4],
  [3, 0, 4], [2, -2, 4], [-2, 1, 4], [3, 2, 4], [-3, -3, 4], [0, 3, 4], [-4, -1, 4], [2, 3, 4], [-2, -4, 4],
];
export const DOCKS = DOCK_AT.map(([gx, gz, t]) => ({ x: gx * CELL + t, z: gz * CELL + BLOCK / 2 - 1.5 }));

// ---------- colisão ----------
// Sólidos são caixas (com giro opcional em y) ou círculos, guardados numa grade de 8 m. Além dos
// fixos daqui, os componentes registram o que desenham (bancos, mesas, frades...) com addSolids.
export type Solid = { x: number; z: number; w: number; d: number; ry?: number } | Disc;
type Shape = { x: number; z: number; hw: number; hd: number; c: number; s: number; r: number }; // r > 0: círculo
const GC = 8, MAX_R = 0.6; // célula da grade; maior raio de quem colide
const grid = new Map<number, Shape[]>();
const cellKey = (i: number, j: number) => (i + 512) * 1024 + (j + 512);

function toShape(o: Solid): Shape {
  if ('r' in o) return { x: o.x, z: o.z, hw: o.r, hd: o.r, c: 1, s: 0, r: o.r };
  const ry = o.ry ?? 0;
  return { x: o.x, z: o.z, hw: o.w / 2, hd: o.d / 2, c: Math.cos(ry), s: Math.sin(ry), r: 0 };
}
function cellsOf(sh: Shape, fn: (k: number) => void) {
  const ex = Math.abs(sh.c) * sh.hw + Math.abs(sh.s) * sh.hd + MAX_R, ez = Math.abs(sh.s) * sh.hw + Math.abs(sh.c) * sh.hd + MAX_R;
  for (let i = Math.floor((sh.x - ex) / GC); i <= Math.floor((sh.x + ex) / GC); i++)
    for (let j = Math.floor((sh.z - ez) / GC); j <= Math.floor((sh.z + ez) / GC); j++) fn(cellKey(i, j));
}

// Registra sólidos; devolve a função que os remove
export function addSolids(list: Solid[]): () => void {
  const shapes = list.map(toShape);
  for (const sh of shapes) cellsOf(sh, (k) => { let c = grid.get(k); if (!c) grid.set(k, (c = [])); c.push(sh); });
  return () => {
    for (const sh of shapes) cellsOf(sh, (k) => { const c = grid.get(k); if (c) c.splice(c.indexOf(sh), 1); });
  };
}

// Caixas alinhadas aos eixos (também desenhadas no minimapa)
export const SOLIDS: Box[] = [
  ...CITY,
  ...ROOMS.flatMap(roomSolids),
  SITE.garage.house,
  // garagem: paredes laterais e do fundo; a frente é aberta
  { x: SITE.garage.garage.x - 5.8, z: SITE.garage.garage.z, w: 0.4, d: 12 },
  { x: SITE.garage.garage.x + 5.8, z: SITE.garage.garage.z, w: 0.4, d: 12 },
  { x: SITE.garage.garage.x, z: SITE.garage.garage.z - 5.8, w: 12, d: 0.4 },
  SITE.arena.screen,
  ...SITE.arena.speakers,
  SITE.park.truck,
  ...BOOTH_SOLIDS,
  SITE.house.pool,
  SITE.labs.racks,
  { x: SITE.plaza.board.x - 10, z: SITE.plaza.board.z, w: 0.8, d: 0.8 },
  { x: SITE.plaza.board.x + 10, z: SITE.plaza.board.z, w: 0.8, d: 0.8 },
  ...DOCKS.map((d) => ({ x: d.x, z: d.z, w: DOCK_W, d: DOCK_D })),
];
export const ROUND_SOLIDS: Disc[] = [SITE.plaza.pillar, SITE.park.pond];
export const PLATFORMS: Platform[] = [SITE.arena.stage, ...SITE.arena.tiers, ...SITE.pier, ...SITE.pierSteps];
export const DISCS: Disc[] = [SITE.plaza.pedestal, SITE.labs.core];

// As peças de fachada saem até 5 cm da caixa do prédio; nas torres, o embasamento fica
// TOWER_OUT por fora dela (Modular.tsx usa o mesmo valor)
export const TOWER_OUT = 0.25;
const FACADE_OUT = 0.06;
const solidBuilding = (b: Building): Solid => {
  const o = 2 * (FACADE_OUT + (b.style === 'tower' ? TOWER_OUT : 0));
  return { x: b.x, z: b.z, w: b.w + o, d: b.d + o };
};
addSolids([
  ...CITY.map(solidBuilding),
  ...SOLIDS.slice(CITY.length),
  ...ROUND_SOLIDS,
  ...PALMS.map((p) => ({ x: p.x, z: p.z, r: 0.32 })),
  ...STREET_LIGHTS.map((l) => ({ x: l.x, z: l.z, r: 0.16 })),
]);

const SHORE_LIMIT = SHORE - 5;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
let stamp = 0;
const seen = new WeakMap<Shape, number>();

function pushOut(p: { x: number; z: number }, sh: Shape, radius: number) {
  const dx = p.x - sh.x, dz = p.z - sh.z;
  if (sh.r) {
    const d = Math.hypot(dx, dz), min = sh.r + radius;
    if (d >= min) return false;
    if (d < 1e-4) p.x = sh.x + min;
    else { p.x = sh.x + (dx / d) * min; p.z = sh.z + (dz / d) * min; }
    return true;
  }
  // no referencial da caixa: x local = (c, −s), z local = (s, c)
  let lx = dx * sh.c - dz * sh.s, lz = dx * sh.s + dz * sh.c;
  const hw = sh.hw + radius, hd = sh.hd + radius;
  if (Math.abs(lx) >= hw || Math.abs(lz) >= hd) return false;
  if (hw - Math.abs(lx) < hd - Math.abs(lz)) lx = Math.sign(lx || 1) * hw;
  else lz = Math.sign(lz || 1) * hd;
  p.x = sh.x + lx * sh.c + lz * sh.s; p.z = sh.z - lx * sh.s + lz * sh.c;
  return true;
}

// Empurra o jogador para fora dos sólidos, mantém no mapa e só deixa entrar no mar pelo pier.
// Repete algumas vezes: sair de um sólido pode empurrar para dentro do vizinho.
export function resolveCollision(p: { x: number; z: number }, radius = 0.42) {
  for (let pass = 0; pass < 4; pass++) {
    const list = grid.get(cellKey(Math.floor(p.x / GC), Math.floor(p.z / GC)));
    if (!list) break;
    stamp++;
    let hit = false;
    for (const sh of list) {
      if (seen.get(sh) === stamp) continue;
      seen.set(sh, stamp);
      if (pushOut(p, sh, radius)) hit = true;
    }
    if (!hit) break;
  }
  const lim = HALF - 2;
  p.x = clamp(p.x, -lim, lim);
  p.z = Math.max(-lim, p.z);
  if (p.z > SHORE_LIMIT) {
    let bx = p.x, bz = SHORE_LIMIT, bd = p.z - SHORE_LIMIT;
    for (const q of SITE.pier) {
      const cx = clamp(p.x, q.x - q.w / 2 + radius, q.x + q.w / 2 - radius);
      const cz = clamp(p.z, q.z - q.d / 2 + radius, q.z + q.d / 2 - radius);
      const d = Math.hypot(p.x - cx, p.z - cz);
      if (d < bd) { bd = d; bx = cx; bz = cz; }
    }
    p.x = bx; p.z = bz;
  }
}

// Quarteirões (calçada + lote) ficam em y = 0; ruas e praia, um meio-fio abaixo
export function onBlock(x: number, z: number) {
  const gx = Math.round(x / CELL), gz = Math.round(z / CELL);
  return Math.abs(gx) <= GRID && gz >= -GRID && gz < GRID
    && Math.abs(x - gx * CELL) <= BLOCK / 2 && Math.abs(z - gz * CELL) <= BLOCK / 2;
}

// altura do chão em (x, z): meio-fio, palco, arquibancada, pedestal e pier
export function heightAt(x: number, z: number) {
  let h = onBlock(x, z) ? 0 : STREET_Y;
  for (const q of PLATFORMS) if (q.h > h && Math.abs(x - q.x) < q.w / 2 && Math.abs(z - q.z) < q.d / 2) h = q.h;
  for (const c of DISCS) if ((c.h ?? 0) > h && Math.hypot(x - c.x, z - c.z) < c.r) h = c.h ?? 0;
  return h;
}

// ---------- zonas (HUD e minimapa) ----------
export const ZONES: Zone[] = [
  { id: 'plaza', name: 'Praça do Launch', x: P.x, z: P.z, r: 26, color: '#3DF58A' },
  { id: 'cafe', name: 'Café Commit', x: C.x, z: C.z, r: 26, color: '#FFB547' },
  { id: 'garage', name: 'A Garagem', x: G.x, z: G.z, r: 26, color: '#FF5E5E' },
  { id: 'arena', name: 'Arena Demo Day', x: A.x, z: A.z, r: 26, color: '#E8317A' },
  { id: 'park', name: 'Parque das Palmeiras', x: K.x, z: K.z, r: 26, color: '#3DF58A' },
  { id: 'market', name: 'Feira de SaaS', x: M.x, z: M.z, r: 26, color: '#FFB547' },
  { id: 'house', name: 'Hacker House', x: H.x, z: H.z, r: 26, color: '#5BC0FF' },
  { id: 'labs', name: 'AI Labs', x: L.x, z: L.z, r: 26, color: '#8A7DFF' },
  { id: 'cowork', name: 'Coworking Monorepo', x: W.x, z: W.z, r: 26, color: '#3DF58A' },
  { id: 'pier', name: 'Orla & Pier do Deploy', x: 0, z: SHORE + 10, r: 90, color: '#FF8A5B' },
  { id: 'downtown', name: 'Downtown SoMa', x: 3 * CELL, z: 0, r: 130, color: '#E8317A' },
  { id: 'sandhill', name: 'Sand Hill · VC Row', x: -3.5 * CELL, z: -2.5 * CELL, r: 80, color: '#5BC0FF' },
];

// Marcos (raio pequeno) têm prioridade sobre distritos (raio grande) que os cobrem
export function zoneAt(x: number, z: number): Zone | null {
  let best: Zone | null = null;
  for (const zn of ZONES) {
    if (Math.hypot(x - zn.x, z - zn.z) < zn.r && (!best || zn.r < best.r)) best = zn;
  }
  return best;
}

export function randomSpawn() {
  const a = Math.random() * Math.PI * 2;
  return { x: Math.cos(a) * 11, z: Math.sin(a) * 11 };
}
