import * as THREE from 'three';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html, MapControls } from '@react-three/drei';
import type { MapControls as MapControlsImpl } from 'three-stdlib';
import { useStore } from '../game/store';
import type { Fleet, GameState } from '../sim/types';
import { Rng, hashSeed } from '../sim/rng';
import { SpritePoints, Skybox } from './common';
import { STAR_COLORS, STAR_SIZE } from './materials';
import { useShip } from './assets';
import { fleetRawPower } from '../sim/economy';
import { sfx } from '../game/audio';

const tmpColor = new THREE.Color();

function useStatic(game: GameState) {
  // Geometry that depends only on the generated galaxy (not on ownership).
  return useMemo(() => {
    const n = game.stars.length;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n);
    game.stars.forEach((s, i) => {
      pos.set([s.x, s.y, s.z], i * 3);
      tmpColor.set(STAR_COLORS[s.cls]);
      col.set([tmpColor.r * 1.4, tmpColor.g * 1.4, tmpColor.b * 1.4], i * 3);
      size[i] = 34 * STAR_SIZE[s.cls];
    });
    // galactic dust lanes along the arms (Kenney smoke sprites)
    const rng = new Rng(hashSeed(game.seed) ^ 0x5eed);
    const dust: number[] = [], dcol: number[] = [], dsize: number[] = [], drot: number[] = [];
    for (let i = 0; i < 900; i++) {
      const arm = rng.int(0, 3);
      const t = Math.pow(rng.next(), 0.85);
      const r = 120 + t * 900;
      const a = arm * (Math.PI / 2) + t * 4.4 + rng.gauss(0, 0.18);
      dust.push(Math.cos(a) * r + rng.gauss(0, 40), rng.gauss(-8, 10), Math.sin(a) * r + rng.gauss(0, 40));
      const warm = 1 - t;
      tmpColor.setHSL(0.62 - warm * 0.52 + rng.range(-0.04, 0.04), 0.35 + warm * 0.2, 0.3 + warm * 0.12);
      dcol.push(tmpColor.r, tmpColor.g, tmpColor.b);
      dsize.push(rng.range(140, 320) * (1.2 - t * 0.5));
      drot.push(rng.range(0, 6.28));
    }
    // nebulae
    const neb: number[] = [], ncol: number[] = [], nsize: number[] = [], nrot: number[] = [];
    for (const nb of game.nebulae) {
      for (let i = 0; i < 26; i++) {
        const a = rng.range(0, Math.PI * 2), r = Math.abs(rng.gauss(0, nb.radius * 0.45));
        neb.push(nb.x + Math.cos(a) * r, rng.gauss(0, 12), nb.z + Math.sin(a) * r);
        tmpColor.setHSL(((nb.hue + rng.range(-25, 25)) % 360) / 360, 0.8, 0.45);
        ncol.push(tmpColor.r, tmpColor.g, tmpColor.b);
        nsize.push(rng.range(nb.radius * 0.8, nb.radius * 1.8));
        nrot.push(rng.range(0, 6.28));
      }
    }
    const lanes: number[] = [];
    for (const s of game.stars) for (const l of s.lanes) if (l > s.id) { const o = game.stars[l]; lanes.push(s.x, s.y, s.z, o.x, o.y, o.z); }
    return {
      pos, col, size,
      dust: new Float32Array(dust), dcol: new Float32Array(dcol), dsize: new Float32Array(dsize), drot: new Float32Array(drot),
      neb: new Float32Array(neb), ncol: new Float32Array(ncol), nsize: new Float32Array(nsize), nrot: new Float32Array(nrot),
      lanes: new Float32Array(lanes),
    };
  }, [game.seed]);
}

