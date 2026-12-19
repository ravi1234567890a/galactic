// Procedural generation of the Veil Galaxy: stars, hyperlanes, regions, nebulae,
// planets, moons, starting civilisations and their pre-game history.
import { Rng, hashSeed, clamp } from './rng';
import { NameGen } from './names';
import { BUILDINGS, CIV_TEMPLATES, GOOD_INFO, PLANET_TYPES, REGION_NAMES, LAWS } from './data';
import { GOODS, STRATA, emptyGoods } from './types';
import { STRATUM_INFO, WORKFORCE } from './data';
import type { BuildingId, Civ, GameState, GoodId, GoodMap, Planet, PlanetType, PopGroup, Star, StarClass, StratumId, IgId } from './types';
import { addEvent } from './history';

export const GALAXY_RADIUS = 1000;
const STAR_COUNT = 190;

const CLASS_WEIGHTS: [StarClass, number][] = [['M', 32], ['K', 24], ['G', 18], ['F', 11], ['A', 7], ['B', 5], ['O', 3]];

export function emptyPops(): Record<StratumId, PopGroup> {
  return Object.fromEntries(STRATA.map((s) => [s, { size: 0, employed: 0, income: 0, sol: 50 }])) as Record<StratumId, PopGroup>;
}

function segIntersect(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number) {
  const d = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx);
  if (Math.abs(d) < 1e-9) return false;
  const u = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / d;
  const v = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / d;
  return u > 0.001 && u < 0.999 && v > 0.001 && v < 0.999;
}

function genStars(rng: Rng, names: NameGen): Star[] {
  const stars: Star[] = [];
  const ARMS = 4;
  let guard = 0;
  while (stars.length < STAR_COUNT && guard++ < 40000) {
    let x: number, z: number;
    if (rng.chance(0.12)) {
      const r = Math.abs(rng.gauss(0, 170));
      const a = rng.range(0, Math.PI * 2);
      x = Math.cos(a) * r; z = Math.sin(a) * r;
    } else {
      const arm = rng.int(0, ARMS - 1);
      const t = Math.pow(rng.next(), 0.8);
      const r = 180 + t * (GALAXY_RADIUS - 200);
      const a = arm * ((Math.PI * 2) / ARMS) + t * 4.4 + rng.gauss(0, 0.22 + 0.12 * (1 - t));
      x = Math.cos(a) * r + rng.gauss(0, 30); z = Math.sin(a) * r + rng.gauss(0, 30);
    }
    if (Math.hypot(x, z) > GALAXY_RADIUS) continue;
    if (Math.hypot(x, z) < 60) continue; // galactic core is the Maelstrom itself
    if (stars.some((s) => Math.hypot(s.x - x, s.z - z) < 44)) continue;
    const id = stars.length;
    const coreBias = 1 - Math.hypot(x, z) / GALAXY_RADIUS;
    const cls = rng.weighted(CLASS_WEIGHTS, ([c, w]) => w * ('OBA'.includes(c) ? 1 + coreBias * 2 : 1))[0];
    stars.push({
      id, name: names.star(), x, y: rng.gauss(0, 10), z, regionId: 0, cls, planetIds: [], lanes: [],
      ownerId: null, nebulaId: null, belt: rng.chance(0.38), feature: null, siege: null,
    });
  }
  return stars;
}

