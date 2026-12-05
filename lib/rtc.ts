// Áudio e vídeo P2P (malha WebRTC) com sinalização pelo Transport.
// Usa o padrão "perfect negotiation" para evitar colisão de ofertas.
import type { Transport } from './transport';
import { useStore } from './store';

type Peer = { pc: RTCPeerConnection; polite: boolean; makingOffer: boolean; ignoreOffer: boolean; senders: RTCRtpSender[] };

function iceServers(): RTCIceServer[] {
  const s: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  const url = process.env.NEXT_PUBLIC_TURN_URL;
  if (url) s.push({ urls: url, username: process.env.NEXT_PUBLIC_TURN_USERNAME, credential: process.env.NEXT_PUBLIC_TURN_CREDENTIAL });
  return s;
}

export class MediaMesh {
  private peers = new Map<string, Peer>();
  private local: MediaStream | null = null;

  constructor(private t: Transport) {
    t.on('signal', (s) => this.onSignal(s.from, s.data as SignalData));
    t.on('leave', (id) => this.drop(id));
  }

  /** chamado quando um jogador aparece */
  addPeer(id: string) {
    if (this.peers.has(id)) return this.peers.get(id)!;
    const pc = new RTCPeerConnection({ iceServers: iceServers() });
    const peer: Peer = { pc, polite: this.t.id > id, makingOffer: false, ignoreOffer: false, senders: [] };
    this.peers.set(id, peer);
    pc.onicecandidate = ({ candidate }) => candidate && this.send(id, { candidate: candidate.toJSON() });
    pc.onnegotiationneeded = async () => {
      try {
        peer.makingOffer = true;
        await pc.setLocalDescription();
        this.send(id, { description: pc.localDescription!.toJSON() });
      } catch (e) { console.warn('negotiation', e); } finally { peer.makingOffer = false; }
    };
    pc.ontrack = ({ streams }) => {
      const st = streams[0] ?? new MediaStream();
      useStore.getState().setRemoteStream(id, st);
      st.onremovetrack = () => useStore.getState().setRemoteStream(id, st.getTracks().length ? st : null);
    };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') pc.restartIce(); };
    if (this.local) for (const tr of this.local.getTracks()) peer.senders.push(pc.addTrack(tr, this.local));
    return peer;
  }

  private drop(id: string) {
    const p = this.peers.get(id); if (!p) return;
    p.pc.close(); this.peers.delete(id); useStore.getState().setRemoteStream(id, null);
  }

  private send(to: string, data: SignalData) { this.t.sendSignal({ from: this.t.id, to, data }); }

  private async onSignal(from: string, data: SignalData) {
    const peer = this.addPeer(from);
    const { pc } = peer;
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

  /** liga/desliga microfone e câmera */
  async setMedia(mic: boolean, cam: boolean) {
    const wantAudio = mic, wantVideo = cam;
    const hasAudio = !!this.local?.getAudioTracks().length;
    const hasVideo = !!this.local?.getVideoTracks().length;
    const need: MediaStreamConstraints = {};
    if (wantAudio && !hasAudio) need.audio = { echoCancellation: true, noiseSuppression: true };
    if (wantVideo && !hasVideo) need.video = { width: 320, height: 240, frameRate: 20 };
    if (need.audio || need.video) {
      const got = await navigator.mediaDevices.getUserMedia(need);
      if (!this.local) this.local = new MediaStream();
      for (const tr of got.getTracks()) {
        this.local.addTrack(tr);
        for (const p of this.peers.values()) p.senders.push(p.pc.addTrack(tr, this.local));
      }
    }
    this.local?.getAudioTracks().forEach((t) => (t.enabled = wantAudio));
    // câmera desligada: para a trilha de vídeo de vez (apaga a luz da webcam)
    if (!wantVideo && this.local) {
      for (const tr of this.local.getVideoTracks()) {
        tr.stop(); this.local.removeTrack(tr);
        for (const p of this.peers.values()) {
          const s = p.senders.find((x) => x.track === tr);
          if (s) { p.pc.removeTrack(s); p.senders = p.senders.filter((x) => x !== s); }
        }
      }
    }
    useStore.getState().setLocalStream(this.local ? new MediaStream(this.local.getTracks()) : null);
    useStore.getState().setMedia({ mic: wantAudio, cam: wantVideo });
  }

  close() { for (const id of [...this.peers.keys()]) this.drop(id); this.local?.getTracks().forEach((t) => t.stop()); }
}

type SignalData = { description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
