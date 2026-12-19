// The city level: a settlement laid out from the planet's actual buildings and
// population, built from KayKit (City Builder Bits, Space Base Bits) and Kenney
// (Space Kit) models. Larger, richer worlds get denser, taller cities.
import * as THREE from 'three';
import { Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, useTexture } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useStore } from '../game/store';
import type { BuildingId, Planet } from '../sim/types';
import { Rng } from '../sim/rng';
import { PLANET_LOOK, TEX, useKenney, useModel } from './assets';
import { planetTexName } from './Planet';
import { Skybox } from './common';
import { planetPop } from '../sim/util';

type ModelRef = { kind: 'kk' | 'city' | 'ken'; name: string; size: number };
const M = {
  tower: (n: string, s = 7): ModelRef => ({ kind: 'city', name: n, size: s }),
  base: (n: string, s = 6): ModelRef => ({ kind: 'kk', name: n, size: s }),
  ken: (n: string, s = 6): ModelRef => ({ kind: 'ken', name: n, size: s }),
};

const DISTRICT_MODELS: Record<string, ModelRef[]> = {
  residential: [M.tower('building_A_withoutBase', 6), M.tower('building_B_withoutBase', 6.5), M.tower('building_C_withoutBase', 6), M.tower('building_D_withoutBase', 7)],
  commercial: [M.tower('building_E_withoutBase', 8), M.tower('building_F_withoutBase', 8.5), M.tower('building_G_withoutBase', 9.5), M.tower('building_H_withoutBase', 9)],
  industrial: [M.base('basemodule_A'), M.base('basemodule_C'), M.base('cargodepot_A'), M.base('cargodepot_B'), M.base('structure_tall', 7), M.base('containers_B', 5)],
  mining: [M.base('drill_structure', 7), M.base('terrain_mining', 6), M.base('cargo_A_stacked', 4)],
  energy: [M.base('solarpanel', 5), M.base('windturbine_tall', 8), M.ken('machine_generatorLarge', 5)],
  agricultural: [M.ken('hangar_roundGlass', 7), M.base('roofmodule_solarpanels', 5), M.ken('hangar_roundA', 6)],
  science: [M.ken('satelliteDish_large', 7), M.ken('satelliteDish_detailed', 5), M.ken('machine_wireless', 4)],
  spaceport: [M.base('landingpad_large', 9), M.base('lander_A', 5), M.base('landingpad_small', 6), M.base('lander_B', 5)],
  military: [M.ken('turret_double', 4), M.ken('turret_single', 3.5), M.ken('hangar_largeA', 9), M.ken('hangar_largeB', 9)],
  admin: [M.tower('building_H_withoutBase', 12), M.tower('building_G_withoutBase', 11)],
};

const BUILDING_DISTRICT: Record<BuildingId, keyof typeof DISTRICT_MODELS> = {
  farm: 'agricultural', waterworks: 'industrial', mine: 'mining', power: 'energy', harvester: 'industrial', foundry: 'industrial',
  fabricator: 'industrial', consumer: 'commercial', lab: 'science', admin: 'admin', tradehub: 'commercial', shipyard: 'military',
  spaceport: 'spaceport', housing: 'residential', defense: 'military',
};

type PieceProps = { m: ModelRef; position: [number, number, number]; rotation: number; scale?: number };
function KenneyPiece({ m, position, rotation, scale = 1 }: PieceProps) {
  const obj = useKenney(m.name, m.size * scale);
  return <primitive object={obj} position={position} rotation={[0, rotation, 0]} />;
}
function GltfPiece({ m, position, rotation, scale = 1 }: PieceProps) {
  const obj = useModel(`${m.kind === 'kk' ? 'colony' : 'city'}/${m.name}.glb`, m.size * scale);
  return <primitive object={obj} position={position} rotation={[0, rotation, 0]} />;
}
function Piece(props: PieceProps & { stack?: number }) {
  if (props.m.kind === 'ken') return <KenneyPiece {...props} />;
  const n = props.stack ?? 1;
  if (n <= 1) return <GltfPiece {...props} />;
  const h = props.m.size * (props.scale ?? 1) * 0.92;
  return <>{Array.from({ length: n }, (_, i) => <GltfPiece key={i} {...props} position={[props.position[0], i * h * 0.62, props.position[2]]} rotation={props.rotation + (i % 2) * Math.PI} />)}</>;
}

