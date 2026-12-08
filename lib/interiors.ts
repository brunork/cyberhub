// Mobília dos espaços com interior (Kenney Furniture Kit, em escala real e com a origem no
// centro da base). Coordenadas locais da sala: origem no centro, x para leste e +z para a
// fachada da porta (todas as salas abrem para o sul).
// Dados puros, sem dependências: world.ts gera colisão e assentos; Interiors.tsx desenha.

export type RoomId = 'cafe' | 'cowork' | 'labs' | 'house';

// [peça, x, z, giro em graus, altura do apoio (y)]
export type Item = [model: string, x: number, z: number, ry?: number, y?: number];

// Pegada (largura × fundo, em m, com giro 0) das peças que bloqueiam a passagem
export const FOOT: Record<string, [number, number]> = {
  desk: [1.5, 0.8], deskCorner: [2, 2], table: [1.72, 0.92], tableRound: [1.42, 1.42], tableGlass: [1.72, 0.92], tableCross: [1.72, 0.92],
  tableCoffee: [1.35, 0.82], tableCoffeeGlass: [1.35, 0.82], tableCoffeeSquare: [0.9, 0.9], sideTable: [1.08, 0.45],
  kitchenBar: [0.88, 0.44], kitchenBarEnd: [0.21, 0.44], kitchenCabinet: [0.88, 0.92], kitchenSink: [0.88, 0.92],
  kitchenFridge: [0.88, 0.6], kitchenFridgeLarge: [0.88, 0.6],
  loungeSofa: [2, 0.84], loungeSofaLong: [2, 1.68], loungeSofaCorner: [2, 2], loungeDesignSofa: [2.3, 0.84], loungeDesignChair: [1.5, 0.84],
  loungeChair: [1, 0.84], loungeChairRelax: [1, 1.2], bookcaseOpen: [0.82, 0.52], bookcaseClosedWide: [1.64, 0.52], bookcaseOpenLow: [0.82, 0.52],
  bedBunk: [1.2, 2.2], bedSingle: [1.2, 2.2], pottedPlant: [0.45, 0.45], speaker: [0.32, 0.32], washer: [0.9, 0.9],
};

// Altura do assento; quem senta fica de frente para +z local da peça (giro 0)
export const SEAT: Record<string, { h: number; n?: number }> = {
  chair: { h: 0.47 }, chairCushion: { h: 0.47 }, chairModernCushion: { h: 0.47 }, chairModernFrameCushion: { h: 0.47 }, chairRounded: { h: 0.47 },
  chairDesk: { h: 0.52 }, stoolBar: { h: 0.82 }, stoolBarSquare: { h: 0.8 },
  loungeSofa: { h: 0.42, n: 2 }, loungeSofaLong: { h: 0.42, n: 2 }, loungeDesignSofa: { h: 0.38, n: 3 }, loungeDesignChair: { h: 0.38, n: 2 },
  loungeChair: { h: 0.42 }, loungeChairRelax: { h: 0.42 }, benchCushion: { h: 0.42, n: 2 },
};

// Peças de vidro e telas desenhadas à parte (Interiors.tsx), mas que também colidem
export type Glass = { x: number; z: number; w: number; d: number; h: number };

export type Layout = {
  floor: string; // tom do piso (multiplica a textura do kit)
  items: Item[];
  glass: Glass[]; // divisórias e salas de vidro (colidem)
  solid: Glass[]; // volumes extra que colidem (racks, cabines)
  screens: { x: number; y: number; z: number; w: number; h: number; ry: number; kind: 'code' | 'menu' | 'loss' | 'tv' | 'board' }[];
  pendants: [number, number][]; // luminárias penduradas no teto
  neon?: { text: string; x: number; y: number; z: number; size: number; color: string; ry?: number }[];
};

// ---------- blocos de montagem ----------

// Ilha com 4 mesas (2 × 2, frente a frente): monitor, teclado e cadeira em cada uma
function pod(out: Item[], cx: number, cz: number, dual = false) {
  for (const sx of [-0.76, 0.76]) for (const side of [-1, 1]) {
    const x = cx + sx, z = cz + side * 0.41, ry = side < 0 ? 0 : 180;
    out.push(['desk', x, z, ry]);
    // monitor na borda de trás da mesa, virado para quem senta
    const mz = cz + side * 0.12;
    if (dual) { out.push(['computerScreen', x - 0.3, mz, ry, 0.78], ['computerScreen', x + 0.3, mz, ry, 0.78]); }
    else out.push(['computerScreen', x, mz, ry, 0.78]);
    out.push(['computerKeyboard', x, cz + side * 0.55, ry, 0.78], ['chairDesk', x, cz + side * 1.25, ry]);
  }
}

