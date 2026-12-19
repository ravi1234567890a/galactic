// Aggregate economy and population model (Victoria-style, per civilisation market).
//
// Each month, for every civilisation:
//  1. Pops fill building jobs by stratum; unfilled jobs pull in the unemployed.
//  2. Buildings produce outputs scaled by staffing, input availability (last
//     month's market fill), planetary richness, technology, stability and the
//     planet's trade access to the civ market (blockades / cut-off colonies).
//  3. Supply and demand (industrial inputs + pop needs + state/navy needs) form
//     a market; inter-civ trade agreements move goods between markets.
//  4. Prices move with the demand/supply ratio; fill ratios feed back into
//     next month's production and pops' standard of living.
//  5. Profits become wages and owner income; taxes fund the state budget.
//  6. Population grows, changes profession, urbanises and migrates.
import { BUILDINGS, GOOD_INFO, GOVS, STRATUM_INFO, WORKFORCE } from './data';
import { clamp } from './rng';
import type { Rng } from './rng';
import { GOODS, STRATA, emptyGoods } from './types';
import type { BuildingId, Civ, GameState, GoodMap, Planet, StratumId } from './types';
import { capacityFor } from './galaxy';
import { civPlanets, findPath, planetPop, pushStat, techFx } from './util';

const TAX = { low: 0.09, standard: 0.15, high: 0.23 } as Record<string, number>;
const WAGE_SHARE = { laissez: 0.42, regulated: 0.58, councils: 0.78 } as Record<string, number>;
const TRADE_LAW = { protectionist: 0.5, mercantile: 1, free: 1.7 } as Record<string, number>;
const RESEARCH_LAW = { minimal: [0, 0.6], funded: [0.06, 1.2], priority: [0.14, 1.5] } as Record<string, number[]>;
const STATE_WAGE = 22; // credits per million employed per month, scaled by stratum wealth

interface CivAccum {
  supply: GoodMap; demand: GoodMap; research: number; navy: number; admin: number; trade: number;
  stateCost: number; gdp: number; taxBase: number; welfare: number; incomes: Map<number, Record<StratumId, number>>;
  staffing: Map<number, Partial<Record<BuildingId, number>>>;
}

export function computeAccess(state: GameState) {
  const hostileFleet = new Map<number, Set<number>>(); // starId -> civIds with fleets
  for (const f of state.fleets) {
    if (!hostileFleet.has(f.starId)) hostileFleet.set(f.starId, new Set());
    hostileFleet.get(f.starId)!.add(f.civId);
  }
  for (const civ of state.civs) {
    if (!civ.alive) continue;
    const blockaded = (starId: number) => {
      const s = hostileFleet.get(starId);
      if (!s) return false;
      for (const c of s) if (civ.relations[c]?.war) return true;
      return false;
    };
    const dist = new Map<number, number>();
    const q = [civ.capitalStarId];
    dist.set(civ.capitalStarId, 0);
    while (q.length) {
      const c = q.shift()!;
      for (const n of state.stars[c].lanes) {
        if (dist.has(n)) continue;
        const o = state.stars[n].ownerId;
        const friendly = o === civ.id || (o !== null && (civ.relations[o]?.alliance || civ.relations[o]?.trade));
        if (!friendly || blockaded(n)) continue;
        dist.set(n, dist.get(c)! + 1);
        q.push(n);
      }
    }
    for (const p of state.planets) {
      if (p.ownerId !== civ.id) continue;
      const d = dist.get(p.starId);
      const ports = (p.buildings.spaceport ?? 0) + (p.buildings.tradehub ?? 0);
      let a = d === undefined ? 0.3 : clamp(1 - Math.max(0, d - 4) * 0.03, 0.75, 1);
      if (blockaded(p.starId)) a *= 0.35;
      a = clamp(a + Math.min(0.15, ports * 0.02), 0, 1);
      if (civ.projects.some((pr) => pr.id === 'gates' && pr.done)) a = Math.max(a, 1);
      p.access = p.access * 0.5 + a * 0.5;
    }
  }
}

