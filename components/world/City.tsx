'use client';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Text, Stars } from '@react-three/drei';
import { CITY, BLOCK, CELL, GRID, HALF, STREET, ZONES, type Building } from '../../lib/world';

export const FONT = 'fonts/sg700.woff';
export const FONT_MONO = 'fonts/jb700.woff';

// ---------- texturas geradas em canvas (sem assets externos) ----------
function windowTexture(seed: number, lit: string[]) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#07090c'; g.fillRect(0, 0, 128, 256);
  let s = seed;
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let y = 6; y < 256; y += 12) for (let x = 6; x < 128; x += 10) {
    const v = r();
    g.fillStyle = v < 0.55 ? '#0b0f14' : lit[Math.floor(r() * lit.length)];
    g.globalAlpha = v < 0.55 ? 1 : 0.5 + r() * 0.5;
    g.fillRect(x, y, 6, 7);
  }
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function groundTexture() {
  const S = 2048, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!;
  const W = HALF * 2, k = S / W;
  const toPx = (v: number) => (v + HALF) * k;
  g.fillStyle = '#0a0c10'; g.fillRect(0, 0, S, S); // asfalto
  // faixas centrais neon nas ruas
  g.strokeStyle = 'rgba(61,245,138,0.35)'; g.lineWidth = 2; g.setLineDash([18, 14]);
  for (let i = -GRID; i <= GRID + 1; i++) {
    const p = toPx(i * CELL - CELL / 2);
    g.beginPath(); g.moveTo(p, 0); g.lineTo(p, S); g.stroke();
    g.beginPath(); g.moveTo(0, p); g.lineTo(S, p); g.stroke();
  }
  g.setLineDash([]);
  // calçadas (quarteirões)
  for (let gx = -GRID; gx <= GRID; gx++) for (let gz = -GRID; gz <= GRID; gz++) {
    const x = toPx(gx * CELL - BLOCK / 2), z = toPx(gz * CELL - BLOCK / 2), w = BLOCK * k;
    const open = (gx === 0 && gz === 0) || (gx === -2 && gz === -2) || gz === GRID;
    g.fillStyle = open ? (gx === -2 ? '#0c1a1f' : '#12151b') : '#15181e';
    g.fillRect(x, z, w, w);
    g.strokeStyle = open && gx === 0 && gz === 0 ? '#3DF58A' : 'rgba(91,192,255,0.25)';
    g.lineWidth = open && gx === 0 && gz === 0 ? 4 : 2;
    g.strokeRect(x + 1, z + 1, w - 2, w - 2);
  }
  // círculo da praça
  g.strokeStyle = 'rgba(61,245,138,0.8)'; g.lineWidth = 3;
  for (const r of [10, 16]) { g.beginPath(); g.arc(toPx(0), toPx(0), r * k, 0, Math.PI * 2); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// ---------- prédios instanciados ----------
function Buildings() {
  const groups = useMemo(() => {
    const palettes = [
      ['#5BC0FF', '#9ad8ff', '#ffffff'],
      ['#E8317A', '#ff8fb8', '#ffd1e3'],
      ['#3DF58A', '#a7ffcb'],
      ['#FFB547', '#ffe0a3', '#ffffff'],
    ];
    const byPal: Building[][] = [[], [], [], []];
    for (const b of CITY) byPal[Math.floor(b.hue * 4)].push(b);
    return byPal.map((list, i) => ({ list, tex: windowTexture(17 + i * 31, palettes[i]) }));
  }, []);
  return (
    <>
      {groups.map((g, i) => <BuildingGroup key={i} list={g.list} tex={g.tex} />)}
    </>
  );
}

function BuildingGroup({ list, tex }: { list: Building[]; tex: THREE.Texture }) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const mat = useMemo(() => {
    const t = tex.clone(); t.needsUpdate = true; t.repeat.set(3, 6);
    return new THREE.MeshStandardMaterial({ color: '#11151c', emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 1.6, roughness: 0.55, metalness: 0.5, map: t });
  }, [tex]);
  useMemo(() => {
    if (!ref.current) return;
  }, []);
  const setRef = (m: THREE.InstancedMesh | null) => {
    if (!m) return; ref.current = m;
    const o = new THREE.Object3D();
    list.forEach((b, i) => { o.position.set(b.x, b.h / 2, b.z); o.scale.set(b.w, b.h, b.d); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere();
  };
  return (
    <instancedMesh ref={setRef} args={[undefined, undefined, list.length]} material={mat} castShadow={false} receiveShadow={false}>
      <boxGeometry args={[1, 1, 1]} />
    </instancedMesh>
  );
}

// topo dos prédios: faixa neon
function RoofLines() {
  const ref = (m: THREE.InstancedMesh | null) => {
    if (!m) return;
    const o = new THREE.Object3D(); const col = new THREE.Color();
    const pal = ['#3DF58A', '#E8317A', '#5BC0FF', '#FFB547', '#8A7DFF'];
    CITY.forEach((b, i) => {
      o.position.set(b.x, b.h + 0.2, b.z); o.scale.set(b.w + 0.3, 0.4, b.d + 0.3); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, col.set(pal[Math.floor(b.hue * 5)]));
    });
    m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
  };
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, CITY.length]}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial toneMapped={false} color="#ffffff" />
    </instancedMesh>
  );
}

