'use client';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Text, Stars, Environment, Lightformer } from '@react-three/drei';
import {
  CITY, BLOCK, CELL, GRID, HALF, SHORE, PALMS, LANDMARKS, STREET_LIGHTS, STREET_Y, district,
  type Building, type BuildingStyle,
} from '../../lib/world';
import Landmarks from './Landmarks';
import Interiors from './Interiors';
import { ScooterDocks } from './Scooter';
import { ModularFacades, Streetscape, useKitTexture } from './Modular';
import { FONT } from './fonts';

// Pôr do sol sobre o Pacífico: direção do sol (sudoeste, baixo no horizonte)
export const SUN_DIR = new THREE.Vector3(-0.3, 0.1, 1).normalize();
const FOG = '#3b1a4a';

// ---------- céu, mar, horizonte ----------
function Sky() {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uSun: { value: SUN_DIR }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSun; uniform float uTime; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float y = d.y;
        vec3 top = vec3(0.025, 0.02, 0.08), mid = vec3(0.24, 0.07, 0.34), hor = vec3(0.98, 0.36, 0.46), gold = vec3(1.0, 0.66, 0.32);
        float toward = max(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-5), normalize(vec3(uSun.x, 0.0, uSun.z))), 0.0);
        float t = clamp(y, 0.0, 1.0);
        vec3 horizon = mix(mix(mid * 1.15, hor, smoothstep(0.0, 1.0, toward)), gold, pow(toward, 6.0) * 0.8);
        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.22, t));
        col = mix(col, top, smoothstep(0.18, 0.65, t));
        if (y < 0.0) col = mix(horizon * 0.45, vec3(0.04, 0.02, 0.09), smoothstep(0.0, -0.2, y));
        // sol synthwave com faixas
        float s = dot(d, uSun);
        float ang = acos(clamp(s, -1.0, 1.0));
        float R = 0.12;
        float v = (d.y - uSun.y) / R;
        float band = fract(v * 7.0 - uTime * 0.12);
        float gap = mix(0.0, 0.6, clamp((0.3 - v) / 1.3, 0.0, 1.0));
        float inside = smoothstep(R, R - 0.004, ang), stripe = step(gap, band);
        vec3 sunCol = mix(vec3(1.0, 0.2, 0.55), vec3(1.0, 0.88, 0.4), clamp(v * 0.5 + 0.5, 0.0, 1.0));
        col += vec3(1.0, 0.45, 0.45) * pow(max(s, 0.0), 24.0) * 0.45;
        col = mix(col, sunCol * 1.5, inside * stripe);
        col = mix(col, horizon * 0.5, inside * (1.0 - stripe));
        gl_FragColor = vec4(col, 1.0);
      }`,
  }), []);
  const skyRef = useRef<THREE.Mesh>(null);
  useFrame(({ clock, camera }) => { mat.uniforms.uTime.value = clock.elapsedTime; skyRef.current?.position.copy(camera.position); });
  return (
    <mesh ref={skyRef} material={mat} renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[1400, 48, 24]} />
    </mesh>
  );
}

function Ocean() {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { uSun: { value: SUN_DIR }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vWP;
      void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWP = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSun; uniform float uTime; varying vec3 vWP;
      void main() {
        vec3 V = normalize(cameraPosition - vWP);
        vec2 p = vWP.xz * 0.09;
        vec3 N = normalize(vec3(
          cos(p.x * 1.3 + uTime * 0.9) * 0.06 + cos((p.x + p.y) * 3.1 + uTime * 1.7) * 0.03,
          1.0,
          cos(p.y * 1.7 - uTime * 0.7) * 0.06 + cos((p.x - p.y) * 2.7 - uTime * 1.3) * 0.03));
        vec3 R = reflect(-V, N);
        float sun = pow(max(dot(R, uSun), 0.0), 90.0);
        float fres = pow(1.0 - max(V.y, 0.0), 4.0);
        vec3 col = mix(vec3(0.02, 0.03, 0.09), vec3(0.62, 0.2, 0.42), fres * 0.75);
        col += vec3(1.0, 0.55, 0.4) * sun * 2.2;
        float dist = length(vWP.xz - cameraPosition.xz);
        col = mix(col, vec3(0.5, 0.17, 0.3), smoothstep(250.0, 1300.0, dist) * 0.85);
        gl_FragColor = vec4(col, 1.0);
      }`,
  }), []);
  useFrame(({ clock }) => { mat.uniforms.uTime.value = clock.elapsedTime; });
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.6, SHORE + 1200]} material={mat}>
      <planeGeometry args={[4000, 2400]} />
    </mesh>
  );
}

