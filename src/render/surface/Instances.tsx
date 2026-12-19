import * as THREE from 'three';
import { useEffect, useMemo } from 'react';

/**
 * Renders many copies of one prototype model with GPU instancing. Every mesh
 * inside the prototype becomes one InstancedMesh (multi-material groups kept).
 */
export function Instances({ proto, matrices, castShadow = true, receiveShadow = true }: { proto: THREE.Object3D; matrices: THREE.Matrix4[]; castShadow?: boolean; receiveShadow?: boolean }) {
  const parts = useMemo(() => {
    proto.updateMatrixWorld(true);
    const out: { geo: THREE.BufferGeometry; mat: THREE.Material | THREE.Material[]; local: THREE.Matrix4 }[] = [];
    proto.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) out.push({ geo: m.geometry, mat: m.material, local: m.matrixWorld.clone() });
    });
    return out;
  }, [proto]);
  const meshes = useMemo(() => parts.map((p) => {
    const im = new THREE.InstancedMesh(p.geo, p.mat, Math.max(1, matrices.length));
    const tmp = new THREE.Matrix4();
    matrices.forEach((mx, i) => im.setMatrixAt(i, tmp.multiplyMatrices(mx, p.local)));
    im.count = matrices.length;
    im.castShadow = castShadow; im.receiveShadow = receiveShadow;
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    return im;
  }), [parts, matrices, castShadow, receiveShadow]);
  useEffect(() => () => meshes.forEach((m) => m.dispose()), [meshes]);
  if (!matrices.length) return null;
  return <>{meshes.map((m, i) => <primitive key={i} object={m} />)}</>;
}

const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
export function mat(x: number, y: number, z: number, rotY = 0, scale = 1, sy = scale) {
  _e.set(0, rotY, 0); _q.setFromEuler(_e); _s.set(scale, sy, scale); _p.set(x, y, z);
  return new THREE.Matrix4().compose(_p, _q, _s);
}