interface Plot { m: ModelRef; x: number; z: number; rot: number; scale: number; stack: number }

function layoutCity(p: Planet): Plot[] {
  const rng = new Rng(p.id * 7919 + 13);
  const pop = planetPop(p);
  // how many plots each district gets: log-scaled building levels
  const counts = new Map<string, number>();
  for (const [b, n] of Object.entries(p.buildings) as [BuildingId, number][]) {
    const d = BUILDING_DISTRICT[b];
    counts.set(d, (counts.get(d) ?? 0) + n);
  }
  const dense = p.type === 'metropolis' ? 2.2 : 1;
  const plotsFor = (d: string) => Math.round(Math.min(d === 'residential' || d === 'commercial' ? 26 * dense : 22, (1 + Math.log2(1 + (counts.get(d) ?? 0)) * 3.2) * (d === 'residential' || d === 'commercial' ? dense : 1)));
  const plots: Plot[] = [];
  const used = new Set<string>();
  const cell = 11;
  // rings: admin+commercial at the core, residential around, then industry/energy/agri, spaceport & military at edge
  const order: [string, number, number][] = [
    ['admin', 0, 1], ['commercial', 1, 3], ['residential', 2, 5], ['science', 3, 5], ['industrial', 5, 8],
    ['energy', 6, 9], ['mining', 7, 10], ['agricultural', 7, 11], ['military', 8, 11], ['spaceport', 9, 12],
  ];
  const tall = Math.min(1.6, 0.8 + Math.log10(1 + pop) * 0.3);
  for (const [d, r0, r1] of order) {
    const n = d === 'admin' ? ((counts.get('admin') ?? 0) > 0 ? 1 + Math.min(2, Math.floor((counts.get('admin') ?? 0) / 4)) : 0) : plotsFor(d);
    if (!(counts.get(d) ?? 0) && d !== 'residential') continue;
    let placed = 0, guard = 0;
    while (placed < n && guard++ < 400) {
      const r = rng.range(r0, r1), a = rng.range(0, Math.PI * 2);
      const gx = Math.round((Math.cos(a) * r)), gz = Math.round((Math.sin(a) * r));
      const k = `${gx},${gz}`;
      if (used.has(k) || (Math.abs(gx) % 4 === 0) || (Math.abs(gz) % 4 === 0 && d !== 'spaceport')) continue; // leave avenues
      used.add(k);
      const models = DISTRICT_MODELS[d];
      const isTower = d === 'residential' || d === 'commercial' || d === 'admin';
      // skyscrapers: stack facade modules; the denser and more central, the taller
      const maxStack = Math.max(1, Math.round(Math.log10(1 + pop) * (p.type === 'metropolis' ? 1.6 : 0.9)));
      const stack = isTower ? Math.max(1, Math.round(maxStack * (1 - r / 7) + rng.range(-0.5, 1.2))) : 1;
      plots.push({ m: models[rng.int(0, models.length - 1)], x: gx * cell, z: gz * cell, rot: (rng.int(0, 3) * Math.PI) / 2, scale: isTower ? tall * rng.range(0.85, 1.15) : 1, stack });
      placed++;
    }
  }
  return plots;
}

// Ground surfaces for the city level (tinted real planet textures).
const GROUND: Partial<Record<Planet['type'], [string, [number, number, number]]>> = {
  terran: ['rock_ceres', [0.55, 0.7, 0.45]], forest: ['rock_ceres', [0.4, 0.62, 0.36]], agricultural: ['arid_makemake', [0.85, 0.85, 0.55]],
  ocean: ['ice_haumea', [0.6, 0.72, 0.62]], metropolis: ['barren_grey', [0.55, 0.55, 0.58]], industrial: ['barren_grey', [0.6, 0.52, 0.45]],
};
function Ground({ planet }: { planet: Planet }) {
  const g = GROUND[planet.type];
  const tex = useTexture(TEX.planet(g ? g[0] : planetTexName(planet)));
  const t = useMemo(() => { const c = tex.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(3, 3); c.colorSpace = THREE.SRGBColorSpace; c.needsUpdate = true; return c; }, [tex]);
  const look = PLANET_LOOK[planet.type];
  const tint = g ? new THREE.Color(...g[1]) : new THREE.Color(look.tint[0] * 0.8, look.tint[1] * 0.8, look.tint[2] * 0.8);
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[420, 96]} />
        <meshStandardMaterial map={t} color={tint} roughness={0.95} />
      </mesh>
      {/* avenues: code-drawn street grid overlay */}
      <gridHelper args={[264, 6, '#4a5a6e', '#2e3946']} position={[0, 0.05, 0]} />
    </>
  );
}

