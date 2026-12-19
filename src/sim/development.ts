// Construction, colonisation, technology — plus the AI's economic, research and
// military planning. Player actions go through the same functions so the AI
// plays by exactly the same rules.
import { BUILDINGS, GOOD_INFO, HULL_CLASSES, PLANET_TYPES, TECHS, TECH_MAP } from './data';
import type { HullClass } from './data';
import { clamp } from './rng';
import type { Rng } from './rng';
import { GOODS, STRATA } from './types';
import type { BuildingId, Civ, GameState, GoodId, Planet } from './types';
import { addEvent } from './history';
import { emptyPops, specializationOf } from './galaxy';
import { capacityOf } from './economy';
import { buildShip, civStrength, fleetPower, orderFleet } from './military';
import { civPlanets, findPath, jumpsFromOwned, planetPop, techFx } from './util';

export function canBuild(state: GameState, civ: Civ, p: Planet, b: BuildingId): string | null {
  const def = BUILDINGS[b];
  if (p.ownerId !== civ.id) return 'Not your world';
  if (def.requires && !civ.tech.done.includes(def.requires)) return `Requires ${TECH_MAP[def.requires].name}`;
  if (b === 'harvester' && p.type !== 'gas' && p.rich.fuel < 1) return 'Needs a gas giant or fuel deposits';
  if (b === 'farm' && (p.type === 'gas' || p.rich.food < 0.15)) return 'Cannot farm here';
  if (p.type === 'gas' && !['harvester', 'power', 'spaceport', 'defense', 'mine'].includes(b)) return 'Gas giants support only orbital industry';
  if (p.construction.length >= 3) return 'Construction queue full (3)';
  if (civ.treasury < def.cost) return 'Insufficient treasury';
  return null;
}

export function queueBuilding(state: GameState, civ: Civ, p: Planet, b: BuildingId): boolean {
  if (canBuild(state, civ, p, b)) return false;
  const def = BUILDINGS[b];
  civ.treasury -= def.cost;
  civ.budget.construction += def.cost;
  p.construction.push({ building: b, progress: 0, total: def.time });
  return true;
}

export function constructionTick(state: GameState) {
  for (const p of state.planets) {
    if (p.ownerId === null || !p.construction.length) continue;
    const civ = state.civs[p.ownerId];
    const speed = 0.4 + 0.6 * civ.market.fill.materials;
    const c = p.construction[0];
    c.progress += speed;
    if (c.progress >= c.total) {
      p.buildings[c.building] = (p.buildings[c.building] ?? 0) + 1;
      p.construction.shift();
      p.specialization = specializationOf(p);
    }
  }
}

