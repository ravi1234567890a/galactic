import * as THREE from 'three';
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import type { Planet as P } from '../sim/types';
import { BARREN_VARIANTS, GAS_VARIANTS, PLANET_LOOK, TEX } from './assets';
import { atmoFragment, atmoVertex, planetFragment, planetVertex } from './materials';

export function planetTexName(p: Pick<P, 'id' | 'type'>) {
  const look = PLANET_LOOK[p.type];
  if (p.type === 'gas') return GAS_VARIANTS[p.id % GAS_VARIANTS.length];
  if (p.type === 'barren') return BARREN_VARIANTS[p.id % BARREN_VARIANTS.length];
  return look.tex;
}

export function PlanetBody({ planet, radius, sunPos, segments = 64, clouds = true, spin = 0.02, atmoScale = 1.12, atmoStrength = 1.1, onClick, onDoubleClick, onPointerOver, onPointerOut }: {
  planet: Pick<P, 'id' | 'type' | 'rings' | 'tilt'>; radius: number; sunPos: THREE.Vector3; segments?: number; clouds?: boolean; spin?: number; atmoScale?: number; atmoStrength?: number;
  onClick?: (e: any) => void; onDoubleClick?: (e: any) => void; onPointerOver?: (e: any) => void; onPointerOut?: (e: any) => void;
}) {
  const look = PLANET_LOOK[planet.type];
  const texName = planetTexName(planet);
  const [map, map2, lights, cloudTex, ringTex] = useTexture([
    TEX.planet(texName), TEX.planet(look.tex2 ?? texName), TEX.lights, TEX.clouds, TEX.ring,
  ]);
  cloudTex.wrapS = cloudTex.wrapT = THREE.RepeatWrapping;
  for (const t of [map, map2, lights]) { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; }
  const mat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      map: { value: map }, map2: { value: map2 }, lights: { value: lights }, warpMap: { value: cloudTex }, tint: { value: new THREE.Vector3(...look.tint) },
      sunPos: { value: sunPos.clone() }, mode: { value: look.mode }, lightsAmt: { value: look.lights }, time: { value: 0 },
      uvOffset: { value: new THREE.Vector2((planet.id * 0.37) % 1, planet.id % 2) },
      hueShift: { value: planet.type === 'gas' ? ((planet.id * 0.9) % 1.2) - 0.6 : 0 },
    },
    vertexShader: planetVertex, fragmentShader: planetFragment,
  }), [map, map2, lights, cloudTex, look, planet.id, planet.type, sunPos]);
  const atmo = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Vector3(...look.atmo) }, sunPos: { value: sunPos.clone() }, strength: { value: planet.type === 'barren' ? 0 : atmoStrength } },
    vertexShader: atmoVertex, fragmentShader: atmoFragment, transparent: true, blending: THREE.AdditiveBlending, side: THREE.BackSide, depthWrite: false,
  }), [look, sunPos, planet.type, atmoStrength]);
  const ringGeo = useMemo(() => {
    const g = new THREE.RingGeometry(radius * 1.35, radius * 2.3, 96, 1);
    const pos = g.attributes.position as THREE.BufferAttribute; const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getY(i));
      uv.setXY(i, (r - radius * 1.35) / (radius * 0.95), 0.5);
    }
    return g;
  }, [radius]);
  const body = useRef<THREE.Mesh>(null!);
  const cloud = useRef<THREE.Mesh>(null!);
  useFrame((_, dt) => {
    if (body.current) body.current.rotation.y += dt * spin;
    if (cloud.current) cloud.current.rotation.y += dt * spin * 1.3;
    mat.uniforms.time.value += dt * 60;
  });
  return (
    <group rotation={[0, 0, planet.tilt]}>
      <mesh ref={body} material={mat} onClick={onClick} onDoubleClick={onDoubleClick} onPointerOver={onPointerOver} onPointerOut={onPointerOut}>
        <sphereGeometry args={[radius, segments, segments / 2]} />
      </mesh>
      {clouds && look.clouds > 0 && (
        <mesh ref={cloud} scale={1.015}>
          <sphereGeometry args={[radius, segments, segments / 2]} />
          <meshLambertMaterial alphaMap={cloudTex} transparent opacity={look.clouds} color={planet.type === 'industrial' ? '#b8a088' : planet.type === 'volcanic' ? '#664433' : '#ffffff'} depthWrite={false} />
        </mesh>
      )}
      {look.atmo[0] + look.atmo[1] + look.atmo[2] > 0 && (
        <mesh material={atmo} scale={atmoScale}><sphereGeometry args={[radius, segments, segments / 2]} /></mesh>
      )}
      {planet.rings && (
        <mesh geometry={ringGeo} rotation={[-Math.PI / 2 + 0.25, 0, 0]}>
          <meshLambertMaterial map={ringTex} alphaMap={ringTex} transparent side={THREE.DoubleSide} opacity={0.9} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}
