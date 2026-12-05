'use client';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import Avatar from './Avatar';
import { localPos, useStore, type PlayerState } from '../../lib/store';
import { resolveCollision, zoneAt } from '../../lib/world';
import type { Transport } from '../../lib/transport';

// ---------------- jogador local ----------------
const keys: Record<string, boolean> = {};
export function useKeyboard() {
  useEffect(() => {
    const down = (e: KeyboardEvent) => { if (useStore.getState().chatFocused) return; keys[e.code] = true; };
    const up = (e: KeyboardEvent) => { keys[e.code] = false; };
    const blur = () => { for (const k in keys) keys[k] = false; };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', blur);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur); };
  }, []);
}

// joystick virtual (mobile) escreve aqui
export const touchMove = { x: 0, y: 0 };

export function LocalPlayer({ transport, bubble }: { transport: Transport; bubble: string | null }) {
  const me = useStore((s) => s.me)!;
  const talking = useStore((s) => s.mic);
  const group = useRef<THREE.Group>(null!);
  const moving = useRef(false);
  const cam = useRef({ yaw: 0, pitch: 0.35, dist: 9 });
  const { camera, gl } = useThree();
  const lastSend = useRef(0);
  const lastZone = useRef<string | null>(null);
  useKeyboard();

  // orbitar câmera arrastando o mouse / zoom na rodinha
  useEffect(() => {
    const el = gl.domElement; let drag = false; let px = 0, py = 0;
    const d = (e: PointerEvent) => { drag = true; px = e.clientX; py = e.clientY; el.setPointerCapture(e.pointerId); };
    const m = (e: PointerEvent) => {
      if (!drag) return;
      cam.current.yaw -= (e.clientX - px) * 0.005;
      cam.current.pitch = Math.max(0.05, Math.min(1.2, cam.current.pitch + (e.clientY - py) * 0.004));
      px = e.clientX; py = e.clientY;
    };
    const u = () => { drag = false; };
    const w = (e: WheelEvent) => { cam.current.dist = Math.max(4, Math.min(26, cam.current.dist + e.deltaY * 0.01)); };
    el.addEventListener('pointerdown', d); el.addEventListener('pointermove', m); el.addEventListener('pointerup', u); el.addEventListener('wheel', w, { passive: true });
    return () => { el.removeEventListener('pointerdown', d); el.removeEventListener('pointermove', m); el.removeEventListener('pointerup', u); el.removeEventListener('wheel', w); };
  }, [gl]);

  const tmp = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const k = keys;
    let fx = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + touchMove.x;
    let fz = (k.KeyS || k.ArrowDown ? 1 : 0) - (k.KeyW || k.ArrowUp ? 1 : 0) + touchMove.y;
    if (k.KeyQ) cam.current.yaw += dt * 1.8;
    if (k.KeyE) cam.current.yaw -= dt * 1.8;
    const len = Math.hypot(fx, fz);
    moving.current = len > 0.1;
    if (moving.current) {
      fx /= Math.max(1, len); fz /= Math.max(1, len);
      const yaw = cam.current.yaw;
      const dx = fx * Math.cos(yaw) + fz * Math.sin(yaw);
      const dz = -fx * Math.sin(yaw) + fz * Math.cos(yaw);
      const speed = k.ShiftLeft || k.ShiftRight ? 16 : 8;
      localPos.x += dx * speed * dt; localPos.z += dz * speed * dt;
      resolveCollision(localPos);
      const target = Math.atan2(dx, dz);
      let diff = target - localPos.ry; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      localPos.ry += diff * Math.min(1, dt * 12);
    }
    localPos.moving = moving.current;
    group.current.position.set(localPos.x, 0, localPos.z);
    group.current.rotation.y = localPos.ry;

    // câmera em terceira pessoa (suavizada)
    const { yaw, pitch, dist } = cam.current;
    tmp.set(
      localPos.x + Math.sin(yaw) * Math.cos(pitch) * dist,
      1.8 + Math.sin(pitch) * dist,
      localPos.z + Math.cos(yaw) * Math.cos(pitch) * dist,
    );
    camera.position.lerp(tmp, 1 - Math.pow(0.0001, dt));
    camera.lookAt(localPos.x, 1.8, localPos.z);

    // rede: 12 updates/s (e 2/s parado, para continuar "vivo")
    const now = performance.now();
    const every = moving.current ? 83 : 500;
    if (now - lastSend.current > every) {
      lastSend.current = now;
      transport.sendState({ id: me.id, x: +localPos.x.toFixed(2), y: 0, z: +localPos.z.toFixed(2), ry: +localPos.ry.toFixed(2), moving: moving.current });
    }
    const z = zoneAt(localPos.x, localPos.z)?.name ?? null;
    if (z !== lastZone.current) { lastZone.current = z; useStore.getState().setZone(z); }
  });

  return (
    <group ref={group}>
      <Avatar char={me.char} nick={me.nick} movingRef={moving} bubble={bubble} talking={talking} isMe />
    </group>
  );
}

// ---------------- jogadores remotos ----------------
function RemotePlayer({ p, bubble, talking }: { p: PlayerState; bubble: string | null; talking: boolean }) {
  const group = useRef<THREE.Group>(null!);
  const moving = useRef(false);
  const init = useRef(false);
  useFrame((_, dt) => {
    const live = useStore.getState().players[p.id]; if (!live || !group.current) return;
    const g = group.current;
    if (!init.current) { g.position.set(live.x, 0, live.z); init.current = true; }
    const a = 1 - Math.pow(0.001, dt);
    g.position.x += (live.x - g.position.x) * a;
    g.position.z += (live.z - g.position.z) * a;
    let diff = live.ry - g.rotation.y; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    g.rotation.y += diff * a;
    moving.current = live.moving || Math.hypot(live.x - g.position.x, live.z - g.position.z) > 0.15;
  });
  return (
    <group ref={group}>
      <Avatar char={p.char} nick={p.nick} movingRef={moving} bubble={bubble} talking={talking} />
    </group>
  );
}

export function RemotePlayers({ bubbles }: { bubbles: Record<string, string> }) {
  const ids = useStore((s) => Object.values(s.players).map((p) => p.id).join(','));
  useStore((s) => Object.values(s.players).map((p) => p.nick + p.char).join('|'));
  const players = useStore.getState().players;
  const streams = useStore((s) => s.remoteStreams);
  return (
    <>
      {ids.split(',').filter(Boolean).map((id) => players[id] && (
        <RemotePlayer key={id + players[id].char + players[id].nick} p={players[id]} bubble={bubbles[id] ?? null}
          talking={!!streams[id]?.getAudioTracks().some((t) => t.enabled && t.readyState === 'live')} />
      ))}
    </>
  );
}