// morros em silhueta ao norte, leste e oeste
function Hills() {
  const { geo, ridge } = useMemo(() => {
    // ângulo a: x = cos(a)·R, z = sin(a)·R; o sul (a = π/2) fica aberto para o mar
    const pos: number[] = [], line: number[] = [];
    const N = 140, R = 900;
    let prev: [number, number, number] | null = null;
    for (let i = 0; i <= N; i++) {
      const a = Math.PI * 0.8 + (i / N) * Math.PI * 1.4;
      const h = 40 + Math.sin(i * 0.37) * 22 + Math.sin(i * 0.11 + 1) * 35 + Math.sin(i * 1.3) * 6;
      const x = Math.cos(a) * R, z = Math.sin(a) * R;
      const top: [number, number, number] = [x, h, z];
      if (prev) {
        const [px, ph, pz] = prev;
        pos.push(px, -10, pz, x, -10, z, x, h, z, px, -10, pz, x, h, z, px, ph, pz);
      }
      line.push(x, h, z);
      prev = top;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.Float32BufferAttribute(line, 3));
    const ridge = new THREE.Line(r, new THREE.LineBasicMaterial({ color: '#ff5fa2', transparent: true, opacity: 0.55, fog: false, toneMapped: false }));
    return { geo: g, ridge };
  }, []);
  return (
    <group>
      <mesh geometry={geo}><meshBasicMaterial color="#1d0f2c" side={THREE.DoubleSide} fog={false} /></mesh>
      <primitive object={ridge} />
    </group>
  );
}

// ponte pênsil na baía, recortada contra o sol
function Bridge() {
  const z = SHORE + 420, deck = 26, towers = [-470, -180], top = 110;
  const { cable, hangers } = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    const xs = [-760, ...towers, 110];
    for (let s = 0; s < xs.length - 1; s++) {
      const [a, b] = [xs[s], xs[s + 1]];
      for (let i = s === 0 ? 0 : 1; i <= 24; i++) {
        const t = i / 24, x = a + (b - a) * t;
        const end = s === 0 || s === xs.length - 2;
        const y = end ? THREE.MathUtils.lerp(s === 0 ? deck + 4 : top, s === 0 ? top : deck + 4, t) - Math.sin(t * Math.PI) * 10
          : top - Math.sin(t * Math.PI) * (top - deck - 6);
        pts.push(new THREE.Vector3(x, y, 0));
      }
    }
    const hangers = pts.filter((_, i) => i % 2 === 0).map((p) => [p.x, (p.y + deck) / 2, p.y - deck] as const);
    return { cable: new THREE.CatmullRomCurve3(pts), hangers };
  }, []);
  const red = <meshStandardMaterial color="#7a1e1a" emissive="#ff3b2f" emissiveIntensity={0.25} fog={false} />;
  return (
    <group position={[0, 0, z]}>
      <mesh position={[-320, deck, 0]}><boxGeometry args={[880, 3, 14]} />{red}</mesh>
      {towers.map((x) => (
        <group key={x} position={[x, 0, 0]}>
          {[-5.5, 5.5].map((o) => <mesh key={o} position={[0, top / 2, o]}><boxGeometry args={[4, top, 3]} />{red}</mesh>)}
          {[deck + 14, 60, 85, top - 2].map((y) => <mesh key={y} position={[0, y, 0]}><boxGeometry args={[3.5, 3, 14]} />{red}</mesh>)}
          <mesh position={[0, top + 1.5, 0]}><sphereGeometry args={[1.2, 8, 8]} /><meshBasicMaterial color="#ff2a2a" toneMapped={false} fog={false} /></mesh>
        </group>
      ))}
      {[-5.5, 5.5].map((o) => (
        <group key={o} position={[0, 0, o]}>
          <mesh><tubeGeometry args={[cable, 200, 0.7, 6]} />{red}</mesh>
          {hangers.map(([x, y, h], i) => <mesh key={i} position={[x, y, 0]}><boxGeometry args={[0.25, Math.max(0.1, h), 0.25]} />{red}</mesh>)}
        </group>
      ))}
      {/* luzes do tabuleiro */}
      {Array.from({ length: 44 }, (_, i) => (
        <mesh key={i} position={[-760 + i * 20, deck + 2.2, 7.5]}><sphereGeometry args={[0.6, 6, 6]} /><meshBasicMaterial color="#ffd27a" toneMapped={false} fog={false} /></mesh>
      ))}
    </group>
  );
}

