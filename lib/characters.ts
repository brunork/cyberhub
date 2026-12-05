export type CharacterId = 'alien' | 'robo' | 'hacker' | 'ciborgue';

export const CHARACTERS: { id: CharacterId; name: string; desc: string; primary: string; accent: string }[] = [
  { id: 'alien', name: 'Alien', desc: 'Veio de longe só pra fazer deploy', primary: '#3DF58A', accent: '#0F1411' },
  { id: 'robo', name: 'Robô', desc: 'Roda em produção desde 2077', primary: '#B8C2CC', accent: '#5BC0FF' },
  { id: 'hacker', name: 'Hacker', desc: 'Capuz, café e terminal', primary: '#2A2235', accent: '#E8317A' },
  { id: 'ciborgue', name: 'Ciborgue', desc: 'Metade humano, metade CI/CD', primary: '#E9C9A8', accent: '#FFB547' },
];

export function charById(id: string) {
  return CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0];
}
