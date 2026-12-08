'use client';
import type { TransportMode } from '../../lib/transport';
import { Suspense, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame } from '@react-three/fiber';
import { ContactShadows, useProgress } from '@react-three/drei';
import Avatar from '../world/Avatar';
import {
  ALIEN_SKINS, ARCHETYPES, BODIES, HAIRS, METALS, OUTFITS, SKINS, encodeLook, lookForArch, parseLook, type AvatarCode, type Body, type Look,
} from '../../lib/characters';

// Espaços que aparecem na landing (renders do próprio jogo, em public/art)
const SPACES = [
  { img: 'cafe', name: 'Café Commit', desc: 'Balcão, mesas e cardápio. Sente e puxe papo.', inside: true },
  { img: 'cowork', name: 'Coworking Monorepo', desc: 'Ilhas de mesa, copa e sala de reunião.', inside: true },
  { img: 'labs', name: 'AI Labs', desc: 'Escritório, telão de treino e servidores.', inside: true },
  { img: 'house', name: 'Hacker House', desc: 'Sala, cozinha, beliches e piscina.', inside: true },
  { img: 'arena', name: 'Arena Demo Day', desc: 'Suba no palco e mostre o que shippou.', inside: false },
  { img: 'pier', name: 'Pier do Deploy', desc: 'Pôr do sol e roda-gigante na orla.', inside: false },
];

// ---------- preview 3D: gira sozinho; arrastar gira na mão ----------
function Turntable({ code, drag }: { code: AvatarCode; drag: React.MutableRefObject<{ on: boolean; v: number }> }) {
  const g = useRef<THREE.Group>(null!);
  useFrame((_, dt) => {
    const d = drag.current;
    g.current.rotation.y += d.on ? d.v : dt * 0.45 + d.v;
    d.v *= d.on ? 0 : 0.92;
  });
  return (
    <group ref={g} position={[0, -0.98, 0]}>
      <Avatar char={code} />
    </group>
  );
}

