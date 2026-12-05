'use client';
import { useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Billboard, Text } from '@react-three/drei';
import { charById, type CharacterId } from '../../lib/characters';
import { FONT } from './City';

type Props = {
  char: CharacterId;
  nick: string;
  movingRef: { current: boolean };
  bubble?: string | null;
  talking?: boolean;
  isMe?: boolean;
};

// Avatares low-poly feitos de primitivas (sem modelos externos)
export default function Avatar({ char, nick, movingRef, bubble, talking, isMe }: Props) {
  const c = charById(char);
  const body = useRef<THREE.Group>(null!);
  const legL = useRef<THREE.Mesh>(null!);
  const legR = useRef<THREE.Mesh>(null!);
  const armL = useRef<THREE.Mesh>(null!);
  const armR = useRef<THREE.Mesh>(null!);
  const phase = useRef(0);

  useFrame((_, dt) => {
    const moving = movingRef.current;
    phase.current += dt * (moving ? 10 : 2);
    const sw = moving ? Math.sin(phase.current) * 0.7 : 0;
    if (legL.current) legL.current.rotation.x = sw;
    if (legR.current) legR.current.rotation.x = -sw;
    if (armL.current) armL.current.rotation.x = -sw * 0.8;
    if (armR.current) armR.current.rotation.x = sw * 0.8;
    if (body.current) body.current.position.y = moving ? Math.abs(Math.sin(phase.current)) * 0.12 : Math.sin(phase.current) * 0.03;
  });

  const mat = (color: string, emissive = 0) => (
    <meshStandardMaterial color={color} roughness={0.45} metalness={char === 'robo' ? 0.8 : 0.2} emissive={color} emissiveIntensity={emissive} />
  );
  const glow = (color: string) => <meshBasicMaterial color={color} toneMapped={false} />;

  return (
    <group>
      <group ref={body}>
        {/* pernas */}
        <mesh ref={legL} position={[-0.22, 0.45, 0]}><boxGeometry args={[0.22, 0.9, 0.24]} />{mat(char === 'hacker' ? '#15121c' : '#1d222b')}</mesh>
        <mesh ref={legR} position={[0.22, 0.45, 0]}><boxGeometry args={[0.22, 0.9, 0.24]} />{mat(char === 'hacker' ? '#15121c' : '#1d222b')}</mesh>
        {/* tronco */}
        <mesh position={[0, 1.35, 0]}><boxGeometry args={[0.8, 0.95, 0.45]} />{mat(c.primary, char === 'alien' ? 0.1 : 0)}</mesh>
        <mesh position={[0, 1.4, 0.24]}><boxGeometry args={[0.5, 0.08, 0.02]} />{glow(c.accent)}</mesh>
        {/* braços */}
        <mesh ref={armL} position={[-0.52, 1.35, 0]}><boxGeometry args={[0.2, 0.85, 0.22]} />{mat(c.primary)}</mesh>
        <mesh ref={armR} position={[0.52, 1.35, 0]}><boxGeometry args={[0.2, 0.85, 0.22]} />{mat(c.primary)}</mesh>
        {/* cabeça por personagem */}
        {char === 'alien' && (
          <group position={[0, 2.15, 0]}>
            <mesh scale={[1, 1.15, 1]}><sphereGeometry args={[0.42, 20, 16]} />{mat('#3DF58A', 0.15)}</mesh>
            <mesh position={[-0.16, 0.02, 0.33]} rotation={[0, 0, 0.4]} scale={[1, 0.55, 0.5]}><sphereGeometry args={[0.14, 12, 8]} /><meshStandardMaterial color="#05060a" roughness={0.1} /></mesh>
            <mesh position={[0.16, 0.02, 0.33]} rotation={[0, 0, -0.4]} scale={[1, 0.55, 0.5]}><sphereGeometry args={[0.14, 12, 8]} /><meshStandardMaterial color="#05060a" roughness={0.1} /></mesh>
          </group>
        )}
        {char === 'robo' && (
          <group position={[0, 2.1, 0]}>
            <mesh><boxGeometry args={[0.6, 0.5, 0.5]} />{mat('#B8C2CC')}</mesh>
            <mesh position={[0, 0.02, 0.26]}><boxGeometry args={[0.44, 0.12, 0.02]} />{glow('#5BC0FF')}</mesh>
            <mesh position={[0, 0.4, 0]}><cylinderGeometry args={[0.02, 0.02, 0.3, 6]} />{mat('#B8C2CC')}</mesh>
            <mesh position={[0, 0.58, 0]}><sphereGeometry args={[0.06, 8, 8]} />{glow('#E8317A')}</mesh>
          </group>
        )}
        {char === 'hacker' && (
          <group position={[0, 2.1, 0]}>
            <mesh><sphereGeometry args={[0.33, 16, 12]} />{mat('#d9b08c')}</mesh>
            <mesh position={[0, 0.05, -0.04]}><coneGeometry args={[0.46, 0.85, 16, 1, true]} /><meshStandardMaterial color="#2A2235" side={THREE.DoubleSide} /></mesh>
            <mesh position={[0, 0.02, 0.29]}><boxGeometry args={[0.42, 0.09, 0.04]} />{glow('#E8317A')}</mesh>
          </group>
        )}
        {char === 'ciborgue' && (
          <group position={[0, 2.12, 0]}>
            <mesh><sphereGeometry args={[0.36, 16, 12]} />{mat('#E9C9A8')}</mesh>
            <mesh position={[0, 0.05, 0.22]} rotation={[0, 0, 0]}><boxGeometry args={[0.6, 0.12, 0.2]} />{glow('#FFB547')}</mesh>
            <mesh position={[0.25, 0.1, 0]}><boxGeometry args={[0.2, 0.4, 0.4]} />{mat('#59606b')}</mesh>
          </group>
        )}
      </group>
      {/* anel no chão (verde = você) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[0.55, 0.7, 32]} />
        <meshBasicMaterial color={isMe ? '#3DF58A' : c.accent} toneMapped={false} transparent opacity={talking ? 1 : 0.6} />
      </mesh>
      <Billboard position={[0, 3.05, 0]}>
        <Text font={FONT} fontSize={0.32} color="#ffffff" outlineWidth={0.03} outlineColor="#000" anchorY="bottom">
          {(talking ? '• ' : '') + nick}
        </Text>
        {bubble && (
          <group position={[0, 0.75, 0]}>
            <mesh position={[0, 0.12, -0.01]}>
              <planeGeometry args={[Math.min(5.5, 0.5 + bubble.length * 0.17), Math.ceil(bubble.length / 30) * 0.42 + 0.3]} />
              <meshBasicMaterial color="#F4F1EA" />
            </mesh>
            <Text font={FONT} fontSize={0.28} color="#0F1411" maxWidth={5} textAlign="center" anchorY="middle" position={[0, 0.12, 0]}>
              {bubble}
            </Text>
          </group>
        )}
      </Billboard>
    </group>
  );
}
