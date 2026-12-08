'use client';
// Espaços da comunidade, um por quarteirão-marco. Prédios, palco e pier vêm de SITE (lib/world.ts);
// o mobiliário solto colide por <Solid>, que mede o próprio desenho.
import { useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Text } from '@react-three/drei';
import { BLOCK, SHORE, GRID, CELL, SITE, lm } from '../../lib/world';
import { FONT, FONT_MONO } from './fonts';
import Solid from './Solid';

type V3 = [number, number, number];

// fontes da marca também nos painéis em canvas
if (typeof document !== 'undefined' && !document.fonts.check('700 12px SG')) {
  for (const [fam, url] of [['SG', 'fonts/sg700.woff'], ['JB', 'fonts/jb700.woff']]) {
    new FontFace(fam, `url(${url})`, { weight: '700' }).load().then((f) => document.fonts.add(f)).catch(() => {});
  }
}
const SANS = 'SG, system-ui, sans-serif', MONO = 'JB, ui-monospace, monospace';

// Produtos fictícios da comunidade: aparecem no painel de lançamentos e nas barracas da feira
export const PRODUCTS = [
  { name: 'Deployinho', tag: 'Deploy em um clique', color: '#3DF58A' },
  { name: 'Cobra Fácil', tag: 'Cobrança recorrente sem planilha', color: '#FFB547' },
  { name: 'TinyCRM', tag: 'CRM pra time de uma pessoa', color: '#5BC0FF' },
  { name: 'Agendaí', tag: 'Agenda que se marca sozinha', color: '#E8317A' },
  { name: 'PingLua', tag: 'Uptime com alerta no zap', color: '#8A7DFF' },
  { name: 'NoteNuvem', tag: 'Notas que viram docs com IA', color: '#5BC0FF' },
  { name: 'FeedbackBox', tag: 'Feedback num widget', color: '#FF5E5E' },
  { name: 'Lançaí', tag: 'Landing page em 5 minutos', color: '#3DF58A' },
  { name: 'Métrica HQ', tag: 'MRR, churn e LTV num painel', color: '#FFB547' },
];

// ---------- peças ----------
function Box({ p, s, color, ei = 0, emissive, rough = 0.7, metal = 0.1, rot }: { p: V3; s: V3; color: string; ei?: number; emissive?: string; rough?: number; metal?: number; rot?: V3 }) {
  return (
    <mesh position={p} rotation={rot}>
      <boxGeometry args={s} />
      <meshStandardMaterial color={color} emissive={emissive ?? color} emissiveIntensity={ei} roughness={rough} metalness={metal} />
    </mesh>
  );
}
function Glow({ p, s, color, rot, opacity = 1 }: { p: V3; s: V3; color: string; rot?: V3; opacity?: number }) {
  return (
    <mesh position={p} rotation={rot}>
      <boxGeometry args={s} />
      <meshBasicMaterial color={color} toneMapped={false} transparent={opacity < 1} opacity={opacity} />
    </mesh>
  );
}
function Neon({ p, rot, size, color, children, mono, maxWidth, anchorY = 'middle' }: { p: V3; rot?: V3; size: number; color: string; children: ReactNode; mono?: boolean; maxWidth?: number; anchorY?: 'middle' | 'bottom' | 'top' }) {
  return (
    <Text font={mono ? FONT_MONO : FONT} position={p} rotation={rot} fontSize={size} color={color} anchorX="center" anchorY={anchorY} maxWidth={maxWidth} textAlign="center"
      outlineWidth={size * 0.02} outlineColor={color} outlineBlur={size * 0.15} outlineOpacity={0.45}>
      {children}
      <meshBasicMaterial toneMapped={false} color={color} />
    </Text>
  );
}
function Label({ p, rot, size, color = '#0F1411', children, mono, maxWidth }: { p: V3; rot?: V3; size: number; color?: string; children: ReactNode; mono?: boolean; maxWidth?: number }) {
  return <Text font={mono ? FONT_MONO : FONT} position={p} rotation={rot} fontSize={size} color={color} anchorX="center" anchorY="middle" maxWidth={maxWidth} textAlign="center">{children}</Text>;
}

// String lights: lâmpadas pequenas ao longo de uma catenária
function StringLights({ a, b, n = 14, sag = 0.8, colors = ['#FFD27A', '#FF9AD0', '#9FE8FF'] }: { a: V3; b: V3; n?: number; sag?: number; colors?: string[] }) {
  const pts = useMemo(() => Array.from({ length: n }, (_, i) => {
    const t = (i + 0.5) / n;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * sag, a[2] + (b[2] - a[2]) * t] as V3;
  }), [a, b, n, sag]);
  return <>{pts.map((p, i) => <mesh key={i} position={p}><sphereGeometry args={[0.09, 6, 6]} /><meshBasicMaterial color={colors[i % colors.length]} toneMapped={false} /></mesh>)}</>;
}

// Painel animado em canvas; usa o relógio real para todo mundo ver o mesmo conteúdo
export function useScreen(w: number, h: number, draw: (g: CanvasRenderingContext2D, now: number) => void, every = 1) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }, [w, h]);
  const acc = useRef(Infinity);
  useFrame((_, dt) => {
    acc.current += dt;
    if (acc.current < every) return;
    acc.current = 0;
    draw((tex.image as HTMLCanvasElement).getContext('2d')!, Date.now() / 1000);
    tex.needsUpdate = true;
  });
  return tex;
}

function Bench({ p, ry = 0, color = '#5BC0FF' }: { p: V3; ry?: number; color?: string }) {
  return (
    <group position={p} rotation={[0, ry, 0]}>
      <Solid>
        <Box p={[0, 0.45, 0]} s={[3, 0.12, 0.8]} color="#6b4a33" rough={0.8} />
        <Box p={[0, 0.85, -0.36]} s={[3, 0.6, 0.1]} color="#6b4a33" rough={0.8} />
        {[-1.3, 1.3].map((x) => <Box key={x} p={[x, 0.22, 0]} s={[0.12, 0.45, 0.7]} color="#2a2f3a" metal={0.8} />)}
      </Solid>
      <Glow p={[0, 0.06, 0]} s={[2.8, 0.04, 0.6]} color={color} opacity={0.6} />
    </group>
  );
}

function Laptop({ p, ry = 0, color = '#5BC0FF' }: { p: V3; ry?: number; color?: string }) {
  return (
    <group position={p} rotation={[0, ry, 0]}>
      <Box p={[0, 0.015, 0]} s={[0.42, 0.03, 0.3]} color="#b8c0cc" metal={0.8} rough={0.3} />
      <group position={[0, 0.03, -0.15]} rotation={[-0.25, 0, 0]}>
        <Box p={[0, 0.14, 0]} s={[0.42, 0.28, 0.02]} color="#b8c0cc" metal={0.8} rough={0.3} />
        <Glow p={[0, 0.14, 0.012]} s={[0.38, 0.24, 0.005]} color={color} />
      </group>
    </group>
  );
}