function Preview({ code }: { code: AvatarCode }) {
  const drag = useRef({ on: false, v: 0 });
  const last = useRef(0);
  return (
    <div className="preview"
      onPointerDown={(e) => { drag.current.on = true; last.current = e.clientX; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { if (!drag.current.on) return; drag.current.v = (e.clientX - last.current) * 0.012; last.current = e.clientX; }}
      onPointerUp={() => { drag.current.on = false; }}>
      <Canvas dpr={[1, 2]} camera={{ position: [0, 0.12, 4.5], fov: 27 }} gl={{ antialias: true, alpha: true }}>
        <ambientLight intensity={0.5} color="#8a7dff" />
        <hemisphereLight args={['#ff9ec8', '#160d2a', 0.9]} />
        <directionalLight position={[3, 4, 5]} intensity={2.4} color="#ffe2c8" />
        <pointLight position={[-2.5, 1.5, -2]} intensity={40} color="#5BC0FF" />
        <pointLight position={[2.5, 0.5, -1.5]} intensity={25} color="#E8317A" />
        <Suspense fallback={null}>
          <Turntable code={code} drag={drag} />
          <ContactShadows position={[0, -0.98, 0]} opacity={0.55} scale={3} blur={2.4} far={1.5} />
        </Suspense>
      </Canvas>
      <div className="preview-ring" />
      <span className="preview-hint">arraste para girar</span>
    </div>
  );
}

// Progresso real do download dos modelos (começa assim que a página abre)
function Downloading() {
  const { progress, active } = useProgress();
  const done = !active && progress >= 100;
  return (
    <div className="dl" aria-live="polite">
      <div className="dl-bar"><span style={{ width: `${done ? 100 : Math.max(4, progress)}%` }} /></div>
      <small>{done ? 'Cidade baixada · pronto para entrar' : `Baixando a cidade · ${Math.round(progress)}%`}</small>
    </div>
  );
}

export default function Lobby({ onEnter, mode }: { onEnter: (nick: string, char: AvatarCode) => void; mode: TransportMode }) {
  const [nick, setNick] = useState(() => (typeof window !== 'undefined' && localStorage.getItem('ch_nick')) || '');
  const [look, setLook] = useState<Look>(() => parseLook(typeof window !== 'undefined' ? localStorage.getItem('ch_char') : null));
  const code = encodeLook(look);
  const arch = ARCHETYPES.find((a) => a.id === look.arch)!;
  const skins = look.arch === 'robo' ? METALS : look.arch === 'alien' ? ALIEN_SKINS : SKINS;
  const hasHair = look.arch !== 'robo' && look.arch !== 'alien' && look.arch !== 'hacker';
  const valid = nick.trim().length >= 2;
  const go = () => {
    if (!valid) return;
    try { localStorage.setItem('ch_nick', nick.trim()); localStorage.setItem('ch_char', code); } catch {}
    onEnter(nick.trim().slice(0, 18), code);
  };
  return (
    <div className="lobby">
      <div className="lobby-bg" style={{ backgroundImage: 'url(art/hero.webp)' }} aria-hidden />
      <header className="topbar">
        <div className="brand"><span className="brand-mark" />BUILDERS HUB</div>
        <div className="status">
          <span className="dot" />{mode === 'local' ? 'modo local' : 'cidade online'}
          {mode === 'p2p' && <span className="badge">P2P</span>}
        </div>
      </header>

      <main className="lobby-main">
        <section className="pitch">
          <p className="eyebrow">Comunidade de SaaS builders · beta</p>
          <h1>Uma cidade inteira pra quem constrói produto.</h1>
          <p className="lead">
            Entre no café, puxe uma cadeira no coworking, assista ao demo day e converse por voz com quem estiver perto.
            Tudo no navegador, sem instalar nada.
          </p>
          <ul className="chips">
            <li>Voz e vídeo por proximidade</li>
            <li>Espaços com interior</li>
            <li>Patinetes pela cidade</li>
            <li>Sem cadastro</li>
          </ul>
          <h2 className="spaces-title">Lugares pra visitar</h2>
          <div className="spaces">
            {SPACES.map((s) => (
              <figure key={s.img} className="space">
                <img src={`art/${s.img}.webp`} alt={`${s.name} na cidade`} loading="lazy" width={640} height={400} />
                <figcaption>
                  <b>{s.name}{s.inside && <span className="in">entra</span>}</b>
                  <span>{s.desc}</span>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>

        <section className="creator" aria-label="Criar personagem">
          <Preview code={code} />
          <div className="creator-form">
            <div className="creator-head">
              <h2>Seu personagem</h2>
              <span className="arch-name">{arch.name}</span>
            </div>
            <p className="char-desc">{arch.desc}</p>

            <div className="arch-grid" role="radiogroup" aria-label="Arquétipo">
              {ARCHETYPES.map((a) => (
                <button key={a.id} role="radio" aria-checked={a.id === look.arch} className={'arch' + (a.id === look.arch ? ' on' : '')}
                  onClick={() => setLook((l) => lookForArch(l, a.id))}>{a.name}</button>
              ))}
            </div>

            <div className="row">
              <div className="field">
                <span className="label">{arch.skinLabel}</span>
                <div className="swatches" role="radiogroup" aria-label={arch.skinLabel}>
                  {skins.map((c, i) => (
                    <button key={c} role="radio" aria-checked={i === look.skin} aria-label={`${arch.skinLabel} ${i + 1}`} className={'sw' + (i === look.skin ? ' on' : '')} style={{ background: c }}
                      onClick={() => setLook((l) => ({ ...l, skin: i }))} />
                  ))}
                </div>
              </div>
              <div className="field">
                <span className="label">Cor</span>
                <div className="swatches" role="radiogroup" aria-label="Cor da roupa">
                  {OUTFITS.map((c, i) => (
                    <button key={c} role="radio" aria-checked={i === look.color} aria-label={`Cor ${i + 1}`} className={'sw' + (i === look.color ? ' on' : '')} style={{ background: c }}
                      onClick={() => setLook((l) => ({ ...l, color: i }))} />
                  ))}
                </div>
              </div>
            </div>

            <div className="row">
              <div className="field">
                <span className="label">Corpo</span>
                <div className="seg" role="radiogroup" aria-label="Corpo">
                  {BODIES.map((b, i) => (
                    <button key={b} role="radio" aria-checked={i === look.body} className={i === look.body ? 'on' : ''} onClick={() => setLook((l) => ({ ...l, body: i as Body }))}>{b}</button>
                  ))}
                </div>
              </div>
              {hasHair && (
                <label className="field">
                  <span className="label">Cabelo</span>
                  <select className="hair-select" value={look.hair} onChange={(e) => setLook((l) => ({ ...l, hair: Number(e.target.value) }))}>
                    {HAIRS.map((h, i) => <option key={h.name} value={i}>{h.name}</option>)}
                  </select>
                </label>
              )}
            </div>

            <label className="field nick">
              <span className="label">Seu nick</span>
              <input autoFocus maxLength={18} value={nick} placeholder="ex: bruno.dev" autoComplete="nickname"
                onChange={(e) => setNick(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} />
            </label>
            <button className="enter" disabled={!valid} onClick={go}>
              Entrar na cidade <span aria-hidden>→</span>
            </button>
            <Downloading />
            <p className="tiny">
              {mode === 'local' ? 'Modo local: o multiplayer funciona só entre abas deste navegador.' : 'Quem abrir este link entra na mesma cidade, conectado direto entre si.'}
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
