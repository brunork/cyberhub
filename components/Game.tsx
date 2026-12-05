'use client';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing';
import City from './world/City';
import { LocalPlayer, RemotePlayers } from './world/Players';
import Lobby from './ui/Lobby';
import { Chat, HUD, Joystick, MediaDock, Minimap } from './ui/Overlay';
import { createTransport, type Transport } from '../lib/transport';
import { MediaMesh } from '../lib/rtc';
import { P2PTransport } from '../lib/p2p';
import { localPos, useStore } from '../lib/store';
import { randomSpawn } from '../lib/world';
import type { CharacterId } from '../lib/characters';

function uid() { return Math.random().toString(36).slice(2, 10); }

export default function Game() {
  const id = useMemo(() => uid(), []);
  const transport = useMemo<Transport>(() => createTransport(id), [id]);
  const mesh = useRef<MediaMesh | null>(null);
  const me = useStore((s) => s.me);
  const [bubbles, setBubbles] = useState<Record<string, string>>({});
  const [mediaErr, setMediaErr] = useState<string | null>(null);
  const [connErr, setConnErr] = useState<string | null>(null);
  const [touch, setTouch] = useState(false);
  useEffect(() => { setTouch(matchMedia('(pointer: coarse)').matches); }, []);

  const showBubble = useCallback((who: string, text: string) => {
    setBubbles((b) => ({ ...b, [who]: text }));
    setTimeout(() => setBubbles((b) => (b[who] === text ? (({ [who]: _, ...rest }) => rest)(b) : b)), 6000);
  }, []);

  const enter = useCallback(async (nick: string, char: CharacterId) => {
    const st = useStore.getState();
    const sp = randomSpawn(); localPos.x = sp.x; localPos.z = sp.z;
    st.setMe({ id, nick, char });
    transport.on('join', (p) => {
      useStore.getState().upsertPlayer({ id: p.id, nick: p.nick, char: p.char });
      useStore.getState().addChat({ id: uid(), from: 'sys', nick: '', text: `${p.nick} entrou na cidade`, t: Date.now(), system: true });
      mesh.current?.addPeer(p.id);
    });
    transport.on('leave', (pid) => {
      const p = useStore.getState().players[pid];
      if (p) useStore.getState().addChat({ id: uid(), from: 'sys', nick: '', text: `${p.nick} saiu`, t: Date.now(), system: true });
      useStore.getState().removePlayer(pid);
    });
    transport.on('state', (s) => useStore.getState().upsertPlayer(s));
    transport.on('chat', (m) => { useStore.getState().addChat(m); showBubble(m.from, m.text); });
    if (!(transport instanceof P2PTransport)) mesh.current = new MediaMesh(transport);
    try {
      await transport.connect({ id, nick, char });
      st.addChat({ id: uid(), from: 'sys', nick: '', text: `Bem-vindo, ${nick}. Explore a cidade: Praça Central, Distrito Neon, Mercado 404, Docas e Labs.`, t: Date.now(), system: true });
    } catch (e) {
      setConnErr((e as Error).message);
    }
  }, [id, transport, showBubble]);

  useEffect(() => () => { mesh.current?.close(); transport.close(); }, [transport]);

  const sendChat = (text: string) => {
    const m = { id: uid(), from: id, nick: me!.nick, text, t: Date.now() };
    useStore.getState().addChat(m); showBubble(id, text); transport.sendChat(m);
  };
  const toggleMedia = async (mic: boolean, cam: boolean) => {
    setMediaErr(null);
    try { if (transport instanceof P2PTransport) await transport.setMedia(mic, cam); else await mesh.current?.setMedia(mic, cam); }
    catch (e) { setMediaErr('Não foi possível acessar microfone/câmera: ' + ((e as Error).message || 'permissão negada')); }
  };

  if (!me) return <Lobby onEnter={enter} mode={transport.mode} />;

  return (
    <div className="game">
      <Canvas dpr={[1, 1.75]} camera={{ fov: 60, near: 0.1, far: 900, position: [0, 6, 12] }} gl={{ antialias: true, powerPreference: 'high-performance' }}>
        <Suspense fallback={null}>
          <City />
          <LocalPlayer transport={transport} bubble={bubbles[id] ?? null} />
          <RemotePlayers bubbles={bubbles} />
          <EffectComposer>
            <Bloom mipmapBlur intensity={1.1} luminanceThreshold={0.6} luminanceSmoothing={0.2} />
            <Vignette eskil={false} offset={0.2} darkness={0.7} />
          </EffectComposer>
        </Suspense>
      </Canvas>
      <HUD mode={transport.mode} />
      <Minimap />
      <Chat onSend={sendChat} />
      <MediaDock onToggle={toggleMedia} error={mediaErr} />
      {touch && <Joystick />}
      {connErr && <div className="conn-err">{connErr}</div>}
    </div>
  );
}
