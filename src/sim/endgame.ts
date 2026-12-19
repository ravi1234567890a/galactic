// Campaign layer: eras, megaprojects, scores, victory conditions and the
// late-game Hollow Tide crisis.
import { clamp } from './rng';
import type { Rng } from './rng';
import type { Civ, GameState } from './types';
import { addEvent } from './history';
import { ERAS, PROJECTS, PROJECT_MAP, VICTORY, eraFor } from './campaign';
import { CIV_TEMPLATES } from './data';
import { newCiv } from './galaxy';
import { civStrength, createFleet } from './military';
import { findPath, planetPop } from './util';

export const yearOf = (s: GameState) => s.epochYear + Math.floor(s.tick / 12);

// ---------------------------------------------------------------- projects
export function canStartProject(state: GameState, civ: Civ, id: string): string | null {
  const def = PROJECT_MAP[id];
  if (!def) return 'Unknown project';
  if (civ.projects.some((p) => p.id === id && p.done)) return 'Already completed';
  if (civ.projects.some((p) => p.active)) return 'Another megaproject is under way';
  if (!civ.tech.done.includes(def.tech)) return 'Requires technology';
  if (civ.treasury < def.cost * 0.1) return `Needs ${Math.round(def.cost * 0.1)} credits to break ground`;
  return null;
}
export function startProject(state: GameState, civ: Civ, id: string) {
  if (canStartProject(state, civ, id)) return false;
  const ex = civ.projects.find((p) => p.id === id);
  if (ex) ex.active = true; else civ.projects.push({ id, progress: 0, active: true, done: false });
  addEvent(state, 'reform', `The ${civ.name} breaks ground on the ${PROJECT_MAP[id].name}.`, { civs: [civ.id] }, state.tick, civ.isPlayer);
  return true;
}
export function pauseProject(civ: Civ, id: string) {
  const p = civ.projects.find((x) => x.id === id);
  if (p) p.active = false;
}

function projectsTick(state: GameState, rng: Rng) {
  for (const civ of state.civs) {
    if (!civ.alive || civ.crisis) continue;
    for (const pr of civ.projects) {
      if (!pr.active || pr.done) continue;
      const def = PROJECT_MAP[pr.id];
      const monthly = def.cost / def.months;
      if (civ.treasury < monthly) continue; // stalls while broke
      civ.treasury -= monthly;
      civ.budget.construction += monthly;
      pr.progress += 1 / def.months;
      if (pr.progress >= 1) {
        pr.done = true; pr.active = false; pr.progress = 1;
        addEvent(state, 'discovery', `The ${civ.name} completes the ${def.name}!`, { civs: [civ.id] }, state.tick, true);
        if (pr.id === 'ascension' && !state.victory) declareVictory(state, civ.id, 'Scientific — the Ascension Engine');
      }
    }
    // AI picks a megaproject when it can afford one
    if (!civ.isPlayer && !civ.projects.some((p) => p.active) && rng.chance(0.05)) {
      const options = PROJECTS.filter((d) => !canStartProject(state, civ, d.id) && civ.treasury > d.cost * 0.35);
      if (options.length) {
        const pick = rng.weighted(options, (d) => (d.id === 'ascension' ? 1 + civ.personality.science * 4 : d.id === 'citadel' ? 1 + civ.personality.aggression * 2 : d.id === 'exchange' ? 1 + civ.personality.trade * 2 : 1));
        startProject(state, civ, pick.id);
      }
    }
  }
}

// ---------------------------------------------------------------- scoring & victory
export function scoreOf(state: GameState, civ: Civ) {
  const pop = state.planets.filter((p) => p.ownerId === civ.id).reduce((a, p) => a + planetPop(p), 0);
  const systems = state.stars.filter((s) => s.ownerId === civ.id).length;
  const gdp = civ.stats.gdp.at(-1) ?? 0;
  const projects = civ.projects.filter((p) => p.done).length;
  return Math.round(pop * 0.15 + systems * 25 + civ.tech.done.length * 30 + gdp * 0.004 + projects * 800);
}

function declareVictory(state: GameState, civId: number, type: string) {
  state.victory = { civId, type, tick: state.tick, seen: false };
  addEvent(state, 'era', `${type.startsWith('Defeat') ? '' : 'VICTORY — '}${state.civs[civId].name}: ${type}.`, { civs: [civId] }, state.tick, true);
}

