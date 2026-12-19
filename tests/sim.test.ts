import { describe, expect, test } from 'vitest';
import { createGame, tick, applyCommand } from '../src/sim/engine';
import { generateGalaxy } from '../src/sim/galaxy';
import { economyTick } from '../src/sim/economy';
import { Rng } from '../src/sim/rng';
import { planetPop } from '../src/sim/util';
import { declareWar } from '../src/sim/diplomacy';
import { conquer } from '../src/sim/military';
import { GOODS } from '../src/sim/types';

describe('galaxy generation', () => {
  test('is reproducible from a seed', () => {
    const a = generateGalaxy('ORION-7');
    const b = generateGalaxy('ORION-7');
    expect(JSON.stringify(a)).toEqual(JSON.stringify(b));
    const c = generateGalaxy('ORION-8');
    expect(JSON.stringify(c.stars.map((s) => s.name))).not.toEqual(JSON.stringify(a.stars.map((s) => s.name)));
  });
  test('hyperlane graph is connected and civilisations are placed', () => {
    const g = generateGalaxy('CONNECT');
    const seen = new Set([0]);
    const q = [0];
    while (q.length) for (const n of g.stars[q.shift()!].lanes) if (!seen.has(n)) { seen.add(n); q.push(n); }
    expect(seen.size).toBe(g.stars.length);
    expect(g.civs.length).toBe(7);
    for (const c of g.civs) {
      expect(g.planets[c.capitalPlanetId].ownerId).toBe(c.id);
      expect(planetPop(g.planets[c.capitalPlanetId])).toBeGreaterThan(800);
    }
    const types = new Set(g.planets.map((p) => p.type));
    for (const t of ['ocean', 'desert', 'frozen', 'volcanic', 'gas', 'terran']) expect(types.has(t as never)).toBe(true);
  });
});

describe('simulation', () => {
  test('ticks deterministically given the same commands', () => {
    const a = createGame('DET', 2), b = createGame('DET', 2);
    for (let i = 0; i < 36; i++) { tick(a); tick(b); }
    applyCommand(a, { type: 'research', techId: 'fusion2' });
    applyCommand(b, { type: 'research', techId: 'fusion2' });
    for (let i = 0; i < 12; i++) { tick(a); tick(b); }
    expect(JSON.stringify(a)).toEqual(JSON.stringify(b));
  });

  test('starting economies are stable (no famine, positive living standards)', () => {
    const s = createGame('STABLE', 0);
    for (let i = 0; i < 24; i++) tick(s);
    for (const c of s.civs.slice(0, 7)) {
      expect(c.market.fill.food).toBeGreaterThan(0.8);
      const cap = s.planets[c.capitalPlanetId];
      expect(cap.stats.sol.at(-1)!).toBeGreaterThan(25);
    }
  });

  test('trade disruption: blockading a colony cuts its market access', () => {
    const s = createGame('BLOCKADE', 0);
    const enemy = s.civs[1], me = s.civs[0];
    const colony = s.planets.find((p) => p.ownerId === 0 && p.id !== me.capitalPlanetId)!;
    declareWar(s, enemy, me);
    const f = s.fleets.find((x) => x.civId === enemy.id)!;
    f.starId = colony.starId; f.path = [];
    const rng = new Rng(1);
    for (let i = 0; i < 4; i++) economyTick(s, rng);
    expect(colony.access).toBeLessThan(0.6);
  });

  test('shortages raise prices', () => {
    const s = createGame('PRICES', 0);
    const c = s.civs[0];
    const before = c.market.price.food;
    for (const p of s.planets) if (p.ownerId === 0) delete p.buildings.farm;
    const rng = new Rng(3);
    for (let i = 0; i < 6; i++) economyTick(s, rng);
    expect(c.market.price.food).toBeGreaterThan(before * 1.5);
    expect(c.market.fill.food).toBeLessThan(0.5);
  });

  test('conquest transfers planets and records history', () => {
    const s = createGame('WAR', 0);
    const target = s.planets.find((p) => p.ownerId === 1 && p.id !== s.civs[1].capitalPlanetId)!;
    declareWar(s, s.civs[0], s.civs[1]);
    const n = s.events.length;
    conquer(s, target.starId, 0);
    expect(target.ownerId).toBe(0);
    expect(s.events.length).toBeGreaterThan(n);
    expect(target.history.length).toBeGreaterThan(0);
  });

  test('player commands: build, colonise, laws', () => {
    const s = createGame('CMD', 0);
    const me = s.civs[0];
    const cap = s.planets[me.capitalPlanetId];
    const r = applyCommand(s, { type: 'build', planetId: cap.id, building: 'lab' });
    expect(r.ok).toBe(true);
    expect(cap.construction.length).toBe(1);
    const r2 = applyCommand(s, { type: 'law', group: 'taxes', option: 'high' });
    expect(r2.ok).toBe(true);
    for (let i = 0; i < 20; i++) tick(s);
    expect(cap.buildings.lab).toBeGreaterThan(0);
  });

  test('long run stays numerically sane', () => {
    const s = createGame('LONG', 3);
    s.civs[3].autopilot = true;
    for (let i = 0; i < 120; i++) tick(s);
    for (const c of s.civs) for (const g of GOODS) expect(Number.isFinite(c.market.price[g])).toBe(true);
    for (const p of s.planets) expect(Number.isFinite(planetPop(p))).toBe(true);
    expect(s.events.length).toBeGreaterThan(50);
  });
});