function genLanes(rng: Rng, stars: Star[]) {
  type E = { a: number; b: number; d: number };
  const cand: E[] = [];
  for (const s of stars) {
    const near = stars
      .filter((o) => o.id !== s.id)
      .map((o) => ({ o, d: Math.hypot(o.x - s.x, o.z - s.z) }))
      .sort((p, q) => p.d - q.d)
      .slice(0, 6);
    for (const { o, d } of near) cand.push({ a: Math.min(s.id, o.id), b: Math.max(s.id, o.id), d });
  }
  const key = (e: E) => e.a * 10000 + e.b;
  const uniq = new Map<number, E>();
  for (const e of cand) uniq.set(key(e), e);
  const edges = [...uniq.values()].sort((p, q) => p.d - q.d);
  // Kruskal MST guarantees connectivity
  const parent = stars.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const chosen: E[] = [];
  const crosses = (e: E) => chosen.some((c) => {
    if (c.a === e.a || c.a === e.b || c.b === e.a || c.b === e.b) return false;
    const A = stars[e.a], B = stars[e.b], C = stars[c.a], D = stars[c.b];
    return segIntersect(A.x, A.z, B.x, B.z, C.x, C.z, D.x, D.z);
  });
  for (const e of edges) {
    const ra = find(e.a), rb = find(e.b);
    if (ra !== rb) { parent[ra] = rb; chosen.push(e); }
  }
  // extra lanes for loops and strategic choice
  for (const e of edges) {
    if (chosen.includes(e)) continue;
    if (e.d > 150) continue;
    const deg = (i: number) => chosen.filter((c) => c.a === i || c.b === i).length;
    if (deg(e.a) >= 5 || deg(e.b) >= 5) continue;
    if (crosses(e)) continue;
    if (rng.chance(0.62)) chosen.push(e);
  }
  for (const e of chosen) { stars[e.a].lanes.push(e.b); stars[e.b].lanes.push(e.a); }
}

function planetTypeFor(rng: Rng, zone: number, cls: StarClass, idx: number): PlanetType {
  // zone: 0 hot, 1 temperate, 2 cold
  if (zone === 0) return rng.weighted<PlanetType>(['volcanic', 'barren', 'desert', 'industrial'], (t) => ({ volcanic: 4, barren: 4, desert: 3, industrial: 0.5 } as Record<string, number>)[t]);
  if (zone === 1) {
    const warm = 'OBAF'.includes(cls);
    return rng.weighted<PlanetType>(['terran', 'ocean', 'forest', 'arid', 'desert', 'agricultural', 'barren'], (t) => ({
      terran: 3, ocean: 3, forest: 3, arid: warm ? 4 : 2, desert: warm ? 3 : 1.5, agricultural: 1.2, barren: 1.5,
    } as Record<string, number>)[t]);
  }
  if (idx > 2 && rng.chance(0.55)) return 'gas';
  return rng.weighted<PlanetType>(['frozen', 'barren', 'gas'], (t) => ({ frozen: 4, barren: 3, gas: 3 } as Record<string, number>)[t]);
}

function makePlanet(rng: Rng, names: NameGen, star: Star, idx: number, id: number, orbit: number, zone: number): Planet {
  const type = planetTypeFor(rng, zone, star.cls, idx);
  const isGas = type === 'gas';
  const size = isGas ? rng.int(9, 14) : rng.int(2, 9);
  const def = PLANET_TYPES[type];
  const rich = emptyGoods(0) as GoodMap;
  for (const g of GOODS) rich[g] = clamp((def.bias[g] ?? 0.8) * rng.range(0.6, 1.4), 0, 2.5);
  const name = names.planet(star.name, idx);
  const nMoons = isGas ? rng.int(1, 4) : size > 6 ? rng.int(0, 2) : rng.chance(0.25) ? 1 : 0;
  const moons = Array.from({ length: nMoons }, (_, i) => ({
    name: names.moon(name, i), type: rng.pick<PlanetType>(['barren', 'frozen', 'volcanic', 'barren']), size: rng.range(0.25, 0.45), orbit: 1.8 + i * 0.7 + rng.range(0, 0.3),
  }));
  return {
    id, name, starId: star.id, orbitIndex: idx, orbitRadius: orbit, orbitPhase: rng.range(0, Math.PI * 2), size, type,
    habitability: clamp(def.hab + rng.range(-0.1, 0.1), 0, 1), rich, moons, rings: isGas && rng.chance(0.45),
    tilt: rng.range(-0.4, 0.4), ownerId: null, founded: null, pops: emptyPops(), buildings: {}, construction: [],
    access: 1, unrest: 10, autonomy: 0, specialization: '', culture: -1, occupiedBy: null, history: [], stats: { pop: [], sol: [] },
  };
}