// Fileira de peças iguais ao longo de x
function row(out: Item[], model: string, x0: number, n: number, step: number, z: number, ry = 0, y?: number) {
  for (let i = 0; i < n; i++) out.push([model, x0 + i * step, z, ry, y]);
}

// Mesa redonda com 4 cadeiras
function roundTable(out: Item[], x: number, z: number, chair = 'chairModernCushion') {
  out.push(['tableRound', x, z], [chair, x, z - 1.05, 0], [chair, x, z + 1.05, 180], [chair, x - 1.05, z, 90], [chair, x + 1.05, z, -90]);
}

// ---------- Café Commit (24 × 14) ----------
function cafe(): Layout {
  const items: Item[] = [];
  // fundo: geladeira, armários com máquinas de café; à frente, o balcão e as banquetas
  items.push(['kitchenFridge', -11.1, -6.38]);
  row(items, 'kitchenCabinet', -10.2, 7, 0.88, -6.22);
  for (const x of [-9.76, -8.0, -6.24]) items.push(['kitchenCoffeeMachine', x, -6.3, 0, 0.92]);
  items.push(['kitchenBlender', -4.9, -6.3, 0, 0.92], ['toaster', -7.1, -6.3, 0, 0.92]);
  row(items, 'kitchenBar', -10.2, 7, 0.88, -3.9, 180);
  items.push(['kitchenBarEnd', -10.75, -3.9, 180], ['kitchenBarEnd', -4.37, -3.9, 180]);
  for (const x of [-10.0, -8.6, -7.2, -5.8, -4.6]) items.push(['stoolBar', x, -3.0, 180]);
  // salão: mesas redondas e mesas de janela
  roundTable(items, 3.6, -3.6); roundTable(items, 8.2, -3.6); roundTable(items, 3.6, 0.9); roundTable(items, 8.2, 0.9);
  for (const x of [5, 9.2]) {
    items.push(['table', x, 5.7]);
    items.push(['chairModernFrameCushion', x - 0.5, 4.75, 0], ['chairModernFrameCushion', x + 0.5, 4.75, 0]);
  }
  // canto de sofás
  items.push(['rugRectangle', -8.2, 3.6, 90], ['loungeSofa', -10.9, 3.6, 90], ['tableCoffee', -8.3, 3.6, 90]);
  items.push(['loungeChair', -5.7, 2.8, -90], ['loungeChair', -5.7, 4.4, -90], ['lampRoundFloor', -11.2, 5.9], ['lampRoundFloor', -11.2, 1.4]);
  // estante, plantas e lixeira
  items.push(['bookcaseOpen', 9.9, -6.4], ['bookcaseOpen', 10.8, -6.4], ['pottedPlant', 11.3, -4.8], ['pottedPlant', 11.3, 6.3], ['pottedPlant', -3.2, 6.3], ['pottedPlant', 3.0, 6.3]);
  items.push(['trashcan', -3.3, -2.6], ['coatRackStanding', 2.6, 5.2], ['rugDoormat', 0, 5.8]);
  return {
    floor: '#8f6f55', items, glass: [], solid: [],
    screens: [{ x: -7.5, y: 2.9, z: -6.74, w: 5.2, h: 2.2, ry: 0, kind: 'menu' }],
    pendants: [[-9.6, -3.9], [-7.6, -3.9], [-5.6, -3.9], [3.6, -3.6], [8.2, -3.6], [3.6, 0.9], [8.2, 0.9], [5, 5.7], [9.2, 5.7], [-8.3, 3.6]],
    neon: [{ text: 'coffee → code', x: 5.8, y: 3.6, z: -6.72, size: 0.7, color: '#FFB547' }],
  };
}