describe('long campaign', () => {
  test('tech tree is large, acyclic and fully reachable', async () => {
    const { TECHS, TECH_MAP } = await import('../src/sim/data');
    expect(TECHS.length).toBeGreaterThan(100);
    for (const t of TECHS) for (const r of t.req) expect(TECH_MAP[r], `${t.id} needs ${r}`).toBeTruthy();
    const done = new Set<string>();
    let progress = true;
    while (progress) { progress = false; for (const t of TECHS) if (!done.has(t.id) && t.req.every((r) => done.has(r))) { done.add(t.id); progress = true; } }
    expect(done.size).toBe(TECHS.length);
    const { PROJECTS } = await import('../src/sim/campaign');
    for (const p of PROJECTS) expect(TECH_MAP[p.tech], p.tech).toBeTruthy();
  });

  test('a decade passes without the galaxy collapsing; events fire; AI stays at peace early', () => {
    const s = createGame('PACE', 0);
    s.civs[0].autopilot = true;
    for (let i = 0; i < 120; i++) tick(s);
    expect(s.wars.length).toBe(0);
    for (const c of s.civs.slice(0, 7)) expect(c.alive).toBe(true);
    expect(s.events.some((e) => e.kind === 'crisis')).toBe(true);
  });

  test('the Hollow Tide spawns, fights and can be weathered', () => {
    const s = createGame('TIDE', 1);
    s.civs[1].autopilot = true;
    s.crisisYear = 2852;
    for (let i = 0; i < 60; i++) tick(s);
    expect(s.crisis).not.toBeNull();
    expect(s.era).toBe('The Hollow Tide');
    expect(s.civs[s.crisis!.civId].crisis).toBe(true);
    for (let i = 0; i < 120; i++) tick(s);
    expect(s.events.filter((e) => e.text.includes('Hollow Tide')).length).toBeGreaterThan(2);
    for (const c of s.civs) for (const g of ['food', 'energy'] as const) expect(Number.isFinite(c.market.price[g])).toBe(true);
  });

  test('player decisions pause and resolve', () => {
    const s = createGame('EVT', 0);
    let guard = 0;
    while (!s.pendingEvent && guard++ < 600) tick(s);
    expect(s.pendingEvent).not.toBeNull();
    const r = applyCommand(s, { type: 'eventChoice', index: 0 });
    expect(r.ok).toBe(true);
    expect(s.pendingEvent).toBeNull();
  });
});
