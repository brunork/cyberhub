// Rede P2P real: cada usuário é um peer WebRTC conectado direto aos outros.
// A descoberta (sinalização) usa relays públicos Nostr via Trystero, sem servidor nem chave.
// Depois que os peers se conectam, posição, chat, áudio e vídeo trafegam direto entre os
// navegadores, criptografados ponta a ponta. Áudio e vídeo só vão para quem está perto (lib/proximity.ts).
import { joinRoom, type Room } from 'trystero';
import type { ChatWire, Hello, StateMsg, Transport, TransportEvents } from './transport';
import { useStore } from './store';
import { GATE_INTERVAL, InboundMedia, OutboundGate, distanceTo, type MediaFlags } from './proximity';

const APP_ID = 'alienhub.dev/builders-hub';
const ROOM = process.env.NEXT_PUBLIC_ROOM || 'cidade-v1';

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
  private lastState: StateMsg | null = null;
  // mídia: uma trilha de cada tipo, em streams separados para poder mandar só o áudio a quem está mais longe
  private audioStream: MediaStream | null = null;
  private videoStream: MediaStream | null = null;
  private flags: MediaFlags = { mic: false, cam: false };
  private gate: OutboundGate | null = null;
  private gateTimer = 0;
  // chave = peerId do Trystero; só publica quando já sabemos de qual jogador é
  private inbound = new InboundMedia((peerId, stream) => {
    const pid = this.byPeer.get(peerId);
    if (pid) useStore.getState().setRemoteStream(pid, stream);
  });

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
    this.gate = new OutboundGate(
      (peerId, kind, on) => {
        const stream = kind === 'audio' ? this.audioStream : this.videoStream;
        if (!stream) return;
        if (on) room.addStream(stream, { target: peerId }).catch((e) => console.warn('[p2p] addStream', e));
        else room.removeStream(stream, { target: peerId });
      },
      (peerId, f) => { flags.send(f, { target: peerId }).catch(() => {}); },
    );

    hello.onMessage((h, { peerId }) => {
      if (!h || h.id === this.id) return;
      const known = this.byPeer.get(peerId);
      this.byPeer.set(peerId, h.id);
      if (known !== h.id) this.emit('join', h);
      this.inbound.refresh(peerId); // mídia que chegou antes da apresentação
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
    // o que esse peer está mandando para mim (ele decide pela distância)
    flags.onMessage((f, { peerId }) => { this.inbound.setFlags(peerId, f); });

    room.onPeerJoin(({ peerId }) => {
      if (this.me) this.sendHello?.(this.me, peerId);
      if (this.lastState) state.send(this.lastState, { target: peerId }).catch(() => {});
    });
    room.onPeerLeave(({ peerId }) => {
      const pid = this.byPeer.get(peerId);
      this.byPeer.delete(peerId);
      this.gate?.forget(peerId); this.inbound.drop(peerId);
      if (pid && ![...this.byPeer.values()].includes(pid)) {
        useStore.getState().setRemoteStream(pid, null);
        this.emit('leave', pid);
      }
    });
    room.onPeerStream((stream, { peerId }) => {
      stream.getTracks().forEach((t) => this.inbound.addTrack(peerId, t));
      stream.addEventListener('addtrack', (e) => this.inbound.addTrack(peerId, e.track));
    });
    room.onError((e) => console.warn('[p2p]', e.message));

    this.sendHello(me);
    this.gateTimer = window.setInterval(() => this.syncMedia(), GATE_INTERVAL);
    window.addEventListener('pagehide', () => { room.leave(); });
  }

  sendState(s: StateMsg) { this.lastState = s; this.sendStateFn?.(s); }
  sendChat(m: ChatWire) { this.sendChatFn?.(m); }
  sendSignal() { /* a sinalização é feita pelo Trystero */ }

  /** liga/desliga microfone e câmera; quem recebe é decidido por syncMedia, pela distância */
  async setMedia(mic: boolean, cam: boolean) {
    const need: MediaStreamConstraints = {};
    if (mic && !this.audioStream) need.audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    if (cam && !this.videoStream) need.video = { width: 320, height: 240, frameRate: 20 };
    if (need.audio || need.video) {
      const got = await navigator.mediaDevices.getUserMedia(need);
      const [a] = got.getAudioTracks(), [v] = got.getVideoTracks();
      if (a) this.audioStream = new MediaStream([a]);
      if (v) this.videoStream = new MediaStream([v]);
    }
    this.audioStream?.getAudioTracks().forEach((t) => (t.enabled = mic));
    this.flags = { mic, cam };
    this.syncMedia(); // tira (ou põe) o stream de cada peer antes de parar a câmera
    if (!cam && this.videoStream) { this.videoStream.getTracks().forEach((t) => t.stop()); this.videoStream = null; }

    const tracks = [...(mic ? this.audioStream?.getTracks() ?? [] : []), ...(this.videoStream?.getTracks() ?? [])];
    useStore.getState().setLocalStream(tracks.length ? new MediaStream(tracks) : null);
    useStore.getState().setMedia({ mic, cam });
  }

  private syncMedia() {
    if (!this.gate) return;
    const canAudio = this.flags.mic && !!this.audioStream, canVideo = this.flags.cam && !!this.videoStream;
    for (const [peerId, pid] of this.byPeer) this.gate.update(peerId, distanceTo(pid), canAudio, canVideo);
  }

  peerCount() { return new Set(this.byPeer.values()).size; }

  close() {
    clearInterval(this.gateTimer);
    for (const s of [this.audioStream, this.videoStream]) s?.getTracks().forEach((t) => t.stop());
    this.room?.leave();
  }
}