// ---------- chão: asfalto, calçadas, faixas, ciclovias, areia ----------
const GROUND_W = HALF * 2, GROUND_D = HALF + SHORE;
function groundTexture() {
  const S = 2048, SH = Math.round(S * GROUND_D / GROUND_W);
  const c = document.createElement('canvas'); c.width = S; c.height = SH;
  const g = c.getContext('2d')!;
  const k = S / GROUND_W;
  const X = (v: number) => (v + HALF) * k, Z = (v: number) => (v + HALF) * k;
  g.fillStyle = '#16161f'; g.fillRect(0, 0, S, SH);
  // ruído leve no asfalto
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.025})`; g.fillRect(Math.random() * S, Math.random() * SH, 2, 2); }
  const streets = [] as number[];
  for (let i = -GRID; i <= GRID + 1; i++) streets.push(i * CELL - CELL / 2);
  // ciclovias verdes nas avenidas
  g.fillStyle = 'rgba(61,245,138,0.16)';
  for (const p of streets) { g.fillRect(X(p - 7), 0, 1.6 * k, SH); g.fillRect(0, Z(p - 7), S, 1.6 * k); }
  // faixas centrais
  g.lineWidth = 2;
  g.setLineDash([16, 14]); g.strokeStyle = 'rgba(255,181,71,0.55)';
  for (const p of streets) {
    g.beginPath(); g.moveTo(X(p), 0); g.lineTo(X(p), SH); g.stroke();
    g.beginPath(); g.moveTo(0, Z(p)); g.lineTo(S, Z(p)); g.stroke();
  }
  g.setLineDash([]);
  // quarteirões: calçada + lote
  const fills: Record<string, string> = {
    plaza: '#262a35', cafe: '#2c241d', garage: '#1c3320', arena: '#231c2e', park: '#173a22', market: '#2c231a', house: '#183526', labs: '#1b2033',
  };
  for (let gx = -GRID; gx <= GRID; gx++) for (let gz = -GRID; gz < GRID; gz++) {
    const x = X(gx * CELL - BLOCK / 2), z = Z(gz * CELL - BLOCK / 2), w = BLOCK * k;
    const id = (Object.keys(LANDMARKS) as (keyof typeof LANDMARKS)[]).find((key) => LANDMARKS[key][0] === gx && LANDMARKS[key][1] === gz);
    g.fillStyle = '#33343f'; g.fillRect(x, z, w, w); // calçada
    const dis = district(gx, gz);
    g.fillStyle = id ? fills[id] : dis === 'sandhill' ? '#1a3022' : dis === 'downtown' ? '#1f2129' : '#24252d';
    g.fillRect(x + 3 * k, z + 3 * k, w - 6 * k, w - 6 * k);
    // meio-fio com brilho
    g.strokeStyle = id ? 'rgba(61,245,138,0.45)' : 'rgba(91,192,255,0.22)'; g.lineWidth = 2;
    g.strokeRect(x + 1, z + 1, w - 2, w - 2);
  }
  // faixas de pedestre em todos os cruzamentos
  g.fillStyle = 'rgba(244,241,234,0.32)';
  for (const sx of streets) for (const sz of streets) {
    if (sz > SHORE - BLOCK) continue;
    for (const side of [-1, 1]) for (let i = -6; i <= 6; i += 2) {
      g.fillRect(X(sx + i - 0.5), Z(sz + side * 9.5 - 1.5), 1 * k, 3 * k);
      g.fillRect(X(sx + side * 9.5 - 1.5), Z(sz + i - 0.5), 3 * k, 1 * k);
    }
  }
  // praça: piso em círculos
  g.strokeStyle = 'rgba(61,245,138,0.3)'; g.lineWidth = 2;
  for (const r of [9.5, 16]) { g.beginPath(); g.arc(X(0), Z(0), r * k, 0, Math.PI * 2); g.stroke(); }
  // orla: areia, calçadão de madeira e areia molhada
  const beachZ = GRID * CELL - BLOCK / 2;
  const sand = g.createLinearGradient(0, Z(beachZ), 0, Z(SHORE));
  sand.addColorStop(0, '#9a6e52'); sand.addColorStop(0.8, '#80574a'); sand.addColorStop(1, '#3f2e3f');
  g.fillStyle = sand; g.fillRect(0, Z(beachZ), S, Z(SHORE) - Z(beachZ));
  g.fillStyle = '#3a2a24'; g.fillRect(0, Z(beachZ), S, 6 * k);
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1;
  for (let x = -HALF; x < HALF; x += 1.2) { g.beginPath(); g.moveTo(X(x), Z(beachZ)); g.lineTo(X(x), Z(beachZ + 6)); g.stroke(); }
  for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(255,220,190,${Math.random() * 0.05})`; g.fillRect(Math.random() * S, Z(beachZ + 6) + Math.random() * (Z(SHORE) - Z(beachZ + 6)), 2, 2); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// Dois planos com a mesma textura: a rua (com asfalto do kit por cima) um meio-fio abaixo e,
// em y = 0, o miolo dos quarteirões (o anel de calçada vem das peças do kit)
const WORLD_XZ_VERT = ['#include <common>', '#include <common>\nvarying vec2 vWXZ;', '#include <project_vertex>', '#include <project_vertex>\nvWXZ = (modelMatrix * vec4(transformed, 1.0)).xz;'] as const;

function Ground() {
  const map = useMemo(() => groundTexture(), []);
  const asphalt = useKitTexture('MI_Asphalt');
  const street = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.8, metalness: 0.1 });
    if (asphalt) {
      const detail = asphalt.clone(); detail.wrapS = detail.wrapT = THREE.RepeatWrapping; detail.needsUpdate = true;
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uDetail = { value: detail };
        sh.vertexShader = sh.vertexShader.replace(WORLD_XZ_VERT[0], WORLD_XZ_VERT[1]).replace(WORLD_XZ_VERT[2], WORLD_XZ_VERT[3]);
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec2 vWXZ; uniform sampler2D uDetail;')
          .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= texture2D(uDetail, vWXZ / 7.0).rgb * 1.9;');
      };
    }
    return m;
  }, [map, asphalt]);
  const lots = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.65, metalness: 0.12 });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace(WORLD_XZ_VERT[0], WORLD_XZ_VERT[1]).replace(WORLD_XZ_VERT[2], WORLD_XZ_VERT[3]);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vWXZ;')
        .replace('#include <map_fragment>', `
          vec2 gq = floor(vWXZ / ${CELL.toFixed(1)} + 0.5);
          vec2 lq = abs(vWXZ - gq * ${CELL.toFixed(1)});
          if (max(lq.x, lq.y) > ${(BLOCK / 2 - 3).toFixed(2)} || gq.y > ${(GRID - 0.5).toFixed(1)} || abs(gq.x) > ${(GRID + 0.5).toFixed(1)}) discard;
          #include <map_fragment>`);
    };
    return m;
  }, [map]);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, STREET_Y, (SHORE - HALF) / 2]} material={street}>
        <planeGeometry args={[GROUND_W, GROUND_D]} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, (SHORE - HALF) / 2]} material={lots}>
        <planeGeometry args={[GROUND_W, GROUND_D]} />
      </mesh>
      {/* terra além do mapa, até os morros */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.4, SHORE - 1200]}>
        <planeGeometry args={[4000, 2400]} />
        <meshStandardMaterial color="#0d0b14" roughness={1} />
      </mesh>
    </group>
  );
}

