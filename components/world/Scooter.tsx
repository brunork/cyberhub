'use client';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DOCKS, DOCK_W } from '../../lib/world';

// Patinete elétrico de aluguel (frota "BUILDERS RIDE"), feito em código. Frente em +z, rodas no
// chão (y = 0). As peças são agrupadas por material: o patinete de quem anda tem rodas que giram;
// o das estações é instanciado (uma malha por material para todas as estações).
export const DECK_Y = 0.17; // altura do pé sobre a prancha
export const BAR = { y: 1.24, z: 0.32 }; // guidão (no alcance dos braços do avatar em pé na prancha)
export const GRIP_X = 0.22; // centro das manoplas
const WHEEL_R = 0.11, WHEEL_Z = 0.37;

const g = {
  box: (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) =>
    new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z),
  cyl: (r: number, len: number, seg = 12) => new THREE.CylinderGeometry(r, r, len, seg),
};

function frameGeometry() {
  // coluna inclinada da roda da frente até o guidão
  const bottom = new THREE.Vector3(0, WHEEL_R, WHEEL_Z), top = new THREE.Vector3(0, BAR.y - 0.03, BAR.z);
  const len = bottom.distanceTo(top), tilt = Math.atan2(top.z - bottom.z, top.y - bottom.y);
  const stem = g.cyl(0.024, len).rotateX(tilt).translate(0, (bottom.y + top.y) / 2, (bottom.z + top.z) / 2);
  const bar = g.cyl(0.018, 0.5).rotateZ(Math.PI / 2).translate(0, BAR.y, BAR.z);
  const neck = g.box(0.07, 0.1, 0.07, 0, BAR.y - 0.04, BAR.z + 0.01);
  const rearFork = g.box(0.03, 0.08, 0.16, 0, WHEEL_R + 0.03, -WHEEL_Z + 0.05);
  return mergeGeometries([stem, bar, neck, rearFork]);
}
function bodyGeometry() {
  const deck = g.box(0.17, 0.05, 0.66, 0, DECK_Y - 0.035, -0.02);
  const nose = g.box(0.12, 0.09, 0.1, 0, 0.16, WHEEL_Z - 0.09, -0.5);
  const fender = g.box(0.11, 0.02, 0.24, 0, WHEEL_R * 2 + 0.02, -WHEEL_Z - 0.02, 0.18);
  const battery = g.box(0.09, 0.22, 0.05, 0, 0.7, 0.37, -0.06); // bateria presa na coluna
  return mergeGeometries([deck, nose, fender, battery]);
}
function rubberGeometry() {
  const grip = (x: number) => g.cyl(0.024, 0.11).rotateZ(Math.PI / 2).translate(x, BAR.y, BAR.z);
  const top = g.box(0.15, 0.008, 0.56, 0, DECK_Y - 0.006, -0.03);
  return mergeGeometries([grip(-GRIP_X), grip(GRIP_X), top]);
}
function wheelGeometry() {
  const tire = new THREE.TorusGeometry(WHEEL_R - 0.025, 0.028, 8, 20).rotateY(Math.PI / 2);
  return tire;
}
function hubGeometry() { return g.cyl(0.06, 0.05, 10).rotateZ(Math.PI / 2); }
function lightGeometry() {
  return mergeGeometries([
    g.box(0.06, 0.04, 0.02, 0, 0.95, 0.36),                   // farol
    g.box(0.08, 0.035, 0.01, 0, BAR.y + 0.025, BAR.z - 0.02), // visor no guidão
  ]);
}
function tailGeometry() { return g.box(0.08, 0.025, 0.015, 0, WHEEL_R * 2 + 0.03, -WHEEL_Z - 0.14); }
function neonGeometry() {
  return mergeGeometries([-0.087, 0.087].map((x) => g.box(0.006, 0.014, 0.6, x, DECK_Y - 0.05, -0.02)));
}

const MATS = {
  frame: new THREE.MeshStandardMaterial({ color: '#2b303b', metalness: 0.85, roughness: 0.35 }),
  body: new THREE.MeshStandardMaterial({ color: '#e9edf2', metalness: 0.2, roughness: 0.4 }),
  rubber: new THREE.MeshStandardMaterial({ color: '#15171c', roughness: 0.95 }),
  light: new THREE.MeshBasicMaterial({ color: '#f4fbff', toneMapped: false }),
  tail: new THREE.MeshBasicMaterial({ color: '#ff3b4e', toneMapped: false }),
  neon: new THREE.MeshBasicMaterial({ color: '#3DF58A', toneMapped: false }),
};