function Territory({ game }: { game: GameState }) {
  const key = game.stars.map((s) => s.ownerId ?? '-').join(',');
  const data = useMemo(() => {
    const owned = game.stars.filter((s) => s.ownerId !== null);
    const pos = new Float32Array(owned.length * 3), col = new Float32Array(owned.length * 3), size = new Float32Array(owned.length);
    owned.forEach((s, i) => {
      pos.set([s.x, s.y - 4, s.z], i * 3);
      tmpColor.set(game.civs[s.ownerId!].color);
      col.set([tmpColor.r, tmpColor.g, tmpColor.b], i * 3);
      size[i] = 210;
    });
    // lanes: colour by owner
    const lc: number[] = [];
    for (const s of game.stars) for (const l of s.lanes) if (l > s.id) {
      const o = game.stars[l];
      const same = s.ownerId !== null && s.ownerId === o.ownerId;
      if (same) { tmpColor.set(game.civs[s.ownerId!].color); lc.push(tmpColor.r, tmpColor.g, tmpColor.b, tmpColor.r, tmpColor.g, tmpColor.b); }
      else lc.push(0.25, 0.32, 0.45, 0.25, 0.32, 0.45);
    }
    return { pos, col, size, lc: new Float32Array(lc) };
  }, [key]);
  return (
    <>
      <SpritePoints positions={data.pos} colors={data.col} sizes={data.size} texture="circle_05" opacity={0.32} />
      <LaneLines colors={data.lc} />
    </>
  );
}

function LaneLines({ colors }: { colors: Float32Array }) {
  const game = useStore((s) => s.game ?? s.preview)!;
  const st = useStatic(game);
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(st.lanes, 3));
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return g;
  }, [st.lanes, colors]);
  return (
    <lineSegments geometry={geo}>
      <lineBasicMaterial vertexColors transparent opacity={0.55} depthWrite={false} />
    </lineSegments>
  );
}

function StarPick({ game }: { game: GameState }) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const { select, go, setHover, fleetId, command } = useStore.getState();
  void fleetId;
  useEffect(() => {
    const m = new THREE.Matrix4();
    game.stars.forEach((s, i) => { m.makeTranslation(s.x, s.y, s.z); ref.current.setMatrixAt(i, m); });
    ref.current.instanceMatrix.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [game.seed]);
  return (
    <instancedMesh
      ref={ref}
      args={[undefined, undefined, game.stars.length]}
      onClick={(e) => { e.stopPropagation(); if (e.instanceId !== undefined) select({ starId: e.instanceId, planetId: null }); }}
      onDoubleClick={(e) => { e.stopPropagation(); if (e.instanceId !== undefined) go('system', { starId: e.instanceId, planetId: null }); }}
      onContextMenu={(e) => {
        e.stopPropagation(); e.nativeEvent.preventDefault();
        const fid = useStore.getState().fleetId;
        if (fid !== null && e.instanceId !== undefined) command({ type: 'moveFleet', fleetId: fid, starId: e.instanceId });
      }}
      onPointerOver={(e) => { e.stopPropagation(); if (e.instanceId !== undefined) { setHover(e.instanceId); document.body.style.cursor = 'pointer'; } }}
      onPointerOut={() => { setHover(null); document.body.style.cursor = ''; }}
    >
      <sphereGeometry args={[16, 8, 6]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
    </instancedMesh>
  );
}

function Labels({ game }: { game: GameState }) {
  const { camera } = useThree();
  const [zoomed, setZoomed] = useState(false);
  useFrame(() => { const z = camera.position.y < 900; if (z !== zoomed) setZoomed(z); });
  const hover = useStore((s) => s.hoverStar);
  const sel = useStore((s) => s.starId);
  const civLabels = useMemo(() => game.civs.filter((c) => c.alive).map((c) => {
    const owned = game.stars.filter((s) => s.ownerId === c.id);
    if (!owned.length) return null;
    const x = owned.reduce((a, s) => a + s.x, 0) / owned.length, z = owned.reduce((a, s) => a + s.z, 0) / owned.length;
    return { c, x, z, n: owned.length };
  }).filter(Boolean) as { c: GameState['civs'][number]; x: number; z: number; n: number }[], [game.tick, game.seed]);
  return (
    <>
      {!zoomed && civLabels.map(({ c, x, z, n }) => (
        <Html key={c.id} position={[x, 30, z]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
          <div className="civ-label" style={{ color: c.color, fontSize: `${Math.min(22, 11 + n * 0.5)}px` }}>{c.name}</div>
        </Html>
      ))}
      {game.stars.map((s) => {
        const show = zoomed || s.id === hover || s.id === sel || game.civs.some((c) => c.capitalStarId === s.id && c.alive);
        if (!show) return null;
        const owner = s.ownerId !== null ? game.civs[s.ownerId] : null;
        const isCap = owner?.capitalStarId === s.id;
        return (
          <Html key={s.id} position={[s.x, s.y - 18, s.z]} center zIndexRange={[4, 0]} style={{ pointerEvents: 'none' }}>
            <div className={`star-label ${s.id === sel ? 'sel' : ''}`} style={{ color: owner?.color ?? '#9fb2cc' }}>
              {isCap && <span className="cap">◆</span>}{s.name}
              {s.siege && <span className="siege"> ⚔</span>}
            </div>
          </Html>
        );
      })}
    </>
  );
}

function FleetModel({ fleet, game }: { fleet: Fleet; game: GameState }) {
  const civ = game.civs[fleet.civId];
  const cls = (fleet.ships.heavy ?? 0) > 0 ? 2 : (fleet.ships.medium ?? 0) > 0 ? 1 : 0;
  const model = useShip(civ.hulls[cls], civ.shipVariant);
  const ref = useRef<THREE.Group>(null!);
  const target = useMemo(() => new THREE.Vector3(), []);
  const selected = useStore((s) => s.fleetId === fleet.id);
  useFrame((_, dt) => {
    const a = game.stars[fleet.starId];
    const b = fleet.path.length ? game.stars[fleet.path[0]] : a;
    const t = fleet.path.length ? fleet.progress : 0;
    const off = ((fleet.id * 37) % 7) * 5 - 15;
    target.set(a.x + (b.x - a.x) * t + off, a.y + 22 + (fleet.id % 3) * 6, a.z + (b.z - a.z) * t + 14);
    if (ref.current.position.lengthSq() === 0) ref.current.position.copy(target);
    ref.current.position.lerp(target, Math.min(1, dt * 2));
    if (fleet.path.length) ref.current.lookAt(b.x, ref.current.position.y, b.z);
  });
  const scale = 16 + Math.min(16, Math.sqrt(fleetRawPower(fleet)) * 2);
  return (
    <group ref={ref} onClick={(e) => { e.stopPropagation(); useStore.getState().select({ fleetId: fleet.id, starId: fleet.starId }); sfx('engine'); }}>
      <primitive object={model} scale={scale} rotation={[0, Math.PI, 0]} />
      {selected && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -6, 0]}>
          <ringGeometry args={[scale * 0.7, scale * 0.8, 32]} />
          <meshBasicMaterial color={civ.color} transparent opacity={0.9} />
        </mesh>
      )}
    </group>
  );
}