function Traffic({ count, seed }: { count: number; seed: number }) {
  return <>{Array.from({ length: count }, (_, i) => <Speeder key={i} i={i} seed={seed} />)}</>;
}
function Speeder({ i, seed }: { i: number; seed: number }) {
  const model = useKenney(i % 3 === 0 ? 'craft_cargoA' : i % 3 === 1 ? 'craft_speederA' : 'craft_racer', 3);
  const ref = useRef<THREE.Group>(null!);
  const rng = useMemo(() => new Rng(seed + i * 31), [seed, i]);
  const r = useMemo(() => rng.range(30, 110), [rng]);
  const h = useMemo(() => rng.range(18, 40), [rng]);
  const sp = useMemo(() => rng.range(0.15, 0.35) * (i % 2 ? 1 : -1), [rng, i]);
  useFrame(({ clock }) => {
    const a = clock.elapsedTime * sp + i;
    ref.current.position.set(Math.cos(a) * r, h + Math.sin(a * 2) * 2, Math.sin(a) * r);
    ref.current.rotation.y = -a + (sp > 0 ? Math.PI : 0);
  });
  return <group ref={ref}><primitive object={model} /></group>;
}

export function CityView() {
  const game = useStore((s) => s.game);
  const planetId = useStore((s) => s.planetId);
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera } = useThree();
  const fly = useRef(0);
  useEffect(() => { fly.current = 0; }, [planetId]);
  useFrame((_, dt) => {
    if (fly.current >= 1) return;
    fly.current = Math.min(1, fly.current + dt * 0.45);
    const e = 1 - Math.pow(1 - fly.current, 3);
    camera.position.lerpVectors(new THREE.Vector3(40, 520, 420), new THREE.Vector3(120, 85, 150), e);
    controls.current?.target.set(0, 8, 0);
    controls.current?.update();
  });
  const planet = game && planetId !== null ? game.planets[planetId] : null;
  const key = planet ? JSON.stringify(planet.buildings) : '';
  const plots = useMemo(() => (planet ? layoutCity(planet) : []), [planetId, key]);
  if (!planet) return null;
  const look = PLANET_LOOK[planet.type];
  const sky = new THREE.Color(look.atmo[0] * 0.35 + 0.03, look.atmo[1] * 0.35 + 0.03, look.atmo[2] * 0.35 + 0.05);
  return (
    <>
      <color attach="background" args={[sky]} />
      <fog attach="fog" args={[sky, 220, 900]} />
      <Skybox brightness={0.25} />
      <hemisphereLight args={[new THREE.Color(...look.atmo), new THREE.Color('#222222'), 0.7]} />
      <directionalLight position={[160, 220, 90]} intensity={2.2} castShadow shadow-mapSize={[1024, 1024]} shadow-camera-left={-200} shadow-camera-right={200} shadow-camera-top={200} shadow-camera-bottom={-200} />
      <Suspense fallback={null}>
        <Ground planet={planet} />
        {plots.map((pl, i) => <Piece key={`${i}-${pl.m.kind}-${pl.m.name}`} m={pl.m} position={[pl.x, 0, pl.z]} rotation={pl.rot} scale={pl.scale} stack={pl.stack} />)}
        <Traffic count={Math.min(10, 2 + Math.floor(Math.log2(1 + planetPop(planet))))} seed={planet.id} />
      </Suspense>
      <OrbitControls ref={controls} makeDefault enableDamping minDistance={30} maxDistance={520} maxPolarAngle={Math.PI * 0.45} target={[0, 8, 0]} />
    </>
  );
}