// ---------- Coworking Monorepo (32 × 18) ----------
function cowork(): Layout {
  const items: Item[] = [];
  for (const cx of [-11.4, -6.2, 6.2, 11.4]) for (const cz of [-0.6, 4.4]) pod(items, cx, cz);
  // copa no fundo, ilha com banquetas
  row(items, 'kitchenCabinet', -2.64, 7, 0.88, -8.24);
  items.push(['kitchenCoffeeMachine', -1.76, -8.3, 0, 0.92], ['kitchenMicrowave', 0.88, -8.3, 0, 0.92], ['kitchenFridgeLarge', 3.6, -8.38]);
  row(items, 'kitchenBar', -1.76, 5, 0.88, -5.6, 180);
  items.push(['kitchenBarEnd', -2.31, -5.6, 180], ['kitchenBarEnd', 2.31, -5.6, 180]);
  for (const x of [-1.6, -0.3, 1.0, 2.2]) items.push(['stoolBar', x, -4.75, 180]);
  // lounge no fundo à esquerda
  items.push(['rugRounded', -7.6, -6.9], ['loungeDesignSofa', -7.6, -8.2], ['tableCoffeeGlass', -7.6, -6.8], ['loungeDesignChair', -4.9, -6.9, -90]);
  items.push(['lampSquareFloor', -9.4, -8.3], ['pottedPlant', -5.4, -8.3]);
  // sala de reunião de vidro no fundo à direita
  items.push(['table', 10.5, -6.5], ['table', 12.22, -6.5]);
  for (const x of [10.0, 11.36, 12.72]) items.push(['chairModernFrameCushion', x, -7.4, 0], ['chairModernFrameCushion', x, -5.6, 180]);
  items.push(['pottedPlant', 15.2, -4.6]);
  // frente: sofás perto da vitrine e estantes na parede leste
  items.push(['rugRound', -12.6, 7.1], ['loungeSofa', -12.6, 8.15, 180], ['tableCoffee', -12.6, 7.0], ['loungeChair', -9.6, 7.0, -90], ['loungeChair', -15.2, 7.0, 90]);
  items.push(['bookcaseClosedWide', 15.4, 2.4, -90], ['bookcaseClosedWide', 15.4, 4.1, -90], ['bookcaseClosedWide', 15.4, 5.8, -90]);
  items.push(['loungeChairRelax', 12.6, 7.6, 180], ['lampRoundFloor', 14.6, 7.9], ['pottedPlant', -3.4, 8.3], ['pottedPlant', 3.4, 8.3], ['pottedPlant', -15.3, 2.2], ['pottedPlant', 3.3, -2.2], ['pottedPlant', -3.3, -2.2]);
  items.push(['trashcan', 2.9, -6.6], ['rugDoormat', 0, 8.3], ['coatRackStanding', -2.8, 7.4]);
  return {
    floor: '#9a9a98', items,
    // sala de reunião: parede de vidro em x = 7.6 e em z = -4, com porta junto à parede oeste
    glass: [
      { x: 7.6, z: -6.35, w: 0.08, d: 4.7, h: 3 },
      { x: 12.4, z: -4, w: 6.6, d: 0.08, h: 3 },
    ],
    solid: [
      { x: -14.4, z: -7.8, w: 1.7, d: 1.7, h: 2.5 }, // cabines de ligação
      { x: -12.4, z: -7.8, w: 1.7, d: 1.7, h: 2.5 },
    ],
    screens: [
      { x: 11.36, y: 1.7, z: -8.66, w: 2.8, h: 1.6, ry: 0, kind: 'tv' },
      { x: -15.66, y: 1.9, z: -2.2, w: 4.2, h: 1.9, ry: 90, kind: 'board' },
    ],
    pendants: [[-11.4, -0.6], [-6.2, -0.6], [6.2, -0.6], [11.4, -0.6], [-11.4, 4.4], [-6.2, 4.4], [6.2, 4.4], [11.4, 4.4], [-1, -5.6], [1, -5.6], [11.36, -6.5]],
    neon: [{ text: 'SHIP > PERFECT', x: 0, y: 4.1, z: -8.68, size: 0.9, color: '#3DF58A' }],
  };
}