// ---------- prédios ----------
// Fachadas em canvas; o UV vem da posição no mundo, então janelas têm tamanho real em qualquer prédio.
// Andares de 3 m, iguais aos das peças modulares. Cada estilo tem albedo (caixilhos) e emissivo (janelas acesas).
const TILE: Record<BuildingStyle, [number, number]> = { tower: [12, 12], campus: [16, 9], loft: [12, 12] };

function facadeTextures(style: BuildingStyle, seed: number) {
  const S = 512;
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return [c, c.getContext('2d')!] as const; };
  const [ce, e] = mk(), [ca, a] = mk();
  let s = seed; const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const pick = <T,>(arr: T[]) => arr[Math.floor(r() * arr.length)];
  const [tw, th] = TILE[style];
  const px = S / tw, py = S / th; // pixels por metro
  e.fillStyle = '#000'; e.fillRect(0, 0, S, S);
  a.fillStyle = '#fff'; a.fillRect(0, 0, S, S);
  if (style === 'tower') {
    // pele de vidro: módulos de 1,5 m, laje escura a cada andar, montantes claros
    const lit = ['#ffd9a8', '#ffe6c4', '#cfe8ff', '#ffcf8a', '#9fd8ff'];
    const col = 1.5, cols = tw / col;
    for (let f = 0; f < th / 3; f++) {
      const y = f * 3 * py;
      a.fillStyle = '#5a6272'; a.fillRect(0, y, S, 0.55 * py);            // laje
      for (let i = 0; i < cols; i++) {
        const x = i * col * px;
        a.fillStyle = '#c9d2df'; a.fillRect(x, y, 0.09 * px, 3 * py);   // montante
        if (r() < 0.32) {
          e.globalAlpha = 0.35 + r() * 0.45; e.fillStyle = pick(lit);
          e.fillRect(x + 0.12 * px, y + 0.6 * py, (col - 0.15) * px, 2.35 * py);
        }
      }
    }
  } else if (style === 'campus') {
    for (let f = 0; f < th / 3; f++) {
      const y = (f * 3 + 0.9) * py;
      for (let col = 0; col < tw / 2; col++) {
        const on = r() < 0.7;
        e.globalAlpha = on ? 0.55 + r() * 0.4 : 1;
        e.fillStyle = on ? pick(['#dff4ff', '#ffffff', '#bfe9ff', '#ffe2b8']) : '#0d1f2a';
        e.fillRect(col * 2 * px + 1, y, 2 * px - 2, 1.9 * py);
        a.fillStyle = '#20252e'; a.fillRect(col * 2 * px, y, 2, 1.9 * py);
      }
    }
  } else {
    const lit = ['#ffb35c', '#ffcf8a', '#ff8a4c', '#ffe1b0'];
    for (let f = 0; f < th / 3; f++) for (let col = 0; col < tw / 2; col++) {
      const on = r() < 0.55;
      const x = (col * 2 + 0.55) * px, y = (f * 3 + 0.7) * py, w = 0.9 * px, h = 1.7 * py;
      e.globalAlpha = on ? 0.6 + r() * 0.35 : 1;
      e.fillStyle = on ? pick(lit) : '#140c0a';
      e.beginPath(); e.moveTo(x, y + h); e.lineTo(x, y + w / 2); e.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0); e.lineTo(x + w, y + h); e.fill();
    }
  }
  e.globalAlpha = 1;
  const tex = (c: HTMLCanvasElement) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return t;
  };
  return { emissive: tex(ce), albedo: tex(ca) };
}

