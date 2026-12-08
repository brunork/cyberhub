'use client';
// Interiores: salão no térreo dos prédios em ROOMS (lib/world.ts) com a mobília de
// lib/interiors.ts. A fachada de vidro e a verga da porta vêm de Modular.tsx; aqui ficam piso,
// teto, miolo do prédio, porta de correr, mobília instanciada, telas, pendentes e luz.
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Text, useGLTF } from '@react-three/drei';
import { DOOR_W, ROOMS, ROOM_H, type Room } from '../../lib/world';
import { LAYOUTS, type Layout } from '../../lib/interiors';
import { localPos, useStore } from '../../lib/store';
import { toFloat } from './Modular';
import { useScreen } from './Landmarks';
import { FONT, FONT_MONO } from './fonts';

const FURN_URL = 'models/furniture.glb';
const KIT_URL = 'models/city-kit.glb';
export const preloadFurniture = () => useGLTF.preload(FURN_URL);

type Part = { geo: THREE.BufferGeometry; mat: THREE.Material };

function useParts(url: string) {
  const { scene } = useGLTF(url);
  return useMemo(() => {
    scene.updateMatrixWorld(true);
    const out = new Map<string, Part[]>();
    for (const piece of scene.children) {
      const parts: Part[] = [];
      piece.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        // o nó da peça fica na origem da cena: a matriz do mundo é a da própria peça
        const geo = toFloat(m.geometry).applyMatrix4(m.matrixWorld.clone().premultiply(new THREE.Matrix4().copy(piece.matrixWorld).invert()));
        geo.computeBoundingSphere();
        parts.push({ geo, mat: m.material as THREE.Material });
      });
      out.set(piece.name, parts);
    }
    return out;
  }, [scene]);
}

// Uma InstancedMesh por (peça, material), com todas as instâncias de todas as salas
function Instances({ parts, list, floor }: { parts: Map<string, Part[]>; list: Map<string, THREE.Matrix4[]>; floor?: string }) {
  const meshes = useMemo(() => {
    const out: THREE.InstancedMesh[] = [];
    for (const [name, mats] of list) {
      const ps = parts.get(name);
      if (!ps) { console.warn('peça ausente:', name); continue; }
      for (const p of ps) {
        let mat = p.mat;
        if (floor && mat.name === 'MI_InteriorFloor') { mat = mat.clone(); (mat as THREE.MeshStandardMaterial).color.set(floor); }
        const im = new THREE.InstancedMesh(p.geo, mat, mats.length);
        mats.forEach((m, i) => im.setMatrixAt(i, m));
        im.frustumCulled = false; im.matrixAutoUpdate = false;
        out.push(im);
      }
    }
    return out;
  }, [parts, list, floor]);
  return <>{meshes.map((m, i) => <primitive key={i} object={m} />)}</>;
}

const mat4 = (x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(sx, sy, sz));

function push(map: Map<string, THREE.Matrix4[]>, k: string, m: THREE.Matrix4) {
  let a = map.get(k); if (!a) map.set(k, (a = [])); a.push(m);
}

// ---------- mobília + piso/teto do kit, por sala ----------
function Furniture({ r, furn, kit, codeTex }: { r: Room; furn: Map<string, Part[]>; kit: Map<string, Part[]>; codeTex: THREE.Texture }) {
  const { items, floor, monitors } = useMemo(() => {
    const items = new Map<string, THREE.Matrix4[]>(), floor = new Map<string, THREE.Matrix4[]>();
    const monitors: THREE.Matrix4[] = [];
    for (const [m, x, z, deg = 0, y = 0] of LAYOUTS[r.id].items) {
      const ry = (deg * Math.PI) / 180;
      push(items, m, mat4(r.x + x, y, r.z + z, ry));
      // tela acesa na frente do monitor, virada para quem senta (−z local)
      if (m === 'computerScreen') monitors.push(mat4(r.x + x - Math.sin(ry) * 0.075, y + 0.37, r.z + z - Math.cos(ry) * 0.075, ry + Math.PI));
    }
    // piso e teto em placas de 4 m (a face de baixo da placa é o forro)
    const nx = Math.round(r.w / 4), nz = Math.round(r.d / 4), sx = r.w / nx / 4, sz = r.d / nz / 4;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = r.x - r.w / 2 + (i + 0.5) * sx * 4, z = r.z - r.d / 2 + (j + 0.5) * sz * 4;
      push(floor, 'Floor_4x4', mat4(x, 0.02, z, 0, sx, 1, sz));
      push(floor, 'Floor_4x4', mat4(x, ROOM_H, z, 0, sx, 1, sz));
    }
    return { items, floor, monitors };
  }, [r]);
  return (
    <>
      <Instances parts={furn} list={items} />
      <Instances parts={kit} list={floor} floor={LAYOUTS[r.id].floor} />
      {monitors.length > 0 && <Monitors list={monitors} tex={codeTex} />}
    </>
  );
}

