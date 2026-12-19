// Fleets, movement along hyperlanes, supply, battles, sieges and conquest.
import { HULL_CLASSES } from './data';
import type { HullClass } from './data';
import { clamp } from './rng';
import type { Rng } from './rng';
import type { Civ, Fleet, GameState } from './types';
import { addEvent } from './history';
import { razeSystem } from './endgame';
import { fleetRawPower } from './economy';
import { NameGen } from './names';
import { findPath, pushStat, techFx } from './util';

export function fleetPower(state: GameState, f: Fleet) {
  const civ = state.civs[f.civId];
  return fleetRawPower(f) * (1 + techFx(civ).fleet) * (0.45 + 0.55 * f.supply) * (civ.crisis ? 1.35 : 1);
}

export function civStrength(state: GameState, civId: number) {
  return state.fleets.filter((f) => f.civId === civId).reduce((a, f) => a + fleetPower(state, f), 0);
}

export function createFleet(state: GameState, civ: Civ, starId: number, ships: Partial<Record<HullClass, number>>, rng: Rng): Fleet {
  const n = state.fleets.filter((f) => f.civId === civ.id).length;
  const f: Fleet = {
    id: state.nextId++, civId: civ.id, name: new NameGen(rng).fleet(civ.adjective, n), starId, path: [], progress: 0,
    ships: { light: ships.light ?? 0, medium: ships.medium ?? 0, heavy: ships.heavy ?? 0 }, supply: 1, mission: 'idle', targetStarId: null,
  };
  state.fleets.push(f);
  return f;
}

/** Spend accumulated navy points + treasury on new hulls at the capital. */
export function buildShip(state: GameState, civ: Civ, cls: HullClass, rng: Rng): boolean {
  const h = HULL_CLASSES[cls];
  if (civ.navyPoints < h.navy || civ.treasury < h.cost) return false;
  civ.navyPoints -= h.navy; civ.treasury -= h.cost;
  let home = state.fleets.find((f) => f.civId === civ.id && f.starId === civ.capitalStarId && f.path.length === 0 && f.mission !== 'attack');
  if (!home) home = createFleet(state, civ, civ.capitalStarId, {}, rng);
  home.ships[cls] = (home.ships[cls] ?? 0) + 1;
  return true;
}

export function orderFleet(state: GameState, f: Fleet, target: number, mission: Fleet['mission'] = 'move') {
  const path = findPath(state, f.starId, target);
  if (!path) return false;
  f.path = path; f.progress = 0; f.targetStarId = target; f.mission = mission;
  return true;
}

export function militaryTick(state: GameState, rng: Rng) {
  // movement & supply
  for (const f of state.fleets) {
    const civ = state.civs[f.civId];
    if (!civ?.alive) continue;
    const fx = techFx(civ);
    if (f.path.length) {
      f.progress += 0.45 * (1 + fx.speed) * (state.stars[f.starId].nebulaId !== null ? 0.6 : 1);
      while (f.progress >= 1 && f.path.length) {
        f.progress -= 1;
        f.starId = f.path.shift()!;
      }
      if (!f.path.length) { f.progress = 0; if (f.mission === 'move') f.mission = 'idle'; }
    }
    const owner = state.stars[f.starId].ownerId;
    const friendly = owner === f.civId || (owner !== null && (civ.relations[owner]?.alliance));
    f.supply = clamp(f.supply + (friendly ? 0.15 : owner === null ? -0.02 : -0.05), 0.2, 1);
  }
  // battles: hostile fleets sharing a system
  const byStar = new Map<number, Fleet[]>();
  for (const f of state.fleets) { if (!byStar.has(f.starId)) byStar.set(f.starId, []); byStar.get(f.starId)!.push(f); }
  for (const [starId, fleets] of byStar) {
    if (fleets.length < 2) continue;
    const civIds = [...new Set(fleets.map((f) => f.civId))];
    for (let i = 0; i < civIds.length; i++) for (let j = i + 1; j < civIds.length; j++) {
      const a = civIds[i], b = civIds[j];
      if (!state.civs[a].relations[b]?.war) continue;
      battle(state, starId, fleets.filter((f) => f.civId === a), fleets.filter((f) => f.civId === b), rng);
    }
  }
  state.fleets = state.fleets.filter((f) => fleetRawPower(f) > 0.01);
  // sieges: a fleet in an enemy system with no defending fleet
  for (const s of state.stars) {
    if (s.ownerId === null) { s.siege = null; continue; }
    const owner = state.civs[s.ownerId];
    const here = state.fleets.filter((f) => f.starId === s.id && f.path.length === 0);
    const besiegers = here.filter((f) => owner.relations[f.civId]?.war);
    const defenders = here.filter((f) => f.civId === s.ownerId || owner.relations[f.civId]?.alliance);
    if (!besiegers.length || defenders.length) { if (s.siege) s.siege.progress = Math.max(0, s.siege.progress - 0.1); if (s.siege && s.siege.progress <= 0) s.siege = null; continue; }
    const attacker = besiegers.sort((x, y) => fleetPower(state, y) - fleetPower(state, x))[0].civId;
    const power = besiegers.filter((f) => f.civId === attacker).reduce((x, f) => x + fleetPower(state, f), 0);
    // planetary defenses: shield grids plus militia drawn from the population
    const defense = s.planetIds.reduce((x, id) => {
      const p = state.planets[id];
      if (p.ownerId !== s.ownerId) return x;
      return x + (p.buildings.defense ?? 0) * 2 + Math.sqrt(p.pops.military.size * 4 + p.pops.workers.size * 0.2);
    }, 0) * (1 + techFx(owner).defense);
    if (!s.siege || s.siege.civId !== attacker) s.siege = { civId: attacker, progress: 0 };
    s.siege.progress += clamp(power / (defense * 9 + 20), 0.015, 0.12);
    if (s.siege.progress >= 1) conquer(state, s.id, attacker);
  }
  for (const c of state.civs) if (c.alive) pushStat(c.stats.strength, civStrength(state, c.id));
}