// ---------------------------------------------------------------------------
// Colonisation
export function colonyCandidates(state: GameState, civ: Civ) {
  const fx = techFx(civ);
  const reach = jumpsFromOwned(state, civ.id, fx.range);
  const out: { p: Planet; score: number; jumps: number }[] = [];
  for (const [sid, jumps] of reach) {
    const s = state.stars[sid];
    if (s.ownerId !== null && s.ownerId !== civ.id) continue;
    for (const pid of s.planetIds) {
      const p = state.planets[pid];
      if (p.ownerId !== null || civ.colonies.some((c) => c.planetId === pid)) continue;
      const hab = p.type === 'gas' ? 0.25 : clamp(p.habitability + fx.hab, 0, 1);
      if (hab < 0.12) continue;
      const richness = GOODS.reduce((a, g) => a + p.rich[g] * GOOD_INFO[g].base, 0) / 120;
      out.push({ p, score: hab * p.size * 0.6 + richness - jumps * 0.4 + (s.feature ? 0.5 : 0), jumps });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

export const COLONY_BASE = 5000;
export const colonyCost = (state: GameState, civ: Civ) => Math.round(COLONY_BASE * (1 + state.planets.filter((p) => p.ownerId === civ.id).length * 0.12));
/** @deprecated use colonyCost */
export const COLONY_COST = COLONY_BASE;

export function canColonize(state: GameState, civ: Civ, p: Planet): string | null {
  if (p.ownerId !== null) return 'Already settled';
  if (civ.treasury < colonyCost(state, civ)) return `Requires ${colonyCost(state, civ)} credits`;
  if (civ.colonies.length >= 3) return 'Too many colony ships underway (3)';
  if (!colonyCandidates(state, civ).some((c) => c.p.id === p.id)) return 'Out of range or uninhabitable';
  return null;
}

export function startColony(state: GameState, civ: Civ, p: Planet): boolean {
  if (canColonize(state, civ, p)) return false;
  civ.treasury -= colonyCost(state, civ);
  const path = findPath(state, civ.capitalStarId, p.starId) ?? [];
  civ.colonies.push({ planetId: p.id, eta: state.tick + 14 + Math.ceil(path.length * 2) });
  return true;
}

export function colonyTick(state: GameState, rng: Rng) {
  for (const civ of state.civs) {
    if (!civ.alive) continue;
    civ.colonies = civ.colonies.filter((c) => {
      if (state.tick < c.eta) return true;
      const p = state.planets[c.planetId];
      const s = state.stars[p.starId];
      if (p.ownerId !== null || (s.ownerId !== null && s.ownerId !== civ.id)) {
        addEvent(state, 'colonization', `A ${civ.adjective} colony expedition to ${p.name} finds the world already claimed and turns back.`, { civs: [civ.id], planets: [p.id] });
        return false;
      }
      const cap = state.planets[civ.capitalPlanetId];
      p.ownerId = civ.id; p.culture = civ.id; p.founded = state.tick; p.pops = emptyPops();
      const settlers = p.type === 'gas' ? 0.6 : 1.4;
      const mix: [keyof Planet['pops'], number][] = [['workers', 0.45], ['farmers', 0.2], ['engineers', 0.15], ['merchants', 0.06], ['officials', 0.05], ['military', 0.05], ['scientists', 0.03], ['elites', 0.01]];
      for (const [s, f] of mix) {
        const moved = Math.min(cap.pops[s].size * 0.02, settlers * f);
        cap.pops[s].size -= moved; p.pops[s].size += moved; p.pops[s].sol = 55; p.pops[s].income = 30;
      }
      p.buildings = p.type === 'gas' ? { harvester: 1 } : { housing: 1, farm: p.rich.food > 0.5 ? 1 : 0, mine: p.rich.metals > 0.9 ? 1 : 0, waterworks: 1 };
      for (const k of Object.keys(p.buildings) as BuildingId[]) if (!p.buildings[k]) delete p.buildings[k];
      p.specialization = specializationOf(p);
      s.ownerId = civ.id;
      addEvent(state, 'colonization', `The ${civ.name} founds a colony on ${p.name} in the ${s.name} system.`, { civs: [civ.id], planets: [p.id], stars: [s.id] });
      void rng;
      return false;
    });
  }
}

// ---------------------------------------------------------------------------
// Frontier outposts: claim an adjacent unowned system, extending borders,
// colonisation range and control of hyperlane chokepoints.
export const OUTPOST_BASE = 2500;
export const outpostCost = (state: GameState, civ: Civ) => Math.round(OUTPOST_BASE * (1 + state.stars.filter((s) => s.ownerId === civ.id).length * 0.09));
/** @deprecated use outpostCost */
export const OUTPOST_COST = OUTPOST_BASE;
export function canOutpost(state: GameState, civ: Civ, starId: number): string | null {
  const s = state.stars[starId];
  if (s.ownerId !== null) return 'System already claimed';
  if (!s.lanes.some((l) => state.stars[l].ownerId === civ.id)) return 'Must border your territory';
  if (civ.treasury < outpostCost(state, civ)) return `Requires ${outpostCost(state, civ)} credits`;
  return null;
}
export function buildOutpost(state: GameState, civ: Civ, starId: number): boolean {
  if (canOutpost(state, civ, starId)) return false;
  civ.treasury -= outpostCost(state, civ);
  const s = state.stars[starId];
  s.ownerId = civ.id;
  addEvent(state, 'colonization', `The ${civ.name} raises a frontier outpost in the ${s.name} system${s.feature ? ` (${s.feature})` : ''}.`, { civs: [civ.id], stars: [starId] });
  return true;
}
function systemValue(state: GameState, starId: number) {
  const s = state.stars[starId];
  let v = s.lanes.length * 0.4 + (s.feature ? 2 : 0) + (s.belt ? 0.5 : 0);
  for (const pid of s.planetIds) { const p = state.planets[pid]; v += p.habitability * p.size * 0.3 + (p.type === 'gas' ? 0.8 : 0); }
  return v;
}

// ---------------------------------------------------------------------------
// Technology
export function availableTechs(civ: Civ) {
  return TECHS.filter((t) => !civ.tech.done.includes(t.id) && t.req.every((r) => civ.tech.done.includes(r)));
}
export function techCost(civ: Civ, id: string) {
  return TECH_MAP[id].cost * (1 + civ.tech.done.length * 0.012);
}

export function techTick(state: GameState, rng: Rng) {
  for (const civ of state.civs) {
    if (!civ.alive) continue;
    if (!civ.tech.current) {
      const av = availableTechs(civ);
      if (!av.length) continue;
      if (civ.isPlayer && !civ.autopilot) continue;
      civ.tech.current = rng.weighted(av, (t) => {
        let w = 1 / t.cost * 1000;
        if (t.cat === 'Military') w *= 0.5 + civ.personality.aggression * 1.5;
        if (t.cat === 'Computing') w *= 0.6 + civ.personality.science;
        if (t.cat === 'Communications') w *= 0.6 + civ.personality.trade;
        return w;
      }).id;
      civ.tech.progress = 0;
    }
    civ.tech.rate = civ.research;
    civ.tech.progress += civ.research;
    const cost = techCost(civ, civ.tech.current);
    if (civ.tech.progress >= cost) {
      const t = TECH_MAP[civ.tech.current];
      civ.tech.done.push(t.id);
      civ.tech.progress -= cost;
      civ.tech.current = null;
      addEvent(state, 'tech', `${civ.adjective} researchers achieve a breakthrough: ${t.name}.`, { civs: [civ.id] });
    }
  }
}

// ---------------------------------------------------------------------------
// AI planning
const PRODUCER: Partial<Record<GoodId, BuildingId>> = {
  food: 'farm', water: 'waterworks', metals: 'mine', energy: 'power', fuel: 'harvester',
  materials: 'foundry', components: 'fabricator', consumer: 'consumer',
};

export function aiEconomy(state: GameState, civ: Civ, rng: Rng) {
  const planets = civPlanets(state, civ.id);
  if (!planets.length) return;
  const m = civ.market;
  const fx = techFx(civ);
  // 1) fix the worst shortage
  const shortages = GOODS.map((g) => ({ g, pressure: (1 - m.fill[g]) * 3 + Math.max(0, m.price[g] / GOOD_INFO[g].base - 1) }))
    .filter((x) => x.pressure > 0.25).sort((a, b) => b.pressure - a.pressure);
  const reserve = 6000;
  let budget = civ.treasury - reserve;
  for (const sh of shortages.slice(0, 3)) {
    const b = PRODUCER[sh.g];
    if (!b || budget < BUILDINGS[b].cost) continue;
    const rich = BUILDINGS[b].richness;
    const site = planets.filter((p) => !canBuild(state, civ, p, b)).sort((x, y) => siteScore(y, b, rich) - siteScore(x, b, rich))[0];
    if (site && queueBuilding(state, civ, site, b)) budget -= BUILDINGS[b].cost;
  }
  // 2) jobs for the unemployed / housing for the crowded
  for (const p of [...planets].sort((x, y) => planetPop(y) - planetPop(x))) {
    if (budget < 2000) break;
    const pop = planetPop(p);
    const emp = STRATA.reduce((a, s) => a + p.pops[s].employed, 0);
    const cap = capacityOf(p, fx.hab);
    if (pop / cap > 0.85 && !canBuild(state, civ, p, 'housing')) { queueBuilding(state, civ, p, 'housing'); budget -= BUILDINGS.housing.cost; continue; }
    if (pop * 0.5 - emp > Math.max(1.5, pop * 0.04)) {
      const opts: BuildingId[] = ['consumer', 'foundry', 'mine', 'farm', 'power', 'tradehub', 'lab'];
      const pick = opts.filter((b) => !canBuild(state, civ, p, b)).sort((x, y) => jobValue(civ, y, p) - jobValue(civ, x, p))[0];
      if (pick && queueBuilding(state, civ, p, pick)) budget -= BUILDINGS[pick].cost;
    }
  }
  // 3) administration, research and navy infrastructure
  const cap = state.planets[civ.capitalPlanetId];
  budget = civ.treasury - reserve;
  if (civ.admin.used > civ.admin.capacity * 0.9 && budget > 2000) queueBuilding(state, civ, cap, 'admin');
  if (rng.chance(0.3 * civ.personality.science) && budget > 3000) queueBuilding(state, civ, cap, 'lab');
  const yards = planets.reduce((a, p) => a + (p.buildings.shipyard ?? 0), 0);
  if (yards < 2 + civ.personality.aggression * 5 && budget > 4000 && rng.chance(0.3)) queueBuilding(state, civ, cap, 'shipyard');
  if (rng.chance(0.15) && budget > 4000) {
    const site = planets.filter((p) => !canBuild(state, civ, p, 'tradehub')).sort((a, b) => planetPop(b) - planetPop(a))[0];
    if (site) queueBuilding(state, civ, site, civ.personality.trade > 0.6 ? 'tradehub' : 'consumer');
  }
  // 4) frontier outposts toward valuable systems
  if (civ.treasury > outpostCost(state, civ) + reserve && civ.income > civ.expenses && rng.chance(0.06 + civ.personality.expansion * 0.14)) {
    const frontier = state.stars.filter((st) => st.ownerId === null && st.lanes.some((l) => state.stars[l].ownerId === civ.id));
    const t = frontier.sort((a, b) => systemValue(state, b.id) - systemValue(state, a.id))[0];
    if (t) buildOutpost(state, civ, t.id);
  }
  // 5) invest a large surplus into growth
  let invest = civ.treasury - 25000;
  for (let i = 0; i < 6 && invest > 3000; i++) {
    const p = rng.pick(planets);
    const opts: BuildingId[] = ['lab', 'tradehub', 'consumer', 'housing', 'fabricator', 'foundry', 'shipyard', 'defense'];
    const pick = opts.filter((b) => !canBuild(state, civ, p, b)).sort((x, y) => jobValue(civ, y, p) - jobValue(civ, x, p) + rng.range(-20, 20))[0];
    if (pick && queueBuilding(state, civ, p, pick)) invest -= BUILDINGS[pick].cost;
  }
  // 6) colonisation
  if (civ.treasury > colonyCost(state, civ) + 4000 && rng.chance(0.07 + civ.personality.expansion * 0.14)) {
    const cand = colonyCandidates(state, civ)[0];
    if (cand) startColony(state, civ, cand.p);
  }
}

function siteScore(p: Planet, b: BuildingId, rich?: GoodId) {
  const pop = planetPop(p);
  const emp = STRATA.reduce((a, s) => a + p.pops[s].employed, 0);
  return (rich ? p.rich[rich] * 3 : 1) + (pop - emp) / Math.max(1, pop) * 4 + p.access * 2 - p.construction.length;
}
function jobValue(civ: Civ, b: BuildingId, p: Planet) {
  const def = BUILDINGS[b];
  let v = 0;
  for (const [g, amt] of Object.entries(def.outputs) as [GoodId, number][]) v += amt * civ.market.price[g] * (def.richness ? p.rich[def.richness] : 1);
  for (const [g, amt] of Object.entries(def.inputs) as [GoodId, number][]) v -= amt * civ.market.price[g];
  if (def.research) v += 20 * civ.personality.science;
  if (def.trade) v += 15 * civ.personality.trade;
  return v;
}

export function aiMilitary(state: GameState, civ: Civ, rng: Rng) {
  // shipbuilding
  const atWar = state.wars.some((w) => w.attackers.includes(civ.id) || w.defenders.includes(civ.id));
  const want: HullClass = civ.navyPoints > HULL_CLASSES.heavy.navy * 1.5 && civ.treasury > 8000 ? 'heavy' : civ.navyPoints > HULL_CLASSES.medium.navy * 1.5 ? 'medium' : 'light';
  const reserve = atWar ? 2000 : 9000 - civ.personality.aggression * 4000;
  for (let i = 0; i < 4; i++) {
    if (civ.treasury - HULL_CLASSES[want].cost < reserve) break;
    if (!atWar && civ.income - civ.expenses < HULL_CLASSES[want].upkeep * 1.5) break;
    if (!buildShip(state, civ, want, rng)) break;
  }
  // austerity: decommission ships when deep in debt
  if (civ.treasury < -Math.max(5000, civ.income * 6)) {
    for (const f of state.fleets) if (f.civId === civ.id) for (const k of ['light', 'medium', 'heavy']) f.ships[k] = Math.floor((f.ships[k] ?? 0) * 0.9);
  }
  const fleets = state.fleets.filter((f) => f.civId === civ.id);
  const enemies = state.civs.filter((c) => c.alive && civ.relations[c.id]?.war);
  // defend: enemy fleets inside our territory
  const intruders = state.fleets.filter((f) => enemies.some((e) => e.id === f.civId) && state.stars[f.starId].ownerId === civ.id);
  for (const f of fleets) {
    if (f.path.length) continue;
    const power = fleetPower(state, f);
    if (intruders.length) {
      const t = intruders.sort((a, b) => fleetPower(state, a) - fleetPower(state, b))[0];
      if (power > fleetPower(state, t) * 0.9) { orderFleet(state, f, t.starId, 'defend'); continue; }
    }
    if (enemies.length && power > 8) {
      // strike the weakest adjacent enemy system
      const targets = state.stars.filter((s) => s.ownerId !== null && enemies.some((e) => e.id === s.ownerId) && s.lanes.some((l) => state.stars[l].ownerId === civ.id));
      const t = targets.sort((a, b) => defenseOf(state, a.id) - defenseOf(state, b.id) + rng.range(-1, 1))[0];
      if (t && f.starId !== t.id) { orderFleet(state, f, t.id, 'attack'); continue; }
      if (t && f.starId === t.id) continue; // sieging
    }
    if (!enemies.length && f.starId !== civ.capitalStarId && f.mission !== 'patrol') orderFleet(state, f, civ.capitalStarId, 'move');
  }
  // merge idle fleets at the capital
  const atCap = fleets.filter((f) => f.starId === civ.capitalStarId && !f.path.length);
  if (atCap.length > 1) {
    const main = atCap[0];
    for (const o of atCap.slice(1)) {
      for (const k of ['light', 'medium', 'heavy']) main.ships[k] = (main.ships[k] ?? 0) + (o.ships[k] ?? 0);
      o.ships = { light: 0, medium: 0, heavy: 0 };
    }
  }
  void civStrength;
}

function defenseOf(state: GameState, starId: number) {
  return state.stars[starId].planetIds.reduce((a, id) => a + (state.planets[id].buildings.defense ?? 0), 0)
    + state.fleets.filter((f) => f.starId === starId).reduce((a, f) => a + fleetPower(state, f), 0);
}

export { PLANET_TYPES };