// Canvas de editor de código, compartilhado pelas telas de todos os monitores
function useCodeTexture() {
  return useScreen(256, 160, (g, now) => {
    g.fillStyle = '#0b0f17'; g.fillRect(0, 0, 256, 160);
    g.fillStyle = '#161c28'; g.fillRect(0, 0, 40, 160);
    const cols = ['#8A7DFF', '#3DF58A', '#5BC0FF', '#FFB547', '#E8317A', '#c9d1da'];
    for (let i = 0; i < 13; i++) {
      const k = Math.floor(now * 0.7) + i, ind = (k * 7) % 4;
      g.fillStyle = cols[(k * 5) % cols.length];
      g.fillRect(50 + ind * 14, 10 + i * 11.5, 30 + ((k * 37) % 150), 5);
    }
  }, 1.4);
}

// Telas dos monitores, tingidas por instância
function Monitors({ list, tex }: { list: THREE.Matrix4[]; tex: THREE.Texture }) {
  const mesh = useMemo(() => {
    const geo = new THREE.PlaneGeometry(0.7, 0.4);
    const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    const c = new THREE.Color(), tints = ['#ffffff', '#cfe8ff', '#e6dcff', '#d8ffe8'];
    list.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, c.set(tints[i % tints.length]).multiplyScalar(0.9)); });
    im.frustumCulled = false;
    return im;
  }, [list, tex]);
  return <primitive object={mesh} />;
}

// ---------- casca: miolo do prédio acima do salão e porta de correr ----------
const coreMat = new THREE.MeshStandardMaterial({ color: '#1a1714', roughness: 0.9 });
const frameMat = new THREE.MeshStandardMaterial({ color: '#16181d', metalness: 0.7, roughness: 0.35 });
const doorGlass = new THREE.MeshStandardMaterial({ color: '#b9dcec', transparent: true, opacity: 0.2, roughness: 0.05, metalness: 0.3, depthWrite: false });
const panelGlass = new THREE.MeshStandardMaterial({ color: '#b9dcec', transparent: true, opacity: 0.14, roughness: 0.05, metalness: 0.3, depthWrite: false, side: THREE.DoubleSide });

function SlidingDoor({ r }: { r: Room }) {
  const left = useRef<THREE.Group>(null!), right = useRef<THREE.Group>(null!);
  const st = useRef(0);
  const front = r.z + r.d / 2 - 0.1;
  useFrame((_, dt) => {
    // abre se tem alguém a menos de 3,5 m da porta (eu ou qualquer jogador remoto)
    let near = Math.hypot(localPos.x - r.x, localPos.z - front) < 3.5;
    if (!near) for (const p of Object.values(useStore.getState().players)) if (Math.hypot(p.x - r.x, p.z - front) < 3.5) { near = true; break; }
    st.current += ((near ? 1 : 0) - st.current) * Math.min(1, dt * 5);
    const o = st.current * (DOOR_W / 2 - 0.15);
    left.current.position.x = -DOOR_W / 4 - o;
    right.current.position.x = DOOR_W / 4 + o;
  });
  const panel = (
    <>
      <mesh material={doorGlass} position={[0, 1.1, 0]}><boxGeometry args={[DOOR_W / 2 - 0.04, 2.2, 0.03]} /></mesh>
      {[-1, 1].map((sx) => <mesh key={sx} material={frameMat} position={[sx * (DOOR_W / 4 - 0.04), 1.1, 0]}><boxGeometry args={[0.07, 2.2, 0.06]} /></mesh>)}
      <mesh material={frameMat} position={[0, 0.04, 0]}><boxGeometry args={[DOOR_W / 2, 0.08, 0.06]} /></mesh>
    </>
  );
  return (
    <group position={[r.x, 0, front]}>
      <group ref={left}>{panel}</group>
      <group ref={right}>{panel}</group>
      <mesh material={frameMat} position={[0, 2.22, 0.02]}><boxGeometry args={[DOOR_W + 0.1, 0.06, 0.12]} /></mesh>
    </group>
  );
}

