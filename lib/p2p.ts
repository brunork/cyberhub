// Rede P2P real: cada usuário é um peer WebRTC conectado direto aos outros.
// A descoberta (sinalização) usa relays públicos Nostr via Trystero, sem servidor nem chave.
// Depois que os peers se conectam, posição, chat, áudio e vídeo trafegam direto entre os
// navegadores, criptografados ponta a ponta.
import { joinRoom, type Room } from 'trystero';
import type { ChatWire, Hello, StateMsg, Transport, TransportEvents } from './transport';
import { useStore } from './store';

const APP_ID = 'alienhub.dev/builders-hub';
const ROOM = process.env.NEXT_PUBLIC_ROOM || 'cidade-v1';

type MediaFlags = { id: string; mic: boolean; cam: boolean };

function turnConfig(): RTCIceServer[] | undefined {
  const url = process.env.NEXT_PUBLIC_TURN_URL;
  if (!url) return undefined;
  return [{ urls: url, username: process.env.NEXT_PUBLIC_TURN_USERNAME, credential: process.env.NEXT_PUBLIC_TURN_CREDENTIAL }];
}

export class P2PTransport implements Transport {
  readonly mode = 'p2p' as const;
  readonly id: string;
  private room: Room | null = null;
  private me: Hello | null = null;
  private l: Record<string, ((...a: unknown[]) => void)[]> = {};
  /** peerId (Trystero) -> id do jogador */
  private byPeer = new Map<string, string>();
  private sendHello: ((h: Hello, target?: string) => void) | null = null;
  private sendStateFn: ((s: StateMsg) => void) | null = null;
  private sendChatFn: ((m: ChatWire) => void) | null = null;
  private sendFlags: ((f: MediaFlags, target?: string) => void) | null = null;
  private lastState: StateMsg | null = null;
  // mídia
  private local: MediaStream | null = null;
  private published: MediaStream | null = null;
  private flags = { mic: false, cam: false };
  private pendingStreams = new Map<string, MediaStream>();

  constructor(id: string) { this.id = id; }

  on<K extends keyof TransportEvents>(ev: K, cb: TransportEvents[K]) { (this.l[ev] ??= []).push(cb as (...a: unknown[]) => void); }
  private emit<K extends keyof TransportEvents>(ev: K, ...args: Parameters<TransportEvents[K]>) { for (const cb of this.l[ev] ?? []) cb(...args); }

  async connect(me: Hello) {
    this.me = me;
    const room = joinRoom({ appId: APP_ID, identity: 'none', turnConfig: turnConfig() }, ROOM);
    this.room = room;

    const hello = room.makeAction<Hello>('hello');
    const state = room.makeAction<StateMsg>('state');
    const chat = room.makeAction<ChatWire>('chat');
    const flags = room.makeAction<MediaFlags>('media');

    this.sendHello = (h, target) => { hello.send(h, target ? { target } : undefined).catch(() => {}); };
    this.sendStateFn = (s) => { state.send(s).catch(() => {}); };
    this.sendChatFn = (m) => { chat.send(m).catch(() => {}); };
    this.sendFlags = (f, target) => { flags.send(f, target ? { target } : undefined).catch(() => {}); };

    hello.onMessage((h, { peerId }) => {
      if (!h || h.id === this.id) return;
      const known = this.byPeer.get(peerId);
      this.byPeer.set(peerId, h.id);
      if (known !== h.id) this.emit('join', h);
      const pending = this.pendingStreams.get(peerId);
      if (pending) { this.pendingStreams.delete(peerId); useStore.getState().setRemoteStream(h.id, pending); }
    });
    state.onMessage((s, { peerId }) => {
      const pid = this.byPeer.get(peerId);
      if (!pid || s.id !== pid) return; // ignora quem ainda não se apresentou ou tenta se passar por outro
      this.emit('state', s);
    });
    chat.onMessage((m, { peerId }) => {
      const pid = this.byPeer.get(peerId);
      if (!pid || m.from !== pid) return;
      this.emit('chat', { ...m, text: String(m.text).slice(0, 280) });
    });
    flags.onMessage((f, { peerId }) => {
      const pid = this.byPeer.get(peerId);
      if (pid && !f.mic && !f.cam) useStore.getState().setRemoteStream(pid, null);
    });

    room.onPeerJoin(({ peerId }) => {
      if (this.me) this.sendHello?.(this.me, peerId);
      if (this.lastState) state.send(this.lastState, { target: peerId }).catch(() => {});
      if (this.published) room.addStream(this.published, { target: peerId }).catch(() => {});
      this.sendFlags?.({ id: this.id, ...this.flags }, peerId);
    });
    room.onPeerLeave(({ peerId }) => {
      const pid = this.byPeer.get(peerId);
      this.byPeer.delete(peerId); this.pendingStreams.delete(peerId);
      if (pid && ![...this.byPeer.values()].includes(pid)) {
        useStore.getState().setRemoteStream(pid, null);
        this.emit('leave', pid);
      }
    });
    room.onPeerStream((stream, { peerId }) => {
      const pid = this.byPeer.get(peerId);
      const clear = () => { if (pid && !stream.getTracks().some((t) => t.readyState === 'live')) useStore.getState().setRemoteStream(pid, null); };
      stream.onremovetrack = clear;
      stream.getTracks().forEach((t) => t.addEventListener('ended', clear));
      if (pid) useStore.getState().setRemoteStream(pid, stream);
      else this.pendingStreams.set(peerId, stream);
    });
    room.onError((e) => console.warn('[p2p]', e.message));

    this.sendHello(me);
    window.addEventListener('pagehide', () => { room.leave(); });
  }

  sendState(s: StateMsg) { this.lastState = s; this.sendStateFn?.(s); }
  sendChat(m: ChatWire) { this.sendChatFn?.(m); }
  sendSignal() { /* a sinalização é feita pelo Trystero */ }

  /** liga/desliga microfone e câmera e publica para todos os peers */
  async setMedia(mic: boolean, cam: boolean) {
    const hasAudio = !!this.local?.getAudioTracks().length;
    const hasVideo = !!this.local?.getVideoTracks().length;
    const need: MediaStreamConstraints = {};
    if (mic && !hasAudio) need.audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    if (cam && !hasVideo) need.video = { width: 320, height: 240, frameRate: 20 };
    if (need.audio || need.video) {
      const got = await navigator.mediaDevices.getUserMedia(need);
      if (!this.local) this.local = new MediaStream();
      got.getTracks().forEach((t) => this.local!.addTrack(t));
    }
    this.local?.getAudioTracks().forEach((t) => (t.enabled = mic));
    if (!cam && this.local) for (const t of this.local.getVideoTracks()) { t.stop(); this.local.removeTrack(t); }

    // republica: tira o stream antigo e envia um novo com as trilhas atuais
    if (this.room) {
      if (this.published) this.room.removeStream(this.published);
      this.published = null;
      const tracks = this.local?.getTracks().filter((t) => t.readyState === 'live') ?? [];
      if ((mic || cam) && tracks.length) {
        this.published = new MediaStream(tracks);
        await this.room.addStream(this.published).catch((e) => console.warn('[p2p] addStream', e));
      }
    }
    this.flags = { mic, cam };
    this.sendFlags?.({ id: this.id, mic, cam });
    useStore.getState().setLocalStream(this.local && (mic || cam) ? new MediaStream(this.local.getTracks()) : null);
    useStore.getState().setMedia({ mic, cam });
  }

  peerCount() { return new Set(this.byPeer.values()).size; }

  close() {
    this.local?.getTracks().forEach((t) => t.stop());
    this.room?.leave();
  }
}