function battle(state: GameState, starId: number, A: Fleet[], B: Fleet[], rng: Rng) {
  const pa = A.reduce((x, f) => x + fleetPower(state, f), 0);
  const pb = B.reduce((x, f) => x + fleetPower(state, f), 0);
  if (pa <= 0 || pb <= 0) return;
  const lossA = clamp(0.22 * (pb / pa) * rng.range(0.8, 1.2), 0.02, 1);
  const lossB = clamp(0.22 * (pa / pb) * rng.range(0.8, 1.2), 0.02, 1);
  const apply = (fs: Fleet[], loss: number) => {
    for (const f of fs) for (const k of ['light', 'medium', 'heavy'] as const) {
      const n = f.ships[k] ?? 0;
      const lost = loss >= 0.98 ? n : Math.min(n, Math.round(n * loss * (k === 'heavy' ? 0.7 : k === 'medium' ? 0.9 : 1.2) + (rng.chance(n * loss % 1) ? 1 : 0)));
      f.ships[k] = n - lost;
    }
  };
  apply(A, lossA); apply(B, lossB);
  const ca = state.civs[A[0].civId], cb = state.civs[B[0].civId];
  const war = state.wars.find((w) => (w.attackers.includes(ca.id) && w.defenders.includes(cb.id)) || (w.attackers.includes(cb.id) && w.defenders.includes(ca.id)));
  const winner = pa > pb ? ca : cb;
  if (war) war.score += (war.attackers.includes(winner.id) ? 1 : -1) * clamp(Math.abs(pa - pb) / 10, 1, 8);
  ca.warExhaustion += lossA * 4; cb.warExhaustion += lossB * 4;
  if (pa + pb > 12 && Math.min(pa, pb) > 3) {
    addEvent(state, 'battle', `Battle of ${state.stars[starId].name}: the ${ca.name} (${Math.round(pa)}) clashes with the ${cb.name} (${Math.round(pb)}); the ${winner.name} holds the field.`, { civs: [ca.id, cb.id], stars: [starId] });
  }
}

export function conquer(state: GameState, starId: number, civId: number) {
  const s = state.stars[starId];
  const loser = s.ownerId!;
  const civ = state.civs[civId];
  if (civ.crisis) { razeSystem(state, starId); checkCapital(state, loser, civ); return; }
  s.ownerId = civId; s.siege = null;
  const taken: number[] = [];
  for (const pid of s.planetIds) {
    const p = state.planets[pid];
    if (p.ownerId === loser) { p.ownerId = civId; p.unrest = Math.max(p.unrest, 55); p.construction = []; taken.push(pid); }
  }
  const war = state.wars.find((w) => (w.attackers.includes(civId) && w.defenders.includes(loser)) || (w.attackers.includes(loser) && w.defenders.includes(civId)));
  if (war) war.score += (war.attackers.includes(civId) ? 1 : -1) * (6 + taken.length * 6);
  state.civs[loser].warExhaustion += 6 + taken.length * 4;
  addEvent(state, 'conquest', `The ${civ.name} seizes the ${s.name} system from the ${state.civs[loser].name}${taken.length ? `, annexing ${taken.map((id) => state.planets[id].name).join(', ')}` : ''}.`, { civs: [civId, loser], stars: [starId], planets: taken }, state.tick, true);
  checkCapital(state, loser, civ);
}

function checkCapital(state: GameState, loser: number, civ: Civ) {
  const civId = civ.id;
  // capital lost -> relocate or collapse
  const lc = state.civs[loser];
  if (state.planets[lc.capitalPlanetId].ownerId !== loser) {
    const rest = state.planets.filter((p) => p.ownerId === loser).sort((a, b) => b.pops.workers.size - a.pops.workers.size);
    if (rest.length) {
      lc.capitalPlanetId = rest[0].id; lc.capitalStarId = rest[0].starId;
      addEvent(state, 'crisis', `The ${lc.name} relocates its capital to ${rest[0].name}.`, { civs: [loser], planets: [rest[0].id] });
    } else {
      lc.alive = false;
      for (const st of state.stars) if (st.ownerId === loser) st.ownerId = null;
      state.fleets = state.fleets.filter((f) => f.civId !== loser);
      for (const c of state.civs) { if (c.relations[loser]) c.relations[loser].war = false; }
      state.wars = state.wars.filter((w) => { w.attackers = w.attackers.filter((x) => x !== loser); w.defenders = w.defenders.filter((x) => x !== loser); return w.attackers.length && w.defenders.length; });
      addEvent(state, 'crisis', `The ${lc.name} has fallen${civ.crisis ? ' to the Hollow Tide' : `. Its last worlds pass to the ${civ.name}`}.`, { civs: [loser, civId] }, state.tick, true);
    }
  }
}
