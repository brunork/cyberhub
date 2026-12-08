'use client';
import type { TransportMode } from '../../lib/transport';
import { useEffect, useMemo, useRef, useState } from 'react';
import { actionQueue, localPos, useStore } from '../../lib/store';
import { HALF, SHORE, SITE, SOLIDS, ZONES } from '../../lib/world';
import { accentOf } from '../../lib/characters';
import { HEAR, SEE } from '../../lib/proximity';
import { touchMove } from '../world/Players';

// ---------- chat de texto ----------
export function Chat({ onSend }: { onSend: (text: string) => void }) {
  const chat = useStore((s) => s.chat);
  const setFocused = useStore((s) => s.setChatFocused);
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { list.current?.scrollTo(0, list.current.scrollHeight); }, [chat]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && document.activeElement !== input.current) { e.preventDefault(); input.current?.focus(); }
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);
  return (
    <div className="chat">
      <div className="chat-list" ref={list}>
        {chat.map((m) => (
          <div key={m.id} className={'msg' + (m.system ? ' sys' : '')}>
            {!m.system && <b>{m.nick}:</b>} {m.text}
          </div>
        ))}
      </div>
      <input ref={input} value={text} maxLength={200} placeholder="Enter para conversar…"
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { if (text.trim()) onSend(text.trim()); setText(''); input.current?.blur(); }
          if (e.key === 'Escape') input.current?.blur();
          e.stopPropagation();
        }} />
    </div>
  );
}

// ---------- áudio/vídeo por proximidade ----------

function RemoteMedia({ id, stream }: { id: string; stream: MediaStream }) {
  const audio = useRef<HTMLAudioElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(false);
  const p = useStore((s) => s.players[id]);
  useEffect(() => { if (audio.current) audio.current.srcObject = stream; if (video.current) video.current.srcObject = stream; }, [stream, near]);
  useEffect(() => {
    const t = setInterval(() => {
      const pl = useStore.getState().players[id]; if (!pl || !audio.current) return;
      const d = Math.hypot(pl.x - localPos.x, pl.z - localPos.z);
      audio.current.volume = Math.max(0, Math.min(1, 1 - d / HEAR));
      setNear(d < SEE);
    }, 200);
    return () => clearInterval(t);
  }, [id]);
  const hasVideo = stream.getVideoTracks().some((t) => t.readyState === 'live');
  return (
    <>
      <audio ref={audio} autoPlay playsInline />
      {near && hasVideo && (
        <div className="tile">
          <video ref={video} autoPlay playsInline muted />
          <span>{p?.nick ?? '...'}</span>
        </div>
      )}
    </>
  );
}

export function MediaDock({ onToggle, error }: { onToggle: (kind: 'mic' | 'cam') => void; error: string | null }) {
  const { mic, cam, localStream, remoteStreams, me } = useStore();
  const self = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (self.current) self.current.srcObject = localStream; }, [localStream, cam]);
  return (
    <div className="media">
      <div className="tiles">
        {cam && localStream && (
          <div className="tile me"><video ref={self} autoPlay playsInline muted /><span>{me?.nick} (você)</span></div>
        )}
        {Object.entries(remoteStreams).map(([id, st]) => <RemoteMedia key={id} id={id} stream={st} />)}
      </div>
      <div className="media-btns">
        <button className={mic ? 'on' : ''} onClick={() => onToggle('mic')}>{mic ? '🎙️ Mic ligado' : '🎙️ Ligar mic'}</button>
        <button className={cam ? 'on' : ''} onClick={() => onToggle('cam')}>{cam ? '📷 Câmera ligada' : '📷 Ligar câmera'}</button>
      </div>
      {error && <div className="err">{error}</div>}
      <div className="hint">Áudio e vídeo por proximidade: chegue perto de alguém para ouvir e ver.</div>
    </div>
  );
}

