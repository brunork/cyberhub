// Mídia por proximidade: cada pessoa só envia áudio/vídeo para quem está perto.
// Quem envia decide por peer (economiza upload, que é o gargalo da malha completa);
// quem recebe só toca o que o remetente anunciou que está mandando para ele.
import { localPos, useStore } from './store';

export const HEAR = 35; // metros: até onde o áudio chega (o volume cai com a distância)
export const SEE = 25; // metros: até onde o vídeo aparece
// Histerese: começa a enviar um pouco antes de entrar no alcance (a negociação leva ~1 s)
// e só para bem depois de sair, para não ficar ligando e desligando na borda.
const START = 6, STOP = 14;
export const GATE_INTERVAL = 400; // ms

export type Kind = 'audio' | 'video';
export type MediaFlags = { mic: boolean; cam: boolean };

export function distanceTo(playerId: string) {
  const p = useStore.getState().players[playerId];
  return p ? Math.hypot(p.x - localPos.x, p.z - localPos.z) : Infinity;
}

const inRange = (range: number, d: number, sending: boolean) => d < range + (sending ? STOP : START);

/** Lado de quem envia: guarda o que já vai para cada peer e aplica só as mudanças. */
export class OutboundGate {
  private sent = new Map<string, { audio: boolean; video: boolean }>();

  constructor(
    private apply: (peer: string, kind: Kind, on: boolean) => void,
    private announce: (peer: string, flags: MediaFlags) => void,
  ) {}

  update(peer: string, distance: number, canAudio: boolean, canVideo: boolean) {
    const prev = this.sent.get(peer) ?? { audio: false, video: false };
    const next = {
      audio: canAudio && inRange(HEAR, distance, prev.audio),
      video: canVideo && inRange(SEE, distance, prev.video),
    };
    if (next.audio === prev.audio && next.video === prev.video) return;
    if (next.audio !== prev.audio) this.apply(peer, 'audio', next.audio);
    if (next.video !== prev.video) this.apply(peer, 'video', next.video);
    this.sent.set(peer, next);
    this.announce(peer, { mic: next.audio, cam: next.video });
  }

  forget(peer: string) { this.sent.delete(peer); }
}

/** Lado de quem recebe: junta as trilhas de um remetente e expõe só as anunciadas. */
export class InboundMedia {
  private by = new Map<string, { audio?: MediaStreamTrack; video?: MediaStreamTrack; flags: MediaFlags }>();

  constructor(private publish: (key: string, stream: MediaStream | null) => void) {}

  private entry(key: string) {
    let e = this.by.get(key);
    if (!e) { e = { flags: { mic: false, cam: false } }; this.by.set(key, e); }
    return e;
  }

  addTrack(key: string, track: MediaStreamTrack) {
    const e = this.entry(key), kind = track.kind as Kind;
    e[kind] = track;
    track.addEventListener('ended', () => { if (this.by.get(key)?.[kind] === track) { delete e[kind]; this.refresh(key); } });
    this.refresh(key);
  }

  setFlags(key: string, flags: MediaFlags) {
    this.entry(key).flags = { mic: !!flags.mic, cam: !!flags.cam };
    this.refresh(key);
  }

  refresh(key: string) {
    const e = this.by.get(key); if (!e) return;
    const live = (t?: MediaStreamTrack) => (t && t.readyState === 'live' ? [t] : []);
    const tracks = [...(e.flags.mic ? live(e.audio) : []), ...(e.flags.cam ? live(e.video) : [])];
    this.publish(key, tracks.length ? new MediaStream(tracks) : null);
  }

  drop(key: string) {
    if (!this.by.delete(key)) return;
    this.publish(key, null);
  }
}