// ---------- Praça do Launch ----------
function LaunchBoard() {
  const tex = useScreen(1024, 420, (g, now) => {
    const day = Math.floor(now / 86400), sec = now % 86400;
    const list = PRODUCTS.map((p, i) => ({ ...p, votes: 40 + ((day * 37 + i * 53) % 90) + Math.floor(sec / (300 + i * 97)) }))
      .sort((a, b) => b.votes - a.votes).slice(0, 5);
    const bg = g.createLinearGradient(0, 0, 1024, 420); bg.addColorStop(0, '#0a0f1c'); bg.addColorStop(1, '#1a0b24');
    g.fillStyle = bg; g.fillRect(0, 0, 1024, 420);
    g.strokeStyle = 'rgba(91,192,255,0.08)'; g.lineWidth = 1;
    for (let x = 0; x < 1024; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 420); g.stroke(); }
    g.fillStyle = '#3DF58A'; g.font = `700 34px ${SANS}`; g.fillText('🚀 LANÇAMENTOS DE HOJE', 32, 52);
    g.fillStyle = '#8f98a5'; g.font = `700 22px ${MONO}`; g.textAlign = 'right';
    g.fillText(new Date(now * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }), 992, 50);
    g.textAlign = 'left';
    list.forEach((p, i) => {
      const y = 98 + i * 54;
      g.fillStyle = i === 0 ? 'rgba(61,245,138,0.12)' : 'rgba(255,255,255,0.03)'; g.fillRect(24, y - 30, 976, 46);
      g.fillStyle = '#5c6575'; g.font = `700 26px ${MONO}`; g.fillText(`#${i + 1}`, 36, y);
      g.fillStyle = p.color; g.fillRect(96, y - 22, 30, 30);
      g.fillStyle = '#F4F1EA'; g.font = `700 28px ${SANS}`; g.fillText(p.name, 142, y);
      const nameW = g.measureText(p.name).width;
      g.fillStyle = '#8f98a5'; g.font = `700 20px ${SANS}`; g.fillText(p.tag, 142 + nameW + 18, y);
      g.fillStyle = '#3DF58A'; g.font = `700 26px ${MONO}`; g.textAlign = 'right'; g.fillText(`▲ ${p.votes}`, 990, y); g.textAlign = 'left';
    });
    const ticker = 'SHIP IT  ·  Lançou algo? Conta no chat  ·  Demo Day toda sexta na Arena  ·  Café Commit aberto 24/7  ·  Feira de SaaS: mostre seu produto  ·  ';
    g.fillStyle = '#E8317A'; g.fillRect(0, 380, 1024, 40);
    g.fillStyle = '#05060a'; g.font = `700 22px ${MONO}`;
    const w = g.measureText(ticker).width, off = (now * 60) % w;
    g.fillText(ticker + ticker, -off, 408);
  }, 0.1);
  const { x, z, w } = SITE.plaza.board;
  return (
    <group position={[x, 0, z]}>
      {[-10, 10].map((dx) => <Box key={dx} p={[dx, 6.5, 0]} s={[0.8, 13, 0.8]} color="#1c2130" metal={0.8} rough={0.3} />)}
      <Box p={[0, 8, -0.3]} s={[w + 0.8, 9.8, 0.4]} color="#0c0f16" metal={0.6} />
      <mesh position={[0, 8, -0.05]}><planeGeometry args={[w, 9]} /><meshBasicMaterial map={tex} toneMapped={false} /></mesh>
      <Glow p={[0, 13.05, 0]} s={[w + 0.8, 0.15, 0.5]} color="#3DF58A" />
    </group>
  );
}

function RocketHologram() {
  const g = useRef<THREE.Group>(null!);
  const flame = useRef<THREE.Mesh>(null!);
  const rings = useRef<THREE.Group>(null!);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    g.current.rotation.y = t * 0.4; g.current.position.y = 10 + Math.sin(t * 0.9) * 0.8;
    flame.current.scale.set(1, 0.8 + Math.sin(t * 20) * 0.2 + Math.random() * 0.15, 1);
    rings.current.children.forEach((r, i) => {
      const k = (t * 0.35 + i / 3) % 1;
      r.position.y = 1 + k * 16; r.scale.setScalar(1 + k * 1.6);
      ((r as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.7;
    });
  });
  const holo = (c: string, op = 0.35) => <meshBasicMaterial color={c} transparent opacity={op} toneMapped={false} depthWrite={false} />;
  const wire = (c: string) => <meshBasicMaterial color={c} wireframe toneMapped={false} />;
  return (
    <group>
      <group ref={g}>
        <mesh><cylinderGeometry args={[1.3, 1.3, 5, 16, 3]} />{holo('#5BC0FF')}</mesh>
        <mesh><cylinderGeometry args={[1.32, 1.32, 5, 16, 3]} />{wire('#5BC0FF')}</mesh>
        <mesh position={[0, 3.6, 0]}><coneGeometry args={[1.3, 2.2, 16]} />{holo('#E8317A', 0.45)}</mesh>
        <mesh position={[0, 3.6, 0]}><coneGeometry args={[1.32, 2.2, 16]} />{wire('#E8317A')}</mesh>
        <mesh position={[0, 0.8, 1.31]}><circleGeometry args={[0.45, 20]} />{holo('#ffffff', 0.8)}</mesh>
        {[0, 1, 2].map((i) => (
          <mesh key={i} position={[Math.sin((i / 3) * Math.PI * 2) * 1.5, -2, Math.cos((i / 3) * Math.PI * 2) * 1.5]} rotation={[0, (i / 3) * Math.PI * 2, 0]}>
            <boxGeometry args={[0.12, 1.8, 1.1]} />{holo('#3DF58A', 0.6)}
          </mesh>
        ))}
        <mesh ref={flame} position={[0, -3.6, 0]} rotation={[Math.PI, 0, 0]}><coneGeometry args={[0.9, 2.6, 12]} />{holo('#FFB547', 0.8)}</mesh>
      </group>
      <group ref={rings}>
        {[0, 1, 2].map((i) => (
          <mesh key={i} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[2.6, 2.75, 48]} /><meshBasicMaterial color="#3DF58A" transparent toneMapped={false} depthWrite={false} side={THREE.DoubleSide} /></mesh>
        ))}
      </group>
    </group>
  );
}

function LaunchPlaza() {
  const { pedestal, pillar } = SITE.plaza;
  const benches = useMemo(() => Array.from({ length: 10 }, (_, i) => (i / 10) * Math.PI * 2).filter((a) => Math.sin(a) > -0.6), []);
  return (
    <group>
      <mesh position={[pedestal.x, pedestal.h / 2, pedestal.z]}>
        <cylinderGeometry args={[pedestal.r, pedestal.r + 0.6, pedestal.h, 48]} />
        <meshStandardMaterial color="#1a2026" metalness={0.5} roughness={0.45} emissive="#3DF58A" emissiveIntensity={0.06} />
      </mesh>
      <mesh position={[pedestal.x, pedestal.h + 0.01, pedestal.z]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[pedestal.r - 0.4, pedestal.r - 0.2, 64]} /><meshBasicMaterial color="#3DF58A" toneMapped={false} /></mesh>
      <mesh position={[pillar.x, 4, pillar.z]}><cylinderGeometry args={[pillar.r, pillar.r, 7, 24, 1, true]} /><meshBasicMaterial color="#3DF58A" transparent opacity={0.05} toneMapped={false} side={THREE.DoubleSide} depthWrite={false} /></mesh>
      <RocketHologram />
      <Neon p={[0, 21, 0]} size={2.6} color="#ffffff">BUILDERS HUB</Neon>
      <Neon p={[0, 19, 0]} size={0.9} color="#3DF58A" mono>build in public · ship daily</Neon>
      <LaunchBoard />
      {benches.map((a, i) => <Bench key={i} p={[Math.cos(a) * 12.5, 0, Math.sin(a) * 12.5]} ry={-a - Math.PI / 2} color={i % 2 ? '#5BC0FF' : '#3DF58A'} />)}
      <pointLight position={[0, 9, 0]} color="#3DF58A" intensity={350} distance={55} />
    </group>
  );
}

