// Interest groups, laws, elections, stability, planetary unrest and independence.
import { CIV_TEMPLATES, GOOD_INFO, GOVS, IGS, LAWS, WORKFORCE } from './data';
import { clamp } from './rng';
import type { Rng } from './rng';
import { STRATA } from './types';
import type { Civ, GameState, GovId, IgId, LawGroup, Planet } from './types';
import { addEvent } from './history';
import { civPlanets, planetPop, pushStat } from './util';
import { newCiv } from './galaxy';

export function lawOption(group: LawGroup, id: string) {
  return LAWS[group].options.find((o) => o.id === id)!;
}

function lawPref(civ: Civ, ig: IgId) {
  let v = 0;
  for (const g of Object.keys(LAWS) as LawGroup[]) v += lawOption(g, civ.laws[g]).ig[ig] ?? 0;
  return v;
}

function stratumSol(state: GameState, civ: Civ, strata: string[]) {
  let s = 0, n = 0;
  for (const p of civPlanets(state, civ.id)) for (const st of strata) {
    const pg = p.pops[st as keyof Planet['pops']];
    s += pg.sol * pg.size; n += pg.size;
  }
  return n ? s / n : 50;
}

export function politicsTick(state: GameState, rng: Rng) {
  for (const civ of state.civs) {
    if (!civ.alive) continue;
    const planets = civPlanets(state, civ.id);
    const gov = GOVS[civ.gov];
    // ---- clout from pop size x wealth
    const raw: Record<IgId, number> = { industrialists: 0, merchants: 0, academy: 0, agrarians: 0, labor: 0, officers: 0, bureaucrats: 0, autonomists: 0 };
    let unemployed = 0, total = 0;
    for (const p of planets) {
      for (const s of STRATA) {
        const pg = p.pops[s];
        total += pg.size * WORKFORCE; if (s !== 'elites') unemployed += Math.max(0, pg.size * WORKFORCE - pg.employed);
        const w = pg.size * Math.sqrt(Math.max(1, pg.income));
        for (const ig of Object.keys(IGS) as IgId[]) raw[ig] += w * (IGS[ig].strata[s] ?? 0);
      }
      if (p.id !== civ.capitalPlanetId) raw.autonomists += planetPop(p) * Math.sqrt(30) * (p.autonomy / 100) * 2.5;
    }
    const sum = Object.values(raw).reduce((a, b) => a + b, 0) || 1;
    const unempRate = unemployed / Math.max(1, total);
    const foodRatio = civ.market.price.food / GOOD_INFO.food.base;
    const atWar = Object.values(civ.relations).some((r) => r.war);
    const winning = state.wars.some((w) => (w.attackers.includes(civ.id) && w.score > 10) || (w.defenders.includes(civ.id) && w.score < -10));
    const adminRatio = civ.admin.capacity / Math.max(1, civ.admin.used);
    for (const ig of civ.igs) {
      ig.clout = ig.clout * 0.8 + (raw[ig.id] / sum) * 0.2;
      let ap = lawPref(civ, ig.id) + (gov.favored.includes(ig.id) ? 12 : -2);
      switch (ig.id) {
        case 'labor': ap += (stratumSol(state, civ, ['workers']) - 50) * 0.7 - unempRate * 120; break;
        case 'agrarians': ap += (stratumSol(state, civ, ['farmers']) - 50) * 0.6 + (foodRatio - 1) * 10; break;
        case 'industrialists': ap += (stratumSol(state, civ, ['industrialists', 'elites']) - 60) * 0.5; break;
        case 'merchants': ap += (stratumSol(state, civ, ['merchants']) - 55) * 0.5 + Math.min(15, civ.tradeVolume / 400); break;
        case 'academy': ap += (stratumSol(state, civ, ['scientists']) - 55) * 0.4 + Math.min(10, civ.research / 20); break;
        case 'officers': ap += (atWar ? (winning ? 15 : -15) : 0) + (civ.laws.service !== 'volunteer' ? 5 : -5); break;
        case 'bureaucrats': ap += clamp((adminRatio - 1) * 30, -30, 15); break;
        case 'autonomists': ap += -planets.reduce((a, p) => a + p.autonomy, 0) / Math.max(1, planets.length) * 0.6; break;
      }
      for (const mv of civ.movements) if (mv.igId === ig.id) ap -= mv.strength * 0.15;
      if (civ.treasury < 0) ap -= 8;
      ig.approval = clamp(ig.approval * 0.8 + clamp(ap, -100, 100) * 0.2, -100, 100);
    }
    // ---- government composition
    if (gov.elections) {
      if (civ.nextElection === null) civ.nextElection = state.tick + 24 + rng.int(0, 36);
      if (state.tick >= civ.nextElection) holdElection(state, civ);
      if (!civ.igs.some((i) => i.inGovernment)) holdElection(state, civ, true);
    } else {
      for (const ig of civ.igs) ig.inGovernment = gov.favored.includes(ig.id);
    }
    // ---- stability
    let st = 50 + (gov.mods.stability ?? 0);
    for (const ig of civ.igs) st += ig.clout * ig.approval * (ig.inGovernment ? 0.7 : 0.45);
    st -= civ.warExhaustion * 0.25;
    if (civ.treasury < 0) st -= 10;
    if (adminRatio < 1) st -= (1 - adminRatio) * 30;
    for (const mv of civ.movements) st -= mv.strength * 0.08;
    civ.stability = clamp(civ.stability * 0.85 + clamp(st, 0, 100) * 0.15, 0, 100);
    const govSupport = civ.igs.filter((i) => i.inGovernment).reduce((a, i) => a + i.approval * Math.max(0.05, i.clout), 0);
    civ.legitimacy = clamp(civ.legitimacy * 0.9 + clamp(45 + govSupport * 1.5 + (civ.stability - 50) * 0.5, 0, 100) * 0.1, 0, 100);
    pushStat(civ.stats.stability, civ.stability);
    // ---- movements
    for (const ig of civ.igs) {
      if (ig.id === 'autonomists') continue;
      const existing = civ.movements.find((m) => m.igId === ig.id);
      if (ig.approval < -35 && ig.clout > 0.1 && !existing) {
        const want = bestDemand(civ, ig.id);
        if (want) {
          civ.movements.push({ id: state.nextId++, igId: ig.id, group: want.group, demand: want.option, strength: 10, since: state.tick });
          addEvent(state, 'movement', `A ${IGS[ig.id].name} movement in the ${civ.name} demands ${lawOption(want.group, want.option).name}.`, { civs: [civ.id] });
        }
      }
    }
    civ.movements = civ.movements.filter((mv) => {
      const ig = civ.igs.find((i) => i.id === mv.igId)!;
      if (civ.laws[mv.group] === mv.demand) {
        addEvent(state, 'movement', `The ${IGS[mv.igId].name} movement in the ${civ.name} disbands after its demands are met.`, { civs: [civ.id] });
        return false;
      }
      mv.strength = clamp(mv.strength + (ig.approval < -20 ? 2 : -3), 0, 100);
      return mv.strength > 0;
    });
    // ---- law enactment
    if (civ.pendingLaw) {
      const pl = civ.pendingLaw;
      const opt = lawOption(pl.group, pl.option);
      let support = 0, oppose = 0;
      for (const ig of civ.igs) {
        const pref = (opt.ig[ig.id] ?? 0) - (lawOption(pl.group, civ.laws[pl.group]).ig[ig.id] ?? 0);
        const w = ig.clout * (ig.inGovernment ? 1.6 : 0.6);
        if (pref > 0) support += w; else if (pref < 0) oppose += w;
      }
      if (civ.movements.some((m) => m.group === pl.group && m.demand === pl.option)) support += 0.2;
      const net = (support - oppose) / Math.max(0.2, support + oppose);
      pl.progress += 7 + net * 9 + (civ.gov === 'throne' || civ.gov === 'directorate' ? 4 : 0);
      if (pl.progress >= 100) {
        const old = lawOption(pl.group, civ.laws[pl.group]).name;
        civ.laws[pl.group] = pl.option;
        addEvent(state, 'reform', `The ${civ.name} enacts ${opt.name}, replacing ${old}.`, { civs: [civ.id] });
        civ.pendingLaw = null;
      } else if (pl.progress < -30) {
        addEvent(state, 'reform', `Opposition defeats the ${opt.name} bill in the ${civ.name}.`, { civs: [civ.id] });
        civ.pendingLaw = null;
      }
    }
    // ---- regime change at very low stability
    if (civ.stability < 12 && rng.chance(0.04)) regimeChange(state, civ, rng);
    // ---- planetary unrest & autonomy
    for (const p of planets) planetUnrest(state, civ, p, rng, adminRatio);
    // ---- AI law agenda
    if (!civ.isPlayer && !civ.pendingLaw && rng.chance(0.06)) aiPickLaw(state, civ, rng);
  }
}

