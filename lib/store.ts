import { create } from 'zustand';
import type { AvatarCode } from './characters';
import type { Act } from './transport';

export type PlayerState = {
  id: string;
  nick: string;
  char: AvatarCode;
  x: number; y: number; z: number; ry: number;
  moving: boolean;
  act?: string; // 'sit' | 'dance' | 'ride' (validado com isAct); y = altura extra do assento
  t: number; // último update (ms)
};

export type ChatMsg = { id: string; from: string; nick: string; text: string; t: number; system?: boolean };

type Store = {
  me: { id: string; nick: string; char: AvatarCode } | null;
  players: Record<string, PlayerState>;
  chat: ChatMsg[];
  zone: string | null;
  remoteStreams: Record<string, MediaStream>;
  localStream: MediaStream | null;
  mic: boolean; cam: boolean;
  chatFocused: boolean;
  prompt: string | null; // dica contextual (ex.: "F · sentar")
  setPrompt: (p: string | null) => void;
  setMe: (me: Store['me']) => void;
  upsertPlayer: (p: Partial<PlayerState> & { id: string }) => void;
  removePlayer: (id: string) => void;
  addChat: (m: ChatMsg) => void;
  setZone: (z: string | null) => void;
  setRemoteStream: (id: string, s: MediaStream | null) => void;
  setLocalStream: (s: MediaStream | null) => void;
  setMedia: (m: Partial<Pick<Store, 'mic' | 'cam'>>) => void;
  setChatFocused: (v: boolean) => void;
};

// posição local fica fora do React (atualizada a cada frame)
export const localPos = { x: 0, y: 0, z: 0, ry: 0, moving: false, act: null as Act | null };
// pedidos de ação vindos do teclado ou dos botões de toque; consumidos no frame do jogador local
// use = tecla F: senta/levanta, pega/devolve patinete, conforme o que estiver perto
export const actionQueue: ('use' | 'dance')[] = [];

export const useStore = create<Store>((set) => ({
  me: null,
  players: {},
  chat: [],
  zone: null,
  remoteStreams: {},
  localStream: null,
  mic: false, cam: false,
  chatFocused: false,
  prompt: null,
  setPrompt: (prompt) => set({ prompt }),
  setMe: (me) => set({ me }),
  upsertPlayer: (p) =>
    set((s) => {
      const prev = s.players[p.id];
      const next = { ...(prev ?? { nick: '???', char: 'founder.1.2', x: 0, y: 0, z: 0, ry: 0, moving: false }), ...p, t: Date.now() } as PlayerState;
      // mensagem de estado sem act = de pé (JSON não carrega undefined, então limpa aqui)
      if ('x' in p) next.act = typeof p.act === 'string' ? p.act : undefined;
      return { players: { ...s.players, [p.id]: next } };
    }),
  removePlayer: (id) =>
    set((s) => {
      const players = { ...s.players }; delete players[id];
      const remoteStreams = { ...s.remoteStreams }; delete remoteStreams[id];
      return { players, remoteStreams };
    }),
  addChat: (m) => set((s) => ({ chat: [...s.chat.slice(-99), m] })),
  setZone: (zone) => set({ zone }),
  setRemoteStream: (id, st) =>
    set((s) => {
      const remoteStreams = { ...s.remoteStreams };
      if (st) remoteStreams[id] = st; else delete remoteStreams[id];
      return { remoteStreams };
    }),
  setLocalStream: (localStream) => set({ localStream }),
  setMedia: (m) => set(m),
  setChatFocused: (chatFocused) => set({ chatFocused }),
}));
