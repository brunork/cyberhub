import { create } from 'zustand';
import type { CharacterId } from './characters';

export type PlayerState = {
  id: string;
  nick: string;
  char: CharacterId;
  x: number; y: number; z: number; ry: number;
  moving: boolean;
  t: number; // último update (ms)
};

export type ChatMsg = { id: string; from: string; nick: string; text: string; t: number; system?: boolean };

type Store = {
  me: { id: string; nick: string; char: CharacterId } | null;
  players: Record<string, PlayerState>;
  chat: ChatMsg[];
  zone: string | null;
  remoteStreams: Record<string, MediaStream>;
  localStream: MediaStream | null;
  mic: boolean; cam: boolean;
  chatFocused: boolean;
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
export const localPos = { x: 0, y: 0, z: 0, ry: 0, moving: false };

export const useStore = create<Store>((set) => ({
  me: null,
  players: {},
  chat: [],
  zone: null,
  remoteStreams: {},
  localStream: null,
  mic: false, cam: false,
  chatFocused: false,
  setMe: (me) => set({ me }),
  upsertPlayer: (p) =>
    set((s) => {
      const prev = s.players[p.id];
      const next = { ...(prev ?? { nick: '???', char: 'alien', x: 0, y: 0, z: 0, ry: 0, moving: false }), ...p, t: Date.now() } as PlayerState;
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