function Selection({ game }: { game: GameState }) {
  const sel = useStore((s) => s.starId);
  const ref = useRef<THREE.Mesh>(null!);
  useFrame(({ clock }) => { if (ref.current) { ref.current.rotation.z = clock.elapsedTime * 0.6; const k = 1 + Math.sin(clock.elapsedTime * 3) * 0.06; ref.current.scale.setScalar(k); } });
  if (sel === null) return null;
  const s = game.stars[sel];
  return (
    <group position={[s.x, s.y, s.z]}>
      <mesh ref={ref} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[24, 27, 6]} />
        <meshBasicMaterial color="#7fe3ff" transparent opacity={0.85} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function Sieges({ game }: { game: GameState }) {
  return (
    <>
      {game.stars.filter((s) => s.siege).map((s) => (
        <mesh key={s.id} position={[s.x, s.y, s.z]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[30, 30 + 10 * s.siege!.progress, 32]} />
          <meshBasicMaterial color="#ff4040" transparent opacity={0.8} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </>
  );
}

function Core() {
  const ref = useRef<THREE.Group>(null!);
  useFrame((_, dt) => { ref.current.rotation.y += dt * 0.01; });
  const one = useMemo(() => ({ p: new Float32Array([0, 0, 0]), c: new Float32Array([1, 0.78, 0.55]), s: new Float32Array([1500]) }), []);
  const glow = useMemo(() => ({ p: new Float32Array([0, 0, 0]), c: new Float32Array([1, 0.9, 0.75]), s: new Float32Array([620]) }), []);
  return (
    <group ref={ref}>
      <SpritePoints positions={one.p} colors={one.c} sizes={one.s} texture="twirl_02" opacity={0.55} />
      <SpritePoints positions={glow.p} colors={glow.c} sizes={glow.s} texture="light_02" opacity={0.9} />
    </group>
  );
}

function CameraIntro({ attract }: { attract: boolean }) {
  const { camera } = useThree();
  const t0 = useRef(0);
  useEffect(() => { t0.current = 0; camera.position.set(0, 2600, 2600); }, [camera]);
  useFrame((_, dt) => {
    t0.current += dt;
    if (attract) {
      const a = t0.current * 0.05;
      camera.position.set(Math.sin(a) * 1500, 900 + Math.sin(t0.current * 0.1) * 150, Math.cos(a) * 1500);
      camera.lookAt(0, 0, 0);
    }
  });
  return null;
}

export function GalaxyView({ attract = false }: { attract?: boolean }) {
  const game = useStore((s) => s.game ?? s.preview);
  const controls = useRef<MapControlsImpl>(null);
  const { camera } = useThree();
  const starId = useStore((s) => s.starId);
  // fly-in on enter
  const fly = useRef({ t: 0, from: new THREE.Vector3(), to: new THREE.Vector3(), target: new THREE.Vector3() });
  useEffect(() => {
    if (attract || !game) return;
    const s = starId !== null ? game.stars[starId] : game.stars[game.civs[game.playerCivId].capitalStarId];
    fly.current = { t: 0, from: new THREE.Vector3(s.x, 2200, s.z + 2200), to: new THREE.Vector3(s.x, 650, s.z + 620), target: new THREE.Vector3(s.x, 0, s.z) };
    camera.position.copy(fly.current.from);
    controls.current?.target.copy(fly.current.target);
  }, [attract, !!game]);
  useFrame((_, dt) => {
    const f = fly.current;
    if (attract || f.t >= 1) return;
    f.t = Math.min(1, f.t + dt * 0.6);
    const e = 1 - Math.pow(1 - f.t, 3);
    camera.position.lerpVectors(f.from, f.to, e);
    controls.current?.target.copy(f.target);
    controls.current?.update();
  });
  if (!game) return null;
  return <GalaxyInner game={game} attract={attract} controls={controls} />;
}

function GalaxyInner({ game, attract, controls }: { game: GameState; attract: boolean; controls: React.RefObject<MapControlsImpl> }) {
  const st = useStatic(game);
  return (
    <>
      <color attach="background" args={['#02030a']} />
      <fog attach="fog" args={['#02030a', 2500, 7000]} />
      <Skybox brightness={0.32} />
      <CameraIntro attract={attract} />
      <Core />
      <SpritePoints positions={st.dust} colors={st.dcol} sizes={st.dsize} rots={st.drot} texture="smoke_07" opacity={attract ? 0.16 : 0.07} />
      <SpritePoints positions={st.neb} colors={st.ncol} sizes={st.nsize} rots={st.nrot} texture="smoke_04" opacity={attract ? 0.24 : 0.16} />
      {!attract && <Territory game={game} />}
      <SpritePoints positions={st.pos} colors={st.col} sizes={st.size} texture="light_01" opacity={1} />
      <SpritePoints positions={st.pos} colors={st.col} sizes={st.size.map((x) => x * 0.35)} texture="star_06" opacity={0.9} />
      {!attract && (
        <>
          <StarPick game={game} />
          <Labels game={game} />
          <Selection game={game} />
          <Sieges game={game} />
          <Suspense fallback={null}>
            {game.fleets.map((f) => <FleetModel key={f.id} fleet={f} game={game} />)}
          </Suspense>
          <MapControls ref={controls} makeDefault enableDamping dampingFactor={0.12} minDistance={140} maxDistance={3200} maxPolarAngle={Math.PI * 0.42} screenSpacePanning={false} />
        </>
      )}
      <ambientLight intensity={0.6} />
      <directionalLight position={[300, 800, 200]} intensity={1.6} />
    </>
  );
}