function facadeMaterial(style: BuildingStyle, seed: number) {
  const [tw, th] = TILE[style];
  const { emissive, albedo } = facadeTextures(style, seed);
  const m = new THREE.MeshStandardMaterial({
    color: '#ffffff', emissive: '#ffffff', emissiveIntensity: style === 'tower' ? 1.6 : 1.25,
    roughness: style === 'tower' ? 0.12 : style === 'campus' ? 0.6 : 0.85, metalness: style === 'tower' ? 0.85 : 0.15,
  });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTile = { value: new THREE.Vector2(1 / tw, 1 / th) };
    sh.uniforms.uFacadeE = { value: emissive };
    sh.uniforms.uFacadeA = { value: albedo };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFacadeP; varying vec3 vFacadeN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        mat4 fm = modelMatrix;
        #ifdef USE_INSTANCING
          fm = modelMatrix * instanceMatrix;
        #endif
        vFacadeP = (fm * vec4(transformed, 1.0)).xyz;
        vFacadeN = normalize(mat3(fm) * objectNormal);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFacadeP; varying vec3 vFacadeN; uniform vec2 uTile; uniform sampler2D uFacadeE; uniform sampler2D uFacadeA;')
      .replace('#include <map_fragment>', `
        vec2 fuv = (abs(vFacadeN.x) > 0.5 ? vFacadeP.zy : vFacadeP.xy) * uTile;
        float wall = 1.0 - step(0.5, abs(vFacadeN.y));
        diffuseColor.rgb *= mix(vec3(1.0), texture2D(uFacadeA, fuv).rgb, wall);`)
      .replace('#include <emissivemap_fragment>', `
        totalEmissiveRadiance *= texture2D(uFacadeE, fuv).rgb * wall;`);
  };
  return m;
}

const BASE_COLORS: Record<BuildingStyle, string[]> = {
  tower: ['#1b2536', '#152033', '#232c3f', '#1a1a2a'],
  campus: ['#bcc3cc', '#d9d4c8', '#a9b4b8', '#c9c2d6'],
  loft: ['#4a2a22', '#3b2420', '#5a3326', '#2f2a2a'],
};

function useInstances(list: { x: number; y: number; z: number; sx: number; sy: number; sz: number; color?: string; ry?: number }[]) {
  return (m: THREE.InstancedMesh | null) => {
    if (!m) return;
    const o = new THREE.Object3D(), c = new THREE.Color();
    list.forEach((b, i) => {
      o.position.set(b.x, b.y, b.z); o.scale.set(b.sx, b.sy, b.sz); o.rotation.set(0, b.ry ?? 0, 0); o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      if (b.color) m.setColorAt(i, c.set(b.color));
    });
    m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  };
}

function BuildingStyleGroup({ style, list }: { style: BuildingStyle; list: Building[] }) {
  const mat = useMemo(() => facadeMaterial(style, style.length * 97 + 13), [style]);
  const cols = BASE_COLORS[style];
  const inset = (b: Building) => (b.style === 'tower' ? 0 : 0.6);
  const body = useInstances(list.map((b) => ({ x: b.x, y: b.h / 2, z: b.z, sx: b.w - inset(b), sy: b.h, sz: b.d - inset(b), color: cols[Math.floor(b.hue * cols.length)] })));
  const crowns = list.filter((b) => b.crown > 0);
  const crown = useInstances(crowns.map((b) => ({ x: b.x, y: b.h + b.crown / 2, z: b.z, sx: b.w * 0.66, sy: b.crown, sz: b.d * 0.66, color: cols[Math.floor(b.hue * cols.length)] })));
  if (!list.length) return null;
  return (
    <>
      <instancedMesh ref={body} args={[undefined, undefined, list.length]} material={mat}><boxGeometry /></instancedMesh>
      {crowns.length > 0 && <instancedMesh ref={crown} args={[undefined, undefined, crowns.length]} material={mat}><boxGeometry /></instancedMesh>}
    </>
  );
}

const NEON = ['#3DF58A', '#E8317A', '#5BC0FF', '#FFB547', '#8A7DFF'];

