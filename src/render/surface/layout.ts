// City planning for the surface view. Pure function of the planet's simulated
// state: building levels decide which districts exist and how large they are;
// population decides the city's footprint and skyline height.
import * as THREE from 'three';
import type { BuildingId, Planet } from '../../sim/types';
import { planetPop } from '../../sim/util';
import type { Biome } from './biomes';
import { mat } from './Instances';
import { makeNoise } from './noise';

export const TILE = 12; // world units per city grid cell (KayKit tiles are 2 units -> scale 6)
export const KK = TILE / 2;

export type PlanKey = string; // 'city:x' | 'colony:x' | 'ken:x' | 'nat:x'
export interface Plan {
  G: number;
  radius: number;
  items: Map<PlanKey, THREE.Matrix4[]>;
  roadLines: { axis: 'x' | 'z'; c: number; from: number; to: number }[];
  pads: THREE.Vector3[];
  labels: { name: string; x: number; z: number; y: number }[];
  lights: THREE.Vector3[];
  towers: THREE.Vector3[];
}

const RES = ['building_A', 'building_B', 'building_C', 'building_D'];
const RES_NB = RES.map((r) => r + '_withoutBase');
const TOWER = ['building_E_withoutBase', 'building_F_withoutBase', 'building_G_withoutBase', 'building_H_withoutBase'];
export const TOWER_H: Record<string, number> = { building_E_withoutBase: 2.25, building_F_withoutBase: 2.25, building_G_withoutBase: 2.25, building_H_withoutBase: 2.95 };

function lv(p: Planet, ...ids: BuildingId[]) { return ids.reduce((a, b) => a + (p.buildings[b] ?? 0), 0); }

export function cityRadiusFor(p: Planet) {
  const pop = planetPop(p);
  const G = Math.round(Math.min(p.type === 'metropolis' ? 17 : 13, Math.max(4, 3 + Math.log2(1 + pop / 4) * 1.25 + (p.type === 'metropolis' ? 3 : 0))));
  return { G, radius: G * TILE };
}