// letreiros neon nas fachadas
function Signs() {
  const signs = useMemo(() => CITY.filter((b) => b.sign), []);
  return (
    <>
      {signs.map((b, i) => {
        const s = b.sign!;
        const y = Math.min(b.h - 4, 10 + (i % 5) * 6);
        const pos: [number, number, number][] = [
          [b.x, y, b.z + b.d / 2 + 0.25], [b.x + b.w / 2 + 0.25, y, b.z], [b.x, y, b.z - b.d / 2 - 0.25], [b.x - b.w / 2 - 0.25, y, b.z],
        ];
        const rot = [0, Math.PI / 2, Math.PI, -Math.PI / 2][s.face];
        return (
          <Text key={i} font={FONT} position={pos[s.face]} rotation={[0, rot, 0]} fontSize={Math.min(4.2, b.w / s.text.length * 1.4)}
            color={s.color} anchorX="center" anchorY="middle" outlineWidth={0.06} outlineColor={s.color} outlineBlur={0.6} outlineOpacity={0.5}>
            {s.text}
            <meshBasicMaterial toneMapped={false} color={s.color} />
          </Text>
        );
      })}
    </>
  );
}

// postes de luz ao longo das ruas
function StreetLights() {
  const pts = useMemo(() => {
    const out: [number, number][] = [];
    for (let i = -GRID; i <= GRID; i++) for (let j = -GRID; j <= GRID; j++) {
      const x = i * CELL, z = j * CELL;
      out.push([x - BLOCK / 2 - 1.2, z - BLOCK / 2 - 1.2], [x + BLOCK / 2 + 1.2, z + BLOCK / 2 + 1.2]);
    }
    return out;
  }, []);
  const pole = (m: THREE.InstancedMesh | null) => {
    if (!m) return; const o = new THREE.Object3D();
    pts.forEach(([x, z], i) => { o.position.set(x, 3, z); o.scale.set(1, 1, 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.instanceMatrix.needsUpdate = true;
  };
  const head = (m: THREE.InstancedMesh | null) => {
    if (!m) return; const o = new THREE.Object3D(); const c = new THREE.Color();
    pts.forEach(([x, z], i) => { o.position.set(x, 6.1, z); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.set(i % 3 === 0 ? '#E8317A' : '#5BC0FF')); });
    m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
  };
  return (
    <>
      <instancedMesh ref={pole} args={[undefined, undefined, pts.length]}>
        <cylinderGeometry args={[0.08, 0.12, 6, 6]} />
        <meshStandardMaterial color="#222831" metalness={0.8} roughness={0.4} />
      </instancedMesh>
      <instancedMesh ref={head} args={[undefined, undefined, pts.length]}>
        <boxGeometry args={[0.9, 0.18, 0.3]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
    </>
  );
}

// carros voadores em rotas fixas
function FlyingCars() {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const cars = useMemo(() => Array.from({ length: 42 }, (_, i) => ({
    lane: (i % 9) - 4, axis: i % 2, h: 22 + (i % 5) * 9, speed: 18 + (i % 7) * 4, off: i * 37, dir: i % 3 === 0 ? -1 : 1,
  })), []);
  const o = useMemo(() => new THREE.Object3D(), []);
  const col = useMemo(() => new THREE.Color(), []);
  useFrame(({ clock }) => {
    const m = ref.current; if (!m) return; const t = clock.elapsedTime; const L = HALF * 2;
    cars.forEach((c, i) => {
      const p = (((c.off + t * c.speed * c.dir) % L) + L) % L - HALF;
      const lanePos = c.lane * CELL - CELL / 2 + (c.dir > 0 ? 3 : -3);
      if (c.axis === 0) { o.position.set(p, c.h, lanePos); o.rotation.set(0, 0, 0); }
      else { o.position.set(lanePos, c.h, p); o.rotation.set(0, Math.PI / 2, 0); }
      o.updateMatrix(); m.setMatrixAt(i, o.matrix);
      if (t < 0.1) m.setColorAt(i, col.set(['#E8317A', '#5BC0FF', '#FFB547', '#3DF58A'][i % 4]));
    });
    m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, cars.length]}>
      <boxGeometry args={[4, 0.9, 1.8]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}

// holograma da praça central
function PlazaHologram() {
  const g = useRef<THREE.Group>(null!);
  const ring = useRef<THREE.Mesh>(null!);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (g.current) { g.current.rotation.y = t * 0.3; g.current.position.y = 14 + Math.sin(t) * 0.8; }
    if (ring.current) ring.current.rotation.z = t * 0.5;
  });
  return (
    <group>
      <mesh position={[0, 0.3, 0]}>
        <cylinderGeometry args={[6, 7, 0.6, 32]} />
        <meshStandardMaterial color="#0f1411" metalness={0.9} roughness={0.2} emissive="#3DF58A" emissiveIntensity={0.15} />
      </mesh>
      <mesh position={[0, 6, 0]}>
        <cylinderGeometry args={[0.6, 0.6, 12, 16, 1, true]} />
        <meshBasicMaterial color="#3DF58A" transparent opacity={0.15} toneMapped={false} />
      </mesh>
      <group ref={g}>
        <mesh><icosahedronGeometry args={[4, 1]} /><meshBasicMaterial color="#3DF58A" wireframe toneMapped={false} /></mesh>
        <mesh><icosahedronGeometry args={[2.4, 0]} /><meshBasicMaterial color="#E8317A" wireframe toneMapped={false} /></mesh>
      </group>
      <mesh ref={ring} position={[0, 7, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[9, 0.08, 8, 96]} />
        <meshBasicMaterial color="#5BC0FF" toneMapped={false} />
      </mesh>
      <Text font={FONT} position={[0, 22, 0]} fontSize={2.6} color="#ffffff" anchorX="center">
        BUILDERS HUB
        <meshBasicMaterial toneMapped={false} color="#ffffff" />
      </Text>
    </group>
  );
}

// parque: árvores holográficas
function HoloPark() {
  const cx = -2 * CELL, cz = -2 * CELL;
  const trees = useMemo(() => Array.from({ length: 22 }, (_, i) => {
    const a = i * 2.4, r = 6 + (i % 5) * 3.5;
    return [cx + Math.cos(a) * r, cz + Math.sin(a) * r, 3 + (i % 4)] as const;
  }), [cx, cz]);
  return (
    <group>
      {trees.map(([x, z, h], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, h / 2, 0]}><cylinderGeometry args={[0.15, 0.2, h, 6]} /><meshStandardMaterial color="#1a2a2f" /></mesh>
          <mesh position={[0, h + 1.2, 0]}><octahedronGeometry args={[1.6, 0]} /><meshBasicMaterial color={i % 2 ? '#5BC0FF' : '#3DF58A'} wireframe toneMapped={false} /></mesh>
        </group>
      ))}
      <Text font={FONT} position={[cx, 1.2, cz + BLOCK / 2 - 1]} fontSize={1.6} color="#5BC0FF" anchorX="center">
        PARQUE HOLOGRÁFICO
        <meshBasicMaterial toneMapped={false} color="#5BC0FF" />
      </Text>
    </group>
  );
}

// docas: água e plataforma
function Docks() {
  const zWater = GRID * CELL + BLOCK / 2;
  const water = useRef<THREE.MeshStandardMaterial>(null!);
  useFrame(({ clock }) => { if (water.current) water.current.emissiveIntensity = 0.25 + Math.sin(clock.elapsedTime * 1.5) * 0.05; });
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.6, zWater + 200]}>
        <planeGeometry args={[HALF * 2 + 400, 400]} />
        <meshStandardMaterial ref={water} color="#05121f" emissive="#1b3a8a" emissiveIntensity={0.25} metalness={0.9} roughness={0.15} />
      </mesh>
      {Array.from({ length: 9 }, (_, i) => (
        <mesh key={i} position={[(i - 4) * CELL, 0.5, zWater + 0.2]}><boxGeometry args={[CELL - 6, 1, 0.4]} /><meshBasicMaterial color="#8A7DFF" toneMapped={false} /></mesh>
      ))}
      {/* contêineres */}
      {Array.from({ length: 14 }, (_, i) => (
        <mesh key={'c' + i} position={[-HALF + 40 + i * 34, 1.5 + (i % 2) * 3, GRID * CELL - 8 + (i % 3) * 6]}>
          <boxGeometry args={[12, 3, 5]} />
          <meshStandardMaterial color={['#E8317A', '#5BC0FF', '#FFB547', '#3DF58A'][i % 4]} metalness={0.6} roughness={0.5} emissive={['#E8317A', '#5BC0FF', '#FFB547', '#3DF58A'][i % 4]} emissiveIntensity={0.15} />
        </mesh>
      ))}
    </group>
  );
}