function genPlanets(rng: Rng, names: NameGen, stars: Star[]): Planet[] {
  const planets: Planet[] = [];
  for (const s of stars) {
    const n = rng.int(s.cls === 'M' ? 1 : 2, s.cls === 'O' || s.cls === 'B' ? 5 : 7);
    let orbit = rng.range(10, 16);
    const hz = { O: [5, 7], B: [4, 6], A: [3, 5], F: [2, 4], G: [2, 3], K: [1, 3], M: [0, 2] }[s.cls];
    for (let i = 0; i < n; i++) {
      const zone = i < hz[0] ? 0 : i <= hz[1] ? 1 : 2;
      const p = makePlanet(rng, names, s, i, planets.length, orbit, zone);
      planets.push(p);
      s.planetIds.push(p.id);
      orbit += rng.range(7, 12) + (p.type === 'gas' ? 5 : 0);
    }
  }
  return planets;
}

function capacityFor(p: Planet): number {
  if (p.type === 'gas') return 4;
  return p.size * (0.15 + p.habitability) * 90;
}

/** Default population mix used to estimate consumption before jobs exist. */
function defaultMix(capital: boolean): Record<StratumId, number> {
  return { workers: 0.42, farmers: 0.15, engineers: 0.12, merchants: 0.07, industrialists: 0.02,
    scientists: capital ? 0.06 : 0.03, officials: capital ? 0.05 : 0.03, military: 0.04, elites: capital ? 0.012 : 0.006 };
}

const RAW: [GoodId, BuildingId][] = [['food', 'farm'], ['water', 'waterworks'], ['energy', 'power'], ['metals', 'mine'], ['fuel', 'harvester']];

/**
 * Seed a settled world with a self-consistent economy: buildings sized to the
 * population's needs and to each other's inputs, and pops sized to the jobs.
 */
export function seedSettlement(p: Planet, P: number, capital: boolean, rng: Rng) {
  const isGas = p.type === 'gas';
  const mix = defaultMix(capital);
  const msum = Object.values(mix).reduce((a, b) => a + b, 0);
  const need = emptyGoods(0) as GoodMap;
  for (const st of STRATA) for (const [g, amt] of Object.entries(STRATUM_INFO[st].needs) as [GoodId, number][]) need[g] += amt * P * mix[st] / msum;
  const b: Partial<Record<BuildingId, number>> = {};
  if (isGas) {
    b.harvester = 2 + rng.int(0, 2); b.power = 1;
  } else {
    b.housing = Math.round(P / 22);
    if (capital) Object.assign(b, { admin: 6, lab: Math.round(P * 0.01 + 3), tradehub: 3, spaceport: 3, shipyard: 2, defense: 4 });
    else { b.spaceport = 1; if (P > 40) Object.assign(b, { admin: 1, lab: 1, defense: 1 }); }
    b.consumer = Math.max(1, Math.round(need.consumer * 1.1 / 4));
    if (capital) b.fabricator = Math.max(2, Math.round((need.components + (b.lab ?? 0) * 0.15 + (b.shipyard ?? 0) * 0.6 + 6) / 2.2));
  }
  for (let iter = 0; iter < 4; iter++) {
    const dem = { ...need } as GoodMap;
    for (const [id, n] of Object.entries(b) as [BuildingId, number][]) for (const [g, amt] of Object.entries(BUILDINGS[id].inputs) as [GoodId, number][]) dem[g] += amt * n;
    if (!isGas) b.foundry = Math.max(1, Math.round(dem.materials * 1.1 / 4));
    for (const [g, id] of RAW) {
      const def = BUILDINGS[id];
      const out = (def.outputs[g] ?? 1) * Math.max(0.3, p.rich[g]);
      let share = 1.02;
      if (g === 'food' && (isGas || p.rich.food < 0.3)) share = isGas ? 0 : 0.5;
      if (g === 'metals' && p.rich.metals < 0.5) share = 0.5;
      if (g === 'fuel' && !isGas && p.rich.fuel < 0.8) share = p.rich.fuel > 0.4 ? 0.5 : 0;
      if (isGas && g !== 'fuel' && g !== 'energy') share = 0;
      if (isGas && g === 'fuel') continue;
      const lv = Math.round(dem[g] * share / out);
      if (lv > 0) b[id] = lv; else delete b[id];
    }
  }
  p.buildings = b;
  // pops follow the jobs (with a little slack for unemployment)
  const jobs = Object.fromEntries(STRATA.map((st) => [st, 0])) as Record<StratumId, number>;
  for (const [id, n] of Object.entries(b) as [BuildingId, number][]) for (const [st, j] of Object.entries(BUILDINGS[id].jobs) as [StratumId, number][]) jobs[st] += j * n;
  const elites = P * mix.elites;
  const raw = Object.fromEntries(STRATA.map((st) => [st, st === 'elites' ? 0 : jobs[st] / WORKFORCE])) as Record<StratumId, number>;
  const rawSum = Object.values(raw).reduce((a, c) => a + c, 0);
  const scale = rawSum > 0 ? Math.min(1.04, (P - elites) / rawSum) : 0;
  for (const st of STRATA) p.pops[st] = { size: raw[st] * scale, employed: 0, income: 40, sol: 55 };
  p.pops.elites.size = elites;
  const placed = STRATA.reduce((a, st) => a + p.pops[st].size, 0);
  if (placed < P) p.pops.workers.size += P - placed;
}