/** Assign pops to jobs. Returns staffing ratio per building. */
function employ(p: Planet): Partial<Record<BuildingId, number>> {
  const jobs: Record<StratumId, number> = Object.fromEntries(STRATA.map((s) => [s, 0])) as Record<StratumId, number>;
  for (const [b, n] of Object.entries(p.buildings) as [BuildingId, number][]) {
    for (const [s, j] of Object.entries(BUILDINGS[b].jobs) as [StratumId, number][]) jobs[s] += j * n;
  }
  // elites are owners: always "employed"; they don't fill jobs
  const ratio: Record<StratumId, number> = {} as Record<StratumId, number>;
  for (const s of STRATA) {
    const pg = p.pops[s];
    if (s === 'elites') { pg.employed = pg.size; ratio[s] = 1; continue; }
    pg.employed = Math.min(pg.size * WORKFORCE, jobs[s]);
    ratio[s] = jobs[s] > 0 ? pg.employed / jobs[s] : 1;
  }
  const staffing: Partial<Record<BuildingId, number>> = {};
  for (const b of Object.keys(p.buildings) as BuildingId[]) {
    const def = BUILDINGS[b];
    let tot = 0, filled = 0;
    for (const [s, j] of Object.entries(def.jobs) as [StratumId, number][]) { tot += j; filled += j * ratio[s]; }
    staffing[b] = tot > 0 ? filled / tot : 1;
  }
  return staffing;
}

