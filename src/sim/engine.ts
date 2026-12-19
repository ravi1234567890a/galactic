// Simulation orchestrator: creates games, advances monthly ticks in a fixed
// order and applies player commands. Deterministic for a given seed + commands.
import { Rng } from './rng';
import type { GameState, BuildingId, LawGroup } from './types';
import { generateGalaxy } from './galaxy';
import { economyTick, populationTick } from './economy';
import { politicsTick, holdElection } from './politics';
import { acceptance, breakTreaty, declareRival, declareWar, diplomacyTick, makePeace, peaceAcceptable, signTreaty } from './diplomacy';
import type { TreatyKind } from './diplomacy';
import { buildShip, createFleet, militaryTick, orderFleet } from './military';
import { aiEconomy, aiMilitary, buildOutpost, colonyTick, constructionTick, queueBuilding, startColony, techTick } from './development';
import type { HullClass } from './data';
import { addEvent } from './history';
import { eventsTick, resolveEvent } from './events';
import { campaignTick, pauseProject, startProject } from './endgame';
import { civPlanets, planetPop, pushStat } from './util';

export type Command =
  | { type: 'build'; planetId: number; building: BuildingId }
  | { type: 'cancelBuild'; planetId: number; index: number }
  | { type: 'colonize'; planetId: number }
  | { type: 'outpost'; starId: number }
  | { type: 'research'; techId: string }
  | { type: 'law'; group: LawGroup; option: string }
  | { type: 'treaty'; civId: number; kind: TreatyKind }
  | { type: 'breakTreaty'; civId: number; kind: TreatyKind }
  | { type: 'rival'; civId: number }
  | { type: 'war'; civId: number }
  | { type: 'peace'; warId: number }
  | { type: 'ship'; cls: HullClass }
  | { type: 'moveFleet'; fleetId: number; starId: number }
  | { type: 'splitFleet'; fleetId: number }
  | { type: 'autopilot'; on: boolean }
  | { type: 'eventChoice'; index: number }
  | { type: 'project'; id: string; start: boolean }
  | { type: 'ackVictory' };

export interface CommandResult { ok: boolean; message: string }

export function createGame(seed: string, playerTemplate: number): GameState {
  const state = generateGalaxy(seed);
  state.playerCivId = playerTemplate;
  state.civs[playerTemplate].isPlayer = true;
  const rng = new Rng(state.rng);
  for (const civ of state.civs) {
    createFleet(state, civ, civ.capitalStarId, { light: 6, medium: 3, heavy: 1 }, rng);
    if (civ.personality.aggression > 0.6) createFleet(state, civ, civ.capitalStarId, { light: 4, medium: 2 }, rng);
    if (civ.gov === 'republic' || civ.gov === 'collective') holdElection(state, civ, true);
  }
  const p = state.civs[playerTemplate];
  addEvent(state, 'era', `You assume leadership of the ${p.name}. The year is ${state.epochYear} of the Galactic Era.`, { civs: [p.id] }, 0, true);
  // warm up the economy so prices and incomes start in equilibrium
  for (let i = 0; i < 12; i++) {
    economyTick(state, rng);
    populationTick(state, rng);
  }
  for (const c of state.civs) { c.treasury = 15000; c.stats = { pop: [], gdp: [], treasury: [], stability: [], strength: [] }; }
  for (const pl of state.planets) pl.stats = { pop: [], sol: [] };
  state.rng = rng.state;
  return state;
}

export function tick(state: GameState) {
  const rng = new Rng(state.rng);
  state.tick++;
  economyTick(state, rng);
  populationTick(state, rng);
  constructionTick(state);
  colonyTick(state, rng);
  techTick(state, rng);
  politicsTick(state, rng);
  diplomacyTick(state, rng);
  for (const civ of state.civs) {
    if (!civ.alive) continue;
    if ((!civ.isPlayer || civ.autopilot) && (state.tick + civ.id) % 3 === 0) aiEconomy(state, civ, rng);
    if (!civ.isPlayer || civ.autopilot) aiMilitary(state, civ, rng);
  }
  militaryTick(state, rng);
  eventsTick(state, rng);
  campaignTick(state, rng);
  for (const civ of state.civs) {
    if (!civ.alive) continue;
    pushStat(civ.stats.pop, civPlanets(state, civ.id).reduce((a, p) => a + planetPop(p), 0));
  }
  // economic crisis events (persistent history of shocks)
  for (const civ of state.civs) {
    if (!civ.alive) continue;
    const h = civ.market.history.food;
    if (h.length > 6 && h[h.length - 1] > h[h.length - 7] * 1.8 && state.tick % 6 === 0) {
      addEvent(state, 'crisis', `Food prices soar across the ${civ.name}; bread riots reported.`, { civs: [civ.id] });
    }
    if (civ.treasury < -3000 && state.tick % 12 === 0) addEvent(state, 'crisis', `The ${civ.name} faces a sovereign debt crisis.`, { civs: [civ.id] });
  }
  state.rng = rng.state;
}

