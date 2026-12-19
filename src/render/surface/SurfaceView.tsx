// The planetary surface: sculpted terrain, atmospheric sky with day/night,
// water, weather, a city planned from the simulation, living traffic and
// starships landing at the spaceport.
import * as THREE from 'three';
import { Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { Html, OrbitControls, useGLTF, useTexture } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js';
import { useStore } from '../../game/store';
import type { GameState, Planet } from '../../sim/types';
import { A, TEX, useShip } from '../assets';
import { STAR_COLORS } from '../materials';
import { PlanetBody, planetTexName } from '../Planet';
import { BIOMES, makeTerrain, type Biome, type RGB } from './biomes';
import { Instances } from './Instances';
import { KK, TILE, cityRadiusFor, planCity, type Plan } from './layout';

// ---------------------------------------------------------------------------
// shared clock (HUD reads/writes it)
export const surfaceClock = { t: 0.36, auto: true, dayLength: 300, cinematic: false, labels: true };
(globalThis as unknown as { __surfaceClock: typeof surfaceClock }).__surfaceClock = surfaceClock;

const KEN_SIZE: Record<string, number> = {
  hangar_largeA: 26, hangar_largeB: 26, hangar_roundGlass: 14, hangar_roundA: 14, satelliteDish_large: 16, satelliteDish_detailed: 9,
  machine_wireless: 7, turret_double: 8, turret_single: 6, craft_miner: 8, craft_cargoA: 7, craft_cargoB: 7, craft_speederA: 4.5, craft_speederB: 4.5, craft_racer: 4.5,
};
function natHeight(n: string) {
  if (n.startsWith('tree_pineTall')) return 19;
  if (n.startsWith('tree_palm')) return 13;
  if (n.startsWith('tree_')) return n.includes('fat') || n.includes('blocks') ? 10 : 12.5;
  if (n.startsWith('plant_bushLarge')) return 4; if (n.startsWith('plant_')) return 2.6;
  if (n.startsWith('grass')) return 1.5; if (n.startsWith('flower')) return 1.1;
  if (n.startsWith('rock_tall') || n.startsWith('stone_tall')) return 11; if (n.startsWith('rock_') || n.startsWith('stone_')) return 5;
  if (n === 'cactus_tall') return 7; if (n === 'cactus_short') return 3.5;
  if (n.startsWith('crops_corn') || n.startsWith('crops_bamboo')) return 3.6; if (n.startsWith('crops')) return 2;
  if (n.startsWith('mushroom')) return 9; if (n === 'statue_obelisk') return 15; if (n.startsWith('log')) return 2; if (n.startsWith('stump')) return 1.6;
  return 4;
}

const nightMaterials = new Set<THREE.MeshStandardMaterial>();

function normaliseHeight(obj: THREE.Object3D, target: number, byMax = false) {
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  const s = target / Math.max(1e-6, byMax ? Math.max(size.x, size.y, size.z) : size.y);
  obj.scale.multiplyScalar(s);
  const b2 = new THREE.Box3().setFromObject(obj);
  const c = b2.getCenter(new THREE.Vector3());
  obj.position.set(-c.x, -b2.min.y, -c.z);
  const g = new THREE.Group(); g.add(obj); return g;
}

function GltfKey({ path, matrices, night }: { path: string; matrices: THREE.Matrix4[]; night: boolean }) {
  const gltf = useGLTF(`${A}${path}.glb`, false, true);
  const proto = useMemo(() => {
    const root = gltf.scene.clone(true);
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = (m.material as THREE.MeshStandardMaterial).clone();
      mat.roughness = 0.8;
      if (night && mat.map) { mat.emissiveMap = mat.map; mat.emissive = new THREE.Color('#ffd7a0'); mat.emissiveIntensity = 0; nightMaterials.add(mat); }
      m.material = mat;
    });
    const g = new THREE.Group(); g.add(root); return g;
  }, [gltf, night]);
  return <Instances proto={proto} matrices={matrices} />;
}