// ---------- Café Commit ----------
function CafeCommit() {
  const s = SITE.cafe.shop, c = lm('cafe');
  const front = s.z + s.d / 2;
  const tables = useMemo(() => [-15, -6, 3, 12].flatMap((dx) => [6, 13, 19].map((dz) => [c.x + dx, c.z + dz] as const)), [c.x, c.z]);
  const cup = useRef<THREE.Group>(null!);
  useFrame(({ clock }) => { cup.current.rotation.y = clock.elapsedTime * 0.6; });
  return (
    <group>
      {/* loja: fachada, salão e mobília vêm de Modular.tsx e Interiors.tsx */}
      {/* toldo listrado */}
      {Array.from({ length: 12 }, (_, i) => (
        <Box key={i} p={[s.x - s.w / 2 + 1 + i * ((s.w - 2) / 11), 5, front + 1.2]} s={[(s.w - 2) / 11, 0.08, 2.6]} rot={[0.3, 0, 0]} color={i % 2 ? '#E8317A' : '#F4F1EA'} ei={0.25} />
      ))}
      <Neon p={[s.x - 3, s.h + 2, front - 1]} size={2.2} color="#FFB547">CAFÉ COMMIT</Neon>
      {/* xícara giratória no telhado */}
      <group ref={cup} position={[s.x + 8, s.h + 2.4, s.z]}>
        <mesh><cylinderGeometry args={[1.3, 1, 2.2, 20]} /><meshStandardMaterial color="#F4F1EA" emissive="#FFB547" emissiveIntensity={0.35} /></mesh>
        <mesh position={[1.4, 0.1, 0]}><torusGeometry args={[0.55, 0.15, 8, 16]} /><meshStandardMaterial color="#F4F1EA" emissive="#FFB547" emissiveIntensity={0.35} /></mesh>
        {[-0.4, 0.2, 0.7].map((x, i) => <Glow key={i} p={[x, 1.9 + i * 0.2, 0]} s={[0.1, 1.2, 0.1]} color="#ffffff" opacity={0.5} />)}
      </group>
      {/* cardápio na lateral, virado pra praça */}
      <group position={[s.x - s.w / 2 - 0.05, 3, s.z]} rotation={[0, -Math.PI / 2, 0]}>
        <Box p={[0, 0, -0.05]} s={[7, 4, 0.1]} color="#0c0907" />
        <Neon p={[0, 1.4, 0.05]} size={0.5} color="#FFB547">CARDÁPIO</Neon>
        <Label p={[0, -0.2, 0.05]} size={0.34} color="#F4F1EA" mono maxWidth={6.4}>{'cold brew ........ 12\nflat white ....... 14\nespresso duplo ... 9\npão de queijo ..... 8\nwi-fi: shipit2077'}</Label>
      </group>
      {/* pátio */}
      {tables.map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <Solid>
            <mesh position={[0, 0.75, 0]}><cylinderGeometry args={[0.75, 0.75, 0.06, 20]} /><meshStandardMaterial color="#e9e2d6" roughness={0.5} /></mesh>
            <mesh position={[0, 0.37, 0]}><cylinderGeometry args={[0.05, 0.25, 0.75, 8]} /><meshStandardMaterial color="#2a2f3a" metalness={0.8} /></mesh>
          </Solid>
          {[0, 2.1, 4.2].map((a, j) => (
            <Solid key={j}><mesh position={[Math.cos(a + i) * 1.15, 0.4, Math.sin(a + i) * 1.15]}><cylinderGeometry args={[0.24, 0.2, 0.8, 10]} /><meshStandardMaterial color={['#E8317A', '#5BC0FF', '#FFB547'][j]} roughness={0.6} /></mesh></Solid>
          ))}
          {i % 3 !== 1 && <Laptop p={[0, 0.78, 0.1]} ry={i} color={['#5BC0FF', '#3DF58A', '#E8317A'][i % 3]} />}
          {i % 2 === 0 && (
            <>
              <mesh position={[0, 1.6, 0]}><cylinderGeometry args={[0.04, 0.04, 1.7, 6]} /><meshStandardMaterial color="#ddd" /></mesh>
              <mesh position={[0, 2.6, 0]}><coneGeometry args={[1.7, 0.6, 12, 1, true]} /><meshStandardMaterial color={i % 4 ? '#F4F1EA' : '#E8317A'} side={THREE.DoubleSide} emissive="#ffb874" emissiveIntensity={0.15} /></mesh>
            </>
          )}
        </group>
      ))}
      {[[-19, 3], [16, 3], [-19, 21], [16, 21]].map(([dx, dz], i) => <Solid key={i}><Box p={[c.x + dx, 2, c.z + dz]} s={[0.12, 4, 0.12]} color="#2a2f3a" metal={0.8} /></Solid>)}
      <StringLights a={[c.x - 19, 4, c.z + 3]} b={[c.x + 16, 4, c.z + 21]} n={22} />
      <StringLights a={[c.x + 16, 4, c.z + 3]} b={[c.x - 19, 4, c.z + 21]} n={22} />
      <StringLights a={[c.x - 19, 4, c.z + 21]} b={[c.x + 16, 4, c.z + 21]} n={18} />
      <pointLight position={[c.x, 5, c.z + 10]} color="#FFB547" intensity={260} distance={40} />
    </group>
  );
}

// ---------- A Garagem ----------
function gableGeometry(w: number, d: number, rise: number) {
  const sh = new THREE.Shape(); sh.moveTo(-d / 2 - 0.6, 0); sh.lineTo(d / 2 + 0.6, 0); sh.lineTo(0, rise); sh.closePath();
  return new THREE.ExtrudeGeometry(sh, { depth: w + 1, bevelEnabled: false }).translate(0, 0, -(w + 1) / 2).rotateY(Math.PI / 2);
}

