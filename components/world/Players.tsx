'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import Avatar, { SIT_DROP } from './Avatar';
import { actionQueue, localPos, useStore, type PlayerState } from '../../lib/store';
import { DOCKS, DOCK_REACH, ROOM_H, SEATS, heightAt, resolveCollision, roomAt, zoneAt, type Seat } from '../../lib/world';
import { isAct, type Act, type Transport } from '../../lib/transport';

// ---------------- jogador local ----------------
const keys: Record<string, boolean> = {};
export function useKeyboard() {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (useStore.getState().chatFocused) return;
      keys[e.code] = true;
      if (!e.repeat && e.code === 'KeyF') actionQueue.push('use');
      if (!e.repeat && e.code === 'Digit1') actionQueue.push('dance');
    };
    const up = (e: KeyboardEvent) => { keys[e.code] = false; };
    const blur = () => { for (const k in keys) keys[k] = false; };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', blur);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur); };
  }, []);
}

// joystick virtual (mobile) escreve aqui
export const touchMove = { x: 0, y: 0 };

// Assento livre mais perto (até 1,6 m); ocupado = alguém sentado a menos de 0,4 m dele
function nearestSeat(x: number, z: number): Seat | null {
  let best: Seat | null = null, bd = 1.6;
  const players = Object.values(useStore.getState().players);
  for (const s of SEATS) {
    const d = Math.hypot(s.x - x, s.z - z);
    if (d >= bd) continue;
    if (players.some((p) => p.act === 'sit' && Math.hypot(p.x - s.x, p.z - s.z) < 0.4)) continue;
    bd = d; best = s;
  }
  return best;
}

const nearDock = (x: number, z: number) => DOCKS.some((d) => Math.hypot(d.x - x, d.z - z) < DOCK_REACH);

// Anda (dx, dz) em passos de no máximo 25 cm, resolvendo a colisão a cada um: a passos largos
// (correndo com o jogo travando, ou de patinete) dava para atravessar paredes finas.
function moveBy(dx: number, dz: number) {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.25));
  for (let i = 0; i < n; i++) { localPos.x += dx / n; localPos.z += dz / n; resolveCollision(localPos); }
}

// Patinete: acelera até RIDE_MAX (Shift: RIDE_BOOST), vira com raio, freia com o comando para trás
const RIDE_MAX = 11, RIDE_BOOST = 15, RIDE_ACCEL = 7, RIDE_COAST = 3, RIDE_BRAKE = 16;

