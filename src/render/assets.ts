// Asset registry and loaders. Every model/texture here is a downloaded,
// open-licensed asset (see ASSET_CREDITS.md). Views load only what they need
// (selective loading); drei caches loaded resources between views.
import * as THREE from 'three';
import { useGLTF, useTexture } from '@react-three/drei';
import { useLoader } from '@react-three/fiber';
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js';
import { useMemo } from 'react';
import type { PlanetType } from '../sim/types';

export const A = `${import.meta.env.BASE_URL}assets/`;

export const TEX = {
  sky: `${A}textures/sky/milky_way_4k.jpg`,
  star: `${A}textures/planets/star_surface.jpg`,
  clouds: `${A}textures/planets/clouds.jpg`,
  lights: `${A}textures/planets/city_lights.jpg`,
  ring: `${A}textures/planets/ring.jpg`,
  fx: (n: string) => `${A}textures/fx/${n}.png`,
  planet: (n: string) => `${A}textures/planets/${n}.jpg`,
};

/** Which real texture(s) and shading mode each planet type uses. */
export const PLANET_LOOK: Record<PlanetType, { tex: string; tex2?: string; mode: number; tint: [number, number, number]; atmo: [number, number, number]; clouds: number; lights: number }> = {
  terran: { tex: 'terran_day', mode: 1, tint: [1, 1, 1], atmo: [0.35, 0.6, 1], clouds: 0.85, lights: 0.25 },
  ocean: { tex: 'terran_day', mode: 2, tint: [0.9, 1, 1.05], atmo: [0.3, 0.55, 1], clouds: 0.9, lights: 0.05 },
  forest: { tex: 'terran_day', mode: 3, tint: [1, 1, 1], atmo: [0.45, 0.75, 0.9], clouds: 0.75, lights: 0.1 },
  agricultural: { tex: 'terran_day', tex2: 'ice_haumea', mode: 4, tint: [1, 1, 1], atmo: [0.6, 0.7, 0.95], clouds: 0.5, lights: 0.25 },
  metropolis: { tex: 'rock_ceres', mode: 5, tint: [0.75, 0.72, 0.7], atmo: [0.95, 0.75, 0.45], clouds: 0.25, lights: 1.6 },
  industrial: { tex: 'barren_grey', mode: 6, tint: [0.85, 0.72, 0.6], atmo: [0.8, 0.6, 0.4], clouds: 0.45, lights: 1.0 },
  desert: { tex: 'desert_red', mode: 0, tint: [1.05, 0.95, 0.85], atmo: [1, 0.6, 0.35], clouds: 0.1, lights: 0.15 },
  arid: { tex: 'arid_makemake', mode: 0, tint: [1, 0.92, 0.8], atmo: [0.95, 0.7, 0.45], clouds: 0.15, lights: 0.15 },
  frozen: { tex: 'ice_eris', mode: 0, tint: [0.9, 0.97, 1.08], atmo: [0.7, 0.85, 1], clouds: 0.35, lights: 0.1 },
  volcanic: { tex: 'barren_grey', tex2: 'star_surface', mode: 7, tint: [0.45, 0.38, 0.36], atmo: [1, 0.4, 0.2], clouds: 0.2, lights: 0 },
  barren: { tex: 'barren_moon', mode: 0, tint: [0.95, 0.93, 0.9], atmo: [0, 0, 0], clouds: 0, lights: 0.1 },
  gas: { tex: 'gas_banded', mode: 0, tint: [1, 1, 1], atmo: [0.9, 0.8, 0.6], clouds: 0, lights: 0 },
};
export const GAS_VARIANTS = ['gas_banded', 'gas_gold', 'gas_ice', 'gas_azure'];
export const BARREN_VARIANTS = ['barren_moon', 'barren_grey', 'rock_ceres'];

export const SHIP_HULLS = ['bob', 'challenger', 'dispatcher', 'executioner', 'imperial', 'insurgent', 'omen', 'pancake', 'spitfire', 'striker', 'zenith'];


export function useShip(hull: string, variant: string) {
  const gltf = useGLTF(`${A}ships/${hull}.glb`, false, true);
  const tex = useTexture(`${A}ships/${hull}_${variant}.webp`);
  return useMemo(() => {
    tex.flipY = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    const root = gltf.scene.clone(true);
    // normalise size: longest dimension = 1
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const s = 1 / Math.max(size.x, size.y, size.z);
    const center = box.getCenter(new THREE.Vector3());
    root.position.sub(center.multiplyScalar(s));
    root.scale.setScalar(s);
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        const mat = (m.material as THREE.MeshStandardMaterial).clone();
        mat.map = tex; mat.metalness = 0.35; mat.roughness = 0.45;
        mat.emissive = new THREE.Color(0x111111);
        m.material = mat; m.castShadow = true;
      }
    });
    const g = new THREE.Group(); g.add(root);
    return g;
  }, [gltf, tex]);
}

export function useModel(path: string, targetSize = 1) {
  const gltf = useGLTF(`${A}${path}`, false, true);
  return useMemo(() => normalise(gltf.scene.clone(true), targetSize), [gltf, targetSize]);
}

export function useKenney(name: string, targetSize = 1) {
  const dae = useLoader(ColladaLoader, `${A}kenney/${name}.dae`);
  return useMemo(() => normalise(dae.scene.clone(true), targetSize, true), [dae, targetSize]);
}

function normalise(obj: THREE.Object3D, targetSize: number, base = true) {
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  const s = targetSize / Math.max(size.x, size.y, size.z, 1e-6);
  const g = new THREE.Group();
  obj.scale.multiplyScalar(s);
  const b2 = new THREE.Box3().setFromObject(obj);
  const c = b2.getCenter(new THREE.Vector3());
  obj.position.set(-c.x, base ? -b2.min.y : -c.y, -c.z);
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; }
  });
  g.add(obj);
  return g;
}

/** Preload the hulls used by every civilisation (called once the game starts). */
export function preloadShips(hulls: string[]) {
  for (const h of new Set(hulls)) useGLTF.preload(`${A}ships/${h}.glb`, false, true);
}
