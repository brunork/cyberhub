// Áudio e vídeo P2P (malha WebRTC) com sinalização pelo Transport.
// Usa o padrão "perfect negotiation" para evitar colisão de ofertas.
// Cada trilha só vai para quem está perto (lib/proximity.ts): fora do alcance o sender
// fica com trilha nula, o que corta o envio sem renegociar a conexão.
import type { Transport } from './transport';
import { useStore } from './store';
import { GATE_INTERVAL, InboundMedia, OutboundGate, distanceTo, type Kind, type MediaFlags } from './proximity';

type Peer = { pc: RTCPeerConnection; polite: boolean; makingOffer: boolean; ignoreOffer: boolean; senders: Partial<Record<Kind, RTCRtpSender>> };

function iceServers(): RTCIceServer[] {
  const s: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  const url = process.env.NEXT_PUBLIC_TURN_URL;
  if (url) s.push({ urls: url, username: process.env.NEXT_PUBLIC_TURN_USERNAME, credential: process.env.NEXT_PUBLIC_TURN_CREDENTIAL });
  return s;
}

export class MediaMesh {
  private peers = new Map<string, Peer>();
  private tracks: Partial<Record<Kind, MediaStreamTrack>> = {};
  private flags: MediaFlags = { mic: false, cam: false };
  private inbound = new InboundMedia((id, stream) => useStore.getState().setRemoteStream(id, stream));
  private gate = new OutboundGate(
    (id, kind, on) => {
      const peer = this.peers.get(id), track = this.tracks[kind];
      if (!peer) return;
      const sender = peer.senders[kind];
      if (!on) { sender?.replaceTrack(null).catch(() => {}); return; }
      if (!track) return;
      if (sender) sender.replaceTrack(track).catch((e) => console.warn('replaceTrack', e));
      else peer.senders[kind] = peer.pc.addTrack(track); // primeira vez: renegocia
    },
    (id, flags) => this.send(id, { media: flags }),
  );
  private timer: number;

  constructor(private t: Transport) {
    t.on('signal', (s) => this.onSignal(s.from, s.data as SignalData));
    t.on('leave', (id) => this.drop(id));
    this.timer = window.setInterval(() => this.syncMedia(), GATE_INTERVAL);
  }

  /** chamado quando um jogador aparece */
  addPeer(id: string) {
    if (this.peers.has(id)) return this.peers.get(id)!;
    const pc = new RTCPeerConnection({ iceServers: iceServers() });
    const peer: Peer = { pc, polite: this.t.id > id, makingOffer: false, ignoreOffer: false, senders: {} };
    this.peers.set(id, peer);
    pc.onicecandidate = ({ candidate }) => candidate && this.send(id, { candidate: candidate.toJSON() });
    pc.onnegotiationneeded = async () => {
      try {
        peer.makingOffer = true;
        await pc.setLocalDescription();
        this.send(id, { description: pc.localDescription!.toJSON() });
      } catch (e) { console.warn('negotiation', e); } finally { peer.makingOffer = false; }
    };
    pc.ontrack = ({ track }) => this.inbound.addTrack(id, track);
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') pc.restartIce(); };
    return peer;
  }

  private drop(id: string) {
    const p = this.peers.get(id); if (!p) return;
    p.pc.close(); this.peers.delete(id); this.gate.forget(id); this.inbound.drop(id);
  }

  private send(to: string, data: SignalData) { this.t.sendSignal({ from: this.t.id, to, data }); }

  private async onSignal(from: string, data: SignalData) {
    const peer = this.addPeer(from);
    const { pc } = peer;
    if (data.media) { this.inbound.setFlags(from, data.media); return; }
    try {
      if (data.description) {
        const offerCollision = data.description.type === 'offer' && (peer.makingOffer || pc.signalingState !== 'stable');
        peer.ignoreOffer = !peer.polite && offerCollision;
        if (peer.ignoreOffer) return;
        await pc.setRemoteDescription(data.description);
        if (data.description.type === 'offer') {
          await pc.setLocalDescription();
          this.send(from, { description: pc.localDescription!.toJSON() });
        }
      } else if (data.candidate) {
        try { await pc.addIceCandidate(data.candidate); } catch (e) { if (!peer.ignoreOffer) throw e; }
      }
    } catch (e) { console.warn('signal', e); }
  }

  /** liga/desliga microfone e câmera; quem recebe é decidido por syncMedia, pela distância */
  async setMedia(mic: boolean, cam: boolean) {
    const need: MediaStreamConstraints = {};
    if (mic && !this.tracks.audio) need.audio = { echoCancellation: true, noiseSuppression: true };
    if (cam && !this.tracks.video) need.video = { width: 320, height: 240, frameRate: 20 };
    if (need.audio || need.video) {
      const got = await navigator.mediaDevices.getUserMedia(need);
      const [a] = got.getAudioTracks(), [v] = got.getVideoTracks();
      if (a) this.tracks.audio = a;
      if (v) this.tracks.video = v;
    }
    if (this.tracks.audio) this.tracks.audio.enabled = mic;
    this.flags = { mic, cam };
    this.syncMedia();
    // câmera desligada: para a trilha de vez (apaga a luz da webcam)
    if (!cam && this.tracks.video) { this.tracks.video.stop(); delete this.tracks.video; }
    const own = [...(mic && this.tracks.audio ? [this.tracks.audio] : []), ...(this.tracks.video ? [this.tracks.video] : [])];
    useStore.getState().setLocalStream(own.length ? new MediaStream(own) : null);
    useStore.getState().setMedia({ mic, cam });
  }

  private syncMedia() {
    const canAudio = this.flags.mic && !!this.tracks.audio, canVideo = this.flags.cam && !!this.tracks.video;
    for (const id of this.peers.keys()) this.gate.update(id, distanceTo(id), canAudio, canVideo);
  }

  close() {
    clearInterval(this.timer);
    for (const id of [...this.peers.keys()]) this.drop(id);
    Object.values(this.tracks).forEach((t) => t.stop());
  }
}

type SignalData = { description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit; media?: MediaFlags };