function Garage() {
  const { house, garage } = SITE.garage, c = lm('garage');
  const roof = useMemo(() => gableGeometry(house.w, house.d, 3.2), [house.w, house.d]);
  const gf = garage.z + garage.d / 2; // frente aberta
  return (
    <group>
      {/* casa */}
      <Box p={[house.x, house.h / 2, house.z]} s={[house.w - 0.6, house.h, house.d - 0.6]} color="#d8cfc1" rough={0.95} />
      <mesh geometry={roof} position={[house.x, house.h, house.z]}><meshStandardMaterial color="#5a2f28" roughness={0.9} /></mesh>
      {/* garagem */}
      <Box p={[garage.x, garage.h + 0.15, garage.z]} s={[garage.w + 0.4, 0.3, garage.d + 0.4]} color="#2b2b30" />
      <Box p={[garage.x - 5.8, garage.h / 2, garage.z]} s={[0.4, garage.h, garage.d]} color="#d8cfc1" rough={0.95} />
      <Box p={[garage.x + 5.8, garage.h / 2, garage.z]} s={[0.4, garage.h, garage.d]} color="#d8cfc1" rough={0.95} />
      <Box p={[garage.x, garage.h / 2, garage.z - 5.8]} s={[garage.w, garage.h, 0.4]} color="#9aa0a8" rough={0.95} />
      <Box p={[garage.x, garage.h - 0.4, gf - 0.3]} s={[garage.w - 0.4, 0.8, 0.5]} color="#c9c2b6" />
      <mesh position={[garage.x, 0.02, garage.z]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[garage.w - 0.8, garage.d - 0.8]} /><meshStandardMaterial color="#4a4d55" roughness={0.6} /></mesh>
      <Glow p={[garage.x, garage.h - 0.05, garage.z]} s={[6, 0.08, 0.3]} color="#fff3d6" />
      {/* bancada com monitores */}
      <Solid>
        <Box p={[garage.x - 1, 0.9, garage.z - 4.9]} s={[6, 0.12, 1.4]} color="#6b4a33" />
        {[-3.6, 1.6].map((dx) => <Box key={dx} p={[garage.x + dx, 0.45, garage.z - 4.9]} s={[0.12, 0.9, 1.2]} color="#2a2f3a" />)}
      </Solid>
      {[-2.5, -1, 0.5].map((dx, i) => (
        <group key={dx} position={[garage.x + dx, 1.45, garage.z - 5.3]} rotation={[0, (i - 1) * -0.25, 0]}>
          <Box p={[0, 0, 0]} s={[1.3, 0.8, 0.06]} color="#111" />
          <Glow p={[0, 0, 0.04]} s={[1.2, 0.7, 0.01]} color={['#3DF58A', '#5BC0FF', '#E8317A'][i]} opacity={0.9} />
        </group>
      ))}
      <Box p={[garage.x - 1, 0.98, garage.z - 4.5]} s={[1, 0.04, 0.35]} color="#222" />
      {/* lousa */}
      <group position={[garage.x - 5.55, 2.4, garage.z - 0.5]} rotation={[0, Math.PI / 2, 0]}>
        <Box p={[0, 0, 0]} s={[5, 2.4, 0.08]} color="#f4f1ea" ei={0.35} />
        <Label p={[0, 0.5, 0.06]} size={0.32} color="#1a3a8a" mono>{'MVP → PMF → $$$'}</Label>
        <Label p={[0, -0.3, 0.06]} size={0.22} color="#b3261e" mono maxWidth={4.4}>{'[x] landing\n[x] stripe\n[ ] dormir'}</Label>
      </group>
      {/* rack e sofá */}
      <Solid><Box p={[garage.x + 4.6, 1.2, garage.z - 4.6]} s={[1.2, 2.4, 1.2]} color="#15181e" metal={0.6} /></Solid>
      {Array.from({ length: 6 }, (_, i) => <Glow key={i} p={[garage.x + 4.2 + (i % 3) * 0.3, 0.6 + Math.floor(i / 3) * 0.9 + i * 0.07, garage.z - 3.98]} s={[0.08, 0.05, 0.02]} color={i % 2 ? '#3DF58A' : '#5BC0FF'} />)}
      <Solid>
        <Box p={[garage.x + 5, 0.45, garage.z + 1]} s={[1.2, 0.9, 3.4]} color="#8A7DFF" ei={0.15} />
        <Box p={[garage.x + 5.45, 1, garage.z + 1]} s={[0.3, 1.1, 3.4]} color="#6a5ed8" ei={0.15} />
      </Solid>
      {/* entrada, letreiro, caixa de correio */}
      <mesh position={[garage.x, 0.015, (gf + c.z + BLOCK / 2) / 2]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[8, c.z + BLOCK / 2 - gf]} /><meshStandardMaterial color="#2a2c33" roughness={0.8} /></mesh>
      <Neon p={[garage.x, garage.h + 1.3, gf]} size={1.3} color="#FF5E5E">A GARAGEM</Neon>
      <Neon p={[garage.x, garage.h + 0.45, gf]} size={0.38} color="#F4F1EA" mono>onde tudo começa · est. 2077</Neon>
      <group position={[garage.x + 5.5, 0, c.z + BLOCK / 2 - 2]}>
        <Solid><Box p={[0, 0.6, 0]} s={[0.1, 1.2, 0.1]} color="#2a2f3a" /></Solid>
        <Box p={[0, 1.35, 0]} s={[0.5, 0.4, 0.8]} color="#3a3f4a" />
        <Glow p={[0.26, 1.45, 0]} s={[0.02, 0.1, 0.4]} color="#FF5E5E" />
      </group>
    </group>
  );
}

