// Avatares: arquétipo + tom de pele (ou acabamento) + cor da roupa + corpo + cabelo.
// Tudo vai junto num código curto ("founder.2.4.0.1") no campo `char` da rede, então o protocolo
// não muda. Códigos antigos ("alien", "hacker.1.3") continuam válidos: o que falta usa o padrão do arquétipo,
// e clientes antigos simplesmente ignoram os dois campos novos.

export type Archetype = 'founder' | 'indie' | 'hacker' | 'designer' | 'ciborgue' | 'robo' | 'alien';
export type AvatarCode = string;
export type Body = 0 | 1; // 0 masculino, 1 feminino
export type Look = { arch: Archetype; skin: number; color: number; body: Body; hair: number };

export const ARCHETYPES: { id: Archetype; name: string; desc: string; skinLabel: string }[] = [
  { id: 'founder', name: 'Founder', desc: 'Colete puffer, camisa e 3 pivôs no currículo', skinLabel: 'Tom de pele' },
  { id: 'indie', name: 'Indie Hacker', desc: 'Moletom, jeans e MRR crescendo sozinho', skinLabel: 'Tom de pele' },
  { id: 'hacker', name: 'Hacker', desc: 'Capuz, visor neon e terminal às 3h', skinLabel: 'Tom de pele' },
  { id: 'designer', name: 'Designer', desc: 'Jaqueta oversized, gorro e pixel perfect', skinLabel: 'Tom de pele' },
  { id: 'ciborgue', name: 'Ciborgue', desc: 'Braço cromado, coturno e CI/CD no sangue', skinLabel: 'Tom de pele' },
  { id: 'robo', name: 'Agente IA', desc: 'Androide cromado, roda em produção 24/7', skinLabel: 'Acabamento' },
  { id: 'alien', name: 'Alien', desc: 'Veio de longe só pra fazer deploy', skinLabel: 'Pigmento' },
];

export const BODIES = ['Corpo A', 'Corpo B'] as const;

// Cabelos: malhas do GLB (presas ao osso da cabeça) + barba opcional
export const HAIRS: { name: string; mesh: string | null; beard?: boolean }[] = [
  { name: 'Social', mesh: 'Hair_SimpleParted' },
  { name: 'Raspado', mesh: 'Hair_Buzzed' },
  { name: 'Longo', mesh: 'Hair_Long' },
  { name: 'Coques', mesh: 'Hair_Buns' },
  { name: 'Moicano', mesh: 'Hair_BuzzedFemale' },
  { name: 'Social + barba', mesh: 'Hair_SimpleParted', beard: true },
  { name: 'Raspado + barba', mesh: 'Hair_Buzzed', beard: true },
  { name: 'Careca', mesh: null },
];

export const SKINS = ['#F3D3BD', '#E2B08A', '#C68A5E', '#A0663D', '#74462A', '#4A2C1C'];
export const METALS = ['#ECE6D8', '#D5DBE3', '#6B7685', '#2A2F38', '#C9A25E', '#C46A4A'];
export const ALIEN_SKINS = ['#7BE3A6', '#9FD3FF', '#C7A6FF', '#FFB3D9', '#A0E8D0', '#D9F27A'];
export const OUTFITS = ['#3DF58A', '#E8317A', '#5BC0FF', '#FFB547', '#8A7DFF', '#FF5E5E'];

const DEFAULTS: Record<Archetype, { color: number; body: Body; hair: number }> = {
  founder: { color: 2, body: 0, hair: 5 },
  indie: { color: 3, body: 1, hair: 2 },
  hacker: { color: 1, body: 0, hair: 1 },
  designer: { color: 4, body: 1, hair: 3 },
  ciborgue: { color: 3, body: 0, hair: 4 },
  robo: { color: 2, body: 0, hair: 7 },
  alien: { color: 0, body: 1, hair: 7 },
};
const isArch = (s: string): s is Archetype => ARCHETYPES.some((a) => a.id === s);
const idx = (v: string | undefined, n: number, fallback: number) => {
  const k = Number.parseInt(v ?? '', 10);
  return Number.isInteger(k) && k >= 0 && k < n ? k : fallback;
};

// Entrada vem da rede: qualquer string precisa virar um visual válido.
export function parseLook(code: string | undefined | null): Look {
  const [a, s, c, b, h] = String(code ?? '').split('.');
  const arch = isArch(a) ? a : 'founder';
  const d = DEFAULTS[arch];
  return { arch, skin: idx(s, 6, 1), color: idx(c, 6, d.color), body: idx(b, 2, d.body) as Body, hair: idx(h, HAIRS.length, d.hair) };
}

export const encodeLook = (l: Look): AvatarCode => `${l.arch}.${l.skin}.${l.color}.${l.body}.${l.hair}`;

// Ao trocar de arquétipo no lobby, corpo e cabelo voltam ao padrão dele
export const lookForArch = (l: Look, arch: Archetype): Look => ({ ...l, arch, ...DEFAULTS[arch] });

export function skinColor(l: Look) {
  return (l.arch === 'robo' ? METALS : l.arch === 'alien' ? ALIEN_SKINS : SKINS)[l.skin];
}

export const accentOf = (code: string) => OUTFITS[parseLook(code).color];