export function LocalPlayer({ transport, bubble }: { transport: Transport; bubble: string | null }) {
  const me = useStore((s) => s.me)!;
  const talking = useStore((s) => s.mic);
  const group = useRef<THREE.Group>(null!);
  const moving = useRef(false);
  const cam = useRef({ yaw: 0, pitch: 0.28, dist: 6.5 });
  const { camera, gl } = useThree();
  const lastSend = useRef(0);
  const lastZone = useRef<string | null>(null);
  const groundY = useRef(0);
  const seat = useRef<Seat | null>(null);
  const lastPrompt = useRef<string | null>(null);
  const [act, setAct] = useState<Act | null>(null);
  const rideV = useRef(0); // velocidade do patinete (m/s)
  const camExtra = useRef(0);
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
    const w = (e: WheelEvent) => { cam.current.dist = Math.max(2.5, Math.min(24, cam.current.dist + e.deltaY * 0.01)); };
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
    // ações: F senta/levanta ou pega/devolve patinete, 1 dança; andar cancela sentar e dançar
    const setLocalAct = (a: Act | null) => { localPos.act = a; setAct(a); lastSend.current = 0; };
    while (actionQueue.length) {
      const a = actionQueue.shift()!;
      if (a === 'use') {
        if (localPos.act === 'ride') stopRide();
        else if (localPos.act === 'sit') standUp();
        else {
          const s = nearestSeat(localPos.x, localPos.z);
          if (s) { seat.current = s; localPos.x = s.x; localPos.z = s.z; localPos.ry = s.ry; setLocalAct('sit'); }
          else if (nearDock(localPos.x, localPos.z)) { rideV.current = 0; setLocalAct('ride'); }
        }
      } else if (localPos.act !== 'ride') setLocalAct(localPos.act === 'dance' ? null : 'dance');
    }
    function standUp() {
      const s = seat.current;
      if (s) { localPos.x = s.x + Math.sin(s.ry) * 0.9; localPos.z = s.z + Math.cos(s.ry) * 0.9; resolveCollision(localPos); }
      seat.current = null; setLocalAct(null);
    }
    // devolver: o patinete volta para a frota (some) e a pessoa fica de pé onde está
    function stopRide() { rideV.current = 0; setLocalAct(null); }
    if (moving.current && localPos.act === 'sit') standUp();
    else if (moving.current && localPos.act === 'dance') setLocalAct(null);
    // direção pedida, relativa à câmera
    let dx = 0, dz = 0;
    if (moving.current) {
      fx /= Math.max(1, len); fz /= Math.max(1, len);
      const yaw = cam.current.yaw;
      dx = fx * Math.cos(yaw) + fz * Math.sin(yaw);
      dz = -fx * Math.sin(yaw) + fz * Math.cos(yaw);
    }
    const boost = k.ShiftLeft || k.ShiftRight;
    if (localPos.act === 'ride') {
      // patinete: a direção pedida vira o rumo aos poucos (mais devagar quanto mais rápido)
      let v = rideV.current;
      if (moving.current) {
        let diff = Math.atan2(dx, dz) - localPos.ry; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        if (Math.abs(diff) > 2.3 && v > 0.5) v = Math.max(0, v - RIDE_BRAKE * dt); // comando para trás freia
        else {
          const rate = (v < 1 ? 4.5 : 3.4 - v * 0.09) * dt;
          localPos.ry += THREE.MathUtils.clamp(diff, -rate, rate);
          const top = (boost ? RIDE_BOOST : RIDE_MAX) * Math.min(1, len);
          v = v < top ? Math.min(top, v + RIDE_ACCEL * dt) : Math.max(top, v - RIDE_COAST * dt);
        }
      } else v = Math.max(0, v - RIDE_COAST * dt);
      const x0 = localPos.x, z0 = localPos.z, step = v * dt;
      moveBy(Math.sin(localPos.ry) * step, Math.cos(localPos.ry) * step);
      // bateu: perde a velocidade que a parede segurou (raspando, mantém a componente paralela)
      if (step > 0) v = Math.min(v, Math.hypot(localPos.x - x0, localPos.z - z0) / dt);
      rideV.current = v;
      moving.current = v > 0.3;
      if (roomAt(localPos.x, localPos.z)) stopRide(); // patinete não entra nos salões
    } else if (moving.current) {
      // jog e sprint dos clipes andam a ~5,4 e ~8,3 m/s; o joystick parcial cai para caminhada
      const speed = (boost ? 10.5 : 6) * Math.min(1, len);
      moveBy(dx * speed * dt, dz * speed * dt);
      const target = Math.atan2(dx, dz);
      let diff = target - localPos.ry; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      localPos.ry += diff * Math.min(1, dt * 12);
    }
    localPos.moving = moving.current;
    const lift = localPos.act === 'sit' && seat.current ? seat.current.h - SIT_DROP : 0;
    localPos.y = lift;
    groundY.current += (heightAt(localPos.x, localPos.z) + lift - groundY.current) * Math.min(1, dt * 14);
    group.current.position.set(localPos.x, groundY.current, localPos.z);
    group.current.rotation.y = localPos.ry;

    // câmera em terceira pessoa (suavizada)
    const { yaw, pitch } = cam.current;
    // de patinete a câmera recua um pouco, para ver a rua à frente
    camExtra.current += ((localPos.act === 'ride' ? 2 : 0) - camExtra.current) * Math.min(1, dt * 3);
    const dist = cam.current.dist + camExtra.current;
    const eye = groundY.current - lift + (localPos.act === 'sit' ? 1.15 : 1.55);
    tmp.set(
      localPos.x + Math.sin(yaw) * Math.cos(pitch) * dist,
      eye + Math.sin(pitch) * dist,
      localPos.z + Math.cos(yaw) * Math.cos(pitch) * dist,
    );
    // dentro de uma sala, a câmera não atravessa paredes nem o teto
    const room = roomAt(localPos.x, localPos.z);
    if (room) {
      const m = 0.45;
      tmp.x = THREE.MathUtils.clamp(tmp.x, room.x - room.w / 2 + m, room.x + room.w / 2 - m);
      tmp.z = THREE.MathUtils.clamp(tmp.z, room.z - room.d / 2 + m, room.z + room.d / 2 - m);
      tmp.y = Math.min(tmp.y, ROOM_H - 0.4);
    }
    camera.position.lerp(tmp, 1 - Math.pow(0.0001, dt));
    camera.lookAt(localPos.x, eye, localPos.z);

    // dica do que a tecla F faz aqui
    const prompt = localPos.act === 'ride' ? 'F · devolver patinete' : localPos.act === 'sit' ? 'F · levantar'
      : nearestSeat(localPos.x, localPos.z) ? 'F · sentar' : nearDock(localPos.x, localPos.z) ? 'F · pegar patinete' : null;
    if (prompt !== lastPrompt.current) { lastPrompt.current = prompt; useStore.getState().setPrompt(prompt); }

    // rede: 12 updates/s (e 2/s parado, para continuar "vivo")
    const now = performance.now();
    const every = moving.current ? 83 : 500;
    if (now - lastSend.current > every) {
      lastSend.current = now;
      transport.sendState({
        id: me.id, x: +localPos.x.toFixed(2), y: +localPos.y.toFixed(2), z: +localPos.z.toFixed(2), ry: +localPos.ry.toFixed(2), moving: moving.current,
        ...(localPos.act ? { act: localPos.act } : {}),
      });
    }
    const z = zoneAt(localPos.x, localPos.z)?.name ?? null;
    if (z !== lastZone.current) { lastZone.current = z; useStore.getState().setZone(z); }
  });

  return (
    <group ref={group}>
      <Avatar char={me.char} nick={me.nick} bubble={bubble} talking={talking} isMe act={act} />
    </group>
  );
}

// ---------------- jogadores remotos ----------------
function RemotePlayer({ p, bubble, talking }: { p: PlayerState; bubble: string | null; talking: boolean }) {
  const group = useRef<THREE.Group>(null!);
  const act = useStore((s) => s.players[p.id]?.act);
  const init = useRef(false);
  useFrame((_, dt) => {
    const live = useStore.getState().players[p.id]; if (!live || !group.current) return;
    const g = group.current;
    const lift = live.act === 'sit' ? THREE.MathUtils.clamp(live.y || 0, -0.2, 0.6) : 0;
    if (!init.current) { g.position.set(live.x, heightAt(live.x, live.z) + lift, live.z); init.current = true; }
    const a = 1 - Math.pow(0.001, dt);
    g.position.x += (live.x - g.position.x) * a;
    g.position.z += (live.z - g.position.z) * a;
    g.position.y += (heightAt(g.position.x, g.position.z) + lift - g.position.y) * Math.min(1, dt * 14);
    let diff = live.ry - g.rotation.y; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    g.rotation.y += diff * a;
  });
  return (
    <group ref={group}>
      <Avatar char={p.char} nick={p.nick} bubble={bubble} talking={talking} act={isAct(act) ? act : null} />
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