export function economyTick(state: GameState, _rng: Rng) {
  computeAccess(state);
  const acc = new Map<number, CivAccum>();

  // ---- phase 1: production & demand
  for (const civ of state.civs) {
    if (!civ.alive) continue;
    const fx = techFx(civ);
    const m = civ.market;
    const a: CivAccum = {
      supply: emptyGoods(), demand: emptyGoods(), research: 5, navy: 0, admin: 30 + fx.admin, trade: 10,
      stateCost: 0, gdp: 0, taxBase: 0, welfare: 0, incomes: new Map(), staffing: new Map(),
    };
    acc.set(civ.id, a);
    const wageShare = WAGE_SHARE[civ.laws.labor] ?? 0.55;
    const stabMult = clamp(0.8 + civ.stability / 250, 0.75, 1.15);
    const capital = state.planets[civ.capitalPlanetId];

    for (const p of civPlanets(state, civ.id)) {
      const staffing = employ(p);
      a.staffing.set(p.id, staffing);
      const inc: Record<StratumId, number> = Object.fromEntries(STRATA.map((s) => [s, 0])) as Record<StratumId, number>;
      a.incomes.set(p.id, inc);
      const occ = p.occupiedBy !== null ? 0.5 : 1;
      for (const [b, n] of Object.entries(p.buildings) as [BuildingId, number][]) {
        if (!n) continue;
        const def = BUILDINGS[b];
        const st = staffing[b] ?? 0;
        let inFill = 1;
        for (const g of Object.keys(def.inputs) as (keyof GoodMap)[]) inFill = Math.min(inFill, m.fill[g]);
        inFill = 0.3 + 0.7 * inFill;
        const mult = 1 + (fx.prod[b] ?? 0) + (fx.prod.all ?? 0);
        const rich = def.richness ? Math.max(0.15, p.rich[def.richness]) : 1;
        const eff = st * inFill * mult * stabMult * occ;
        let cost = 0, revenue = 0;
        for (const [g, amt] of Object.entries(def.inputs) as [keyof GoodMap, number][]) {
          const q = amt * n * st;
          a.demand[g] += q;
          cost += q * inFill * m.price[g];
        }
        for (const [g, amt] of Object.entries(def.outputs) as [keyof GoodMap, number][]) {
          const q = amt * n * eff * rich;
          a.supply[g] += q * p.access;
          revenue += q * p.access * m.price[g];
        }
        if (def.research) a.research += def.research * n * eff;
        if (def.navy) a.navy += def.navy * n * eff;
        if (def.admin) a.admin += def.admin * n * eff;
        if (def.trade) a.trade += def.trade * n * st * (1 + fx.trade);
        a.gdp += revenue;
        const owners = Object.entries(def.ownerShare) as [StratumId, number][];
        const jobsTotal = Object.entries(def.jobs) as [StratumId, number][];
        if (owners.length === 0) {
          // state-run institution: treasury pays wages and inputs
          for (const [s, j] of jobsTotal) {
            const w = j * n * st * STATE_WAGE * Math.sqrt(STRATUM_INFO[s].wealth) * 1.4;
            inc[s] += w; a.stateCost += w;
          }
          a.stateCost += cost;
        } else {
          const profit = revenue - cost;
          const pos = Math.max(0, profit);
          const wagePool = pos * wageShare + Math.min(revenue, n * st * 6); // subsistence wage floor
          const ownerPool = Math.max(0, profit - wagePool);
          let wsum = 0;
          for (const [s, j] of jobsTotal) wsum += j * Math.sqrt(STRATUM_INFO[s].wealth);
          for (const [s, j] of jobsTotal) inc[s] += (wagePool * j * Math.sqrt(STRATUM_INFO[s].wealth)) / Math.max(1e-6, wsum);
          for (const [s, share] of owners) {
            const target = p.pops[s].size > 0.01 ? inc : (a.incomes.get(capital.id) ?? inc);
            target[s] += ownerPool * share;
          }
        }
      }
      // pops' consumption demand
      for (const s of STRATA) {
        const pg = p.pops[s];
        if (pg.size <= 0) continue;
        const basket = basketCost(s, m.price);
        const affluence = clamp(Math.sqrt(Math.max(0.05, pg.income) / Math.max(1, basket)), 0.5, 1.6);
        for (const [g, amt] of Object.entries(STRATUM_INFO[s].needs) as [keyof GoodMap, number][]) {
          const lux = g === 'consumer' || g === 'fuel' || g === 'components' ? affluence : Math.min(1.1, affluence);
          a.demand[g] += amt * pg.size * lux;
        }
      }
    }
    // navy upkeep & construction create state demand
    for (const f of state.fleets) {
      if (f.civId !== civ.id) continue;
      const power = fleetRawPower(f);
      a.demand.fuel += power * 0.06;
      a.demand.components += power * 0.015;
    }
    for (const p of civPlanets(state, civ.id)) {
      for (const c of p.construction) a.demand.materials += BUILDINGS[c.building].cost / 120;
    }
    a.trade *= 1 + (GOVS[civ.gov].mods.trade ?? 0);
  }

  // ---- phase 2: inter-civ trade
  for (const civ of state.civs) { civ.tradeVolume = 0; civ.market.imports = emptyGoods(); }
  const tariffs = new Map<number, number>();
  const merchantGain = new Map<number, number>();
  for (const A of state.civs) {
    if (!A.alive) continue;
    for (const B of state.civs) {
      if (!B.alive || B.id <= A.id) continue;
      const rel = A.relations[B.id];
      if (!rel?.trade || rel.war) continue;
      const route = findPath(state, A.capitalStarId, B.capitalStarId, (sid) => {
        const o = state.stars[sid].ownerId;
        return o === null || !(A.relations[o]?.war || B.relations[o]?.war);
      });
      if (!route || route.length > 14) continue;
      const aa = acc.get(A.id)!, bb = acc.get(B.id)!;
      const cap = Math.min(aa.trade, bb.trade) * Math.min(TRADE_LAW[A.laws.trade], TRADE_LAW[B.laws.trade]) * 1.2;
      let used = 0;
      const goods = [...GOODS].sort((g1, g2) => Math.abs(Math.log(B.market.price[g2] / A.market.price[g2])) - Math.abs(Math.log(B.market.price[g1] / A.market.price[g1])));
      for (const g of goods) {
        if (used >= cap) break;
        const pa = A.market.price[g], pb = B.market.price[g];
        const [exp, imp, ea, ib, pe, pi] = pa < pb ? [A, B, aa, bb, pa, pb] : [B, A, bb, aa, pb, pa];
        if (pi / pe < 1.12) continue;
        const surplus = ea.supply[g] - ea.demand[g] * 0.9;
        const deficit = ib.demand[g] - ib.supply[g] * 0.95;
        const vol = Math.max(0, Math.min(surplus * 0.7, deficit, cap - used));
        if (vol <= 0.01) continue;
        used += vol;
        ea.demand[g] += vol; // exported goods leave the exporter's market
        ib.supply[g] += vol;
        imp.market.imports[g] += vol;
        const value = vol * (pe + pi) * 0.5;
        exp.tradeVolume += value; imp.tradeVolume += value;
        const tariffRate = imp.laws.trade === 'protectionist' ? 0.15 : imp.laws.trade === 'mercantile' ? 0.07 : 0.02;
        tariffs.set(imp.id, (tariffs.get(imp.id) ?? 0) + value * tariffRate);
        merchantGain.set(exp.id, (merchantGain.get(exp.id) ?? 0) + value * 0.12);
        merchantGain.set(imp.id, (merchantGain.get(imp.id) ?? 0) + value * 0.06);
      }
    }
  }

  // ---- phase 3: prices, incomes, standard of living, budget
  for (const civ of state.civs) {
    if (!civ.alive) continue;
    const a = acc.get(civ.id)!;
    const m = civ.market;
    for (const g of GOODS) {
      const s = a.supply[g], d = a.demand[g];
      m.supply[g] = s; m.demand[g] = d;
      m.fill[g] = d <= 1e-6 ? 1 : clamp(s / d, 0, 1);
      const ratio = clamp(Math.log((d + 0.5) / (s + 0.5)), -1.2, 1.2);
      const base = GOOD_INFO[g].base;
      m.price[g] = clamp(m.price[g] * (1 + 0.12 * ratio), base * 0.25, base * 4);
      pushStat(m.history[g], m.price[g], 120);
    }
    const tax = TAX[civ.laws.taxes] ?? 0.18;
    const capital = state.planets[civ.capitalPlanetId];
    const capInc = a.incomes.get(capital.id);
    if (capInc) capInc.merchants += merchantGain.get(civ.id) ?? 0;
    let taxes = 0, welfare = 0, gdpTot = a.gdp + civ.tradeVolume * 0.2;
    for (const p of civPlanets(state, civ.id)) {
      const inc = a.incomes.get(p.id);
      if (!inc) continue;
      let solSum = 0, popSum = 0;
      for (const s of STRATA) {
        const pg = p.pops[s];
        if (pg.size <= 0.001) { pg.income = 0; continue; }
        const unemployed = s === 'elites' ? 0 : Math.max(0, pg.size * WORKFORCE - pg.employed);
        const basket = basketCost(s, m.price);
        const welfareRate = civ.laws.labor === 'councils' ? 0.55 : civ.laws.labor === 'regulated' ? 0.35 : 0.12;
        const w = unemployed * basket * welfareRate;
        welfare += w;
        const gross = inc[s] + w;
        taxes += inc[s] * tax;
        const net = (inc[s] * (1 - tax) + w) / pg.size;
        pg.income = pg.income * 0.6 + net * 0.4;
        // goods availability for this planet (access-limited)
        let fillW = 0, wSum = 0;
        for (const [g, amt] of Object.entries(STRATUM_INFO[s].needs) as [keyof GoodMap, number][]) {
          const f = m.fill[g] * (0.45 + 0.55 * p.access);
          fillW += f * amt * GOOD_INFO[g].base; wSum += amt * GOOD_INFO[g].base;
        }
        const needFill = wSum ? fillW / wSum : 1;
        const target = clamp((50 + 22 * Math.log2(Math.max(0.05, pg.income) / Math.max(1, basket))) * (0.35 + 0.65 * needFill), 0, 100);
        pg.sol = pg.sol * 0.75 + target * 0.25;
        solSum += pg.sol * pg.size; popSum += pg.size;
        void gross;
      }
      const pop = planetPop(p);
      pushStat(p.stats.pop, pop, 120);
      pushStat(p.stats.sol, popSum ? solSum / popSum : 50, 120);
    }
    const [resShare, resMult] = RESEARCH_LAW[civ.laws.research] ?? [0.06, 1.2];
    const fx = techFx(civ);
    const gov = GOVS[civ.gov];
    const revenue = taxes + (tariffs.get(civ.id) ?? 0);
    const researchCost = revenue * resShare;
    let navyUpkeep = 0;
    for (const f of state.fleets) if (f.civId === civ.id) navyUpkeep += fleetUpkeep(f) * (1 + (civ.laws.service === 'standing' ? 0.2 : civ.laws.service === 'conscription' ? 0.1 : 0));
    civ.research = a.research * resMult * (1 + fx.research + (gov.mods.research ?? 0)) * clamp(0.7 + civ.stability / 200, 0.7, 1.2);
    const serviceMult = civ.laws.service === 'standing' ? 1.25 : civ.laws.service === 'conscription' ? 1.6 : 1;
    civ.navyPoints += a.navy * serviceMult;
    civ.admin.capacity = a.admin * (1 + (gov.mods.admin ?? 0));
    const planets = civPlanets(state, civ.id);
    civ.admin.used = planets.reduce((s, p) => s + 3 + planetPop(p) / 120, 0) + state.stars.filter((s) => s.ownerId === civ.id).length * 1.5;
    civ.budget = {
      taxes, tariffs: tariffs.get(civ.id) ?? 0, admin: a.stateCost * 0.6, military: navyUpkeep + a.stateCost * 0.15,
      research: researchCost + a.stateCost * 0.25, construction: civ.budget.construction, welfare,
    };
    civ.income = revenue;
    const bureaucracy = civ.admin.used * 9;
    civ.budget.admin += bureaucracy;
    civ.expenses = a.stateCost + navyUpkeep + researchCost + welfare * 0.35 + bureaucracy;
    civ.treasury += civ.income - civ.expenses;
    // hoarded reserves leak away to corruption and waste
    const cap = Math.max(40000, civ.income * 36);
    if (civ.treasury > cap) civ.treasury -= (civ.treasury - cap) * 0.03;
    civ.budget.construction = 0;
    pushStat(civ.stats.gdp, gdpTot);
    pushStat(civ.stats.treasury, civ.treasury);
  }
}