// ---------- Arena Demo Day ----------
const SLIDES = [
  ['DEMO DAY', 'toda sexta · 20h · aqui'],
  ['Suba no palco.', 'Quem está perto te ouve e te vê.'],
  ['5 min de demo', '3 de perguntas · aplauso garantido'],
  ['Mostre o que você shippou', 'MVP feio também vale.'],
];
function Arena() {
  const { stage, screen, tiers, speakers } = SITE.arena;
  const tex = useScreen(1024, 440, (g, now) => {
    const i = Math.floor(now / 6) % SLIDES.length, [a, b] = SLIDES[i];
    const bg = g.createLinearGradient(0, 0, 0, 440); bg.addColorStop(0, '#2a0b3d'); bg.addColorStop(1, '#0a0618');
    g.fillStyle = bg; g.fillRect(0, 0, 1024, 440);
    g.strokeStyle = 'rgba(232,49,122,0.35)'; g.lineWidth = 2;
    const sh = (now * 20) % 40;
    for (let y = 300 + sh * 0.5; y < 440; y += 20) { g.beginPath(); g.moveTo(0, y); g.lineTo(1024, y); g.stroke(); }
    for (let x = -12; x <= 12; x++) { g.beginPath(); g.moveTo(512 + x * 12, 300); g.lineTo(512 + x * 90, 440); g.stroke(); }
    g.textAlign = 'center';
    g.fillStyle = '#ffffff'; g.font = `700 ${a.length > 14 ? 74 : 108}px ${SANS}`; g.fillText(a, 512, 190);
    g.fillStyle = '#FFB547'; g.font = `700 34px ${MONO}`; g.fillText(b, 512, 262);
    g.fillStyle = 'rgba(255,255,255,0.35)'; for (let k = 0; k < SLIDES.length; k++) { g.fillStyle = k === i ? '#E8317A' : 'rgba(255,255,255,0.25)'; g.fillRect(452 + k * 32, 410, 22, 6); }
    g.textAlign = 'left';
  }, 0.1);
  const seats = useMemo(() => tiers.flatMap((t) => Array.from({ length: 11 }, (_, i) => [t.x - 14 + i * 2.8, t.h, t.z - 0.4] as V3).filter((_, i) => i !== 5)), [tiers]);
  const seatRef = (m: THREE.InstancedMesh | null) => {
    if (!m) return; const o = new THREE.Object3D();
    seats.forEach(([x, y, z], i) => { o.position.set(x, y + 0.11, z); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere();
  };
  return (
    <group>
      <Box p={[stage.x, stage.h / 2, stage.z]} s={[stage.w, stage.h, stage.d]} color="#14111c" metal={0.5} rough={0.4} />
      <Glow p={[stage.x, stage.h + 0.01, stage.z + stage.d / 2 - 0.1]} s={[stage.w, 0.05, 0.2]} color="#E8317A" />
      <Glow p={[stage.x, 0.55, stage.z + stage.d / 2 + 0.01]} s={[stage.w, 0.08, 0.02]} color="#E8317A" />
      {/* púlpito */}
      <Solid><Box p={[stage.x + 6, stage.h + 0.6, stage.z + 1.5]} s={[1, 1.2, 0.7]} color="#1c1826" /></Solid>
      <Glow p={[stage.x + 6, stage.h + 0.6, stage.z + 1.86]} s={[0.8, 0.06, 0.01]} color="#E8317A" />
      <Box p={[stage.x + 6, stage.h + 1.45, stage.z + 1.55]} s={[0.04, 0.5, 0.04]} rot={[0.4, 0, 0]} color="#888" metal={0.9} />
      {/* telão */}
      <Box p={[screen.x, 6.8, screen.z]} s={[screen.w + 1, 12, screen.d]} color="#0b0a10" metal={0.6} />
      <mesh position={[screen.x, 6.8, screen.z + screen.d / 2 + 0.02]}><planeGeometry args={[screen.w, 11]} /><meshBasicMaterial map={tex} toneMapped={false} /></mesh>
      <Neon p={[screen.x, 14, screen.z + 0.6]} size={1.6} color="#E8317A">ARENA DEMO DAY</Neon>
      {/* treliça de luz */}
      {[-14, 14].map((dx) => <Solid key={dx}><Box p={[stage.x + dx, 6, stage.z + 3]} s={[0.4, 12, 0.4]} color="#2a2f3a" metal={0.9} /></Solid>)}
      <Box p={[stage.x, 12, stage.z + 3]} s={[28.4, 0.5, 0.5]} color="#2a2f3a" metal={0.9} />
      {[-10, -5, 0, 5, 10].map((dx, i) => (
        <group key={dx} position={[stage.x + dx, 11.5, stage.z + 3]} rotation={[0.6, 0, 0]}>
          <Box p={[0, 0, 0]} s={[0.5, 0.7, 0.5]} color="#111" />
          <Glow p={[0, -0.36, 0]} s={[0.4, 0.02, 0.4]} color={['#E8317A', '#5BC0FF', '#ffffff', '#5BC0FF', '#E8317A'][i]} />
        </group>
      ))}
      {speakers.map((s, i) => (
        <group key={i} position={[s.x, 0, s.z]}>
          <Box p={[0, 2, 0]} s={[s.w, 4, s.d]} color="#0e0e12" />
          {[1.1, 2.9].map((y) => <mesh key={y} position={[0, y, s.d / 2 + 0.01]}><ringGeometry args={[0.45, 0.6, 24]} /><meshBasicMaterial color="#E8317A" toneMapped={false} /></mesh>)}
        </group>
      ))}
      {/* arquibancada */}
      {tiers.map((t, i) => (
        <group key={i}>
          <Box p={[t.x, t.h / 2, t.z]} s={[t.w, t.h, t.d]} color="#1b1726" rough={0.6} />
          <Glow p={[t.x, t.h + 0.005, t.z + t.d / 2 - 0.05]} s={[t.w, 0.02, 0.08]} color="#8A7DFF" opacity={0.8} />
        </group>
      ))}
      <instancedMesh ref={seatRef} args={[undefined, undefined, seats.length]}>
        <boxGeometry args={[1.5, 0.22, 0.75]} />
        <meshStandardMaterial color="#7a2450" emissive="#E8317A" emissiveIntensity={0.08} roughness={0.85} />
      </instancedMesh>
      <pointLight position={[stage.x, 8, stage.z + 8]} color="#E8317A" intensity={350} distance={45} />
    </group>
  );
}

// ---------- Parque das Palmeiras ----------
function Park() {
  const c = lm('park'), { pond, truck } = SITE.park;
  const water = useRef<THREE.MeshStandardMaterial>(null!);
  useFrame(({ clock }) => { water.current.emissiveIntensity = 0.55 + Math.sin(clock.elapsedTime * 1.4) * 0.1; });
  const bags = useMemo(() => Array.from({ length: 9 }, (_, i) => {
    const a = 3.3 + i * 0.3, r = 15;
    return { p: [c.x + Math.cos(a) * r, 0.35, c.z + Math.sin(a) * r * 0.6 - 6] as V3, color: ['#E8317A', '#FFB547', '#5BC0FF', '#3DF58A', '#8A7DFF'][i % 5] };
  }), [c.x, c.z]);
  return (
    <group>
      <mesh position={[pond.x, 0.04, pond.z]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[pond.r, 40]} /><meshStandardMaterial ref={water} color="#0a2a4a" emissive="#1b6fd1" metalness={0.9} roughness={0.1} /></mesh>
      <mesh position={[pond.x, 0.15, pond.z]} rotation={[-Math.PI / 2, 0, 0]}><torusGeometry args={[pond.r, 0.25, 8, 48]} /><meshStandardMaterial color="#9b958a" roughness={0.9} /></mesh>
      <mesh position={[pond.x, 0.06, pond.z]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[pond.r - 0.5, pond.r - 0.35, 48]} /><meshBasicMaterial color="#5BC0FF" toneMapped={false} /></mesh>
      {bags.map((b, i) => <Solid key={i}><mesh position={b.p} scale={[1, 0.55, 1]}><sphereGeometry args={[0.7, 16, 12]} /><meshStandardMaterial color={b.color} roughness={0.85} emissive={b.color} emissiveIntensity={0.12} /></mesh></Solid>)}
      {/* mesas de piquenique */}
      {[[-4, -14], [10, -12]].map(([dx, dz], i) => (
        <group key={i} position={[c.x + dx, 0, c.z + dz]}>
          <Solid>
            <Box p={[0, 0.8, 0]} s={[3, 0.1, 1.2]} color="#7a5638" />
            {[-0.95, 0.95].map((z) => <Box key={z} p={[0, 0.45, z]} s={[3, 0.08, 0.4]} color="#7a5638" />)}
            {[-1.2, 1.2].map((x) => <Box key={x} p={[x, 0.4, 0]} s={[0.1, 0.8, 1.8]} color="#5a3e28" />)}
          </Solid>
          <Laptop p={[0.4, 0.86, 0]} color="#3DF58A" />
        </group>
      ))}
      {/* food truck */}
      <group position={[truck.x, 0, truck.z]}>
        <Box p={[0, 1.9, -0.8]} s={[truck.w, 2.9, 5.6]} color="#F4F1EA" ei={0.08} />
        <Box p={[0, 1.4, 2.9]} s={[truck.w, 1.9, 1.8]} color="#E8317A" ei={0.2} />
        <Glow p={[0, 2.9, 3.81]} s={[2.8, 0.8, 0.02]} color="#9fd8ff" opacity={0.6} />
        <Glow p={[truck.w / 2 + 0.01, 2.2, -0.8]} s={[0.02, 1.1, 3.4]} color="#ffcf8a" />
        <Box p={[truck.w / 2 + 0.4, 1.55, -0.8]} s={[0.8, 0.08, 3.4]} color="#c9c2b6" />
        {[[-1.6, 2.4], [1.6, 2.4], [-1.6, -2.6], [1.6, -2.6]].map(([x, z], i) => <mesh key={i} position={[x, 0.45, z]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.45, 0.45, 0.3, 14]} /><meshStandardMaterial color="#111" /></mesh>)}
        <Neon p={[truck.w / 2 + 0.03, 3.05, -0.8]} rot={[0, Math.PI / 2, 0]} size={0.6} color="#FFB547">TACO DEPLOY</Neon>
      </group>
      {/* árvores holográficas nas pontas */}
      {[[-18, -18], [18, -18]].map(([dx, dz], i) => (
        <group key={i} position={[c.x + dx, 0, c.z + dz]}>
          <Solid><mesh position={[0, 2, 0]}><cylinderGeometry args={[0.15, 0.2, 4, 6]} /><meshStandardMaterial color="#1a2a2f" /></mesh></Solid>
          <mesh position={[0, 5.2, 0]}><octahedronGeometry args={[2, 0]} /><meshBasicMaterial color={i ? '#5BC0FF' : '#3DF58A'} wireframe toneMapped={false} /></mesh>
        </group>
      ))}
      <Neon p={[c.x, 0.9, c.z + BLOCK / 2 - 1.5]} size={1.2} color="#3DF58A">PARQUE DAS PALMEIRAS</Neon>
    </group>
  );
}

// ---------- Feira de SaaS ----------
function Market() {
  const c = lm('market');
  return (
    <group>
      {SITE.market.booths.map((b, i) => {
        const p = PRODUCTS[i % PRODUCTS.length];
        return (
          <group key={i} position={[b.x, 0, b.z]}>
            <Box p={[0, 1.5, -2]} s={[8, 3, 0.5]} color="#17141c" />
            <mesh position={[0, 1.9, -1.74]}><planeGeometry args={[6.4, 1.9]} /><meshBasicMaterial color="#07090d" toneMapped={false} /></mesh>
            <Neon p={[0, 2.25, -1.7]} size={0.62} color={p.color}>{p.name}</Neon>
            <Label p={[0, 1.55, -1.7]} size={0.28} color="#c9d1da" maxWidth={6}>{p.tag}</Label>
            <Box p={[0, 0.55, 1.2]} s={[7, 1.1, 0.9]} color="#e9e2d6" rough={0.6} />
            <Glow p={[0, 0.3, 1.66]} s={[7, 0.06, 0.02]} color={p.color} />
            <Laptop p={[-1.5, 1.1, 1.2]} ry={Math.PI} color={p.color} />
            <Laptop p={[1.8, 1.1, 1.2]} ry={Math.PI + 0.3} color={p.color} />
            {[[-3.9, -1.9], [3.9, -1.9], [-3.9, 1.9], [3.9, 1.9]].map(([x, z], k) => <Solid key={k}><Box p={[x, 1.75, z]} s={[0.12, 3.5, 0.12]} color="#2a2f3a" metal={0.8} /></Solid>)}
            <Box p={[0, 3.6, 0]} s={[8.6, 0.15, 4.6]} rot={[-0.08, 0, 0]} color={p.color} ei={0.35} />
          </group>
        );
      })}
      {[-6.5, 6.5].map((dx) => (
        <StringLights key={dx} a={[c.x + dx, 3.6, c.z - 20]} b={[c.x + dx, 3.6, c.z + 20]} n={28} sag={0.4} />
      ))}
      {/* portal de entrada, voltado para a Hacker House / centro */}
      <group position={[c.x + BLOCK / 2 - 1, 0, c.z]} rotation={[0, Math.PI / 2, 0]}>
        {[-5, 5].map((x) => <Solid key={x}><Box p={[x, 3, 0]} s={[0.6, 6, 0.6]} color="#2a2f3a" metal={0.8} /></Solid>)}
        <Box p={[0, 6.2, 0]} s={[11, 1.2, 0.5]} color="#120f18" />
        <Neon p={[0, 6.2, 0.3]} size={0.85} color="#FFB547">FEIRA DE SAAS</Neon>
        <Neon p={[0, 6.2, -0.3]} rot={[0, Math.PI, 0]} size={0.85} color="#FFB547">FEIRA DE SAAS</Neon>
      </group>
    </group>
  );
}

// ---------- Hacker House ----------
function HackerHouse() {
  const { main, pool } = SITE.house, c = lm('house');
  const fire = useRef<THREE.Mesh>(null!);
  useFrame(({ clock }) => { const t = clock.elapsedTime; fire.current.scale.set(1, 0.8 + Math.sin(t * 13) * 0.15 + Math.sin(t * 7.3) * 0.1, 1); });
  const front = main.z + main.d / 2;
  return (
    <group>
      {/* casa: fachada, salão e mobília vêm de Modular.tsx e Interiors.tsx */}
      {/* andar de cima com madeira e vidro */}
      <Box p={[main.x - 4, main.h + 2, main.z - 1]} s={[16, 4, 10]} color="#7a5638" rough={0.85} />
      <Glow p={[main.x - 4, main.h + 2, main.z + 4.02]} s={[14, 2.6, 0.04]} color="#9fd8ff" opacity={0.75} />
      <Box p={[main.x - 4, main.h + 4.1, main.z - 1]} s={[17, 0.25, 11]} color="#e9e6df" />
      {/* deck no teto do térreo com guarda-corpo neon */}
      <Glow p={[main.x + 8, main.h + 0.6, front - 0.1]} s={[12, 0.06, 0.06]} color="#5BC0FF" />
      <Glow p={[main.x + 14, main.h + 0.6, main.z]} s={[0.06, 0.06, main.d]} color="#5BC0FF" />
      <Neon p={[main.x - 4, main.h + 5.4, main.z + 4]} size={1.5} color="#5BC0FF">HACKER HOUSE</Neon>
      <Neon p={[main.x + 8, main.h + 1.3, front]} size={0.42} color="#F4F1EA" mono>vagas: 0 · fila: 47</Neon>
      {/* piscina */}
      <Box p={[pool.x, 0.12, pool.z]} s={[pool.w + 1.2, 0.24, pool.d + 1.2]} color="#cfc8bb" rough={0.9} />
      <mesh position={[pool.x, 0.25, pool.z]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[pool.w, pool.d]} /><meshStandardMaterial color="#0a6a8a" emissive="#1bd0ff" emissiveIntensity={0.8} metalness={0.6} roughness={0.1} /></mesh>
      {/* deck de madeira e espreguiçadeiras */}
      <mesh position={[pool.x, 0.03, pool.z + pool.d / 2 + 3]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[pool.w + 6, 5]} /><meshStandardMaterial color="#6b4a33" roughness={0.9} /></mesh>
      {[-6, -2, 2, 6].map((dx, i) => (
        <group key={dx} position={[pool.x + dx, 0, pool.z + pool.d / 2 + 3]}>
          <Solid>
            <Box p={[0, 0.35, 0.3]} s={[1, 0.15, 1.8]} color="#F4F1EA" />
            <Box p={[0, 0.7, -0.75]} s={[1, 0.15, 0.9]} rot={[0.7, 0, 0]} color="#F4F1EA" />
          </Solid>
          <Box p={[0, 0.45, 0.3]} s={[1.02, 0.05, 1.6]} color={['#E8317A', '#5BC0FF', '#FFB547', '#3DF58A'][i]} ei={0.2} />
        </group>
      ))}
      {/* fogueira */}
      <group position={[c.x - 12, 0, c.z + 12]}>
        <Solid><mesh position={[0, 0.25, 0]}><cylinderGeometry args={[1.3, 1.4, 0.5, 16, 1, true]} /><meshStandardMaterial color="#3a3a3f" side={THREE.DoubleSide} /></mesh></Solid>
        <mesh ref={fire} position={[0, 0.9, 0]}><coneGeometry args={[0.7, 1.4, 8]} /><meshBasicMaterial color="#ff8a3c" toneMapped={false} transparent opacity={0.9} /></mesh>
        {[0, 1.25, 2.5, 3.75, 5].map((a) => <Bench key={a} p={[Math.cos(a) * 3.4, 0, Math.sin(a) * 3.4]} ry={-a - Math.PI / 2} color="#FFB547" />)}
      </group>
      <StringLights a={[c.x - 17, 4.5, c.z + 4]} b={[c.x + 18, 4.5, c.z + 2]} n={26} />
      <StringLights a={[c.x - 17, 4.5, c.z + 16]} b={[c.x + 18, 4.5, c.z + 16]} n={26} />
      <pointLight position={[pool.x, 3, pool.z]} color="#5BC0FF" intensity={220} distance={35} />
    </group>
  );
}

// ---------- Coworking Monorepo ----------
// O prédio (fachada, salão e mobília) vem de Modular.tsx e Interiors.tsx; aqui, letreiro e pracinha
function Cowork() {
  const { hall } = SITE.cowork, c = lm('cowork');
  const front = hall.z + hall.d / 2;
  return (
    <group>
      <Neon p={[hall.x, 7.6, front + 0.25]} size={1.5} color="#3DF58A">COWORKING MONOREPO</Neon>
      <Neon p={[hall.x, 6.7, front + 0.25]} size={0.42} color="#F4F1EA" mono>aberto 24/7 · day pass grátis · café ilimitado</Neon>
      {/* pracinha na frente: piso, bancos, floreiras e bicicletário */}
      <mesh position={[c.x, 0.012, (front + c.z + BLOCK / 2 - 3) / 2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[30, c.z + BLOCK / 2 - 3 - front]} />
        <meshStandardMaterial color="#3a3530" roughness={0.85} />
      </mesh>
      {[-10, 10].map((dx) => <Bench key={dx} p={[c.x + dx, 0, front + 7]} ry={Math.PI} color="#3DF58A" />)}
      {[-13, -6.5, 6.5, 13].map((dx) => (
        <group key={dx} position={[c.x + dx, 0, front + 12]}>
          <Solid><Box p={[0, 0.35, 0]} s={[2.4, 0.7, 1.2]} color="#2a2f3a" rough={0.6} /></Solid>
          <mesh position={[0, 0.95, 0]}><sphereGeometry args={[0.75, 12, 10]} /><meshStandardMaterial color="#3f8f4f" roughness={0.8} /></mesh>
        </group>
      ))}
      <Solid>
        {Array.from({ length: 5 }, (_, i) => (
          <group key={i} position={[c.x - 2 + i * 1, 0, front + 15]}>
            <mesh position={[0, 0.02, 0]} rotation={[0, Math.PI / 2, 0]}><torusGeometry args={[0.42, 0.04, 6, 16, Math.PI]} /><meshStandardMaterial color="#c9d1da" metalness={0.8} roughness={0.3} /></mesh>
          </group>
        ))}
      </Solid>
      <StringLights a={[c.x - 15, 4.2, front + 2]} b={[c.x + 15, 4.2, front + 2]} n={24} colors={['#9FFFC8', '#FFD27A']} />
    </group>
  );
}

// ---------- AI Labs ----------
function NeuralNet() {
  const g = useRef<THREE.Group>(null!);
  const { nodes, lines } = useMemo(() => {
    const layers = [4, 6, 6, 3];
    const nodes: V3[][] = layers.map((n, l) => Array.from({ length: n }, (_, i) => [(l - 1.5) * 2.2, (i - (n - 1) / 2) * 1.1, 0] as V3));
    const pos: number[] = [];
    for (let l = 0; l < nodes.length - 1; l++) for (const a of nodes[l]) for (const b of nodes[l + 1]) pos.push(...a, ...b);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#8A7DFF', transparent: true, opacity: 0.4, toneMapped: false }));
    return { nodes: nodes.flat(), lines };
  }, []);
  const mats = useRef<THREE.MeshBasicMaterial[]>([]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    g.current.rotation.y = t * 0.35;
    mats.current.forEach((m, i) => { const k = 0.5 + 0.5 * Math.sin(t * 3 - (nodes[i][0] + 3.3) * 1.2); m.color.setRGB(0.4 + k * 1.2, 0.4 + k * 0.6, 1.4); });
  });
  return (
    <group ref={g}>
      <primitive object={lines} />
      {nodes.map((p, i) => <mesh key={i} position={p}><sphereGeometry args={[0.22, 10, 10]} /><meshBasicMaterial ref={(m) => { if (m) mats.current[i] = m; }} toneMapped={false} /></mesh>)}
    </group>
  );
}

function Labs() {
  const { main, racks, core } = SITE.labs;
  const fans = useRef<THREE.Group>(null!);
  const leds = useMemo(() => ['#3DF58A', '#8A7DFF'].map((color) => new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: true })), []);
  useFrame(({ clock }, dt) => {
    fans.current.children.forEach((f) => { f.children[1].rotation.y += dt * 6; });
    const t = clock.elapsedTime;
    leds[0].opacity = 0.55 + 0.45 * Math.abs(Math.sin(t * 5));
    leds[1].opacity = 0.55 + 0.45 * Math.abs(Math.cos(t * 3.7));
  });
  const front = main.z + main.d / 2;
  return (
    <group>
      {/* miolo, salão e mobília vêm de Interiors.tsx; faixas neon roxas entre os andares de cima */}
      {[6.02, 9.02, 12.02].map((y) => <Glow key={y} p={[main.x, y, front + 0.12]} s={[main.w, 0.07, 0.03]} color="#8A7DFF" opacity={0.75} />)}
      <Neon p={[main.x, main.h + 2.2, front - 1]} size={2.6} color="#8A7DFF">AI LABS</Neon>
      <Neon p={[main.x, main.h + 0.7, front - 1]} size={0.55} color="#c9d1da" mono>treinando desde 2077 · loss: 0.0042</Neon>
      <group ref={fans}>
        {[-9, -3, 3, 9].map((dx) => (
          <group key={dx} position={[main.x + dx, main.h, main.z - 3]}>
            <mesh position={[0, 0.6, 0]}><cylinderGeometry args={[2, 2, 1.2, 20, 1, true]} /><meshStandardMaterial color="#2a2f3a" metalness={0.8} side={THREE.DoubleSide} /></mesh>
            <group position={[0, 1, 0]}>
              {[0, 1, 2, 3].map((k) => <Box key={k} p={[0, 0, 0]} s={[3.6, 0.06, 0.5]} rot={[0.3, (k * Math.PI) / 4, 0]} color="#5b6475" metal={0.9} />)}
            </group>
            <mesh position={[0, 0.3, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[1.9, 20]} /><meshBasicMaterial color="#8A7DFF" toneMapped={false} transparent opacity={0.5} /></mesh>
          </group>
        ))}
      </group>
      {/* racks de GPU ao ar livre */}
      {Array.from({ length: 6 }, (_, i) => {
        const z = racks.z - racks.d / 2 + 1.5 + i * 3;
        return (
          <group key={i} position={[racks.x, 0, z]}>
            <Box p={[0, 1.8, 0]} s={[racks.w, 3.6, 2.8]} color="#10131a" metal={0.7} rough={0.3} />
            {Array.from({ length: 7 }, (_, k) => (
              <mesh key={k} position={[racks.w / 2 + 0.01, 0.5 + k * 0.42, 0]} rotation={[0, Math.PI / 2, 0]} material={leds[(i + k) % 3 ? 0 : 1]}>
                <planeGeometry args={[2.2, 0.08]} />
              </mesh>
            ))}
          </group>
        );
      })}
      {/* núcleo: chip + rede neural */}
      <mesh position={[core.x, (core.h ?? 0) / 2, core.z]}><cylinderGeometry args={[core.r, core.r + 0.3, core.h, 32]} /><meshStandardMaterial color="#141826" metalness={0.9} roughness={0.2} emissive="#8A7DFF" emissiveIntensity={0.1} /></mesh>
      <mesh position={[core.x, (core.h ?? 0) + 0.01, core.z]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[core.r - 0.35, core.r - 0.2, 48]} /><meshBasicMaterial color="#8A7DFF" toneMapped={false} /></mesh>
      <group position={[core.x, 6.5, core.z]}><NeuralNet /></group>
    </group>
  );
}

