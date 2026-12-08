'use client';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { addSolids } from '../../lib/world';

// Torna sólido o que estiver dentro: mede o contorno dos filhos no referencial do grupo (então
// um banco girado vira uma caixa girada, não uma caixa maior alinhada aos eixos) e registra na
// colisão. Só conta o que fica na altura do corpo: toldo, copa e letreiro por cima não barram.
// O grupo deve estar no nível do chão e só girar em y. Peças que não mudam de lugar.
const HEAD = 1.9, FLOOR = 0.12;

export default function Solid({ children, pad = 0 }: { children: ReactNode; pad?: number }) {
  const ref = useRef<THREE.Group>(null!);
  useLayoutEffect(() => {
    const g = ref.current;
    g.updateWorldMatrix(true, true);
    const inv = g.matrixWorld.clone().invert(), m = new THREE.Matrix4();
    const box = new THREE.Box3(), part = new THREE.Box3();
    g.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh) return;
      const geo = mesh.geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      part.copy(geo.boundingBox!).applyMatrix4(m.multiplyMatrices(inv, mesh.matrixWorld));
      if (part.min.y > HEAD || part.max.y < FLOOR) return;
      box.union(part);
    });
    if (box.isEmpty()) return;
    const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    g.matrixWorld.decompose(pos, q, sc);
    const ry = new THREE.Euler().setFromQuaternion(q, 'YXZ').y;
    const center = new THREE.Vector3((box.min.x + box.max.x) / 2, 0, (box.min.z + box.max.z) / 2).applyMatrix4(g.matrixWorld);
    return addSolids([{
      x: center.x, z: center.z, ry,
      w: (box.max.x - box.min.x) * sc.x + pad * 2, d: (box.max.z - box.min.z) * sc.z + pad * 2,
    }]);
  }, []);
  return <group ref={ref}>{children}</group>;
}