export function basketCost(s: StratumId, price: GoodMap) {
  let c = 0;
  for (const [g, amt] of Object.entries(STRATUM_INFO[s].needs) as [keyof GoodMap, number][]) c += amt * price[g];
  return c;
}

export function fleetRawPower(f: { ships: Record<string, number> }) {
  return (f.ships.light ?? 0) * 1 + (f.ships.medium ?? 0) * 3 + (f.ships.heavy ?? 0) * 8;
}
export function fleetUpkeep(f: { ships: Record<string, number> }) {
  return (f.ships.light ?? 0) * 6 + (f.ships.medium ?? 0) * 16 + (f.ships.heavy ?? 0) * 40;
}

// ---------------------------------------------------------------------------
// Population dynamics: growth, profession changes, urbanisation, migration.
export function populationTick(state: GameState, rng: Rng) {
  for (const civ of state.civs) {
    if (!civ.alive) continue;
    const fx = techFx(civ);
    const growthMult = 1 + fx.growth + (GOVS[civ.gov].mods.growth ?? 0);
    const planets = civPlanets(state, civ.id);
    const attract: { p: Planet; score: number; room: number }[] = [];
    for (const p of planets) {
      const pop = planetPop(p);
      const cap = capacityOf(p, fx.hab);
      const foodFill = civ.market.fill.food * (0.5 + 0.5 * p.access);
      const waterFill = civ.market.fill.water * (0.5 + 0.5 * p.access);
      let solAvg = 0;
      for (const s of STRATA) solAvg += p.pops[s].sol * p.pops[s].size;
      solAvg /= Math.max(0.001, pop);
      const crowd = pop / Math.max(0.1, cap);
      let rate = 0.0011 * ((solAvg - 28) / 40) * Math.min(foodFill, waterFill) * growthMult * (1 - crowd);
      if (foodFill < 0.6) rate -= (0.6 - foodFill) * 0.01; // famine
      rate = clamp(rate, -0.008, 0.0022);
      for (const s of STRATA) p.pops[s].size = Math.max(0, p.pops[s].size * (1 + rate));
      // profession changes toward open jobs (education is slower for skilled strata)
      const open: Partial<Record<StratumId, number>> = {};
      for (const [b, n] of Object.entries(p.buildings) as [BuildingId, number][]) {
        for (const [s, j] of Object.entries(BUILDINGS[b].jobs) as [StratumId, number][]) open[s] = (open[s] ?? 0) + j * n;
      }
      let unemployedPool = 0;
      for (const s of STRATA) {
        if (s === 'elites') continue;
        const u = p.pops[s].size * WORKFORCE - Math.min(p.pops[s].size * WORKFORCE, open[s] ?? 0);
        if (u > 0) { const move = (u / WORKFORCE) * 0.05; p.pops[s].size -= move; unemployedPool += move; }
      }
      const vacancies = STRATA.filter((s) => s !== 'elites').map((s) => ({ s, v: Math.max(0, (open[s] ?? 0) / WORKFORCE - p.pops[s].size) }));
      const vTot = vacancies.reduce((x, y) => x + y.v, 0);
      if (vTot > 0) {
        for (const { s, v } of vacancies) {
          const skilled = s === 'engineers' || s === 'scientists' || s === 'officials' ? 0.45 : 1;
          const take = Math.min(v, unemployedPool * (v / vTot) * skilled);
          p.pops[s].size += take;
          unemployedPool -= take;
        }
      }
      // remaining unemployed drift into the urban working class
      p.pops.workers.size += Math.max(0, unemployedPool);
      // a sliver of upward mobility into the elite when profits are high
      if (p.pops.industrialists.sol > 75) { const up = p.pops.industrialists.size * 0.002; p.pops.industrialists.size -= up; p.pops.elites.size += up; }
      const employedFrac = STRATA.reduce((x, s) => x + p.pops[s].employed, 0) / Math.max(0.001, pop * WORKFORCE);
      attract.push({ p, score: solAvg * 0.6 + employedFrac * 40 - Math.max(0, crowd - 0.9) * 80 + p.access * 10, room: Math.max(0, cap - pop) });
    }
    // migration between connected worlds of the same civ
    if (attract.length > 1) {
      const avg = attract.reduce((x, y) => x + y.score, 0) / attract.length;
      const emitters = attract.filter((x) => x.score < avg - 5 && x.p.access > 0.5);
      const receivers = attract.filter((x) => x.score > avg + 5 && x.room > 0.1 && x.p.access > 0.5);
      let pool = 0;
      const mix: Partial<Record<StratumId, number>> = {};
      for (const e of emitters) {
        const pop = planetPop(e.p);
        const frac = clamp((avg - e.score) / 400, 0, 0.01);
        for (const s of STRATA) {
          if (s === 'elites') continue;
          const unemployed = Math.max(0, e.p.pops[s].size * WORKFORCE - e.p.pops[s].employed) / WORKFORCE;
          const mv = Math.min(unemployed * 0.5 + e.p.pops[s].size * frac * 0.2, e.p.pops[s].size * frac + unemployed * 0.1);
          e.p.pops[s].size -= mv; pool += mv; mix[s] = (mix[s] ?? 0) + mv;
        }
        void pop;
      }
      if (pool > 0) {
        if (receivers.length === 0) {
          // nowhere to go: they stay home
          const e = emitters[0];
          for (const s of Object.keys(mix) as StratumId[]) e.p.pops[s].size += mix[s]!;
        } else {
          const tot = receivers.reduce((x, y) => x + Math.min(y.room, (y.score - avg) * 2), 0);
          for (const r of receivers) {
            const share = Math.min(r.room, (r.score - avg) * 2) / Math.max(1e-6, tot);
            for (const s of Object.keys(mix) as StratumId[]) r.p.pops[s].size += mix[s]! * share;
          }
        }
      }
    }
    void rng;
  }
}

export function capacityOf(p: Planet, habBonus = 0) {
  const housing = (p.buildings.housing ?? 0) * 5;
  const base = p.type === 'gas' ? 4 : p.size * (0.15 + Math.min(1, p.habitability + habBonus)) * 90;
  return base + housing;
}
void capacityFor;
