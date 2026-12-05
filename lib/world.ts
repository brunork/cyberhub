// Geração procedural da cidade + colisão. Determinística (mesma seed = mesma cidade para todos).

export const BLOCK = 44; // tamanho de cada quarteirão
export const STREET = 16; // largura das ruas
export const CELL = BLOCK + STREET;
export const GRID = 4; // quarteirões de -GRID..GRID em cada eixo → 9x9 = mundo de ~540m
export const HALF = GRID * CELL + BLOCK / 2 + STREET;

export type Building = {
  x: number; z: number; w: number; d: number; h: number;
  hue: number; // 0..1 para variar cor das janelas
  sign?: { text: string; color: string; face: 0 | 1 | 2 | 3 };
};

export type Zone = { id: string; name: string; x: number; z: number; r: number; color: string };

function mulberry32(a: number) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const ZONES: Zone[] = [
  { id: 'plaza', name: 'Praça Central', x: 0, z: 0, r: 40, color: '#3DF58A' },
  { id: 'neon', name: 'Distrito Neon', x: CELL * 3, z: 0, r: 80, color: '#E8317A' },
  { id: 'park', name: 'Parque Holográfico', x: -CELL * 2, z: -CELL * 2, r: 50, color: '#5BC0FF' },
  { id: 'market', name: 'Mercado 404', x: -CELL * 3, z: CELL * 1, r: 70, color: '#FFB547' },
  { id: 'docks', name: 'Docas do Deploy', x: 0, z: CELL * 4 + 10, r: 70, color: '#8A7DFF' },
  { id: 'labs', name: 'Labs do Norte', x: CELL * 1, z: -CELL * 3, r: 70, color: '#3DF58A' },
];

// quarteirões que não têm prédio (praça, parque, docas)
function isOpenBlock(gx: number, gz: number) {
  if (gx === 0 && gz === 0) return 'plaza';
  if (gx === -2 && gz === -2) return 'park';
  if (gz === GRID) return 'docks';
  return null;
}

const SIGNS = [
  'BUILDERS', 'SAAS', 'DEPLOY', '404 BAR', 'MRR+', 'NOODLES', 'SHIP IT', 'API', 'HOTEL CACHE',
  'CAFÉ.JS', 'GIT PUSH', 'MICRO-SAAS', 'NEON CLINIC', 'DEV CLUB', 'LAMBDA', 'BOT SHOP', '24/7',
];
const SIGN_COLORS = ['#3DF58A', '#E8317A', '#5BC0FF', '#FFB547', '#8A7DFF', '#FF5E5E'];

export function generateCity(seed = 1337) {
  const rnd = mulberry32(seed);
  const buildings: Building[] = [];
  for (let gx = -GRID; gx <= GRID; gx++) {
    for (let gz = -GRID; gz <= GRID; gz++) {
      if (isOpenBlock(gx, gz)) continue;
      const cx = gx * CELL, cz = gz * CELL;
      const distrito = Math.hypot(gx, gz);
      const neon = gx >= 2;
      // divide o quarteirão em 1, 2 ou 4 lotes
      const split = rnd() < 0.35 ? 1 : rnd() < 0.5 ? 2 : 4;
      const lots: [number, number, number, number][] = [];
      const m = 2; // margem (calçada)
      if (split === 1) lots.push([cx, cz, BLOCK - m * 2, BLOCK - m * 2]);
      else if (split === 2) {
        const w = (BLOCK - m * 3) / 2;
        lots.push([cx - w / 2 - m / 2, cz, w, BLOCK - m * 2], [cx + w / 2 + m / 2, cz, w, BLOCK - m * 2]);
      } else {
        const w = (BLOCK - m * 3) / 2;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) lots.push([cx + sx * (w / 2 + m / 2), cz + sz * (w / 2 + m / 2), w, w]);
      }
      for (const [x, z, w, d] of lots) {
        const base = neon ? 40 : 18;
        const h = base + rnd() * (neon ? 110 : 60) * (1.2 - distrito / 8);
        const b: Building = { x, z, w: w * (0.82 + rnd() * 0.18), d: d * (0.82 + rnd() * 0.18), h, hue: rnd() };
        if (rnd() < (neon ? 0.85 : 0.45)) {
          b.sign = {
            text: SIGNS[Math.floor(rnd() * SIGNS.length)],
            color: SIGN_COLORS[Math.floor(rnd() * SIGN_COLORS.length)],
            face: Math.floor(rnd() * 4) as 0 | 1 | 2 | 3,
          };
        }
        buildings.push(b);
      }
    }
  }
  return buildings;
}

export const CITY = generateCity();

// Colisão: empurra o jogador para fora dos prédios e mantém dentro do mapa
export function resolveCollision(p: { x: number; z: number }, radius = 0.6) {
  for (const b of CITY) {
    const hw = b.w / 2 + radius, hd = b.d / 2 + radius;
    const dx = p.x - b.x, dz = p.z - b.z;
    if (Math.abs(dx) < hw && Math.abs(dz) < hd) {
      const ox = hw - Math.abs(dx), oz = hd - Math.abs(dz);
      if (ox < oz) p.x += Math.sign(dx || 1) * ox;
      else p.z += Math.sign(dz || 1) * oz;
    }
  }
  const lim = HALF - 2;
  p.x = Math.max(-lim, Math.min(lim, p.x));
  p.z = Math.max(-lim, Math.min(GRID * CELL + BLOCK / 2 - 6, p.z)); // água das docas é o limite sul
}

export function zoneAt(x: number, z: number): Zone | null {
  let best: Zone | null = null, bd = Infinity;
  for (const zn of ZONES) {
    const d = Math.hypot(x - zn.x, z - zn.z);
    if (d < zn.r && d < bd) { best = zn; bd = d; }
  }
  return best;
}

export function randomSpawn() {
  const a = Math.random() * Math.PI * 2;
  return { x: Math.cos(a) * 12, z: Math.sin(a) * 12 };
}