export function applyCommand(state: GameState, cmd: Command): CommandResult {
  const me = state.civs[state.playerCivId];
  const rng = new Rng(state.rng);
  const done = (ok: boolean, message: string) => { state.rng = rng.state; return { ok, message }; };
  switch (cmd.type) {
    case 'build': {
      const p = state.planets[cmd.planetId];
      return queueBuilding(state, me, p, cmd.building) ? done(true, 'Construction started') : done(false, 'Cannot build');
    }
    case 'cancelBuild': {
      const p = state.planets[cmd.planetId];
      const c = p.construction.splice(cmd.index, 1)[0];
      if (c) me.treasury += Math.round(c.total ? 0.5 * 100 : 0);
      return done(!!c, 'Cancelled');
    }
    case 'colonize':
      return startColony(state, me, state.planets[cmd.planetId]) ? done(true, 'Colony ship launched') : done(false, 'Cannot colonise');
    case 'outpost':
      return buildOutpost(state, me, cmd.starId) ? done(true, 'Outpost established') : done(false, 'Cannot claim system');
    case 'research':
      if (me.tech.current !== cmd.techId) { me.tech.current = cmd.techId; me.tech.progress *= 0.5; }
      return done(true, 'Research redirected');
    case 'law':
      if (me.pendingLaw) return done(false, 'Another bill is already in the senate');
      me.pendingLaw = { group: cmd.group, option: cmd.option, progress: 0 };
      return done(true, 'Bill introduced');
    case 'treaty': {
      const them = state.civs[cmd.civId];
      if (acceptance(state, me, them, cmd.kind) > 0) { signTreaty(state, me, them, cmd.kind); return done(true, `${them.name} accepts`); }
      them.relations[me.id].opinion -= 2;
      return done(false, `${them.name} declines`);
    }
    case 'breakTreaty':
      breakTreaty(state, me, state.civs[cmd.civId], cmd.kind);
      return done(true, 'Treaty cancelled');
    case 'rival':
      declareRival(state, me, state.civs[cmd.civId]);
      return done(true, 'Rivalry declared');
    case 'war': {
      const them = state.civs[cmd.civId];
      if (state.tick < me.relations[them.id].truceUntil) return done(false, 'A truce is in effect');
      declareWar(state, me, them);
      return done(true, 'War declared');
    }
    case 'peace': {
      const w = state.wars.find((x) => x.id === cmd.warId);
      if (!w) return done(false, 'No such war');
      if (peaceAcceptable(state, w, me.id)) { makePeace(state, w, 'negotiated'); return done(true, 'Peace signed'); }
      return done(false, 'The enemy refuses peace');
    }
    case 'ship':
      return buildShip(state, me, cmd.cls, rng) ? done(true, 'Ship commissioned') : done(false, 'Not enough navy capacity or credits');
    case 'moveFleet': {
      const f = state.fleets.find((x) => x.id === cmd.fleetId && x.civId === me.id);
      if (!f) return done(false, 'No fleet');
      const s = state.stars[cmd.starId];
      const hostile = s.ownerId !== null && me.relations[s.ownerId]?.war;
      return orderFleet(state, f, cmd.starId, hostile ? 'attack' : 'move') ? done(true, 'Fleet under way') : done(false, 'No route');
    }
    case 'eventChoice':
      return resolveEvent(state, cmd.index) ? done(true, 'Decision made') : done(false, 'No pending decision');
    case 'project':
      if (!cmd.start) { pauseProject(me, cmd.id); return done(true, 'Project paused'); }
      return startProject(state, me, cmd.id) ? done(true, 'Megaproject under way') : done(false, 'Cannot start project');
    case 'ackVictory':
      if (state.victory) state.victory.seen = true;
      return done(true, 'The story continues…');
    case 'autopilot':
      me.autopilot = cmd.on;
      return done(true, cmd.on ? 'Governors take charge of the economy and navy' : 'Direct control restored');
    case 'splitFleet': {
      const f = state.fleets.find((x) => x.id === cmd.fleetId && x.civId === me.id);
      if (!f) return done(false, 'No fleet');
      const half: Record<string, number> = {};
      for (const k of ['light', 'medium', 'heavy']) { half[k] = Math.floor((f.ships[k] ?? 0) / 2); f.ships[k] -= half[k]; }
      createFleet(state, me, f.starId, half, rng);
      return done(true, 'Fleet split');
    }
  }
}
