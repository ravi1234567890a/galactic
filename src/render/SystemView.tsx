import * as THREE from 'three';
import { Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls, useTexture } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useStore } from '../game/store';
import type { Fleet, GameState, Planet, Star } from '../sim/types';
import { PlanetBody } from './Planet';
import { SpritePoints, Skybox } from './common';
import { STAR_COLORS, STAR_SIZE, hexToVec3, planetVertex, starFragment } from './materials';
import { TEX, useKenney, useShip } from './assets';
import { Rng } from '../sim/rng';

export const ORBIT_SCALE = 9;
export const planetRadius = (p: Planet) => (p.type === 'gas' ? p.size * 2.4 : 5 + p.size * 1.9);

export function StarBody({ star, radius }: { star: Star; radius: number }) {
  const map = useTexture(TEX.star);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const mat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, color: { value: hexToVec3(STAR_COLORS[star.cls]) }, time: { value: 0 } },
    vertexShader: planetVertex, fragmentShader: starFragment,
  }), [map, star.cls]);
  useFrame((_, dt) => { mat.uniforms.time.value += dt; });
  const c = new THREE.Color(STAR_COLORS[star.cls]);
  const glow = useMemo(() => ({ p: new Float32Array([0, 0, 0]), c: new Float32Array([c.r, c.g, c.b]), s: new Float32Array([radius * 9]) }), [radius, star.cls]);
  const flare = useMemo(() => ({ p: new Float32Array([0, 0, 0]), c: new Float32Array([c.r * 0.8, c.g * 0.8, c.b * 0.8]), s: new Float32Array([radius * 16]) }), [radius, star.cls]);
  return (
    <group>
      <mesh material={mat}><sphereGeometry args={[radius, 64, 32]} /></mesh>
      <SpritePoints positions={glow.p} colors={glow.c} sizes={glow.s} texture="light_01" opacity={0.95} scale={1000} />
      <SpritePoints positions={flare.p} colors={flare.c} sizes={flare.s} texture="flare_01" opacity={0.35} scale={1000} />
      <pointLight color={c} intensity={3.2} distance={0} decay={0} />
    </group>
  );
}

function Orbit({ r, color = '#3b5a80', opacity = 0.35 }: { r: number; color?: string; opacity?: number }) {
  const geo = useMemo(() => {
    const pts = Array.from({ length: 129 }, (_, i) => { const a = (i / 128) * Math.PI * 2; return new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r); });
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, [r]);
  return <line><primitive object={geo} attach="geometry" /><lineBasicMaterial color={color} transparent opacity={opacity} /></line>;
}

function Belt({ inner, outer, seed }: { inner: number; outer: number; seed: number }) {
  const rock = useKenney('meteor_detailed', 1);
  const ref = useRef<THREE.InstancedMesh>(null!);
  const { geometry, material } = useMemo(() => {
    let g: THREE.BufferGeometry | null = null; let m: THREE.Material | null = null;
    rock.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh && !g) { g = mesh.geometry; m = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material; } });
    return { geometry: g!, material: m! };
  }, [rock]);
  const N = 320;
  useEffect(() => {
    const rng = new Rng(seed);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      const a = rng.range(0, Math.PI * 2), r = rng.range(inner, outer);
      p.set(Math.cos(a) * r, rng.gauss(0, 3), Math.sin(a) * r);
      e.set(rng.range(0, 6), rng.range(0, 6), rng.range(0, 6)); q.setFromEuler(e);
      const s = rng.range(0.004, 0.012) * (rng.chance(0.08) ? 3 : 1); sc.set(s, s, s);
      m.compose(p, q, sc); ref.current.setMatrixAt(i, m);
    }
    ref.current.instanceMatrix.needsUpdate = true;
  }, [inner, outer, seed]);
  useFrame((_, dt) => { if (ref.current) ref.current.rotation.y += dt * 0.004; });
  return <instancedMesh ref={ref} args={[geometry, material, N]} />;
}

export function OrbitalStation({ scale = 10 }: { scale?: number }) {
  const ring = useKenney('pipe_ringHigh', 1);
  const core = useKenney('machine_generatorLarge', 0.45);
  const dish = useKenney('satelliteDish_detailed', 0.35);
  const ref = useRef<THREE.Group>(null!);
  useFrame((_, dt) => { ref.current.rotation.y += dt * 0.1; });
  return (
    <group ref={ref} scale={scale}>
      <primitive object={ring} rotation={[Math.PI / 2, 0, 0]} position={[0, 0.5, 0]} />
      <primitive object={core} position={[0, -0.2, 0]} />
      <primitive object={dish} position={[0, 0.25, 0]} />
    </group>
  );
}