function victoryTick(state: GameState) {
  const majors = state.civs.filter((c) => c.alive && !c.crisis);
  for (const c of majors) c.score = scoreOf(state, c);
  if (state.victory) return;
  const me = state.civs[state.playerCivId];
  if (!me.alive) { declareVictory(state, majors.sort((a, b) => b.score - a.score)[0]?.id ?? me.id, 'Defeat — your civilisation has fallen'); return; }
  const totalPop = state.planets.reduce((a, p) => a + (p.ownerId !== null ? planetPop(p) : 0), 0);
  const gdpTot = majors.reduce((a, c) => a + (c.stats.gdp.at(-1) ?? 0), 0);
  for (const c of majors) {
    const pop = state.planets.filter((p) => p.ownerId === c.id).reduce((a, p) => a + planetPop(p), 0);
    const sys = state.stars.filter((s) => s.ownerId === c.id).length;
    if (pop / Math.max(1, totalPop) >= VICTORY.dominationPop && sys / state.stars.length >= VICTORY.dominationSystems) { declareVictory(state, c.id, 'Domination — master of the Veil'); return; }
    const share = (c.stats.gdp.at(-1) ?? 0) / Math.max(1, gdpTot);
    c.econMonths = share >= VICTORY.economicShare ? c.econMonths + 1 : Math.max(0, c.econMonths - 2);
    if (c.econMonths >= VICTORY.economicMonths) { declareVictory(state, c.id, 'Economic — the Veil runs on your credit'); return; }
  }
  if (yearOf(state) >= state.endYear) {
    const best = majors.sort((a, b) => b.score - a.score)[0];
    declareVictory(state, best.id, `Score — the ${state.endYear} reckoning`);
  }
}

export function victoryProgress(state: GameState, civ: Civ) {
  const majors = state.civs.filter((c) => c.alive && !c.crisis);
  const totalPop = state.planets.reduce((a, p) => a + (p.ownerId !== null ? planetPop(p) : 0), 0);
  const pop = state.planets.filter((p) => p.ownerId === civ.id).reduce((a, p) => a + planetPop(p), 0);
  const sys = state.stars.filter((s) => s.ownerId === civ.id).length;
  const gdpTot = majors.reduce((a, c) => a + (c.stats.gdp.at(-1) ?? 0), 0);
  const asc = civ.projects.find((p) => p.id === 'ascension');
  return {
    popShare: pop / Math.max(1, totalPop), sysShare: sys / state.stars.length,
    gdpShare: (civ.stats.gdp.at(-1) ?? 0) / Math.max(1, gdpTot), econMonths: civ.econMonths,
    ascension: asc ? asc.progress : 0, ascensionUnlocked: civ.tech.done.includes(PROJECT_MAP.ascension.tech),
  };
}

// ---------------------------------------------------------------- the Hollow Tide
function spawnCrisis(state: GameState, rng: Rng) {
  const rim = [...state.stars].sort((a, b) => Math.hypot(b.x, b.z) - Math.hypot(a.x, a.z)).slice(0, 12);
  const home = rng.pick(rim);
  const id = state.civs.length;
  const t = CIV_TEMPLATES[1];
  const capPlanet = state.planets[home.planetIds[0]];
  const c = newCiv(id, { ...t, name: 'Hollow Tide', adjective: 'Hollow', species: 'Unknown', color: '#3dffc0', shipVariant: 'green', hulls: ['omen', 'executioner', 'zenith'], gov: 'throne', ethos: 'Devouring Swarm', lore: 'No signal, no envoys, no demands. Only the fleets, and the silence they leave behind.' }, capPlanet, yearOf(state));
  c.crisis = true; c.treasury = 0; c.capitalStarId = home.id;
  state.civs.push(c);
  const defenders: number[] = [];
  for (const o of state.civs) {
    if (o.id === id) continue;
    o.relations[id] = { opinion: -100, trade: false, nap: false, alliance: false, rival: true, war: true, truceUntil: 0 };
    c.relations[o.id] = { opinion: -100, trade: false, nap: false, alliance: false, rival: true, war: true, truceUntil: 0 };
    if (o.alive) defenders.push(o.id);
  }
  state.wars.push({ id: state.nextId++, attackers: [id], defenders, start: state.tick, goal: 'Extinction', score: 0, claims: [], crisis: true });
  state.crisis = { civId: id, spawned: state.tick, waves: 0, defeated: false };
  addEvent(state, 'era', `THE HOLLOW TIDE — vast unknown fleets pour through the rim at ${home.name}. Every civilisation is at war with them.`, { stars: [home.id] }, state.tick, true);
}

