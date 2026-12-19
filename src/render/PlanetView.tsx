import * as THREE from 'three';
import { Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, useTexture } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useStore } from '../game/store';
import type { GameState, Planet } from '../sim/types';
import { PlanetBody } from './Planet';
import { SpritePoints, Skybox } from './common';
import { STAR_COLORS } from './materials';
import { TEX, useShip } from './assets';
import { OrbitalStation } from './SystemView';

const R = 60;

function OrbitingShip({ hull, variant, radius, speed, phase, incl, scale }: { hull: string; variant: string; radius: number; speed: number; phase: number; incl: number; scale: number }) {
  const model = useShip(hull, variant);
  const ref = useRef<THREE.Group>(null!);
  useFrame(({ clock }) => {
    const a = phase + clock.elapsedTime * speed;
    const p = new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius).applyAxisAngle(new THREE.Vector3(1, 0, 0), incl);
    const n = new THREE.Vector3(Math.cos(a + 0.05) * radius, 0, Math.sin(a + 0.05) * radius).applyAxisAngle(new THREE.Vector3(1, 0, 0), incl);
    ref.current.position.copy(p);
    ref.current.lookAt(n);
  });
  return <group ref={ref}><primitive object={model} scale={scale} rotation={[0, Math.PI, 0]} /></group>;
}

function DistantSun({ color, pos }: { color: string; pos: THREE.Vector3 }) {
  const c = new THREE.Color(color);
  const d = useMemo(() => ({ p: new Float32Array([pos.x, pos.y, pos.z]), c: new Float32Array([c.r, c.g, c.b]), s: new Float32Array([5200]) }), [color]);
  const d2 = useMemo(() => ({ p: new Float32Array([pos.x, pos.y, pos.z]), c: new Float32Array([c.r * 0.6, c.g * 0.6, c.b * 0.6]), s: new Float32Array([14000]) }), [color]);
  return (
    <>
      <SpritePoints positions={d.p} colors={d.c} sizes={d.s} texture="light_01" opacity={1} scale={1000} />
      <SpritePoints positions={d2.p} colors={d2.c} sizes={d2.s} texture="flare_01" opacity={0.3} scale={1000} />
    </>
  );
}

function MoonBody({ dist, size, phase }: { dist: number; size: number; phase: number }) {
  const tex = useTexture(TEX.planet('barren_moon'));
  const ref = useRef<THREE.Mesh>(null!);
  useFrame(({ clock }) => { const a = phase + clock.elapsedTime * 0.04; ref.current.position.set(Math.cos(a) * dist, Math.sin(a) * dist * 0.12, Math.sin(a) * dist); ref.current.rotation.y += 0.001; });
  return <mesh ref={ref}><sphereGeometry args={[size, 48, 24]} /><meshStandardMaterial map={tex} roughness={1} /></mesh>;
}

export function PlanetView() {
  const game = useStore((s) => s.game);
  const planetId = useStore((s) => s.planetId);
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera } = useThree();
  const fly = useRef(0);
  useEffect(() => { fly.current = 0; }, [planetId]);
  useFrame((_, dt) => {
    if (fly.current >= 1) return;
    fly.current = Math.min(1, fly.current + dt * 0.5);
    const e = 1 - Math.pow(1 - fly.current, 3);
    camera.position.lerpVectors(new THREE.Vector3(-900, 300, 1400), new THREE.Vector3(-120, 40, 175), e);
    controls.current?.target.set(0, 0, 0);
    controls.current?.update();
  });
  if (!game || planetId === null) return null;
  const planet = game.planets[planetId];
  const star = game.stars[planet.starId];
  return <PlanetScene game={game} planet={planet} starColor={STAR_COLORS[star.cls]} controls={controls} />;
}

function PlanetScene({ game, planet, starColor, controls }: { game: GameState; planet: Planet; starColor: string; controls: React.RefObject<OrbitControlsImpl> }) {
  const sunPos = useMemo(() => new THREE.Vector3(-6000, 1200, -2500), []);
  const owner = planet.ownerId !== null ? game.civs[planet.ownerId] : null;
  const traffic = owner ? Math.min(7, 1 + Math.floor(((planet.buildings.spaceport ?? 0) + (planet.buildings.tradehub ?? 0)) / 2)) : 0;
  const fleetsHere = game.fleets.filter((f) => f.starId === planet.starId && !f.path.length);
  return (
    <>
      <color attach="background" args={['#010206']} />
      <Skybox brightness={0.5} />
      <DistantSun color={starColor} pos={sunPos} />
      <directionalLight position={sunPos} intensity={2.4} color={starColor} />
      <ambientLight intensity={0.06} />
      <PlanetBody planet={planet} radius={R} sunPos={sunPos} segments={128} spin={0.012} atmoScale={1.045} atmoStrength={0.6} />
      {planet.moons.map((m, i) => <MoonBody key={i} dist={R * m.orbit * 1.4} size={R * m.size * 0.6} phase={i * 2.4} />)}
      <Suspense fallback={null}>
        {owner && ((planet.buildings.spaceport ?? 0) > 0 || (planet.buildings.shipyard ?? 0) > 0) && (
          <group position={[R * 1.45, R * 0.35, R * 0.4]}><OrbitalStation scale={16} /></group>
        )}
        {owner && Array.from({ length: traffic }, (_, i) => (
          <OrbitingShip key={i} hull={owner.hulls[i % 2 === 0 ? 0 : 1]} variant={owner.shipVariant} radius={R * (1.25 + (i % 3) * 0.18)} speed={0.08 + (i % 4) * 0.03} phase={i * 1.3} incl={0.2 + (i % 5) * 0.25} scale={i % 2 === 0 ? 3 : 5} />
        ))}
        {fleetsHere.slice(0, 3).map((f, i) => {
          const c = game.civs[f.civId];
          return <OrbitingShip key={f.id} hull={c.hulls[2]} variant={c.shipVariant} radius={R * 2.1 + i * 12} speed={0.03} phase={i * 2} incl={-0.15} scale={14} />;
        })}
      </Suspense>
      <OrbitControls ref={controls} makeDefault enableDamping minDistance={R * 1.25} maxDistance={R * 12} enablePan={false} rotateSpeed={0.5} />
    </>
  );
}