function SystemFleet({ fleet, game, index }: { fleet: Fleet; game: GameState; index: number }) {
  const civ = game.civs[fleet.civId];
  const light = useShip(civ.hulls[0], civ.shipVariant);
  const med = useShip(civ.hulls[1], civ.shipVariant);
  const heavy = useShip(civ.hulls[2], civ.shipVariant);
  const ships = useMemo(() => {
    const out: { m: THREE.Group; s: number }[] = [];
    for (let i = 0; i < Math.min(2, fleet.ships.heavy ?? 0); i++) out.push({ m: heavy.clone(), s: 26 });
    for (let i = 0; i < Math.min(3, fleet.ships.medium ?? 0); i++) out.push({ m: med.clone(), s: 15 });
    for (let i = 0; i < Math.min(5, fleet.ships.light ?? 0); i++) out.push({ m: light.clone(), s: 8 });
    return out;
  }, [fleet.ships.heavy, fleet.ships.medium, fleet.ships.light, light, med, heavy]);
  const ref = useRef<THREE.Group>(null!);
  const base = 150 + index * 60;
  useFrame(({ clock }) => {
    const a = clock.elapsedTime * 0.03 + index * 1.7;
    ref.current.position.set(Math.cos(a) * base, 25 + index * 8, Math.sin(a) * base);
    ref.current.rotation.y = -a;
  });
  const sel = useStore((s) => s.fleetId === fleet.id);
  return (
    <group ref={ref} onClick={(e) => { e.stopPropagation(); useStore.getState().select({ fleetId: fleet.id }); }}>
      {ships.map((sh, i) => (
        <primitive key={i} object={sh.m} scale={sh.s} position={[(i % 3) * 16 - 16, Math.floor(i / 3) * 6, Math.floor(i / 3) * -22]} rotation={[0, 0, 0]} />
      ))}
      <Html position={[0, 30, 0]} center style={{ pointerEvents: 'none' }}>
        <div className={`fleet-tag ${sel ? 'sel' : ''}`} style={{ borderColor: civ.color, color: civ.color }}>{fleet.name}</div>
      </Html>
    </group>
  );
}

function PlanetOnOrbit({ planet, game }: { planet: Planet; game: GameState }) {
  const r = planet.orbitRadius * ORBIT_SCALE;
  const ref = useRef<THREE.Group>(null!);
  const sel = useStore((s) => s.planetId === planet.id);
  const rad = planetRadius(planet);
  const sunPos = useMemo(() => new THREE.Vector3(0, 0, 0), []);
  useFrame(({ clock }) => {
    const a = planet.orbitPhase + clock.elapsedTime * (0.6 / Math.pow(planet.orbitRadius, 1.2));
    ref.current.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
  });
  const owner = planet.ownerId !== null ? game.civs[planet.ownerId] : null;
  const station = owner && ((planet.buildings.spaceport ?? 0) > 0 || (planet.buildings.shipyard ?? 0) > 0);
  return (
    <>
      <Orbit r={r} color={owner?.color ?? '#3b5a80'} opacity={owner ? 0.45 : 0.25} />
      <group ref={ref}>
        <PlanetBody
          planet={planet} radius={rad} sunPos={sunPos} segments={48}
          onClick={(e) => { e.stopPropagation(); useStore.getState().select({ planetId: planet.id }); }}
          onDoubleClick={(e) => { e.stopPropagation(); useStore.getState().go('planet', { planetId: planet.id }); }}
          onPointerOver={() => { document.body.style.cursor = 'pointer'; }}
          onPointerOut={() => { document.body.style.cursor = ''; }}
        />
        {planet.moons.map((m, i) => (
          <Moon key={i} dist={rad * m.orbit} size={rad * m.size} speed={0.3 / (i + 1)} phase={i * 2.1} />
        ))}
        {station && <group position={[rad * 1.8, rad * 0.4, 0]}><OrbitalStation scale={rad * 0.45} /></group>}
        {sel && (
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[rad * 1.5, rad * 1.6, 48]} />
            <meshBasicMaterial color="#7fe3ff" transparent opacity={0.9} side={THREE.DoubleSide} />
          </mesh>
        )}
        <Html position={[0, -rad - 8, 0]} center style={{ pointerEvents: 'none' }}>
          <div className="planet-label" style={{ color: owner?.color ?? '#b8c7dc' }}>{planet.name}</div>
        </Html>
      </group>
    </>
  );
}

