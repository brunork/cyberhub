'use client';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing';
import City from './world/City';
import { preloadAvatars } from './world/Avatar';
import { preloadKit } from './world/Modular';
import { preloadFurniture } from './world/Interiors';
import { LocalPlayer, RemotePlayers } from './world/Players';
import Lobby from './ui/Lobby';
import Loading from './ui/Loading';
import { Chat, HUD, Joystick, MediaDock, Minimap, TouchActions } from './ui/Overlay';
import { createTransport, type Transport } from '../lib/transport';
import { MediaMesh } from '../lib/rtc';
import { P2PTransport } from '../lib/p2p';
import { localPos, useStore } from '../lib/store';
import { randomSpawn } from '../lib/world';
import type { AvatarCode } from '../lib/characters';

// começa a baixar os modelos enquanto a pessoa está no lobby
preloadAvatars();
preloadKit();
preloadFurniture();

function uid() { return Math.random().toString(36).slice(2, 10); }

// Montado dentro do Suspense: só roda quando tudo carregou. Espera alguns frames (compilação
// dos shaders) antes de tirar a tela de carregamento.
function Ready({ onReady }: { onReady: () => void }) {
  const n = useRef(0);
  useFrame(() => { if (++n.current === 4) onReady(); });
  return null;
}

export default function Game() {
  const id = useMemo(() => uid(), []);
  const transport = useMemo<Transport>(() => createTransport(id), [id]);
  const mesh = useRef<MediaMesh | null>(null);
  const me = useStore((s) => s.me);
  const [bubbles, setBubbles] = useState<Record<string, string>>({});
  const [mediaErr, setMediaErr] = useState<string | null>(null);
  const [connErr, setConnErr] = useState<string | null>(null);
  const [touch, setTouch] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => { setTouch(matchMedia('(pointer: coarse)').matches); }, []);

  const showBubble = useCallback((who: string, text: string) => {
    setBubbles((b) => ({ ...b, [who]: text }));
    setTimeout(() => setBubbles((b) => (b[who] === text ? (({ [who]: _, ...rest }) => rest)(b) : b)), 6000);
  }, []);

  const enter = useCallback(async (nick: string, char: AvatarCode) => {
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
      st.addChat({ id: uid(), from: 'sys', nick: '', text: `Bem-vindo, ${nick}. Dá pra entrar no Café Commit, no Coworking Monorepo, no AI Labs e na Hacker House (F para sentar). Para ir longe, pegue um patinete numa estação ⚡ com F. Também tem Praça do Launch, Garagem, Arena Demo Day, Feira de SaaS e o Pier na orla.`, t: Date.now(), system: true });
    } catch (e) {
      setConnErr((e as Error).message);
    }
  }, [id, transport, showBubble]);

  useEffect(() => () => { mesh.current?.close(); transport.close(); }, [transport]);

  const sendChat = (text: string) => {
    const m = { id: uid(), from: id, nick: me!.nick, text, t: Date.now() };
    useStore.getState().addChat(m); showBubble(id, text); transport.sendChat(m);
  };
  // Cliques seguidos entram numa fila e partem do último estado pedido, não do que o store
  // ainda mostra enquanto a permissão de câmera/mic está pendente.
  const wantedMedia = useRef({ mic: false, cam: false });
  const mediaQueue = useRef(Promise.resolve());
  const toggleMedia = (kind: 'mic' | 'cam') => {
    const next = { ...wantedMedia.current, [kind]: !wantedMedia.current[kind] };
    wantedMedia.current = next;
    mediaQueue.current = mediaQueue.current.then(async () => {
      setMediaErr(null);
      try { if (transport instanceof P2PTransport) await transport.setMedia(next.mic, next.cam); else await mesh.current?.setMedia(next.mic, next.cam); }
      catch (e) {
        const { mic, cam } = useStore.getState(); wantedMedia.current = { mic, cam };
        setMediaErr('Não foi possível acessar microfone/câmera: ' + ((e as Error).message || 'permissão negada'));
      }
    });
  };

  if (!me) return <Lobby onEnter={enter} mode={transport.mode} />;

  return (
    <div className="game">
      <Canvas dpr={[1, 1.75]} camera={{ fov: 60, near: 0.1, far: 3000, position: [0, 6, 12] }} gl={{ antialias: true, powerPreference: 'high-performance' }}>
        <Suspense fallback={null}>
          <City />
          <LocalPlayer transport={transport} bubble={bubbles[id] ?? null} />
          <RemotePlayers bubbles={bubbles} />
          <Ready onReady={() => setReady(true)} />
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
      {touch && <><Joystick /><TouchActions /></>}
      {connErr && <div className="conn-err">{connErr}</div>}
      <Loading ready={ready} />
    </div>
  );
}