function Buildings() {
  const by = useMemo(() => ({
    tower: CITY.filter((b) => b.style === 'tower'),
    campus: CITY.filter((b) => b.style === 'campus'),
    loft: CITY.filter((b) => b.style === 'loft'),
  }), []);
  // detalhes de telhado
  const towers = by.tower;
  // contorno neon no topo (4 barras finas por telhado)
  const rim = (x: number, y: number, z: number, w: number, d: number, color: string) => [
    { x, y, z: z + d / 2, sx: w, sy: 0.35, sz: 0.25, color }, { x, y, z: z - d / 2, sx: w, sy: 0.35, sz: 0.25, color },
    { x: x + w / 2, y, z, sx: 0.25, sy: 0.35, sz: d, color }, { x: x - w / 2, y, z, sx: 0.25, sy: 0.35, sz: d, color },
  ];
  const roofList = towers.flatMap((b) => {
    const top = b.h + b.crown;
    const w = b.crown ? b.w * 0.66 : b.w, d = b.crown ? b.d * 0.66 : b.d;
    const col = NEON[Math.floor(b.hue * NEON.length)];
    return [...rim(b.x, top + 0.2, b.z, w + 0.3, d + 0.3, col), ...(b.crown ? rim(b.x, b.h + 0.15, b.z, b.w + 0.2, b.d + 0.2, col) : [])];
  });
  const roofLines = useInstances(roofList);
  const roofLineCount = roofList.length;
  const tall = towers.filter((b) => b.h > 80);
  const antennas = useInstances(tall.map((b) => ({ x: b.x, y: b.h + b.crown + 6, z: b.z, sx: 1, sy: 12, sz: 1 })));
  const tips = useInstances(tall.map((b) => ({ x: b.x, y: b.h + b.crown + 12.4, z: b.z, sx: 1, sy: 1, sz: 1 })));
  const tipMat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => { if (tipMat.current) tipMat.current.color.setRGB(Math.sin(clock.elapsedTime * 3) > 0 ? 2 : 0.15, 0.05, 0.05); });
  // campus: jardim no teto + placas solares
  const gardens = useInstances(by.campus.map((b) => ({ x: b.x - b.w * 0.18, y: b.h + 0.35, z: b.z, sx: b.w * 0.5, sy: 0.7, sz: b.d * 0.7 })));
  const solar = useInstances(by.campus.flatMap((b) => [0, 1, 2].map((i) => ({ x: b.x + b.w * 0.28, y: b.h + 0.6, z: b.z + (i - 1) * b.d * 0.26, sx: b.w * 0.34, sy: 0.12, sz: b.d * 0.18 }))));
  const parapetList = by.campus.flatMap((b) => rim(b.x, b.h + 0.1, b.z, b.w + 0.1, b.d + 0.1, '#5BC0FF'));
  const parapets = useInstances(parapetList);
  // lofts: caixa d'água
  const tanks = useInstances(by.loft.filter((b) => b.hue > 0.35).map((b) => ({ x: b.x + b.w * 0.2, y: b.h + 2.2, z: b.z - b.d * 0.15, sx: 1, sy: 1, sz: 1 })));
  const tankCount = by.loft.filter((b) => b.hue > 0.35).length;
  return (
    <>
      <BuildingStyleGroup style="tower" list={by.tower} />
      <BuildingStyleGroup style="campus" list={by.campus} />
      <BuildingStyleGroup style="loft" list={by.loft} />
      <instancedMesh ref={roofLines} args={[undefined, undefined, roofLineCount]}><boxGeometry /><meshBasicMaterial toneMapped={false} /></instancedMesh>
      {tall.length > 0 && <>
        <instancedMesh ref={antennas} args={[undefined, undefined, tall.length]}><cylinderGeometry args={[0.12, 0.25, 1, 6]} /><meshStandardMaterial color="#3a4150" metalness={0.8} roughness={0.3} /></instancedMesh>
        <instancedMesh ref={tips} args={[undefined, undefined, tall.length]}><sphereGeometry args={[0.45, 8, 8]} /><meshBasicMaterial ref={tipMat} toneMapped={false} /></instancedMesh>
      </>}
      <instancedMesh ref={gardens} args={[undefined, undefined, by.campus.length]}><boxGeometry /><meshStandardMaterial color="#1f5a32" emissive="#0f3a1c" emissiveIntensity={0.6} roughness={0.9} /></instancedMesh>
      <instancedMesh ref={solar} args={[undefined, undefined, by.campus.length * 3]}><boxGeometry /><meshStandardMaterial color="#13234a" emissive="#1c3c9a" emissiveIntensity={0.35} metalness={0.8} roughness={0.2} /></instancedMesh>
      <instancedMesh ref={parapets} args={[undefined, undefined, parapetList.length]}><boxGeometry /><meshBasicMaterial toneMapped={false} transparent opacity={0.7} /></instancedMesh>
      {tankCount > 0 && <instancedMesh ref={tanks} args={[undefined, undefined, tankCount]}><cylinderGeometry args={[1.6, 1.6, 3.2, 12]} /><meshStandardMaterial color="#5b3a2a" roughness={0.9} /></instancedMesh>}
    </>
  );
}

// letreiros neon nas fachadas
function Signs() {
  const signs = useMemo(() => CITY.filter((b) => b.sign), []);
  return (
    <>
      {signs.map((b, i) => {
        const s = b.sign!;
        const y = b.style === 'campus' ? b.h - 2 : Math.min(b.h - 4, (b.style === 'tower' ? 13 : 8) + (i % 5) * 6);
        const o = b.style === 'tower' ? 0.4 : 0.7;
        const pos: [number, number, number][] = [
          [b.x, y, b.z + b.d / 2 + o], [b.x + b.w / 2 + o, y, b.z], [b.x, y, b.z - b.d / 2 - o], [b.x - b.w / 2 - o, y, b.z],
        ];
        const rot = [0, Math.PI / 2, Math.PI, -Math.PI / 2][s.face];
        const span = s.face % 2 ? b.d : b.w;
        return (
          <Text key={i} font={FONT} position={pos[s.face]} rotation={[0, rot, 0]} fontSize={Math.min(b.style === 'campus' ? 2.4 : 4.2, span / s.text.length * 1.4)}
            color={s.color} anchorX="center" anchorY="middle" outlineWidth={0.06} outlineColor={s.color} outlineBlur={0.6} outlineOpacity={0.5}>
            {s.text}
            <meshBasicMaterial toneMapped={false} color={s.color} />
          </Text>
        );
      })}
    </>
  );
}