function bestDemand(civ: Civ, ig: IgId): { group: LawGroup; option: string } | null {
  let best: { group: LawGroup; option: string } | null = null, bestGain = 5;
  for (const g of Object.keys(LAWS) as LawGroup[]) {
    const cur = lawOption(g, civ.laws[g]).ig[ig] ?? 0;
    for (const o of LAWS[g].options) {
      const gain = (o.ig[ig] ?? 0) - cur;
      if (gain > bestGain) { bestGain = gain; best = { group: g, option: o.id }; }
    }
  }
  return best;
}

export function holdElection(state: GameState, civ: Civ, quiet = false) {
  const votes = civ.igs.filter((i) => i.id !== 'autonomists' || i.clout > 0.05).map((i) => ({ ig: i, v: i.clout * (1 + i.approval / 120) }));
  votes.sort((a, b) => b.v - a.v);
  const total = votes.reduce((a, b) => a + Math.max(0, b.v), 0) || 1;
  let share = 0;
  for (const i of civ.igs) i.inGovernment = false;
  const winners: string[] = [];
  for (const v of votes) {
    if (share >= 0.5) break;
    v.ig.inGovernment = true; share += Math.max(0, v.v) / total; winners.push(IGS[v.ig.id].name);
  }
  civ.nextElection = state.tick + 60;
  if (!quiet) addEvent(state, 'election', `Elections in the ${civ.name}: a coalition of ${winners.join(', ')} takes power (${Math.round(share * 100)}% of seats).`, { civs: [civ.id] });
}