function ZoneMarkers() {
  return (
    <>
      {ZONES.filter((z) => z.id !== 'plaza' && z.id !== 'park').map((z) => (
        <Text key={z.id} font={FONT} position={[z.x, 40, z.z]} fontSize={5} color={z.color} anchorX="center">
          {z.name.toUpperCase()}
          <meshBasicMaterial toneMapped={false} color={z.color} />
        </Text>
      ))}
    </>
  );
}

export default function City() {
  const ground = useMemo(() => groundTexture(), []);
  return (
    <group>
      <color attach="background" args={['#05060a']} />
      <fogExp2 attach="fog" args={['#120a24', 0.0065]} />
      <ambientLight intensity={0.35} color="#8a7dff" />
      <hemisphereLight args={['#5BC0FF', '#E8317A', 0.35]} />
      <directionalLight position={[60, 120, 40]} intensity={0.4} color="#b9c6ff" />
      <Stars radius={500} depth={60} count={2500} factor={6} fade speed={0.5} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <planeGeometry args={[HALF * 2, HALF * 2]} />
        <meshStandardMaterial map={ground} roughness={0.35} metalness={0.6} />
      </mesh>
      <Buildings />
      <RoofLines />
      <Signs />
      <StreetLights />
      <FlyingCars />
      <PlazaHologram />
      <HoloPark />
      <Docks />
      <ZoneMarkers />
      {/* luzes coloridas pontuais para dar clima */}
      <pointLight position={[0, 10, 0]} color="#3DF58A" intensity={300} distance={60} />
      <pointLight position={[3 * CELL, 12, 0]} color="#E8317A" intensity={500} distance={90} />
      <pointLight position={[-3 * CELL, 12, CELL]} color="#FFB547" intensity={400} distance={80} />
      <pointLight position={[0, 10, GRID * CELL]} color="#8A7DFF" intensity={400} distance={90} />
      <pointLight position={[CELL, 12, -3 * CELL]} color="#5BC0FF" intensity={400} distance={80} />
    </group>
  );
}

export { STREET };