function DaeKey({ path, size, byMax, matrices, shadow = true }: { path: string; size: number; byMax: boolean; matrices: THREE.Matrix4[]; shadow?: boolean }) {
  const dae = useLoader(ColladaLoader, `${A}${path}.dae`);
  const proto = useMemo(() => normaliseHeight(dae.scene.clone(true), size, byMax), [dae, size, byMax]);
  return <Instances proto={proto} matrices={matrices} castShadow={shadow} />;
}

function PlanItems({ plan }: { plan: Plan }) {
  return (
    <>
      {[...plan.items.entries()].map(([key, mats]) => {
        const [kind, name] = key.split(':');
        if (kind === 'city' || kind === 'colony') return <GltfKey key={key} path={`${kind}/${name}`} matrices={mats} night={kind === 'city' && name.startsWith('building')} />;
        if (kind === 'ken') return <DaeKey key={key} path={`kenney/${name}`} size={KEN_SIZE[name] ?? 8} byMax matrices={mats} />;
        return <DaeKey key={key} path={`nature/${name}`} size={natHeight(name)} byMax={false} matrices={mats} shadow={!name.startsWith('grass') && !name.startsWith('flower') && !name.startsWith('crops')} />;
      })}
    </>
  );
}

// ---------------------------------------------------------------------------
// sky
const skyVert = /* glsl */ `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }`;
const skyFrag = /* glsl */ `
  uniform vec3 zenith, horizon, sunset, nightZ, nightH, sunDir, sunColor; uniform float day, dusk, cloudAmt, time, airless;
  uniform sampler2D stars; uniform sampler2D clouds;
  varying vec3 vDir;
  void main(){
    vec3 d = normalize(vDir);
    float up = max(d.y, 0.0);
    vec3 dayCol = mix(horizon, zenith, pow(up, 0.45));
    float sunFacing = pow(max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(sunDir.x, 0.0, sunDir.z))), 0.0), 3.0);
    dayCol = mix(dayCol, sunset, dusk * (1.0 - pow(up, 0.35)) * (0.35 + 0.65 * sunFacing));
    vec3 nightCol = mix(nightH, nightZ, pow(up, 0.5));
    vec3 col = mix(nightCol, dayCol, day);
    if (d.y < 0.0) col = mix(col, col * 0.55, min(1.0, -d.y * 4.0));
    float u = atan(d.z, d.x) / 6.2831853 + 0.5; float v = acos(clamp(d.y, -1.0, 1.0)) / 3.14159265;
    vec3 st = texture2D(stars, vec2(u, 1.0 - v)).rgb;
    col += st * st * 2.2 * (1.0 - day * (1.0 - airless)) * smoothstep(-0.05, 0.15, d.y);
    float sd = max(dot(d, sunDir), 0.0);
    col += sunColor * (pow(sd, 900.0) * 30.0 + pow(sd, 60.0) * 0.6 * (1.0 - airless * 0.6) + pow(sd, 6.0) * 0.18 * day * (1.0 - airless));
    if (cloudAmt > 0.0 && d.y > 0.0) {
      vec2 cuv = d.xz / (d.y + 0.18) * 0.18 + vec2(time * 0.0012, time * 0.0004);
      float c = texture2D(clouds, cuv).r;
      c = smoothstep(0.35, 0.85, c) * cloudAmt * smoothstep(0.0, 0.25, d.y);
      vec3 cc = mix(vec3(0.08, 0.09, 0.12), mix(vec3(1.0), sunset * 1.2, dusk * 0.7), day);
      col = mix(col, cc, c);
    }
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }`;

function Sky({ biome, uniforms }: { biome: Biome; uniforms: Record<string, THREE.IUniform> }) {
  const [stars, clouds] = useTexture([TEX.sky, TEX.clouds]);
  clouds.wrapS = clouds.wrapT = THREE.RepeatWrapping;
  stars.colorSpace = THREE.SRGBColorSpace;
  const mat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: Object.assign(uniforms, { stars: { value: stars }, clouds: { value: clouds }, cloudAmt: { value: biome.clouds }, airless: { value: biome.airless ? 1 : 0 } }),
    vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, fog: false,
  }), [stars, clouds, biome, uniforms]);
  return <mesh material={mat} renderOrder={-100} frustumCulled={false}><sphereGeometry args={[6000, 48, 24]} /></mesh>;
}