// ---------- telas e quadros ----------
function ScreenPanel({ s, r }: { s: Layout['screens'][number]; r: Room }) {
  const W = 512, H = Math.round((512 * s.h) / s.w);
  const tex = useScreen(W, H, (g, now) => {
    if (s.kind === 'menu') {
      g.fillStyle = '#15110e'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#FFB547'; g.font = '700 34px SG, sans-serif'; g.fillText('MENU · CAFÉ COMMIT', 24, 52);
      g.font = '700 22px JB, monospace'; g.fillStyle = '#F4F1EA';
      ['cold brew ........... 12', 'flat white .......... 14', 'espresso duplo ....... 9', 'matcha latte ........ 16', 'pão de queijo ........ 8', 'croissant ........... 11']
        .forEach((t, i) => g.fillText(t, 24, 100 + i * 30));
      g.fillStyle = '#3DF58A'; g.fillText('wi-fi: shipit2077', 24, H - 20);
    } else if (s.kind === 'loss') {
      g.fillStyle = '#07080f'; g.fillRect(0, 0, W, H);
      g.strokeStyle = 'rgba(138,125,255,.18)'; g.lineWidth = 1;
      for (let x = 0; x < W; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
      for (let y = 0; y < H; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
      const step = Math.floor(now / 2) % 400;
      g.strokeStyle = '#8A7DFF'; g.lineWidth = 3; g.beginPath();
      for (let i = 0; i <= 120; i++) {
        const t = i / 120, e = t * (step / 400) * 8 + 0.05;
        const v = 0.85 * Math.exp(-e * 2.2) + 0.06 + 0.02 * Math.sin(i * 1.7 + step);
        const x = 30 + t * (W - 60), y = 50 + (1 - v) * (H - 80);
        if (i) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.stroke();
      g.fillStyle = '#c9d1da'; g.font = '700 22px JB, monospace';
      g.fillText(`epoch ${step}  loss ${(0.85 * Math.exp(-(step / 400) * 8 * 2.2) + 0.06).toFixed(4)}`, 30, 30);
    } else if (s.kind === 'tv') {
      const k = Math.floor(now / 6) % 3;
      const bg = ['#1a0f2e', '#0f1f2e', '#2e0f1d'][k];
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      g.fillStyle = ['#E8317A', '#5BC0FF', '#3DF58A'][k]; g.font = '700 54px SG, sans-serif';
      g.fillText(['DEMO DAY', 'MRR $12.4k', 'SHIP IT'][k], 30, H / 2 + 10);
      g.font = '700 22px JB, monospace'; g.fillStyle = '#F4F1EA';
      g.fillText(['ao vivo da arena', '+18% no mês', 'deploy #4096 ok'][k], 32, H / 2 + 50);
    } else if (s.kind === 'board') {
      g.fillStyle = '#f2efe8'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#1a3a8a'; g.font = '700 26px SG, sans-serif';
      ['TODO', 'DOING', 'DONE'].forEach((t, i) => g.fillText(t, 20 + i * (W / 3), 36));
      const notes = ['#FFE27A', '#FF9AD0', '#9FE8FF', '#B7F5A0'];
      for (let i = 0; i < 11; i++) {
        g.fillStyle = notes[i % 4];
        g.fillRect(20 + (i % 3) * (W / 3) + ((i * 13) % 30), 52 + Math.floor(i / 3) * 44, W / 3 - 60, 34);
      }
    } else {
      g.fillStyle = '#0b0f17'; g.fillRect(0, 0, W, H);
      g.font = '700 18px JB, monospace';
      const lines = ['$ git commit -m "fix: tudo"', '$ npm run deploy', '✓ build 12.3s', '$ git push --force', '⚠ ninguém viu nada'];
      lines.forEach((t, i) => { g.fillStyle = i % 2 ? '#3DF58A' : '#5BC0FF'; g.fillText(t, 16, 28 + ((i + Math.floor(now)) % lines.length) * 24); });
    }
  }, s.kind === 'menu' || s.kind === 'board' ? 30 : 1);
  return (
    <group position={[r.x + s.x, s.y, r.z + s.z]} rotation={[0, (s.ry * Math.PI) / 180, 0]}>
      <mesh material={frameMat} position={[0, 0, -0.03]}><boxGeometry args={[s.w + 0.12, s.h + 0.12, 0.05]} /></mesh>
      <mesh><planeGeometry args={[s.w, s.h]} /><meshBasicMaterial map={tex} toneMapped={false} /></mesh>
    </group>
  );
}

// ---------- luminárias penduradas, vidro e volumes de cada sala ----------
const pendantGeo = new THREE.CylinderGeometry(0.22, 0.3, 0.32, 16, 1, true);
const bulbGeo = new THREE.CircleGeometry(0.28, 16).rotateX(Math.PI / 2);
const cordGeo = new THREE.CylinderGeometry(0.008, 0.008, 1, 4);
const shadeMat = new THREE.MeshStandardMaterial({ color: '#1d1f24', metalness: 0.6, roughness: 0.4, side: THREE.DoubleSide });
const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffd7a0', toneMapped: false });

function Pendants({ list }: { list: [number, number][] }) {
  const meshes = useMemo(() => {
    const drop = 2.4, y = ROOM_H - drop;
    const shade = new THREE.InstancedMesh(pendantGeo, shadeMat, list.length);
    const bulb = new THREE.InstancedMesh(bulbGeo, bulbMat, list.length);
    const cord = new THREE.InstancedMesh(cordGeo, frameMat, list.length);
    list.forEach(([x, z], i) => {
      shade.setMatrixAt(i, mat4(x, y, z));
      bulb.setMatrixAt(i, mat4(x, y - 0.15, z));
      cord.setMatrixAt(i, mat4(x, y + drop / 2, z, 0, 1, drop, 1));
    });
    for (const m of [shade, bulb, cord]) m.frustumCulled = false;
    return [shade, bulb, cord];
  }, [list]);
  return <>{meshes.map((m, i) => <primitive key={i} object={m} />)}</>;
}

// Distância da câmera além da qual o miolo da sala (mobília, telas, vidro) não é desenhado
const ROOM_DRAW = 130;

function RoomShell({ r, furn, kit, codeTex }: { r: Room; furn: Map<string, Part[]>; kit: Map<string, Part[]>; codeTex: THREE.Texture }) {
  const L = LAYOUTS[r.id];
  const inside = useRef<THREE.Group>(null!);
  const pendants = useMemo(() => L.pendants.map(([x, z]) => [r.x + x, r.z + z] as [number, number]), [L, r]);
  const light = useRef<THREE.PointLight>(null!);
  useFrame(({ camera }) => {
    inside.current.visible = Math.hypot(camera.position.x - r.x, camera.position.z - r.z) < ROOM_DRAW;
    // a luz só pesa quando alguém está perto; o número de luzes não muda (sem recompilar shader)
    const d = Math.hypot(localPos.x - r.x, localPos.z - r.z);
    light.current.intensity = d < 70 ? 55 : 0;
  });
  return (
    <group>
      {/* miolo acima do salão: andares de cima e telhado */}
      <mesh material={coreMat} position={[r.x, (ROOM_H + r.h) / 2 + 0.05, r.z]}><boxGeometry args={[r.w - 0.45, r.h - ROOM_H - 0.1, r.d - 0.45]} /></mesh>
      <SlidingDoor r={r} />
      <pointLight ref={light} position={[r.x, 3.4, r.z]} color="#ffe2c4" intensity={55} distance={Math.max(r.w, r.d) * 1.2} decay={1.4} />
      <group ref={inside}>
      <Furniture r={r} furn={furn} kit={kit} codeTex={codeTex} />
      <Pendants list={pendants} />
      {L.glass.map((g, i) => (
        <group key={i} position={[r.x + g.x, 0, r.z + g.z]}>
          <mesh material={panelGlass} position={[0, g.h / 2, 0]}><boxGeometry args={[g.w, g.h, g.d]} /></mesh>
          <mesh material={frameMat} position={[0, g.h, 0]}><boxGeometry args={[g.w + 0.04, 0.06, g.d + 0.04]} /></mesh>
          <mesh material={frameMat} position={[0, 0.03, 0]}><boxGeometry args={[g.w + 0.04, 0.06, g.d + 0.04]} /></mesh>
        </group>
      ))}
      {L.screens.map((s, i) => <ScreenPanel key={i} s={s} r={r} />)}
      {L.neon?.map((n, i) => (
        <Text key={i} font={n.text.length > 12 ? FONT_MONO : FONT} position={[r.x + n.x, n.y, r.z + n.z]} rotation={[0, ((n.ry ?? 0) * Math.PI) / 180, 0]}
          fontSize={n.size} color={n.color} anchorX="center" anchorY="middle" outlineWidth={n.size * 0.06} outlineColor={n.color} outlineOpacity={0.35}>
          {n.text}
          <meshBasicMaterial color={n.color} toneMapped={false} />
        </Text>
      ))}
      {r.id === 'cowork' && <PhoneBooths r={r} />}
      {r.id === 'labs' && <ServerRoom r={r} />}
      </group>
    </group>
  );
}

// Cabines de ligação do coworking (volumes em L.solid)
function PhoneBooths({ r }: { r: Room }) {
  return (
    <>
      {LAYOUTS.cowork.solid.map((b, i) => (
        <group key={i} position={[r.x + b.x, 0, r.z + b.z]}>
          <mesh material={panelGlass} position={[0, b.h / 2, 0]}><boxGeometry args={[b.w, b.h, b.d]} /></mesh>
          <mesh material={frameMat} position={[0, b.h, 0]}><boxGeometry args={[b.w + 0.06, 0.12, b.d + 0.06]} /></mesh>
          <mesh material={frameMat} position={[0, b.h / 2, -b.d / 2 + 0.03]}><boxGeometry args={[b.w, b.h, 0.06]} /></mesh>
          <mesh position={[0, 0.45, -0.25]}><boxGeometry args={[0.9, 0.06, 0.5]} /><meshStandardMaterial color="#a9774f" roughness={0.6} /></mesh>
          <mesh position={[0, b.h - 0.08, 0]}><boxGeometry args={[b.w - 0.3, 0.02, b.d - 0.3]} /><meshBasicMaterial color={i ? '#E8317A' : '#3DF58A'} toneMapped={false} /></mesh>
        </group>
      ))}
    </>
  );
}

// Sala dos servidores do AI Labs: racks com LEDs piscando atrás do vidro
function ServerRoom({ r }: { r: Room }) {
  const room = LAYOUTS.labs.solid[0];
  const leds = useMemo(() => ['#3DF58A', '#8A7DFF', '#5BC0FF'].map((color) => new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: true })), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    leds.forEach((m, i) => { m.opacity = 0.45 + 0.55 * Math.abs(Math.sin(t * (3 + i * 1.7) + i)); });
  });
  const racks = useMemo(() => {
    const out: [number, number][] = [];
    for (let i = 0; i < 7; i++) for (const dz of [-1.3, 1.1]) out.push([room.x - room.w / 2 + 1.2 + i * 1.4, room.z + dz]);
    return out;
  }, [room]);
  return (
    <group position={[r.x, 0, r.z]}>
      {racks.map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, 1.1, 0]}><boxGeometry args={[0.9, 2.2, 1.1]} /><meshStandardMaterial color="#10131a" metalness={0.7} roughness={0.3} /></mesh>
          {Array.from({ length: 8 }, (_, k) => (
            <mesh key={k} position={[0, 0.3 + k * 0.24, 0.56]} material={leds[(i + k) % 3]}><planeGeometry args={[0.7, 0.04]} /></mesh>
          ))}
        </group>
      ))}
      <mesh position={[room.x, 0.03, room.z]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[room.w - 0.2, room.d - 0.2]} /><meshBasicMaterial color="#8A7DFF" toneMapped={false} transparent opacity={0.08} /></mesh>
    </group>
  );
}

export default function Interiors() {
  const furn = useParts(FURN_URL);
  const kit = useParts(KIT_URL);
  const codeTex = useCodeTexture();
  return <>{ROOMS.map((r) => <RoomShell key={r.id} r={r} furn={furn} kit={kit} codeTex={codeTex} />)}</>;
}