export function specializationOf(p: Planet): string {
  const b = p.buildings;
  const groups: [string, number][] = [
    ['Agricultural', (b.farm ?? 0) * 2.2],
    ['Mining', (b.mine ?? 0) * 5],
    ['Industrial', ((b.foundry ?? 0) + (b.fabricator ?? 0) * 2 + (b.consumer ?? 0)) * 4],
    ['Energy', (b.power ?? 0) * 3 + (b.harvester ?? 0) * 5],
    ['Commercial', ((b.tradehub ?? 0) * 2 + (b.spaceport ?? 0)) * 6],
    ['Research', (b.lab ?? 0) * 10],
    ['Fortress', ((b.shipyard ?? 0) * 2 + (b.defense ?? 0)) * 6],
    ['Residential', (b.housing ?? 0) * 3],
  ];
  if (p.type === 'metropolis') groups.push(['Ecumenopolis', 1e6]);
  groups.sort((x, y) => y[1] - x[1]);
  return groups[0][1] > 0 ? groups[0][0] : 'Frontier';
}

function bfsDistances(stars: Star[], from: number): number[] {
  const dist = stars.map(() => Infinity);
  dist[from] = 0;
  const q = [from];
  while (q.length) {
    const c = q.shift()!;
    for (const n of stars[c].lanes) if (dist[n] === Infinity) { dist[n] = dist[c] + 1; q.push(n); }
  }
  return dist;
}

function defaultLaws(gov: string): Civ['laws'] {
  const L: Civ['laws'] = { taxes: 'standard', trade: 'mercantile', labor: 'regulated', colonial: 'federal', research: 'funded', service: 'volunteer' };
  if (gov === 'throne') { L.colonial = 'centralized'; L.service = 'standing'; L.labor = 'laissez'; }
  if (gov === 'syndicate') { L.trade = 'free'; L.labor = 'laissez'; L.taxes = 'low'; }
  if (gov === 'collective') { L.labor = 'councils'; L.trade = 'protectionist'; }
  if (gov === 'directorate') { L.research = 'priority'; L.colonial = 'centralized'; }
  if (gov === 'republic') { L.trade = 'free'; }
  return L;
}