function regimeChange(state: GameState, civ: Civ, rng: Rng) {
  const angriest = [...civ.igs].filter((i) => i.id !== 'autonomists').sort((a, b) => a.approval * b.clout - b.approval * a.clout)[0];
  const strongest = [...civ.igs].sort((a, b) => b.clout - a.clout)[0];
  const map: Record<IgId, GovId> = { industrialists: 'syndicate', merchants: 'republic', academy: 'directorate', agrarians: 'collective', labor: 'collective', officers: 'throne', bureaucrats: 'directorate', autonomists: 'republic' };
  const next = map[rng.chance(0.6) ? strongest.id : angriest.id];
  if (next === civ.gov) { civ.stability += 15; return; }
  const old = GOVS[civ.gov].name;
  civ.gov = next;
  civ.stability = 45; civ.legitimacy = 40; civ.nextElection = null; civ.movements = [];
  addEvent(state, 'government', `Revolution in the ${civ.name}! The ${old} falls and a ${GOVS[next].name} is proclaimed.`, { civs: [civ.id] }, state.tick, true);
}

function aiPickLaw(state: GameState, civ: Civ, rng: Rng) {
  // pursue the option that most raises approval of the governing coalition; react to deficits
  let best: { group: LawGroup; option: string; score: number } | null = null;
  for (const g of Object.keys(LAWS) as LawGroup[]) {
    for (const o of LAWS[g].options) {
      if (o.id === civ.laws[g]) continue;
      let score = 0;
      for (const ig of civ.igs) {
        const d = (o.ig[ig.id] ?? 0) - (lawOption(g, civ.laws[g]).ig[ig.id] ?? 0);
        score += d * ig.clout * (ig.inGovernment ? 1.5 : 0.5);
      }
      if (g === 'taxes' && civ.treasury < 0) score += o.id === 'high' ? 25 : o.id === 'standard' ? 12 : -15;
      if (g === 'taxes' && civ.treasury > Math.max(40000, civ.income * 30)) score += o.id === 'low' ? 20 : o.id === 'standard' ? 5 : -20;
      if (g === 'research') score += civ.personality.science * (o.id === 'priority' ? 6 : 0);
      if (g === 'service' && Object.values(civ.relations).some((r) => r.war)) score += o.id !== 'volunteer' ? 8 : -5;
      if (g === 'colonial') score += civ.igs.find((i) => i.id === 'autonomists')!.clout * (o.id === 'autonomous' ? 40 : 0);
      score += rng.range(-2, 2);
      if (!best || score > best.score) best = { group: g, option: o.id, score };
    }
  }
  if (best && best.score > 3) civ.pendingLaw = { group: best.group, option: best.option, progress: 0 };
}