// ---------- AI Labs: escritório (28 × 18) ----------
function labs(): Layout {
  const items: Item[] = [];
  for (const cx of [-10.6, -5.4]) for (const cz of [-2.4, 3.0]) pod(items, cx, cz, true);
  // recepção
  items.push(['desk', 4.0, 5.7], ['desk', 5.5, 5.7], ['computerScreen', 4.4, 5.9, 0, 0.78], ['chairDesk', 4.8, 4.75, 0]);
  items.push(['pottedPlant', 7.0, 5.8], ['pottedPlant', 2.6, 6.2], ['rugDoormat', 0, 8.3]);
  // sofás da sala de treino, de frente para o telão
  items.push(['rugRectangle', -8, -6.4], ['loungeDesignSofa', -9.4, -6.2, 180], ['loungeDesignSofa', -6.6, -6.2, 180], ['tableCoffeeGlass', -8, -7.6]);
  // mesa de reunião e copa na parede leste
  items.push(['tableGlass', 8.2, 0.4], ['tableGlass', 9.92, 0.4]);
  for (const x of [7.7, 9.06, 10.42]) items.push(['chairModernFrameCushion', x, -0.5, 0], ['chairModernFrameCushion', x, 1.3, 180]);
  for (const z of [1.6, 2.48, 3.36]) items.push(['kitchenCabinet', 13.3, z, -90]);
  items.push(['kitchenCoffeeMachine', 13.4, 2.48, -90, 0.92], ['kitchenFridge', 13.4, 4.4, -90]);
  items.push(['pottedPlant', -13.3, 8.3], ['pottedPlant', -13.3, -8.3], ['pottedPlant', 13.3, -2.6], ['lampSquareFloor', -2.6, 8.3]);
  return {
    floor: '#5d6170', items,
    glass: [
      { x: 8.3, z: -3.4, w: 10.8, d: 0.08, h: 3.2 }, // sala dos servidores
      { x: 2.9, z: -6.05, w: 0.08, d: 5.3, h: 3.2 },
    ],
    solid: [{ x: 8.3, z: -6.05, w: 10.6, d: 5.2, h: 0 }], // a sala dos servidores não abre
    screens: [
      { x: -8, y: 3.4, z: -8.66, w: 8, h: 3.6, ry: 0, kind: 'loss' },
      { x: -13.66, y: 1.9, z: 0.3, w: 4.6, h: 2, ry: 90, kind: 'board' },
    ],
    pendants: [[-10.6, -2.4], [-5.4, -2.4], [-10.6, 3], [-5.4, 3], [8.9, 0.4], [4.75, 5.7]],
    neon: [{ text: 'AI LABS', x: 4.75, y: 3.2, z: 8.6, size: 0.9, color: '#8A7DFF', ry: 180 }],
  };
}

// ---------- Hacker House: sala, cozinha, mesas e beliches (28 × 12) ----------
function house(): Layout {
  const items: Item[] = [];
  // sala de estar com TV
  items.push(['rugRounded', -9, -1.2], ['loungeSofaLong', -9, 0.9, 180], ['tableCoffee', -9, -1.4], ['loungeChair', -12.6, -1.4, 90]);
  items.push(['speaker', -11.6, -5.45], ['speaker', -6.4, -5.45], ['sideTable', -9, -5.4], ['lampRoundFloor', -13.2, -5.2], ['pottedPlant', -13.2, 5.2]);
  // cozinha com ilha
  row(items, 'kitchenCabinet', -2.64, 7, 0.88, -5.24);
  items.push(['kitchenCoffeeMachine', -1.76, -5.3, 0, 0.92], ['kitchenMicrowave', 0.88, -5.3, 0, 0.92], ['kitchenFridgeLarge', 3.6, -5.38]);
  row(items, 'kitchenBar', -1.76, 5, 0.88, -2.6, 180);
  items.push(['kitchenBarEnd', -2.31, -2.6, 180], ['kitchenBarEnd', 2.31, -2.6, 180]);
  for (const x of [-1.6, -0.3, 1.0, 2.2]) items.push(['stoolBar', x, -1.75, 180]);
  // estações de trabalho na parede do fundo
  for (const x of [6.0, 7.6, 9.2]) {
    items.push(['desk', x, -5.25], ['computerScreen', x - 0.25, -5.45, 180, 0.78], ['computerScreen', x + 0.3, -5.45, 180, 0.78], ['chairDesk', x, -4.3, 180]);
  }
  // beliches, caixas da mudança e roupa lavando
  items.push(['bedBunk', 12.6, -4.4, -90], ['bedBunk', 12.6, 0.2, -90], ['cardboardBoxClosed', 10.4, 5.2], ['cardboardBoxOpen', 11.3, 5.3], ['washer', 13.1, 5.2]);
  items.push(['benchCushion', 6.8, 5.3, 180], ['pottedPlant', 3.1, 5.4], ['pottedPlant', -3.1, 5.4], ['rugDoormat', 0, 5.4], ['trashcan', 3.0, -3.4]);
  return {
    floor: '#a3876b', items, glass: [], solid: [],
    screens: [
      { x: -9, y: 1.75, z: -5.68, w: 3.2, h: 1.8, ry: 0, kind: 'tv' },
      { x: 7.6, y: 2.4, z: -5.68, w: 4, h: 1, ry: 0, kind: 'code' },
    ],
    pendants: [[-9, -1.4], [-1, -2.6], [1, -2.6], [7.6, -4.6], [11, 2.5]],
    neon: [{ text: 'git push --force', x: -1, y: 3.6, z: -5.7, size: 0.55, color: '#5BC0FF' }],
  };
}

export const LAYOUTS: Record<RoomId, Layout> = { cafe: cafe(), cowork: cowork(), labs: labs(), house: house() };