export function newCiv(id: number, t: (typeof CIV_TEMPLATES)[number], capPlanet: Planet, founded: number): Civ {
  const igIds: IgId[] = ['industrialists', 'merchants', 'academy', 'agrarians', 'labor', 'officers', 'bureaucrats', 'autonomists'];
  return {
    id, name: t.name, adjective: t.adjective, species: t.species, color: t.color, shipVariant: t.shipVariant,
    hulls: [...t.hulls], ethos: t.ethos, gov: t.gov, capitalPlanetId: capPlanet.id, capitalStarId: capPlanet.starId,
    alive: true, isPlayer: false, autopilot: false, treasury: 15000, income: 0, expenses: 0,
    budget: { taxes: 0, tariffs: 0, admin: 0, military: 0, research: 0, construction: 0, welfare: 0 },
    laws: defaultLaws(t.gov), pendingLaw: null,
    igs: igIds.map((ig) => ({ id: ig, clout: 1 / igIds.length, approval: 0, inGovernment: false })),
    movements: [], stability: 60, legitimacy: 70, nextElection: null,
    tech: { done: [], current: null, progress: 0, rate: 0 }, research: 0, navyPoints: 0, relations: {},
    personality: { ...t.personality }, market: {
      price: emptyGoods(0), supply: emptyGoods(0), demand: emptyGoods(0), fill: emptyGoods(1), imports: emptyGoods(0),
      history: Object.fromEntries(GOODS.map((g) => [g, []])) as unknown as Civ['market']['history'],
    },
    stats: { pop: [], gdp: [], treasury: [], stability: [], strength: [] }, warExhaustion: 0,
    colonies: [], projects: [], econMonths: 0, score: 0, admin: { capacity: 0, used: 0 }, tradeVolume: 0, founded, lore: t.lore,
  };
}