export function planCity(p: Planet, biome: Biome, height: (x: number, z: number) => number, waterLevel: number | null, density: number): Plan {
  const nz = makeNoise(p.id * 977 + 3);
  const rnd = nz.rnd;
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const { G, radius } = cityRadiusFor(p);
  const pop = planetPop(p);
  const items = new Map<PlanKey, THREE.Matrix4[]>();
  const put = (k: PlanKey, m: THREE.Matrix4) => { if (!items.has(k)) items.set(k, []); items.get(k)!.push(m); };
  const lights: THREE.Vector3[] = [];
  const towers: THREE.Vector3[] = [];
  const labels: Plan['labels'] = [];
  const pads: THREE.Vector3[] = [];

  // ---- footprint: grid cells inside an irregular disc
  const inCity = (i: number, j: number) => {
    const d = Math.hypot(i, j);
    const edge = G * (0.86 + 0.14 * nz.fbm(Math.atan2(j, i) * 1.3 + 7, 3.1, 3) * 2);
    return d <= edge;
  };
  const isRoad = (i: number, j: number) => i % 4 === 0 || j % 4 === 0;
  // ---- roads
  const roadSet = new Set<string>();
  for (let i = -G - 1; i <= G + 1; i++) for (let j = -G - 1; j <= G + 1; j++) if (inCity(i, j) && isRoad(i, j)) roadSet.add(`${i},${j}`);
  const has = (i: number, j: number) => roadSet.has(`${i},${j}`);
  for (const k of roadSet) {
    const [i, j] = k.split(',').map(Number);
    const n = has(i, j - 1), s = has(i, j + 1), e = has(i + 1, j), w = has(i - 1, j);
    const cnt = +n + +s + +e + +w;
    const x = i * TILE, z = j * TILE;
    let key = 'city:road_straight', rot = 0;
    if (cnt >= 4) key = 'city:road_junction';
    else if (cnt === 3) { key = 'city:road_tsplit'; rot = !n ? Math.PI : !s ? 0 : !e ? -Math.PI / 2 : Math.PI / 2; }
    else if (cnt === 2 && !((n && s) || (e && w))) { key = 'city:road_corner'; rot = n && e ? Math.PI : n && w ? Math.PI / 2 : s && w ? 0 : -Math.PI / 2; }
    else { rot = n || s ? 0 : Math.PI / 2; if ((i % 8 === 0 || j % 8 === 0) && rnd() < 0.15 && cnt === 2) key = 'city:road_straight_crossing'; }
    put(key, mat(x, 0, z, rot, KK));
    if (cnt >= 3 && rnd() < 0.5) put(pick(['city:trafficlight_A', 'city:trafficlight_B']), mat(x + TILE * 0.42, 0.6, z + TILE * 0.42, rot, KK));
    if (cnt === 2 && (i + j) % 2 === 0) {
      put('city:streetlight', mat(x + (n || s ? TILE * 0.45 : 0), 0.6, z + (n || s ? 0 : TILE * 0.45), n || s ? 0 : Math.PI / 2, KK));
      lights.push(new THREE.Vector3(x + (n || s ? TILE * 0.3 : 0), 5.6, z + (n || s ? 0 : TILE * 0.3)));
    }
  }
  const roadLines: Plan['roadLines'] = [];
  for (let c = -G; c <= G; c += 4) {
    const cells = [...roadSet].map((k) => k.split(',').map(Number)).filter(([i]) => i === c).map(([, j]) => j);
    if (cells.length > 3) roadLines.push({ axis: 'z', c: c * TILE, from: Math.min(...cells) * TILE, to: Math.max(...cells) * TILE });
    const cells2 = [...roadSet].map((k) => k.split(',').map(Number)).filter(([, j]) => j === c).map(([i]) => i);
    if (cells2.length > 3) roadLines.push({ axis: 'x', c: c * TILE, from: Math.min(...cells2) * TILE, to: Math.max(...cells2) * TILE });
  }

  // ---- lots, zoned by ring and sector
  const lots: { i: number; j: number; r: number; a: number }[] = [];
  for (let i = -G; i <= G; i++) for (let j = -G; j <= G; j++) if (inCity(i, j) && !isRoad(i, j)) lots.push({ i, j, r: Math.hypot(i, j) / G, a: Math.atan2(j, i) });
  const used = new Set<string>();
  const sector = (a: number, center: number, width: number) => Math.abs(((a - center + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < width;
  const SPACEPORT_A = 0.6, INDUSTRY_A = 2.6, SCIENCE_A = -1.7;
  const take = (want: number, filter: (l: (typeof lots)[number]) => boolean, place: (x: number, z: number, l: (typeof lots)[number]) => void) => {
    let n = 0;
    for (const l of lots) {
      if (n >= want) break;
      const k = `${l.i},${l.j}`;
      if (used.has(k) || !filter(l)) continue;
      used.add(k); place(l.i * TILE, l.j * TILE, l); n++;
    }
    return n;
  };
  lots.sort((a, b) => a.r - b.r + (rnd() - 0.5) * 0.05);
  const metro = p.type === 'metropolis';
  // admin spire at the very centre
  const adminLv = lv(p, 'admin');
  const maxStack = Math.max(1, Math.round(Math.log10(1 + pop) * (metro ? 2.2 : 1.3)));
  const tower = (x: number, z: number, r: number, boost = 0) => {
    put('city:base', mat(x, 0, z, 0, KK));
    const t = pick(TOWER);
    const stack = Math.max(1, Math.round(maxStack * (1 - r * 1.1) + rnd() * 1.5 + boost));
    const rot = Math.floor(rnd() * 4) * (Math.PI / 2);
    const h = (TOWER_H[t] - 0.1) * KK;
    for (let s = 0; s < stack; s++) put(`city:${t}`, mat(x, s * h, z, rot, KK));
    towers.push(new THREE.Vector3(x, stack * h + 0.6, z));
  };
  take(adminLv > 0 ? Math.min(4, 1 + Math.floor(adminLv / 4)) : 0, (l) => l.r < 0.2, (x, z, l) => tower(x, z, l.r, 2));
  // central business district
  const commerce = lv(p, 'consumer', 'tradehub');
  take(Math.round(Math.min(lots.length * (metro ? 0.45 : 0.22), 4 + Math.sqrt(commerce) * (metro ? 6 : 3))), (l) => l.r < (metro ? 0.7 : 0.4), (x, z, l) => tower(x, z, l.r));
  // spaceport: landing pads, hangars, landers
  const port = lv(p, 'spaceport', 'shipyard');
  if (port > 0) {
    let first: { x: number; z: number } | null = null;
    take(Math.min(10, 2 + port * 2), (l) => l.r > 0.45 && sector(l.a, SPACEPORT_A, 0.55), (x, z) => {
      if (!first) first = { x, z };
      if (rnd() < 0.6) { put('colony:landingpad_large', mat(x, 0, z, 0, KK * 0.95)); pads.push(new THREE.Vector3(x, 3, z)); if (rnd() < 0.5) put(pick(['colony:lander_A', 'colony:lander_B']), mat(x, 3, z, rnd() * 6, KK * 0.8)); }
      else if (rnd() < 0.5 && lv(p, 'shipyard') > 0) put(pick(['ken:hangar_largeA', 'ken:hangar_largeB']), mat(x, 0, z, Math.floor(rnd() * 4) * Math.PI / 2, 1));
      else { put('colony:landingpad_small', mat(x, 0, z, 0, KK)); put(pick(['colony:cargo_A_stacked', 'colony:cargo_B_stacked', 'colony:containers_A']), mat(x + 3, 0.5, z - 3, rnd() * 6, KK * 0.7)); }
    });
    if (first) labels.push({ name: 'Spaceport', x: (first as { x: number }).x, z: (first as { z: number }).z, y: 30 });
  }
  // industry
  const ind = lv(p, 'foundry', 'fabricator', 'waterworks', 'mine', 'consumer');
  if (ind > 0) {
    let lbl = false;
    take(Math.round(Math.min(lots.length * 0.25, 3 + Math.sqrt(ind) * 2.5)), (l) => l.r > 0.35 && sector(l.a, INDUSTRY_A, 0.9), (x, z) => {
      if (!lbl) { labels.push({ name: 'Industrial Zone', x, z, y: 28 }); lbl = true; }
      put('city:base', mat(x, 0, z, 0, KK));
      const m = pick(['colony:basemodule_A', 'colony:basemodule_B', 'colony:basemodule_C', 'colony:basemodule_D', 'colony:basemodule_E', 'colony:cargodepot_A', 'colony:cargodepot_B', 'colony:cargodepot_C', 'colony:structure_tall', 'colony:basemodule_garage']);
      put(m, mat(x, 0.6, z, Math.floor(rnd() * 4) * Math.PI / 2, KK * 0.85));
      if (rnd() < 0.5) put(pick(['colony:roofmodule_solarpanels', 'colony:roofmodule_cargo_A', 'colony:roofmodule_base']), mat(x, 0.6 + KK * 0.85, z, 0, KK * 0.85));
      if (rnd() < 0.3) put('city:watertower', mat(x + 3, 0.6, z + 3, 0, KK * 0.8));
    });
  }
  // science quarter
  const sci = lv(p, 'lab');
  if (sci > 0) {
    let lbl = false;
    take(Math.round(Math.min(8, 1 + Math.sqrt(sci) * 1.5)), (l) => l.r > 0.3 && sector(l.a, SCIENCE_A, 0.6), (x, z) => {
      if (!lbl) { labels.push({ name: 'Research Institutes', x, z, y: 26 }); lbl = true; }
      put('city:base', mat(x, 0, z, 0, KK));
      put(pick(['ken:satelliteDish_large', 'ken:satelliteDish_detailed', 'ken:hangar_roundGlass', 'ken:machine_wireless']), mat(x, 0.6, z, rnd() * 6, 1));
    });
  }
  // housing fills the rest, with parks
  take(lots.length, () => true, (x, z, l) => {
    if (!metro && rnd() < 0.12 && l.r > 0.2) {
      put('city:base', mat(x, 0, z, 0, KK));
      const parkFlora = ['desert', 'arid'].includes(p.type) ? ['nat:tree_palmTall', 'nat:cactus_tall', 'nat:tree_palmDetailedTall'] : p.type === 'frozen' ? ['nat:tree_cone_dark', 'nat:stone_tallA'] : p.type === 'volcanic' || p.type === 'barren' ? ['nat:statue_obelisk', 'nat:rock_tallA', 'nat:statue_column'] : p.type === 'ocean' ? ['nat:tree_palmTall', 'nat:tree_palmBend', 'nat:plant_bushLarge'] : ['nat:tree_default', 'nat:tree_oak', 'nat:tree_cone', 'nat:plant_bushLarge'];
      for (let t = 0; t < 3; t++) put(pick(parkFlora), mat(x + (rnd() - 0.5) * 8, 0.6, z + (rnd() - 0.5) * 8, rnd() * 6, 0.8 + rnd() * 0.4));
      put('city:bench', mat(x, 0.6, z + 3, 0, KK));
      return;
    }
    if (metro && l.r < 0.85 && rnd() < 0.55) { tower(x, z, l.r * 0.8); return; }
    const withBase = rnd() < 0.5;
    const rot = Math.floor(rnd() * 4) * (Math.PI / 2);
    if (withBase) put(`city:${pick(RES)}`, mat(x, 0, z, rot, KK));
    else { put('city:base', mat(x, 0, z, 0, KK)); put(`city:${pick(RES_NB)}`, mat(x, 0, z, rot, KK)); }
    if (l.r > 0.55 && rnd() < 0.4) put(pick(['city:bush', 'city:firehydrant', 'city:dumpster', 'city:trash_A']), mat(x + 4.5, 0.6, z + 4.5, rnd() * 6, KK));
  });
  labels.push({ name: metro ? 'Central Spires' : 'Capital District', x: 0, z: 0, y: 40 + maxStack * 12 });

  // ---- outskirts: farms, mines, power, defences
  const ringPoint = (rMin: number, rMax: number, aCenter?: number, aWidth = Math.PI) => {
    for (let k = 0; k < 40; k++) {
      const a = aCenter === undefined ? rnd() * Math.PI * 2 : aCenter + (rnd() - 0.5) * 2 * aWidth;
      const r = rMin + rnd() * (rMax - rMin);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const h = height(x, z);
      if (waterLevel !== null && h < waterLevel + 1.5) continue;
      const slope = Math.abs(height(x + 4, z) - h) + Math.abs(height(x, z + 4) - h);
      if (slope > 3.5) continue;
      return { x, z, h, a };
    }
    return null;
  };
  const farms = lv(p, 'farm');
  if (farms > 0 && p.type !== 'barren') {
    const fields = Math.min(16, 2 + Math.round(Math.sqrt(farms) * 1.6));
    const agriDome = ['volcanic', 'frozen', 'desert', 'industrial', 'arid'].includes(p.type);
    let lbl = false;
    for (let f = 0; f < fields; f++) {
      const pt = ringPoint(radius + 40, radius + 260, -2.3, 1.1);
      if (!pt) continue;
      if (!lbl) { labels.push({ name: agriDome ? 'Agri-Domes' : 'Farmlands', x: pt.x, z: pt.z, y: pt.h + 20 }); lbl = true; }
      if (agriDome) { for (let d = 0; d < 3; d++) put(pick(['ken:hangar_roundGlass', 'ken:hangar_roundA']), mat(pt.x + d * 16 - 16, pt.h, pt.z, rnd() * 6, 1)); continue; }
      const crop = pick(['nat:crops_wheatStageB', 'nat:crops_cornStageD', 'nat:crops_leafsStageB', 'nat:crops_bambooStageB']);
      const rot = rnd() * Math.PI;
      const c = Math.cos(rot), s = Math.sin(rot);
      for (let u = -4; u <= 4; u++) for (let v = -3; v <= 3; v++) {
        const lx = u * 3.4, lz = v * 3.4;
        const x = pt.x + lx * c - lz * s, z = pt.z + lx * s + lz * c;
        put(crop, mat(x, height(x, z), z, rot, 1));
      }
    }
  }
  const mines = lv(p, 'mine');
  if (mines > 0) {
    let lbl = false;
    for (let m = 0; m < Math.min(8, 1 + Math.round(Math.sqrt(mines))); m++) {
      const pt = ringPoint(radius + 60, radius + 300, 0.9 + Math.PI, 0.9);
      if (!pt) continue;
      if (!lbl) { labels.push({ name: 'Deep Mines', x: pt.x, z: pt.z, y: pt.h + 24 }); lbl = true; }
      put('colony:drill_structure', mat(pt.x, pt.h, pt.z, rnd() * 6, KK * 1.2));
      put('colony:terrain_mining', mat(pt.x + 12, pt.h - 0.3, pt.z + 6, rnd() * 6, KK));
      put(pick(['ken:craft_miner', 'colony:spacetruck_large']), mat(pt.x - 9, pt.h, pt.z + 8, rnd() * 6, 1));
    }
  }
  const power = lv(p, 'power');
  if (power > 0) {
    const turbine = ['terran', 'ocean', 'agricultural', 'arid', 'frozen', 'forest'].includes(p.type);
    let lbl = false;
    for (let k = 0; k < Math.min(30, 3 + Math.round(Math.sqrt(power) * 3)); k++) {
      const pt = ringPoint(radius + 30, radius + 220, 0.0, 0.9);
      if (!pt) continue;
      if (!lbl) { labels.push({ name: 'Power Grid', x: pt.x, z: pt.z, y: pt.h + 26 }); lbl = true; }
      if (turbine && k % 2 === 0) put('colony:windturbine_tall', mat(pt.x, pt.h, pt.z, rnd() * 6, KK * 1.4));
      else for (let q = 0; q < 4; q++) put('colony:solarpanel', mat(pt.x + (q % 2) * 7, pt.h + 0.2, pt.z + Math.floor(q / 2) * 7, 0.4, KK));
    }
  }
  const defense = lv(p, 'defense');
  for (let d = 0; d < Math.min(16, defense * 2); d++) {
    const a = (d / Math.max(1, Math.min(16, defense * 2))) * Math.PI * 2;
    const x = Math.cos(a) * (radius + 22), z = Math.sin(a) * (radius + 22);
    put(d % 3 === 0 ? 'ken:turret_double' : 'ken:turret_single', mat(x, height(x, z), z, -a, 1));
  }

  // ---- wilderness flora
  const total = biome.flora.reduce((a, f) => a + f.w, 0);
  const N = Math.round(2200 * biome.density * density);
  for (let k = 0; k < N && total > 0; k++) {
    const a = rnd() * Math.PI * 2;
    const r = radius + 25 + Math.pow(rnd(), 0.8) * 950;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = height(x, z);
    if (waterLevel !== null && h < waterLevel + 0.8) continue;
    if (biome.snow !== null && biome.snow > -900 && h > biome.snow) continue;
    // forests cluster: thin out by noise
    if (nz.fbm(x * 0.006, z * 0.006, 3) < -0.12 && biome.density > 1) continue;
    let w = rnd() * total;
    let f = biome.flora[0];
    for (const fl of biome.flora) { w -= fl.w; if (w <= 0) { f = fl; break; } }
    const slope = Math.abs(height(x + 3, z) - h) + Math.abs(height(x, z + 3) - h);
    if (slope > (f.maxSlope ?? 1) * 4 && f.key.includes('tree')) continue;
    const [s0, s1] = f.s ?? [0.75, 1.3];
    put(f.key, mat(x, h - 0.2, z, rnd() * 6.28, s0 + rnd() * (s1 - s0)));
  }
  return { G, radius, items, roadLines, pads, labels, lights, towers };
}