// ---------- palmeiras (todas instanciadas) ----------
function frondGeometry() {
  const L = 4.6, N = 12, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const s = i / N, z = s * L, y = 0.9 * s - 2.2 * s * s;
    const w = 1.05 * Math.pow(Math.sin(Math.PI * Math.min(1, s * 1.05)), 0.6) * (1 - s * 0.3) + 0.04;
    pos.push(-w, y - w * 0.32, z, 0, y + 0.05, z, w, y - w * 0.32, z);
    uv.push(0, s, 0.5, s, 1, s);
    if (i) { const a = (i - 1) * 3, b = i * 3; idx.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// folíolos da palmeira desenhados em canvas (recorte por alphaTest)
function frondTexture() {
  const W = 128, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, W, H);
  g.lineCap = 'round';
  for (let y = 8; y < H - 6; y += 5) {
    const t = y / H, len = (W / 2 - 3) * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.05)), 0.6);
    for (const side of [-1, 1]) {
      const shade = 0.7 + Math.random() * 0.3;
      g.strokeStyle = `rgb(${Math.round(60 * shade)},${Math.round(140 * shade)},${Math.round(70 * shade)})`;
      g.lineWidth = 8 - t * 3.5;
      g.beginPath(); g.moveTo(W / 2, y); g.quadraticCurveTo(W / 2 + side * len * 0.5, y + 5, W / 2 + side * len, y + 18 + t * 10); g.stroke();
    }
  }
  g.strokeStyle = '#7a8a4a'; g.lineWidth = 3; g.beginPath(); g.moveTo(W / 2, 0); g.lineTo(W / 2, H); g.stroke();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

function Palms() {
  const FR = 11;
  const data = useMemo(() => {
    const o = new THREE.Object3D(), top = new THREE.Vector3();
    const trunk: THREE.Matrix4[] = [], fronds: THREE.Matrix4[] = [], rings: THREE.Matrix4[] = [];
    PALMS.forEach((p, n) => {
      o.position.set(p.x, 0, p.z); o.rotation.set(Math.cos(p.dir) * p.lean, 0, Math.sin(p.dir) * p.lean); o.scale.set(1, p.h, 1); o.updateMatrix();
      const tm = o.matrix.clone();
      trunk.push(tm);
      top.set(0, 1, 0).applyMatrix4(tm);
      const ring = new THREE.Object3D(); ring.position.set(0, 0.86, 0); ring.updateMatrix();
      rings.push(tm.clone().multiply(ring.matrix));
      for (let f = 0; f < FR; f++) {
        o.position.copy(top); o.scale.set(1, 1, 1);
        o.rotation.set(0, (f / FR) * Math.PI * 2 + n, 0, 'YXZ');
        o.rotateX(-0.15 - (f % 3) * 0.12);
        o.updateMatrix(); fronds.push(o.matrix.clone());
      }
    });
    return { trunk, fronds, rings };
  }, []);
  const set = (list: THREE.Matrix4[], colors?: string[]) => (m: THREE.InstancedMesh | null) => {
    if (!m) return; const c = new THREE.Color();
    list.forEach((mx, i) => { m.setMatrixAt(i, mx); if (colors) m.setColorAt(i, c.set(colors[i % colors.length])); });
    m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.computeBoundingSphere();
  };
  const trunkGeo = useMemo(() => new THREE.CylinderGeometry(0.15, 0.28, 1, 10, 1).translate(0, 0.5, 0), []);
  const ringGeo = useMemo(() => new THREE.CylinderGeometry(0.2, 0.2, 0.012, 10, 1, true), []);
  const frond = useMemo(() => frondGeometry(), []);
  const frondMap = useMemo(() => frondTexture(), []);
  return (
    <>
      <instancedMesh ref={set(data.trunk)} args={[trunkGeo, undefined, data.trunk.length]}>
        <meshStandardMaterial color="#5a4030" roughness={0.9} emissive="#2a1410" emissiveIntensity={0.4} />
      </instancedMesh>
      <instancedMesh ref={set(data.rings, ['#E8317A', '#5BC0FF', '#FFB547'])} args={[ringGeo, undefined, data.rings.length]}>
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={set(data.fronds)} args={[frond, undefined, data.fronds.length]}>
        <meshStandardMaterial map={frondMap} alphaTest={0.35} color="#9fd8a8" emissive="#0e4a33" emissiveIntensity={0.45} roughness={0.7} side={THREE.DoubleSide} />
      </instancedMesh>
    </>
  );
}