function planetUnrest(state: GameState, civ: Civ, p: Planet, rng: Rng, adminRatio: number) {
  const pop = planetPop(p);
  if (pop < 0.01) return;
  let sol = 0, emp = 0;
  for (const s of STRATA) { sol += p.pops[s].sol * p.pops[s].size; emp += p.pops[s].employed; }
  sol /= pop;
  const unemp = clamp(1 - emp / (pop * WORKFORCE), 0, 1);
  const capital = p.id === civ.capitalPlanetId;
  let target = 12 + (45 - sol) * 0.8 + unemp * 55 + (p.culture !== civ.id ? 18 : 0) + Math.max(0, 1 - adminRatio) * 25 - (p.buildings.defense ?? 0) * 1.5 - (capital ? 25 : 0) + (1 - p.access) * 20;
  if (civ.laws.colonial === 'centralized') target += 8;
  if (civ.laws.colonial === 'autonomous') target -= 14;
  target += (50 - civ.stability) * 0.3;
  p.unrest = clamp(p.unrest * 0.9 + clamp(target, 0, 100) * 0.1, 0, 100);
  if (capital) { p.autonomy = 0; return; }
  if (p.unrest > 62) p.autonomy = clamp(p.autonomy + (p.unrest - 60) * 0.035 + (civ.laws.colonial === 'centralized' ? 0.25 : 0), 0, 100);
  else p.autonomy = clamp(p.autonomy - 1, 0, 100);
  if (p.autonomy > 50 && !p.history.some((h) => state.events[state.events.length - 1]?.id === h) && rng.chance(0.03)) {
    addEvent(state, 'independence', `An independence movement gathers strength on ${p.name} (${civ.name}).`, { civs: [civ.id], planets: [p.id], stars: [p.starId] });
  }
  const garrison = (p.buildings.defense ?? 0) * 4 + state.fleets.filter((f) => f.civId === civ.id && f.starId === p.starId).length * 6;
  if (p.autonomy >= 100 && p.unrest > 68 && pop > 3 && garrison < pop / 15 && rng.chance(0.06)) secede(state, civ, p, rng);
}

function secede(state: GameState, civ: Civ, p: Planet, rng: Rng) {
  const id = state.civs.length;
  const t = CIV_TEMPLATES[rng.int(0, CIV_TEMPLATES.length - 1)];
  const name = `Free State of ${p.name}`;
  const nc = newCiv(id, { ...t, name, adjective: p.name.split(' ')[0], species: state.civs[p.culture]?.species ?? civ.species, gov: 'republic', ethos: 'Independent Republic', color: shiftColor(civ.color, rng), lore: `Founded when ${p.name} broke away from the ${civ.name}.` }, p, state.epochYear + Math.floor(state.tick / 12));
  nc.hulls = [...civ.hulls]; nc.shipVariant = civ.shipVariant; nc.treasury = 800;
  nc.laws.colonial = 'autonomous';
  state.civs.push(nc);
  const star = state.stars[p.starId];
  p.ownerId = id; p.autonomy = 0; p.unrest = 30; p.culture = p.culture === civ.id ? id : p.culture;
  if (star.ownerId === civ.id && !state.planets.some((o) => o.starId === star.id && o.ownerId === civ.id)) star.ownerId = id;
  else if (star.ownerId === civ.id) star.ownerId = id;
  for (const c of state.civs) {
    if (c.id === id) continue;
    nc.relations[c.id] = { opinion: c.id === civ.id ? -60 : 10, trade: false, nap: false, alliance: false, rival: c.id === civ.id, war: false, truceUntil: state.tick + 60 };
    c.relations[id] = { opinion: c.id === civ.id ? -60 : 10, trade: false, nap: false, alliance: false, rival: c.id === civ.id, war: false, truceUntil: state.tick + 60 };
  }
  for (const g of Object.keys(nc.market.price) as (keyof typeof nc.market.price)[]) nc.market.price[g] = civ.market.price[g];
  addEvent(state, 'independence', `${p.name} declares independence from the ${civ.name}, proclaiming the ${name}.`, { civs: [civ.id, id], planets: [p.id], stars: [p.starId] }, state.tick, true);
}

function shiftColor(hex: string, rng: Rng) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(((n >> 16) & 255) + rng.int(-70, 70), 40, 255), g = clamp(((n >> 8) & 255) + rng.int(-70, 70), 40, 255), b = clamp((n & 255) + rng.int(-70, 70), 40, 255);
  return '#' + ((r << 16) | (g << 8) | b).toString(16).padStart(6, '0');
}