export function generateGalaxy(seedStr: string): GameState {
  const seed = hashSeed(seedStr);
  const rng = new Rng(seed);
  const names = new NameGen(rng);
  const stars = genStars(rng, names);
  genLanes(rng, stars);

  // regions: core + angular sectors following the arms
  const regions = REGION_NAMES.map(([name, desc], i) => ({ id: i, name, desc, cx: 0, cz: 0 }));
  for (const s of stars) {
    const r = Math.hypot(s.x, s.z);
    if (r < 290) s.regionId = 6;
    else {
      const a = (Math.atan2(s.z, s.x) + Math.PI * 2 + 0.3) % (Math.PI * 2);
      s.regionId = Math.min(5, Math.floor((a / (Math.PI * 2)) * 6));
    }
  }
  for (const reg of regions) {
    const m = stars.filter((s) => s.regionId === reg.id);
    reg.cx = m.reduce((a, s) => a + s.x, 0) / Math.max(1, m.length);
    reg.cz = m.reduce((a, s) => a + s.z, 0) / Math.max(1, m.length);
  }

  // nebulae
  const nebulae = Array.from({ length: 7 }, (_, i) => {
    const s = rng.pick(stars);
    return { id: i, name: names.nebula(), x: s.x + rng.gauss(0, 40), z: s.z + rng.gauss(0, 40), radius: rng.range(110, 210), hue: rng.range(0, 360) };
  });
  for (const s of stars) {
    const n = nebulae.find((nb) => Math.hypot(nb.x - s.x, nb.z - s.z) < nb.radius * 0.75);
    if (n) s.nebulaId = n.id;
  }
  // strategic features
  for (const s of stars) {
    if (s.lanes.length >= 5) s.feature = 'Hyperlane Nexus';
    else if (rng.chance(0.05)) s.feature = 'Precursor Ruins';
    else if (rng.chance(0.04)) s.feature = 'Pulsar';
    else if (s.belt && rng.chance(0.12)) s.feature = 'Rich Asteroid Field';
  }

  const planets = genPlanets(rng, names, stars);

  const state: GameState = {
    version: 2, seed: seedStr, tick: 0, epochYear: 2850, rng: 0, stars, planets, regions, nebulae,
    civs: [], fleets: [], wars: [], events: [], playerCivId: 0, nextId: 1, galaxyRadius: GALAXY_RADIUS, notifications: [],
    endYear: 3250, era: 'Age of Contact', victory: null, pendingEvent: null, crisis: null, crisisYear: 3140 + rng.int(0, 25),
  };

  // place civilisations far apart (farthest-point sampling among mid-disc stars)
  const pool = stars.filter((s) => { const r = Math.hypot(s.x, s.z); return r > 330 && r < 930 && s.lanes.length >= 2; });
  const caps: Star[] = [rng.pick(pool)];
  while (caps.length < CIV_TEMPLATES.length) {
    let best = pool[0], bestD = -1;
    for (const s of pool) {
      const d = Math.min(...caps.map((c) => Math.hypot(c.x - s.x, c.z - s.z)));
      const score = d * rng.range(0.85, 1.15);
      if (score > bestD) { bestD = score; best = s; }
    }
    caps.push(best);
  }

  CIV_TEMPLATES.forEach((t, ci) => {
    const capStar = caps[ci];
    // homeworld: convert the best inner/temperate planet into the template type
    let home = capStar.planetIds.map((id) => planets[id]).filter((p) => p.type !== 'gas').sort((a, b) => b.size - a.size)[0];
    if (!home) {
      home = makePlanet(rng, names, capStar, capStar.planetIds.length, planets.length, 30, 1);
      planets.push(home); capStar.planetIds.push(home.id);
    }
    home.type = t.homeType; home.size = Math.max(home.size, 7) + rng.int(0, 2);
    home.habitability = clamp(PLANET_TYPES[t.homeType].hab + 0.25, 0.6, 1);
    home.moons = home.moons.length ? home.moons : [{ name: names.moon(home.name, 0), type: 'barren', size: 0.35, orbit: 2 }];
    for (const g of GOODS) home.rich[g] = clamp((PLANET_TYPES[t.homeType].bias[g] ?? 0.9) * rng.range(0.9, 1.3), 0.4, 2.2);
    for (const g of ['food', 'water', 'energy'] as GoodId[]) home.rich[g] = Math.max(1, home.rich[g]); // life evolved here
    const founded = state.epochYear - rng.int(380, 720);
    const civ = newCiv(ci, t, home, founded);
    state.civs.push(civ);

    // territory: BFS out from the capital
    const dist = bfsDistances(stars, capStar.id);
    const claimN = rng.int(5, 8);
    const claimable = stars.filter((s) => s.ownerId === null && dist[s.id] <= 3).sort((a, b) => dist[a.id] - dist[b.id] || rng.next() - 0.5);
    const claimed = claimable.slice(0, claimN);
    for (const s of claimed) s.ownerId = ci;
    capStar.ownerId = ci;

    home.ownerId = ci; home.culture = ci; home.founded = -rng.int(4000, 8000);
    seedSettlement(home, rng.range(900, 1400), true, rng);
    home.specialization = specializationOf(home);

    addEvent(state, 'founding', `The ${t.species} unify ${home.name} and found the ${t.name}.`, { civs: [ci], planets: [home.id], stars: [capStar.id] }, (founded - state.epochYear) * 12);
    addEvent(state, 'discovery', `${t.adjective} scientists achieve the first stable hyperlane transit from the ${capStar.name} system.`, { civs: [ci], stars: [capStar.id] }, (founded + rng.int(60, 160) - state.epochYear) * 12);

    // colonies inside claimed space
    const colonyCandidates = claimed.flatMap((s) => s.planetIds.map((id) => planets[id]))
      .filter((p) => p.id !== home.id && p.ownerId === null && (p.habitability > 0.3 || (p.type === 'gas' && rng.chance(0.4))))
      .sort((a, b) => b.habitability * b.size - a.habitability * a.size);
    const nCol = rng.int(3, 6);
    const picks = colonyCandidates.filter((p) => p.type !== 'gas').slice(0, nCol - 1);
    const gasGiant = claimed.flatMap((s) => s.planetIds.map((id) => planets[id])).find((p) => p.type === 'gas' && p.ownerId === null);
    if (gasGiant) picks.push(gasGiant);
    picks.forEach((p, k) => {
      p.ownerId = ci; p.culture = ci;
      const y = founded + 150 + k * rng.int(15, 50) + rng.int(0, 40);
      p.founded = (Math.min(y, state.epochYear - 5) - state.epochYear) * 12;
      seedSettlement(p, p.type === 'gas' ? rng.range(2, 4) : rng.range(25, 70) * (0.4 + p.habitability) * (p.size / 6), false, rng);
      p.specialization = specializationOf(p);
      addEvent(state, 'colonization', `Colonists of the ${t.name} establish a settlement on ${p.name}.`, { civs: [ci], planets: [p.id], stars: [p.starId] }, p.founded);
    });
    // owned systems with no colonies keep outpost claims
  });

  // pre-history: border wars and reforms between neighbouring civs
  const lore: { y: number; f: () => void }[] = [];
  for (const a of state.civs) {
    for (const b of state.civs) {
      if (a.id >= b.id) continue;
      const d = Math.hypot(stars[a.capitalStarId].x - stars[b.capitalStarId].x, stars[a.capitalStarId].z - stars[b.capitalStarId].z);
      if (d < 900 && rng.chance(0.55)) {
        const y = state.epochYear - rng.int(20, 220);
        const winner = rng.chance(0.5) ? a : b, loser = winner === a ? b : a;
        const warName = `${rng.pick(['Ember', 'Glass', 'Long', 'Silent', 'Border', 'Comet', 'Salt', 'Iron', 'Hollow'])} War`;
        lore.push({ y, f: () => {
          addEvent(state, 'war', `The ${warName} breaks out between the ${a.name} and the ${b.name}.`, { civs: [a.id, b.id] }, (y - state.epochYear) * 12);
          addEvent(state, 'peace', `The ${warName} ends in favour of the ${winner.name}; the ${loser.name} pays reparations.`, { civs: [a.id, b.id] }, (y + rng.int(2, 9) - state.epochYear) * 12);
        } });
      }
    }
    if (rng.chance(0.6)) {
      const y = state.epochYear - rng.int(10, 160);
      const reform = rng.pick(['the Charter of Assemblies', 'the Tithe Reforms', 'the Great Census', 'the Orbital Enclosure Acts', 'the Accord of Seven Councils']);
      lore.push({ y, f: () => addEvent(state, 'reform', `The ${a.name} enacts ${reform}.`, { civs: [a.id] }, (y - state.epochYear) * 12) });
    }
  }
  lore.sort((p, q) => p.y - q.y).forEach((l) => l.f());
  addEvent(state, 'era', 'The Veil enters the Age of Contact. Seven interstellar powers now share its hyperlanes.', {}, -1);

  // initial relations
  for (const a of state.civs) for (const b of state.civs) {
    if (a.id === b.id) continue;
    a.relations[b.id] = { opinion: rng.range(-25, 25) + (a.gov === b.gov ? 15 : 0), trade: false, nap: false, alliance: false, rival: false, war: false, truceUntil: 0 };
  }
  // a few starting trade agreements between friendly civs
  for (const a of state.civs) for (const b of state.civs) {
    if (a.id < b.id && a.relations[b.id].opinion > 5 && rng.chance(0.6)) {
      a.relations[b.id].trade = b.relations[a.id].trade = true;
    }
  }
  // initial market prices
  for (const c of state.civs) for (const g of GOODS) c.market.price[g] = GOOD_INFO[g].base;
  // starting fleets
  state.rng = rng.state;
  return state;
}

export { capacityFor, bfsDistances, LAWS, BUILDINGS };