// ---------- Orla e Pier do Deploy ----------
function FerrisWheel({ p }: { p: V3 }) {
  const wheel = useRef<THREE.Group>(null!);
  const N = 14, R = 15;
  useFrame((_, dt) => {
    const w = wheel.current; w.rotation.z += dt * 0.08;
    w.children.forEach((c) => { if (c.userData.cab) c.rotation.z = -w.rotation.z; });
  });
  const colors = ['#E8317A', '#FFB547', '#3DF58A', '#5BC0FF', '#8A7DFF'];
  return (
    <group position={p}>
      {/* pés da roda: a caixa deles também cobre a passagem das cabines lá embaixo */}
      <Solid>
        {[-1.6, 1.6].map((z) => (
          <group key={z}>
            {[-1, 1].map((s) => <Box key={s} p={[s * 2.4, (R + 2) / 2 - 0.2, z]} s={[0.5, R + 3, 0.5]} rot={[0, 0, s * 0.27]} color="#2a2f3a" metal={0.9} />)}
          </group>
        ))}
      </Solid>
      <group ref={wheel} position={[0, R + 2, 0]}>
        {[-1.2, 1.2].map((z) => (
          <mesh key={z} position={[0, 0, z]}><torusGeometry args={[R, 0.18, 8, 96]} /><meshBasicMaterial color="#E8317A" toneMapped={false} /></mesh>
        ))}
        <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[1, 1, 3.4, 16]} /><meshStandardMaterial color="#2a2f3a" metalness={0.9} /></mesh>
        {Array.from({ length: N }, (_, i) => {
          const a = (i / N) * Math.PI * 2;
          return <Glow key={'s' + i} p={[Math.cos(a) * R / 2, Math.sin(a) * R / 2, 0]} s={[R, 0.1, 0.1]} rot={[0, 0, a]} color={colors[i % colors.length]} />;
        })}
        {Array.from({ length: N }, (_, i) => {
          const a = (i / N) * Math.PI * 2;
          return (
            <group key={'c' + i} position={[Math.cos(a) * R, Math.sin(a) * R, 0]} userData={{ cab: true }}>
              <Box p={[0, -1.2, 0]} s={[1.6, 1.5, 1.6]} color={colors[i % colors.length]} ei={0.45} />
              <Glow p={[0, -0.3, 0]} s={[0.06, 0.6, 0.06]} color="#ffffff" />
            </group>
          );
        })}
      </group>
    </group>
  );
}