let shared: ReturnType<typeof build> | null = null;
function build() {
  return {
    frame: frameGeometry(), body: bodyGeometry(), rubber: rubberGeometry(), light: lightGeometry(),
    tail: tailGeometry(), neon: neonGeometry(), wheel: wheelGeometry(), hub: hubGeometry(),
  };
}
const geos = () => (shared ??= build());

// Patinete de quem está andando; speed (m/s) gira as rodas
export function ScooterModel({ speed }: { speed: { current: number } }) {
  const G = geos();
  const wheels = useRef<THREE.Group[]>([]);
  useFrame((_, dt) => { for (const w of wheels.current) if (w) w.rotation.x += (speed.current / WHEEL_R) * Math.min(dt, 0.05); });
  return (
    <group>
      <mesh geometry={G.frame} material={MATS.frame} />
      <mesh geometry={G.body} material={MATS.body} />
      <mesh geometry={G.rubber} material={MATS.rubber} />
      <mesh geometry={G.light} material={MATS.light} />
      <mesh geometry={G.tail} material={MATS.tail} />
      <mesh geometry={G.neon} material={MATS.neon} />
      {[WHEEL_Z, -WHEEL_Z].map((z, i) => (
        <group key={z} position={[0, WHEEL_R, z]} ref={(el) => { if (el) wheels.current[i] = el; }}>
          <mesh geometry={G.wheel} material={MATS.rubber} />
          <mesh geometry={G.hub} material={MATS.frame} />
        </group>
      ))}
    </group>
  );
}

// ---------- estações ----------
const SLOTS = [-0.85, 0, 0.85]; // patinetes por estação, lado a lado
const SIGN_TEX = (() => {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = '#0b0f17'; x.fillRect(0, 0, 256, 128);
  x.fillStyle = '#3DF58A'; x.fillRect(0, 0, 256, 10);
  x.textAlign = 'center';
  x.font = '700 58px SG, system-ui, sans-serif'; x.fillText('⚡', 128, 72);
  x.fillStyle = '#F4F1EA'; x.font = '700 24px SG, system-ui, sans-serif'; x.fillText('PATINETES', 128, 112);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
})();

function useInstanced(geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[]) {
  return useMemo(() => {
    const m = new THREE.InstancedMesh(geo, mat, mats.length);
    mats.forEach((mx, i) => m.setMatrixAt(i, mx));
    m.computeBoundingSphere();
    return m;
  }, [geo, mat, mats]);
}

export function ScooterDocks() {
  const G = geos();
  const { scooters, wheels } = useMemo(() => {
    const scooters: THREE.Matrix4[] = [], wheels: THREE.Matrix4[] = [];
    for (const d of DOCKS) for (const s of SLOTS) {
      scooters.push(new THREE.Matrix4().makeTranslation(d.x + s, 0, d.z));
      for (const z of [WHEEL_Z, -WHEEL_Z]) wheels.push(new THREE.Matrix4().makeTranslation(d.x + s, WHEEL_R, d.z + z));
    }
    return { scooters, wheels };
  }, []);
  // base com trilho de recarga atrás dos patinetes, poste com a placa
  const base = useMemo(() => mergeGeometries([
    g.box(DOCK_W, 0.06, 1.0, 0, 0.03, 0),
    g.box(DOCK_W, 0.32, 0.12, 0, 0.22, -0.5),
    g.box(0.1, 1.9, 0.1, -DOCK_W / 2 + 0.05, 0.95, -0.5),
  ]), []);
  const glow = useMemo(() => g.box(DOCK_W - 0.1, 0.03, 0.02, 0, 0.36, -0.43), []);
  const sign = useMemo(() => new THREE.PlaneGeometry(0.7, 0.35).translate(-DOCK_W / 2 + 0.05, 1.7, -0.44), []);
  const at = useMemo(() => DOCKS.map((d) => new THREE.Matrix4().makeTranslation(d.x, 0, d.z)), []);
  const signMat = useMemo(() => new THREE.MeshBasicMaterial({ map: SIGN_TEX, toneMapped: false }), []);

  const meshes = [
    useInstanced(base, MATS.frame, at), useInstanced(glow, MATS.neon, at), useInstanced(sign, signMat, at),
    useInstanced(G.frame, MATS.frame, scooters), useInstanced(G.body, MATS.body, scooters),
    useInstanced(G.rubber, MATS.rubber, scooters), useInstanced(G.light, MATS.light, scooters),
    useInstanced(G.tail, MATS.tail, scooters), useInstanced(G.neon, MATS.neon, scooters),
    useInstanced(G.wheel, MATS.rubber, wheels), useInstanced(G.hub, MATS.frame, wheels),
  ];
  return <>{meshes.map((m, i) => <primitive key={i} object={m} />)}</>;
}