// ---------- minimapa ----------
export function Minimap() {
  const ref = useRef<HTMLCanvasElement>(null);
  const base = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas'); c.width = c.height = 180;
    const g = c.getContext('2d')!; const k = 180 / (HALF * 2);
    g.fillStyle = '#0b0e13'; g.fillRect(0, 0, 180, 180);
    for (const z of ZONES) { g.fillStyle = z.color + '22'; g.beginPath(); g.arc((z.x + HALF) * k, (z.z + HALF) * k, z.r * k, 0, 7); g.fill(); }
    g.fillStyle = '#1a1030'; g.fillRect(0, (SHORE + HALF) * k, 180, 180);
    g.fillStyle = '#6b4a33';
    for (const b of SITE.pier) g.fillRect((b.x - b.w / 2 + HALF) * k, (b.z - b.d / 2 + HALF) * k, b.w * k, b.d * k);
    g.fillStyle = '#2a3140';
    for (const b of SOLIDS) g.fillRect((b.x - b.w / 2 + HALF) * k, (b.z - b.d / 2 + HALF) * k, b.w * k, b.d * k);
    return c;
  }, []);
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const c = ref.current; if (c && base) {
        const g = c.getContext('2d')!; const k = 180 / (HALF * 2);
        g.drawImage(base, 0, 0);
        for (const p of Object.values(useStore.getState().players)) {
          g.fillStyle = accentOf(p.char);
          g.beginPath(); g.arc((p.x + HALF) * k, (p.z + HALF) * k, 3, 0, 7); g.fill();
        }
        const x = (localPos.x + HALF) * k, y = (localPos.z + HALF) * k;
        g.save(); g.translate(x, y); g.rotate(-localPos.ry + Math.PI);
        g.fillStyle = '#3DF58A'; g.beginPath(); g.moveTo(0, -6); g.lineTo(4, 4); g.lineTo(-4, 4); g.fill(); g.restore();
      }
      raf = requestAnimationFrame(draw);
    };
    draw(); return () => cancelAnimationFrame(raf);
  }, [base]);
  return <canvas ref={ref} className="minimap" width={180} height={180} />;
}

// ---------- HUD ----------
export function HUD({ mode }: { mode: TransportMode }) {
  const zone = useStore((s) => s.zone);
  const count = useStore((s) => Object.keys(s.players).length + 1);
  const [help, setHelp] = useState(true);
  const prompt = useStore((s) => s.prompt);
  const [flash, setFlash] = useState<string | null>(null);
  useEffect(() => { if (zone) { setFlash(zone); const t = setTimeout(() => setFlash(null), 2500); return () => clearTimeout(t); } }, [zone]);
  return (
    <>
      <div className="hud-top">
        <span className="pill">● {count} online</span>
        <span className="pill zone">{zone ?? 'Ruas da cidade'}</span>
        {mode === 'local' && <span className="pill warn">modo local (abas deste navegador)</span>}
        {mode === 'p2p' && <span className="pill">P2P</span>}
      </div>
      {flash && <div className="zone-flash">{flash}</div>}
      {prompt && <div className="prompt"><kbd>F</kbd>{prompt.replace(/^F · /, '')}</div>}
      {help && (
        <div className="help" onClick={() => setHelp(false)}>
          <b>Controles</b>
          <div>WASD / setas: andar · Shift: correr</div>
          <div>Arrastar o mouse: girar câmera · Rodinha: zoom</div>
          <div>Enter: chat · Q/E: girar câmera</div>
          <div>F: sentar · pegar patinete nas estações ⚡ · 1: dançar</div>
          <div>Entre nos prédios com porta de vidro</div>
          <small>clique para fechar</small>
        </div>
      )}
    </>
  );
}

// ---------- joystick touch ----------
// Botões de ação no celular (o teclado usa F e 1)
export function TouchActions() {
  const prompt = useStore((s) => s.prompt);
  return (
    <div className="touch-acts">
      {prompt && <button onClick={() => actionQueue.push('use')}>{prompt.replace(/^F · /, '')}</button>}
      <button onClick={() => actionQueue.push('dance')}>Dançar</button>
    </div>
  );
}

export function Joystick() {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const origin = useRef({ x: 0, y: 0 });
  return (
    <div className="joy"
      onPointerDown={(e) => { origin.current = { x: e.clientX, y: e.clientY }; setPos({ x: 0, y: 0 }); (e.target as HTMLElement).setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => {
        if (!pos) return;
        const dx = e.clientX - origin.current.x, dy = e.clientY - origin.current.y;
        const l = Math.min(50, Math.hypot(dx, dy)); const a = Math.atan2(dy, dx);
        const x = Math.cos(a) * l, y = Math.sin(a) * l;
        setPos({ x, y }); touchMove.x = x / 50; touchMove.y = y / 50;
      }}
      onPointerUp={() => { setPos(null); touchMove.x = 0; touchMove.y = 0; }}>
      <div className="knob" style={{ transform: `translate(${pos?.x ?? 0}px, ${pos?.y ?? 0}px)` }} />
    </div>
  );
}