function Beach() {
  const [walk, head] = SITE.pier;
  const top = walk.h;
  const beachZ = GRID * CELL - BLOCK / 2;
  const pylons = useMemo(() => {
    const out: V3[] = [];
    for (let z = walk.z - walk.d / 2 + 4; z < walk.z + walk.d / 2; z += 6) for (const x of [-walk.w / 2 + 0.5, walk.w / 2 - 0.5]) out.push([x, 0, z]);
    for (let x = -head.w / 2 + 1; x <= head.w / 2 - 1; x += 6) for (const z of [head.z - head.d / 2 + 1, head.z + head.d / 2 - 1]) out.push([x, 0, z]);
    return out;
  }, [walk, head]);
  const pylonRef = (m: THREE.InstancedMesh | null) => {
    if (!m) return; const o = new THREE.Object3D();
    pylons.forEach(([x, , z], i) => { o.position.set(x, top / 2 - 1.5, z); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere();
  };
  const umbrellas = useMemo(() => [-150, -110, -70, 45, 80, 120, 165].map((x, i) => ({ x, z: beachZ + 22 + (i % 3) * 5, color: ['#E8317A', '#FFB547', '#5BC0FF', '#3DF58A'][i % 4] })), [beachZ]);
  return (
    <group>
      {/* pier */}
      {[walk, head].map((q, i) => (
        <group key={i}>
          <Box p={[q.x, top - 0.2, q.z]} s={[q.w, 0.4, q.d]} color="#6b4a33" rough={0.9} />
          {i === 0
            ? [-1, 1].map((s) => <Glow key={s} p={[q.x + s * (q.w / 2 - 0.1), top + 1, q.z + 1]} s={[0.08, 0.08, q.d - 2]} color="#FFB547" />)
            : [-1, 1].map((s) => <Glow key={s} p={[q.x, top + 1, q.z + s * (q.d / 2 - 0.1)]} s={[q.w, 0.08, 0.08]} color="#FFB547" />)}
        </group>
      ))}
      <instancedMesh ref={pylonRef} args={[undefined, undefined, pylons.length]}>
        <cylinderGeometry args={[0.35, 0.35, top + 3, 8]} />
        <meshStandardMaterial color="#3a2a22" roughness={0.95} />
      </instancedMesh>
      {SITE.pierSteps.map((q, i) => <Box key={i} p={[q.x, q.h - 0.17, q.z]} s={[q.w, 0.35, q.d]} color="#6b4a33" rough={0.9} />)}
      {/* portal */}
      <group position={[0, 0, walk.z - walk.d / 2 + 1]}>
        {[-1, 1].map((s) => <Solid key={s}><Box p={[s * 5.5, 4, 0]} s={[0.6, 8, 0.6]} color="#F4F1EA" ei={0.1} /></Solid>)}
        <Box p={[0, 8.2, 0]} s={[12.5, 1.6, 0.6]} color="#120f18" />
        <Neon p={[0, 8.2, -0.35]} rot={[0, Math.PI, 0]} size={1} color="#FF8A5B">PIER DO DEPLOY</Neon>
        <Neon p={[0, 8.2, 0.35]} size={1} color="#FF8A5B">PIER DO DEPLOY</Neon>
      </group>
      <FerrisWheel p={[11, top, head.z]} />
      {[[-12, head.z - 3], [-6, head.z + 4]].map(([x, z], i) => <Bench key={i} p={[x, top, z]} ry={Math.PI} color="#FF8A5B" />)}
      {/* guarda-sóis */}
      {umbrellas.map((u, i) => (
        <group key={i} position={[u.x, 0, u.z]}>
          <Solid><mesh position={[0, 1.4, 0]}><cylinderGeometry args={[0.05, 0.05, 2.8, 6]} /><meshStandardMaterial color="#ddd" /></mesh></Solid>
          <mesh position={[0, 2.8, 0]}><coneGeometry args={[1.9, 0.7, 10, 1, true]} /><meshStandardMaterial color={u.color} emissive={u.color} emissiveIntensity={0.25} side={THREE.DoubleSide} /></mesh>
          <Solid><Box p={[1.4, 0.2, 0.6]} s={[0.9, 0.12, 2]} color="#F4F1EA" /></Solid>
        </group>
      ))}
      {/* vôlei */}
      <group position={[-40, 0, beachZ + 26]}>
        {[-5, 5].map((x) => <Solid key={x}><Box p={[x, 1.25, 0]} s={[0.12, 2.5, 0.12]} color="#ddd" /></Solid>)}
        <mesh position={[0, 2.1, 0]}><planeGeometry args={[10, 0.8, 20, 2]} /><meshBasicMaterial color="#F4F1EA" wireframe transparent opacity={0.6} /></mesh>
      </group>
      {/* torre de salva-vidas */}
      <group position={[95, 0, beachZ + 28]} rotation={[0, Math.PI, 0]}>
        <Solid>{[[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]].map(([x, z], i) => <Box key={i} p={[x, 1.5, z]} s={[0.2, 3, 0.2]} color="#d8cfc1" />)}</Solid>
        <Box p={[0, 4, 0]} s={[3.4, 2, 3]} color="#5BC0FF" ei={0.25} />
        <Box p={[0, 5.15, 0]} s={[3.8, 0.3, 3.4]} color="#FF5E5E" ei={0.25} />
        <Glow p={[0, 4.2, -1.52]} s={[2.4, 0.8, 0.02]} color="#ffd3a1" />
      </group>
      {/* pranchas de surf */}
      <Solid>{Array.from({ length: 6 }, (_, i) => (
        <mesh key={i} position={[-95 + i * 1.3, 1.2, beachZ + 12]} rotation={[0.1, 0, (i - 2.5) * 0.06]} scale={[0.35, 1.2, 0.06]}>
          <sphereGeometry args={[1, 14, 10]} />
          <meshStandardMaterial color={['#E8317A', '#FFB547', '#5BC0FF', '#3DF58A', '#8A7DFF', '#F4F1EA'][i]} emissive={['#E8317A', '#FFB547', '#5BC0FF', '#3DF58A', '#8A7DFF', '#F4F1EA'][i]} emissiveIntensity={0.25} />
        </mesh>
      ))}</Solid>
      <pointLight position={[0, 8, SHORE + 70]} color="#FF8A5B" intensity={500} distance={70} />
    </group>
  );
}

export default function Landmarks() {
  return (
    <>
      <LaunchPlaza />
      <CafeCommit />
      <Garage />
      <Arena />
      <Park />
      <Market />
      <HackerHouse />
      <Labs />
      <Cowork />
      <Beach />
    </>
  );
}