// ---------------------------------------------------------------------------
// terrain
function Terrain({ biome, height, planet, sun }: { biome: Biome; height: (x: number, z: number) => number; planet: Planet; sun: { night: { value: number } } }) {
  const texs = useTexture([...biome.ground.map((g) => `${A}textures/ground/${g}.png`), TEX.planet(biome.macro), TEX.star]);
  for (const t of texs) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; }
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(2600, 2600, 260, 260);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)));
    g.computeVertexNormals();
    return g;
  }, [height]);
  const mat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.96, metalness: 0 });
    const u = {
      tA: { value: texs[0] }, tB: { value: texs[1] }, tC: { value: texs[2] }, tMacro: { value: texs[3] }, tLava: { value: texs[4] },
      cA: { value: new THREE.Vector3(...biome.tints[0]) }, cB: { value: new THREE.Vector3(...biome.tints[1]) }, cC: { value: new THREE.Vector3(...biome.tints[2]) },
      snowH: { value: biome.snow ?? 1e5 }, lava: { value: biome.lava ? 1 : 0 }, night: sun.night,
    };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * normal);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vWPos; varying vec3 vWN;
          uniform sampler2D tA, tB, tC, tMacro, tLava; uniform vec3 cA, cB, cC; uniform float snowH, lava, night;`)
        .replace('#include <map_fragment>', `
          vec2 p = vWPos.xz;
          vec3 macro = texture2D(tMacro, p / 1100.0 + 0.37).rgb;
          float m = dot(macro, vec3(0.333));
          vec3 a = mix(texture2D(tA, p / 7.0).rgb, texture2D(tA, p / 23.0 + 0.5).rgb, 0.5) * cA;
          vec3 b = mix(texture2D(tB, p / 9.0).rgb, texture2D(tB, p / 31.0).rgb, 0.5) * cB;
          vec3 c = mix(texture2D(tC, p / 6.0).rgb, texture2D(tC, p / 19.0).rgb, 0.5) * cC;
          float slope = 1.0 - clamp(vWN.y, 0.0, 1.0);
          float wB = smoothstep(0.35, 0.65, m + vWPos.y * 0.004);
          float wC = smoothstep(0.12, 0.32, slope);
          vec3 col = mix(mix(a, b, wB), c, wC);
          col *= 0.75 + 0.5 * m;
          float snow = smoothstep(snowH - 8.0, snowH + 8.0, vWPos.y + (m - 0.5) * 30.0) * (1.0 - smoothstep(0.35, 0.6, slope));
          col = mix(col, vec3(0.92, 0.95, 1.0), snow);
          diffuseColor.rgb *= col;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          if (lava > 0.5) {
            float l = texture2D(tLava, p / 140.0).r * 0.6 + texture2D(tLava, p / 47.0).g * 0.4;
            float crack = smoothstep(0.66, 0.82, l) * (1.0 - smoothstep(10.0, 40.0, vWPos.y + 20.0)) ;
            totalEmissiveRadiance += vec3(1.0, 0.32, 0.06) * crack * (1.2 + night * 2.5);
          }`);
    };
    return m;
  }, [texs, biome, sun.night]);
  void planet;
  return <mesh geometry={geo} material={mat} receiveShadow />;
}

function Water({ level, color }: { level: number; color: RGB }) {
  const bump = useTexture(TEX.clouds);
  const tex = useMemo(() => { const t = bump.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(40, 40); t.needsUpdate = true; return t; }, [bump]);
  useFrame((_, dt) => { tex.offset.x += dt * 0.004; tex.offset.y += dt * 0.0025; });
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, level, 0]} receiveShadow>
      <planeGeometry args={[6000, 6000]} />
      <meshStandardMaterial color={new THREE.Color(...color)} roughness={0.12} metalness={0.25} bumpMap={tex} bumpScale={0.6} transparent opacity={0.9} />
    </mesh>
  );
}

// ---------------------------------------------------------------------------
// atmosphere: weather particles and lamp glows (Kenney particle textures)
function Weather({ kind }: { kind: NonNullable<Biome['weather']> }) {
  const tex = useTexture(TEX.fx(kind === 'dust' ? 'smoke_01' : kind === 'embers' ? 'spark_05' : kind === 'spores' ? 'light_03' : 'circle_05'));
  const N = kind === 'dust' ? 260 : kind === 'spores' ? 300 : 1400;
  const ref = useRef<THREE.Points>(null!);
  const { camera } = useThree();
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) p.set([(Math.random() - 0.5) * 500, Math.random() * 260, (Math.random() - 0.5) * 500], i * 3);
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    return g;
  }, [N]);
  const cfg = {
    snow: { color: '#ffffff', size: 1.6, vy: -9, drift: 3, op: 0.9 }, dust: { color: '#d9b48a', size: 60, vy: -1, drift: 14, op: 0.12 },
    embers: { color: '#ff7a30', size: 2.4, vy: 6, drift: 2, op: 1 }, ash: { color: '#9a948c', size: 1.4, vy: -3, drift: 4, op: 0.7 }, spores: { color: '#c8ff9a', size: 2.2, vy: 0.6, drift: 1.5, op: 0.8 },
  }[kind];
  useFrame(({ clock }, dt) => {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < N; i++) {
      let y = pos.getY(i) + cfg.vy * dt;
      let x = pos.getX(i) + Math.sin(clock.elapsedTime * 0.5 + i) * cfg.drift * dt + cfg.drift * 0.4 * dt;
      if (y < 0) y += 260; if (y > 260) y -= 260;
      if (x > 250) x -= 500;
      pos.setXY(i, x, y);
    }
    pos.needsUpdate = true;
    ref.current.position.set(camera.position.x, 0, camera.position.z);
  });
  return (
    <points ref={ref} geometry={geo} frustumCulled={false}>
      <pointsMaterial map={tex} color={cfg.color} size={cfg.size} transparent opacity={cfg.op} depthWrite={false} blending={kind === 'dust' ? THREE.NormalBlending : THREE.AdditiveBlending} sizeAttenuation />
    </points>
  );
}

function LampGlows({ points, night }: { points: THREE.Vector3[]; night: { value: number } }) {
  const tex = useTexture(TEX.fx('light_01'));
  const geo = useMemo(() => new THREE.BufferGeometry().setFromPoints(points), [points]);
  const mat = useRef<THREE.PointsMaterial>(null!);
  useFrame(() => { if (mat.current) mat.current.opacity = Math.max(0, night.value) * 0.9; });
  if (!points.length) return null;
  return <points geometry={geo}><pointsMaterial ref={mat} map={tex} color="#ffcf8a" size={9} transparent depthWrite={false} blending={THREE.AdditiveBlending} sizeAttenuation /></points>;
}

// ---------------------------------------------------------------------------
// traffic
function CarTraffic({ plan }: { plan: Plan }) {
  const models = ['car_sedan', 'car_taxi', 'car_hatchback', 'car_stationwagon', 'car_police'];
  return <>{models.map((m, i) => <CarModel key={m} name={m} plan={plan} seed={i} count={m === 'car_police' ? 3 : Math.min(26, 4 + plan.roadLines.length * 2)} />)}</>;
}
function CarModel({ name, plan, seed, count }: { name: string; plan: Plan; seed: number; count: number }) {
  const gltf = useGLTF(`${A}city/${name}.glb`, false, true);
  const parts = useMemo(() => {
    const root = gltf.scene.clone(true); root.updateMatrixWorld(true);
    const out: { mesh: THREE.InstancedMesh; local: THREE.Matrix4 }[] = [];
    root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { const im = new THREE.InstancedMesh(m.geometry, m.material, count); im.castShadow = true; im.frustumCulled = false; out.push({ mesh: im, local: m.matrixWorld.clone() }); } });
    return out;
  }, [gltf, count]);
  const cars = useMemo(() => Array.from({ length: count }, (_, i) => {
    const line = plan.roadLines[(i * 7 + seed * 3) % Math.max(1, plan.roadLines.length)];
    return { line, t: ((i * 0.37 + seed * 0.13) % 1), dir: i % 2 ? 1 : -1, speed: 10 + ((i * 13) % 7) };
  }), [plan, count, seed]);
  const m4 = useMemo(() => new THREE.Matrix4(), []);
  const tmp = useMemo(() => new THREE.Matrix4(), []);
  useFrame((_, dt) => {
    cars.forEach((c, i) => {
      if (!c.line) return;
      const len = c.line.to - c.line.from;
      c.t = (c.t + (c.dir * c.speed * dt) / Math.max(1, len) + 1) % 1;
      const along = c.line.from + c.t * len;
      const lane = c.dir * 1.6;
      const x = c.line.axis === 'z' ? c.line.c + lane : along;
      const z = c.line.axis === 'z' ? along : c.line.c - lane;
      const rot = c.line.axis === 'z' ? (c.dir > 0 ? 0 : Math.PI) : c.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      m4.compose(new THREE.Vector3(x, 0.95, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, 0)), new THREE.Vector3(KK, KK, KK));
      for (const p of parts) p.mesh.setMatrixAt(i, tmp.multiplyMatrices(m4, p.local));
    });
    for (const p of parts) p.mesh.instanceMatrix.needsUpdate = true;
  });
  return <>{parts.map((p, i) => <primitive key={i} object={p.mesh} />)}</>;
}

function Flyer({ i, radius }: { i: number; radius: number }) {
  const names = ['craft_speederA', 'craft_speederB', 'craft_racer', 'craft_cargoA', 'craft_cargoB'];
  const dae = useLoader(ColladaLoader, `${A}kenney/${names[i % names.length]}.dae`);
  const obj = useMemo(() => normaliseHeight(dae.scene.clone(true), KEN_SIZE[names[i % names.length]], true), [dae]);
  const ref = useRef<THREE.Group>(null!);
  const r = radius * (0.35 + ((i * 0.37) % 0.6)), h = 26 + (i % 4) * 9, sp = (0.08 + (i % 3) * 0.04) * (i % 2 ? 1 : -1);
  useFrame(({ clock }) => {
    const a = clock.elapsedTime * sp + i * 1.9;
    ref.current.position.set(Math.cos(a) * r, h + Math.sin(a * 3) * 1.5, Math.sin(a) * r);
    ref.current.rotation.y = -a + (sp > 0 ? Math.PI : 0);
  });
  return <group ref={ref}><primitive object={obj} /></group>;
}

function LandingShip({ hull, variant, pad, phase }: { hull: string; variant: string; pad: THREE.Vector3; phase: number }) {
  const model = useShip(hull, variant);
  const ref = useRef<THREE.Group>(null!);
  useFrame(({ clock }) => {
    const T = 34, t = (clock.elapsedTime + phase) % T;
    let y: number, vis = true;
    if (t < 10) y = 420 * Math.pow(1 - t / 10, 2.2);
    else if (t < 18) y = 0;
    else if (t < 28) y = 420 * Math.pow((t - 18) / 10, 2.2);
    else { y = 500; vis = false; }
    ref.current.visible = vis;
    ref.current.position.set(pad.x, pad.y + 4 + y, pad.z);
    ref.current.rotation.y = phase;
  });
  return <group ref={ref}><primitive object={model} scale={16} /></group>;
}

function SkyBodies({ game, planet, sunDir }: { game: GameState; planet: Planet; sunDir: THREE.Vector3 }) {
  const sys = game.stars[planet.starId].planetIds.map((id) => game.planets[id]);
  const giant = sys.find((p) => p.type === 'gas' && p.id !== planet.id);
  const sunPos = useMemo(() => sunDir.clone().multiplyScalar(1e5), [sunDir]);
  const moonTex = useTexture(TEX.planet('barren_moon'));
  return (
    <group>
      {giant && (
        <group position={[-2600, 900, -3600]}>
          <PlanetBody planet={giant} radius={700} sunPos={sunPos} segments={64} clouds={false} spin={0.002} atmoScale={1.03} atmoStrength={0.5} />
        </group>
      )}
      {planet.moons.slice(0, 2).map((m, i) => (
        <mesh key={i} position={[1800 + i * 900, 1100 - i * 400, -3000 + i * 1200]}>
          <sphereGeometry args={[110 + m.size * 300, 48, 24]} />
          <meshStandardMaterial map={moonTex} roughness={1} fog={false} />
        </mesh>
      ))}
    </group>
  );
}

// ---------------------------------------------------------------------------
export function SurfaceView() {
  const game = useStore((s) => s.game);
  const planetId = useStore((s) => s.planetId);
  const quality = useStore((s) => s.settings.quality);
  const planet = game && planetId !== null ? game.planets[planetId] : null;
  if (!game || !planet) return null;
  return <Surface key={planet.id} game={game} planet={planet} quality={quality} />;
}

function Surface({ game, planet, quality }: { game: GameState; planet: Planet; quality: 'low' | 'medium' | 'high' }) {
  const biome = BIOMES[planet.type];
  const { radius } = cityRadiusFor(planet);
  const terrain = useMemo(() => makeTerrain(planet.id * 131 + 7, biome, radius), [planet.id, radius]);
  const bkey = JSON.stringify(planet.buildings) + Math.round(Math.log2(1 + planet.pops.workers.size));
  const density = quality === 'low' ? 0.35 : quality === 'medium' ? 0.7 : 1.1;
  const plan = useMemo(() => planCity(planet, biome, terrain.height, biome.water, density), [bkey, density]);
  const owner = planet.ownerId !== null ? game.civs[planet.ownerId] : null;
  const starColor = new THREE.Color(STAR_COLORS[game.stars[planet.starId].cls]);

  const uniforms = useMemo(() => ({
    zenith: { value: new THREE.Vector3(...biome.sky.zenith) }, horizon: { value: new THREE.Vector3(...biome.sky.horizon) }, sunset: { value: new THREE.Vector3(...biome.sky.sunset) },
    nightZ: { value: new THREE.Vector3(0.004, 0.008, 0.02) }, nightH: { value: new THREE.Vector3(0.02, 0.035, 0.06) },
    sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunColor: { value: new THREE.Vector3(starColor.r, starColor.g, starColor.b) },
    day: { value: 1 }, dusk: { value: 0 }, time: { value: 0 },
  }), [planet.id]);
  const night = useMemo(() => ({ value: 0 }), []);
  const sunRef = useRef<THREE.DirectionalLight>(null!);
  const hemiRef = useRef<THREE.HemisphereLight>(null!);
  const { scene, camera } = useThree();
  const controls = useRef<OrbitControlsImpl>(null);
  const fog = useMemo(() => new THREE.FogExp2(0x000000, biome.fog * 0.5), [biome]);
  useEffect(() => { scene.fog = fog; return () => { scene.fog = null; }; }, [fog, scene]);
  const fly = useRef(0);
  const horizonCol = useMemo(() => new THREE.Color(), []);
  const sunsetCol = useMemo(() => new THREE.Color(...biome.sky.sunset), [biome]);

  useFrame((_, dt) => {
    // time of day
    if (surfaceClock.auto) surfaceClock.t = (surfaceClock.t + dt / surfaceClock.dayLength) % 1;
    const t = surfaceClock.t;
    const el = Math.sin((t - 0.25) * Math.PI * 2);
    const az = t * Math.PI * 2 + 0.6;
    const dir = uniforms.sunDir.value.set(Math.cos(az) * Math.cos(el * 1.2), el, Math.sin(az) * Math.cos(el * 1.2)).normalize();
    const day = THREE.MathUtils.smoothstep(el, -0.12, 0.18);
    const dusk = Math.max(0, 1 - Math.abs(el) * 3.2);
    uniforms.day.value = day; uniforms.dusk.value = dusk; uniforms.time.value += dt;
    night.value = 1 - THREE.MathUtils.smoothstep(el, -0.08, 0.1);
    for (const m of nightMaterials) m.emissiveIntensity = night.value * 0.24;
    const s = sunRef.current;
    if (s) {
      const lit = Math.max(0, el);
      s.position.copy(dir).multiplyScalar(500).add(new THREE.Vector3(0, 0, 0));
      s.intensity = (biome.airless ? 3.4 : 2.8) * THREE.MathUtils.smoothstep(el, -0.05, 0.12) + 0.0;
      s.color.copy(starColor).lerp(sunsetCol, dusk * 0.6 * (biome.airless ? 0 : 1));
      if (lit <= 0) { s.position.set(-dir.x * 500, 400, -dir.z * 500); s.intensity = 0.35; s.color.set('#8aa4d6'); }
    }
    const h = hemiRef.current;
    if (h) {
      h.intensity = biome.airless ? 0.08 + day * 0.15 : 0.18 + day * 0.75;
      h.color.setRGB(...(biome.sky.zenith as RGB)).lerp(new THREE.Color(0.1, 0.12, 0.2), 1 - day);
    }
    horizonCol.setRGB(...(biome.sky.horizon as RGB)).lerp(sunsetCol, dusk * 0.5).lerp(new THREE.Color(0.02, 0.035, 0.06), 1 - day);
    fog.color.copy(horizonCol);
    // camera: intro flight, cinematic orbit, keep above ground
    if (fly.current < 1) {
      fly.current = Math.min(1, fly.current + dt * 0.35);
      const e = 1 - Math.pow(1 - fly.current, 3);
      camera.position.lerpVectors(new THREE.Vector3(radius * 2.4, 420, radius * 2.8), new THREE.Vector3(radius * 0.8, 30 + radius * 0.14, radius * 0.95), e);
      controls.current?.target.set(0, 22, 0);
    }
    if (controls.current) {
      controls.current.autoRotate = surfaceClock.cinematic;
      controls.current.autoRotateSpeed = 0.35;
      controls.current.update();
    }
    const gh = terrain.height(camera.position.x, camera.position.z);
    if (camera.position.y < gh + 5) camera.position.y = gh + 5;
  });

  const ships = owner ? plan.pads.slice(0, 3) : [];
  return (
    <>
      <Sky biome={biome} uniforms={uniforms} />
      <directionalLight ref={sunRef} castShadow intensity={2.5} shadow-mapSize={quality === 'high' ? [4096, 4096] : quality === 'medium' ? [2048, 2048] : [1024, 1024]}
        shadow-camera-left={-radius * 1.6} shadow-camera-right={radius * 1.6} shadow-camera-top={radius * 1.6} shadow-camera-bottom={-radius * 1.6} shadow-camera-far={1400} shadow-bias={-0.0004} shadow-normalBias={0.6} />
      <hemisphereLight ref={hemiRef} args={['#88aaff', '#3a3226', 0.6]} />
      <Suspense fallback={null}>
        <SkyBodies game={game} planet={planet} sunDir={uniforms.sunDir.value} />
        <Terrain biome={biome} height={terrain.height} planet={planet} sun={{ night }} />
        {biome.water !== null && <Water level={biome.water} color={biome.waterColor} />}
        <PlanItems plan={plan} />
        <LampGlows points={plan.lights} night={night} />
        <CarTraffic plan={plan} />
        {Array.from({ length: Math.min(10, 2 + Math.floor(plan.G / 2)) }, (_, i) => <Flyer key={i} i={i} radius={radius} />)}
        {owner && ships.map((p, i) => <LandingShip key={i} hull={owner.hulls[i % 3]} variant={owner.shipVariant} pad={p} phase={i * 11} />)}
        {biome.weather && <Weather kind={biome.weather} />}
      </Suspense>
      <DistrictLabels plan={plan} />
      <OrbitControls ref={controls} makeDefault enableDamping dampingFactor={0.08} minDistance={22} maxDistance={1100} maxPolarAngle={Math.PI * 0.485} target={[0, 12, 0]} />
    </>
  );
}

function DistrictLabels({ plan }: { plan: Plan }) {
  const show = useRef(surfaceClock.labels);
  const [, force] = [0, () => {}];
  void force;
  useFrame(() => { show.current = surfaceClock.labels; });
  return (
    <>
      {plan.labels.map((l, i) => (
        <Html key={i} position={[l.x, l.y, l.z]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
          <div className="district-label" data-surface-label>{l.name}</div>
        </Html>
      ))}
    </>
  );
}

export { TILE, planetTexName };