// postes de luz nas esquinas
function StreetLights() {
  const pts = useMemo(() => STREET_LIGHTS.map((l) => [l.x, l.z, l.ry] as const), []);
  const pole = useInstances(pts.map(([x, z]) => ({ x, y: 3.5, z, sx: 1, sy: 1, sz: 1 })));
  const arm = useInstances(pts.map(([x, z, r]) => ({ x: x + Math.sin(r) * 0.9, y: 7, z: z + Math.cos(r) * 0.9, sx: 1, sy: 1, sz: 1, ry: r })));
  const head = useInstances(pts.map(([x, z, r], i) => ({ x: x + Math.sin(r) * 1.7, y: 6.85, z: z + Math.cos(r) * 1.7, sx: 1, sy: 1, sz: 1, ry: r, color: i % 3 === 0 ? '#ff9ad0' : '#bfe8ff' })));
  return (
    <>
      <instancedMesh ref={pole} args={[undefined, undefined, pts.length]}>
        <cylinderGeometry args={[0.08, 0.13, 7, 6]} />
        <meshStandardMaterial color="#2a2f3a" metalness={0.8} roughness={0.4} />
      </instancedMesh>
      <instancedMesh ref={arm} args={[undefined, undefined, pts.length]}>
        <boxGeometry args={[0.1, 0.1, 1.9]} />
        <meshStandardMaterial color="#2a2f3a" metalness={0.8} roughness={0.4} />
      </instancedMesh>
      <instancedMesh ref={head} args={[undefined, undefined, pts.length]}>
        <boxGeometry args={[0.35, 0.12, 0.9]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
    </>
  );
}

// carros voadores em rotas fixas
function FlyingCars() {
  const body = useRef<THREE.InstancedMesh>(null!);
  const glow = useRef<THREE.InstancedMesh>(null!);
  const lights = useRef<THREE.InstancedMesh>(null!);
  const cars = useMemo(() => Array.from({ length: 46 }, (_, i) => ({
    lane: (i % 9) - 4, axis: i % 2, h: 24 + (i % 5) * 10, speed: 16 + (i % 7) * 4, off: i * 37, dir: i % 3 === 0 ? -1 : 1,
  })), []);
  const geos = useMemo(() => ({
    body: new THREE.CapsuleGeometry(0.7, 2.6, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.75, 1.2),
    glow: new THREE.BoxGeometry(3.4, 0.08, 1.4).translate(0, -0.55, 0),
    lights: new THREE.BoxGeometry(0.12, 0.18, 1.3).translate(2.0, 0, 0),
  }), []);
  const o = useMemo(() => new THREE.Object3D(), []);
  const colored = useRef(false);
  useFrame(({ clock }) => {
    if (!body.current) return;
    const t = clock.elapsedTime, L = HALF * 2, c = new THREE.Color();
    cars.forEach((car, i) => {
      const p = (((car.off + t * car.speed * car.dir) % L) + L) % L - HALF;
      const lanePos = car.lane * CELL - CELL / 2 + (car.dir > 0 ? 3 : -3);
      const ry = (car.axis === 0 ? 0 : -Math.PI / 2) + (car.dir < 0 ? Math.PI : 0);
      if (car.axis === 0) o.position.set(p, car.h, lanePos); else o.position.set(lanePos, car.h, p);
      o.rotation.set(0, ry, 0); o.updateMatrix();
      body.current.setMatrixAt(i, o.matrix); glow.current.setMatrixAt(i, o.matrix); lights.current.setMatrixAt(i, o.matrix);
      if (!colored.current) glow.current.setColorAt(i, c.set(NEON[i % NEON.length]));
    });
    colored.current = true;
    for (const m of [body.current, glow.current, lights.current]) m.instanceMatrix.needsUpdate = true;
    if (glow.current.instanceColor) glow.current.instanceColor.needsUpdate = true;
  });
  return (
    <>
      <instancedMesh ref={body} args={[geos.body, undefined, cars.length]} frustumCulled={false}><meshStandardMaterial color="#1c2030" metalness={0.9} roughness={0.25} /></instancedMesh>
      <instancedMesh ref={glow} args={[geos.glow, undefined, cars.length]} frustumCulled={false}><meshBasicMaterial toneMapped={false} /></instancedMesh>
      <instancedMesh ref={lights} args={[geos.lights, undefined, cars.length]} frustumCulled={false}><meshBasicMaterial color="#fff6e0" toneMapped={false} /></instancedMesh>
    </>
  );
}

export default function City() {
  return (
    <group>
      <fogExp2 attach="fog" args={[FOG, 0.0042]} />
      <Sky />
      <Stars radius={900} depth={80} count={1800} factor={7} fade speed={0.4} />
      <Hills />
      <Ocean />
      <Bridge />
      {/* reflexos de pôr do sol para vidro e metal, gerados localmente */}
      <Environment resolution={128} frames={1} environmentIntensity={0.55}>
        <color attach="background" args={['#1a0d2e']} />
        <Lightformer form="rect" intensity={3} color="#ff7a4a" position={[-4, 0.5, 10]} scale={[30, 3, 1]} />
        <Lightformer form="rect" intensity={1.5} color="#ff4f9a" position={[0, 2, -10]} scale={[30, 4, 1]} />
        <Lightformer form="rect" intensity={1.2} color="#6a5cff" position={[0, 10, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[20, 20, 1]} />
        <Lightformer form="rect" intensity={1} color="#5BC0FF" position={[10, 1, 0]} rotation={[0, -Math.PI / 2, 0]} scale={[20, 3, 1]} />
      </Environment>
      <ambientLight intensity={0.55} color="#8a7cff" />
      <hemisphereLight args={['#ff9ac4', '#2a1a40', 0.9]} />
      <directionalLight position={[SUN_DIR.x * 300, SUN_DIR.y * 300 + 60, SUN_DIR.z * 300]} intensity={1.3} color="#ffa070" />
      <directionalLight position={[120, 160, -200]} intensity={0.35} color="#8fb8ff" />
      <Ground />
      <Buildings />
      <ModularFacades />
      <Streetscape />
      <Signs />
      <Palms />
      <StreetLights />
      <FlyingCars />
      <Landmarks />
      <Interiors />
      <ScooterDocks />
      <pointLight position={[3 * CELL, 14, 0]} color="#E8317A" intensity={600} distance={100} />
      <pointLight position={[-3.5 * CELL, 12, -2.5 * CELL]} color="#5BC0FF" intensity={400} distance={90} />
    </group>
  );
}