function crisisWave(state: GameState, rng: Rng) {
  const cr = state.crisis!;
  const c = state.civs[cr.civId];
  const strongest = Math.max(...state.civs.filter((x) => x.alive && !x.crisis).map((x) => civStrength(state, x.id)), 60);
  const total = strongest * (0.9 + cr.waves * 0.15);
  for (let i = 0; i < 2; i++) {
    const per = total * (i === 0 ? 0.7 : 0.3);
    const heavy = Math.max(1, Math.round(per * 0.6 / 8)), medium = Math.round(per * 0.3 / 3), light = Math.round(per * 0.1);
    createFleet(state, c, c.capitalStarId, { light, medium, heavy }, rng);
  }
  cr.waves++;
  if (cr.waves > 1) addEvent(state, 'war', `Another wave of the Hollow Tide emerges from the rim (${cr.waves}/6).`, {}, state.tick, true);
}

function crisisTick(state: GameState, rng: Rng) {
  if (!state.crisis) {
    if (yearOf(state) >= state.crisisYear) { spawnCrisis(state, rng); crisisWave(state, rng); }
    return;
  }
  const cr = state.crisis;
  if (cr.defeated) return;
  const c = state.civs[cr.civId];
  if (cr.waves < 6 && state.tick - cr.spawned >= cr.waves * 30) crisisWave(state, rng);
  const fleets = state.fleets.filter((f) => f.civId === c.id);
  for (const f of fleets) {
    f.supply = 1;
    if (f.path.length) continue;
    const here = state.stars[f.starId];
    if (here.ownerId !== null && here.ownerId !== c.id) continue; // besieging
    // hunt the nearest inhabited system
    let best: number | null = null, bestD = Infinity;
    for (const s of state.stars) {
      if (s.ownerId === null) continue;
      const d = Math.hypot(s.x - here.x, s.z - here.z);
      if (d < bestD) { bestD = d; best = s.id; }
    }
    if (best !== null) { const path = findPath(state, f.starId, best); if (path) { f.path = path; f.progress = 0; f.mission = 'attack'; f.targetStarId = best; } }
  }
  if (cr.waves >= 6 && fleets.length === 0) {
    cr.defeated = true; c.alive = false;
    state.wars = state.wars.filter((w) => !w.crisis);
    for (const o of state.civs) if (o.relations[c.id]) o.relations[c.id].war = false;
    addEvent(state, 'era', 'The Hollow Tide is broken. Its last ships fall silent and drift into the dark between the stars.', {}, state.tick, true);
    for (const o of state.civs) if (o.alive && !o.crisis) o.stability = clamp(o.stability + 10, 0, 100);
  }
}

/** Called by military.conquer when the attacker is the crisis: worlds are razed, not annexed. */
export function razeSystem(state: GameState, starId: number) {
  const s = state.stars[starId];
  const loser = s.ownerId;
  s.ownerId = null; s.siege = null;
  const lost: number[] = [];
  for (const pid of s.planetIds) {
    const p = state.planets[pid];
    if (p.ownerId === null) continue;
    lost.push(pid);
    for (const st of Object.values(p.pops)) { st.size *= 0.25; st.employed = 0; }
    for (const k of Object.keys(p.buildings) as (keyof typeof p.buildings)[]) p.buildings[k] = Math.floor((p.buildings[k] ?? 0) * 0.3);
    p.ownerId = null; p.construction = [];
  }
  addEvent(state, 'conquest', `The Hollow Tide devastates the ${s.name} system${lost.length ? `; ${lost.map((i) => state.planets[i].name).join(', ')} fall silent` : ''}.`, { civs: loser !== null ? [loser] : [], stars: [starId], planets: lost }, state.tick, true);
  return loser;
}

// ---------------------------------------------------------------- eras
function eraTick(state: GameState) {
  const e = state.crisis ? ERAS[ERAS.length - 1] : eraFor(Math.min(yearOf(state), ERAS[ERAS.length - 2].year + 1e6 * 0) );
  const name = state.crisis ? ERAS[ERAS.length - 1].name : (e.name === ERAS[ERAS.length - 1].name ? ERAS[ERAS.length - 2].name : e.name);
  if (name !== state.era) {
    state.era = name;
    const def = ERAS.find((x) => x.name === name)!;
    addEvent(state, 'era', `A new era dawns: ${def.name}. ${def.desc}`, {}, state.tick, true);
  }
}

export function campaignTick(state: GameState, rng: Rng) {
  eraTick(state);
  projectsTick(state, rng);
  crisisTick(state, rng);
  if (state.tick % 3 === 0) victoryTick(state);
}
