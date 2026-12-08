// Camada de comunicação em tempo real.
// - SupabaseTransport: produção (Supabase Realtime: presence + broadcast). Gratuito no plano free.
// - LocalTransport: modo demo sem backend (BroadcastChannel: funciona entre abas do mesmo navegador).
import { createClient, type RealtimeChannel } from '@supabase/supabase-js';
import type { AvatarCode } from './characters';
import { P2PTransport } from './p2p';

export type Hello = { id: string; nick: string; char: AvatarCode };
// act é opcional: clientes antigos não mandam e ignoram o campo (e valores que não conhecem)
export const ACTS = ['sit', 'dance', 'ride'] as const;
export type Act = (typeof ACTS)[number];
export const isAct = (a: unknown): a is Act => (ACTS as readonly unknown[]).includes(a);
export type StateMsg = { id: string; x: number; y: number; z: number; ry: number; moving: boolean; act?: Act };
export type ChatWire = { id: string; from: string; nick: string; text: string; t: number };
export type SignalMsg = { from: string; to: string; data: unknown };

export type TransportEvents = {
  join: (p: Hello) => void;
  leave: (id: string) => void;
  state: (s: StateMsg) => void;
  chat: (m: ChatWire) => void;
  signal: (s: SignalMsg) => void;
};

export type TransportMode = 'p2p' | 'supabase' | 'local';

export interface Transport {
  readonly mode: TransportMode;
  readonly id: string;
  connect(me: Hello): Promise<void>;
  sendState(s: StateMsg): void;
  sendChat(m: ChatWire): void;
  sendSignal(s: SignalMsg): void;
  on<K extends keyof TransportEvents>(ev: K, cb: TransportEvents[K]): void;
  close(): void;
}

class Emitter {
  private l: Record<string, ((...a: unknown[]) => void)[]> = {};
  on<K extends keyof TransportEvents>(ev: K, cb: TransportEvents[K]) {
    (this.l[ev] ??= []).push(cb as (...a: unknown[]) => void);
  }
  emit<K extends keyof TransportEvents>(ev: K, ...args: Parameters<TransportEvents[K]>) {
    for (const cb of this.l[ev] ?? []) cb(...args);
  }
}

const ROOM = 'alienhub-cyberhub-v1';

export class SupabaseTransport extends Emitter implements Transport {
  readonly mode = 'supabase' as const;
  readonly id: string;
  private ch: RealtimeChannel | null = null;
  private known = new Set<string>();
  constructor(id: string, private url: string, private key: string) { super(); this.id = id; }

  async connect(me: Hello) {
    const sb = createClient(this.url, this.key, { realtime: { params: { eventsPerSecond: 40 } } });
    const ch = sb.channel(ROOM, { config: { presence: { key: me.id }, broadcast: { self: false, ack: false } } });
    this.ch = ch;
    ch.on('presence', { event: 'sync' }, () => {
      const st = ch.presenceState<Hello>();
      const now = new Set(Object.keys(st));
      for (const key of now) {
        if (key === this.id) continue;
        if (!this.known.has(key)) { const meta = st[key][0]; this.emit('join', { id: key, nick: meta.nick, char: meta.char }); }
      }
      for (const key of this.known) if (!now.has(key)) this.emit('leave', key);
      this.known = new Set([...now].filter((k) => k !== this.id));
    });
    ch.on('broadcast', { event: 'state' }, ({ payload }) => this.emit('state', payload as StateMsg));
    ch.on('broadcast', { event: 'chat' }, ({ payload }) => this.emit('chat', payload as ChatWire));
    ch.on('broadcast', { event: 'signal' }, ({ payload }) => {
      const s = payload as SignalMsg; if (s.to === this.id) this.emit('signal', s);
    });
    await new Promise<void>((resolve, reject) => {
      ch.subscribe(async (status) => {
        if (status === 'SUBSCRIBED') { await ch.track(me); resolve(); }
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') reject(new Error('Falha ao conectar no Supabase Realtime: ' + status));
      });
    });
  }
  sendState(s: StateMsg) { this.ch?.send({ type: 'broadcast', event: 'state', payload: s }); }
  sendChat(m: ChatWire) { this.ch?.send({ type: 'broadcast', event: 'chat', payload: m }); }
  sendSignal(s: SignalMsg) { this.ch?.send({ type: 'broadcast', event: 'signal', payload: s }); }
  close() { this.ch?.unsubscribe(); }
}

export class LocalTransport extends Emitter implements Transport {
  readonly mode = 'local' as const;
  readonly id: string;
  private bc: BroadcastChannel | null = null;
  private seen = new Map<string, number>();
  private me: Hello | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  constructor(id: string) { super(); this.id = id; }

  async connect(me: Hello) {
    this.me = me;
    const bc = new BroadcastChannel(ROOM);
    this.bc = bc;
    bc.onmessage = (e) => {
      const { type, payload } = e.data ?? {};
      if (type === 'hello' || type === 'hello-reply') {
        const p = payload as Hello;
        if (p.id === this.id) return;
        if (!this.seen.has(p.id)) this.emit('join', p);
        this.seen.set(p.id, Date.now());
        if (type === 'hello') bc.postMessage({ type: 'hello-reply', payload: this.me });
      } else if (type === 'bye') {
        const id = payload as string; if (this.seen.delete(id)) this.emit('leave', id);
      } else if (type === 'state') {
        const s = payload as StateMsg; if (s.id !== this.id) { this.seen.set(s.id, Date.now()); this.emit('state', s); }
      } else if (type === 'chat') this.emit('chat', payload as ChatWire);
      else if (type === 'signal') { const s = payload as SignalMsg; if (s.to === this.id) this.emit('signal', s); }
    };
    bc.postMessage({ type: 'hello', payload: me });
    this.timer = setInterval(() => {
      bc.postMessage({ type: 'hello-reply', payload: me });
      const now = Date.now();
      for (const [id, t] of this.seen) if (now - t > 75000) { this.seen.delete(id); this.emit('leave', id); }
    }, 2000);
    window.addEventListener('pagehide', () => bc.postMessage({ type: 'bye', payload: this.id }));
  }
  sendState(s: StateMsg) { this.bc?.postMessage({ type: 'state', payload: s }); }
  sendChat(m: ChatWire) { this.bc?.postMessage({ type: 'chat', payload: m }); }
  sendSignal(s: SignalMsg) { this.bc?.postMessage({ type: 'signal', payload: s }); }
  close() { this.bc?.postMessage({ type: 'bye', payload: this.id }); if (this.timer) clearInterval(this.timer); this.bc?.close(); }
}

/**
 * Padrão: P2P (cada usuário é um peer, sem backend).
 * NEXT_PUBLIC_TRANSPORT=supabase usa Supabase Realtime para presença/estado (com as chaves no env).
 * NEXT_PUBLIC_TRANSPORT=local usa BroadcastChannel (só abas do mesmo navegador, para desenvolvimento offline).
 */
export function createTransport(id: string): Transport {
  const kind = process.env.NEXT_PUBLIC_TRANSPORT || 'p2p';
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (kind === 'supabase' && url && key) return new SupabaseTransport(id, url, key);
  if (kind === 'local') return new LocalTransport(id);
  return new P2PTransport(id);
}
