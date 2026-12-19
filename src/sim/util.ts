import { TECH_MAP } from './data';
import { STRATA } from './types';
import type { BuildingId, Civ, GameState, Planet } from './types';

export const planetPop = (p: Planet) => STRATA.reduce((a, s) => a + p.pops[s].size, 0);
export const planetEmployed = (p: Planet) => STRATA.reduce((a, s) => a + p.pops[s].employed, 0);

export function techFx(civ: Civ) {
  const fx = { prod: {} as Record<string, number>, fleet: 0, speed: 0, growth: 0, research: 0, range: 2, hab: 0, trade: 0, admin: 0, defense: 0, unlock: new Set<BuildingId>() };
  for (const id of civ.tech.done) {
    const t = TECH_MAP[id];
    if (!t) continue;
    for (const [k, v] of Object.entries(t.fx.prod ?? {})) fx.prod[k] = (fx.prod[k] ?? 0) + (v as number);
    fx.fleet += t.fx.fleet ?? 0; fx.speed += t.fx.speed ?? 0; fx.growth += t.fx.growth ?? 0;
    fx.research += t.fx.research ?? 0; fx.range += t.fx.range ?? 0; fx.hab += t.fx.hab ?? 0;
    fx.trade += t.fx.trade ?? 0; fx.admin += t.fx.admin ?? 0; fx.defense += t.fx.defense ?? 0;
    for (const u of t.fx.unlock ?? []) fx.unlock.add(u);
  }
  // completed megaprojects
  const done = (id: string) => civ.projects?.some((p) => p.id === id && p.done);
  if (done('exchange')) fx.trade += 0.5;
  if (done('ark')) { fx.hab += 0.25; fx.growth += 0.2; }
  if (done('citadel')) { fx.fleet += 0.4; fx.defense += 1; }
  if (done('dyson')) { fx.prod.power = (fx.prod.power ?? 0) + 0.6; fx.prod.all = (fx.prod.all ?? 0) + 0.15; }
  if (done('gates')) fx.speed += 1.5;
  return fx;
}

export function civPlanets(state: GameState, civId: number) {
  return state.planets.filter((p) => p.ownerId === civId);
}

export function civStars(state: GameState, civId: number) {
  return state.stars.filter((s) => s.ownerId === civId);
}

export function atWar(state: GameState, a: number, b: number) {
  return !!state.civs[a]?.relations[b]?.war;
}

export function bordering(state: GameState, a: number, b: number) {
  for (const s of state.stars) {
    if (s.ownerId !== a) continue;
    for (const n of s.lanes) if (state.stars[n].ownerId === b) return true;
  }
  return false;
}

/** BFS path along hyperlanes; returns list of star ids excluding start. */
export function findPath(state: GameState, from: number, to: number, ok: (starId: number) => boolean = () => true): number[] | null {
  if (from === to) return [];
  const prev = new Map<number, number>();
  prev.set(from, -1);
  const q = [from];
  while (q.length) {
    const c = q.shift()!;
    for (const n of state.stars[c].lanes) {
      if (prev.has(n) || (!ok(n) && n !== to)) continue;
      prev.set(n, c);
      if (n === to) {
        const path = [to];
        let k = c;
        while (k !== from) { path.unshift(k); k = prev.get(k)!; }
        return path;
      }
      q.push(n);
    }
  }
  return null;
}

export function jumpsFromOwned(state: GameState, civId: number, maxJumps: number): Map<number, number> {
  const dist = new Map<number, number>();
  const q: number[] = [];
  for (const s of state.stars) if (s.ownerId === civId) { dist.set(s.id, 0); q.push(s.id); }
  while (q.length) {
    const c = q.shift()!;
    const d = dist.get(c)!;
    if (d >= maxJumps) continue;
    for (const n of state.stars[c].lanes) if (!dist.has(n)) { dist.set(n, d + 1); q.push(n); }
  }
  return dist;
}

export function pushStat(arr: number[], v: number, max = 240) {
  arr.push(Math.round(v * 100) / 100);
  if (arr.length > max) arr.splice(0, arr.length - max);
}