function Moon({ dist, size, speed, phase }: { dist: number; size: number; speed: number; phase: number }) {
  const ref = useRef<THREE.Mesh>(null!);
  const tex = useTexture(TEX.planet('barren_moon'));
  useFrame(({ clock }) => { const a = phase + clock.elapsedTime * speed; ref.current.position.set(Math.cos(a) * dist, Math.sin(a * 0.7) * dist * 0.1, Math.sin(a) * dist); });
  return <mesh ref={ref}><sphereGeometry args={[size, 24, 12]} /><meshStandardMaterial map={tex} roughness={1} /></mesh>;
}

function Gates({ star, game }: { star: Star; game: GameState }) {
  const R = 1150;
  return (
    <>
      {star.lanes.map((l) => {
        const o = game.stars[l];
        const d = new THREE.Vector3(o.x - star.x, 0, o.z - star.z).normalize().multiplyScalar(R);
        const owner = o.ownerId !== null ? game.civs[o.ownerId] : null;
        return (
          <group key={l} position={d}>
            <mesh rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[14, 18, 24]} /><meshBasicMaterial color={owner?.color ?? '#6f8fb8'} transparent opacity={0.8} side={THREE.DoubleSide} /></mesh>
            <Html center position={[0, 24, 0]}>
              <button className="gate-btn" onClick={() => useStore.getState().go('system', { starId: l, planetId: null })}>⇢ {o.name}</button>
            </Html>
          </group>
        );
      })}
    </>
  );
}

export function SystemView() {
  const game = useStore((s) => s.game);
  const starId = useStore((s) => s.starId);
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera } = useThree();
  const fly = useRef({ t: 0 });
  useEffect(() => {
    fly.current.t = 0;
    camera.position.set(0, 2600, 3400);
  }, [starId]);
  useFrame((_, dt) => {
    if (fly.current.t >= 1) return;
    fly.current.t = Math.min(1, fly.current.t + dt * 0.55);
    const e = 1 - Math.pow(1 - fly.current.t, 3);
    camera.position.lerpVectors(new THREE.Vector3(0, 2600, 3400), new THREE.Vector3(0, 520, 820), e);
    controls.current?.target.set(0, 0, 0);
    controls.current?.update();
  });
  if (!game || starId === null) return null;
  const star = game.stars[starId];
  const planets = star.planetIds.map((id) => game.planets[id]);
  const starR = 30 * STAR_SIZE[star.cls];
  const beltR = planets.length ? planets[Math.min(planets.length - 1, Math.floor(planets.length / 2))].orbitRadius * ORBIT_SCALE + 40 : 300;
  const fleets = game.fleets.filter((f) => f.starId === starId && f.path.length === 0);
  return (
    <>
      <color attach="background" args={['#010208']} />
      <Skybox brightness={0.4} />
      <ambientLight intensity={0.08} />
      <StarBody star={star} radius={starR} />
      {planets.map((p) => <PlanetOnOrbit key={p.id} planet={p} game={game} />)}
      <Suspense fallback={null}>
        {star.belt && <Belt inner={beltR} outer={beltR + 55} seed={star.id * 7 + 1} />}
        {fleets.map((f, i) => <SystemFleet key={f.id} fleet={f} game={game} index={i} />)}
      </Suspense>
      <Gates star={star} game={game} />
      {star.nebulaId !== null && <NebulaHaze hue={game.nebulae[star.nebulaId].hue} />}
      <OrbitControls ref={controls} makeDefault enableDamping minDistance={60} maxDistance={2600} maxPolarAngle={Math.PI * 0.48} />
    </>
  );
}

function NebulaHaze({ hue }: { hue: number }) {
  const d = useMemo(() => {
    const rng = new Rng(hue * 100);
    const n = 30, p = new Float32Array(n * 3), c = new Float32Array(n * 3), s = new Float32Array(n), r = new Float32Array(n);
    const col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const a = rng.range(0, 6.28), rad = rng.range(600, 1800);
      p.set([Math.cos(a) * rad, rng.range(-300, 300), Math.sin(a) * rad], i * 3);
      col.setHSL(((hue + rng.range(-20, 20)) % 360) / 360, 0.7, 0.4); c.set([col.r, col.g, col.b], i * 3);
      s[i] = rng.range(900, 1800); r[i] = rng.range(0, 6);
    }
    return { p, c, s, r };
  }, [hue]);
  return <SpritePoints positions={d.p} colors={d.c} sizes={d.s} rots={d.r} texture="smoke_08" opacity={0.18} scale={1000} />;
}
