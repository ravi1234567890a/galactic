// Narrative events with choices (Victoria/Stellaris style). The player gets a
// decision popup that pauses the game; AI civilisations decide by temperament.
import { clamp } from './rng';
import type { Rng } from './rng';
import type { Civ, GameState, IgId, Planet } from './types';
import { STRATA } from './types';
import { addEvent } from './history';
import { planetPop } from './util';
import { IGS } from './data';

interface Ctx { s: GameState; civ: Civ; p: Planet | null; other: Civ | null }
export interface EventOption { label: string; effect: string; ai: (c: Civ) => number; apply: (x: Ctx) => void }
export interface EventDef {
  id: string; title: string; image: string;
  needsPlanet?: (p: Planet, c: Civ) => boolean;
  needsOther?: boolean;
  cond?: (x: Ctx) => boolean;
  text: (x: Ctx) => string;
  options: EventOption[];
}

const ig = (c: Civ, id: IgId, d: number) => { const g = c.igs.find((i) => i.id === id); if (g) g.approval = clamp(g.approval + d, -100, 100); };
const sol = (p: Planet, d: number) => { for (const s of STRATA) p.pops[s].sol = clamp(p.pops[s].sol + d, 0, 100); };
const popMul = (p: Planet, m: number) => { for (const s of STRATA) p.pops[s].size *= m; };
const name = (x: Ctx) => x.p?.name ?? 'the capital';

export const EVENTS: EventDef[] = [
  { id: 'strike', title: 'General Strike', image: 'worker',
    needsPlanet: (p) => (p.buildings.foundry ?? 0) + (p.buildings.mine ?? 0) > 3,
    text: (x) => `Dockworkers and foundry crews on ${name(x)} have walked out, demanding a share of record profits. Production has halted.`,
    options: [
      { label: 'Meet their demands', effect: 'Labour +20, Industrialists −15, −4,000 credits', ai: (c) => (c.gov === 'collective' ? 3 : 1), apply: ({ civ }) => { ig(civ, 'labor', 20); ig(civ, 'industrialists', -15); civ.treasury -= 4000; } },
      { label: 'Send in the garrison', effect: 'Industrialists +10, Labour −25, unrest +25 on the planet', ai: (c) => (c.gov === 'throne' ? 3 : 0.5), apply: ({ civ, p }) => { ig(civ, 'industrialists', 10); ig(civ, 'labor', -25); if (p) p.unrest = clamp(p.unrest + 25, 0, 100); } },
      { label: 'Wait them out', effect: 'Living standards fall on the planet', ai: () => 1, apply: ({ p }) => { if (p) sol(p, -12); } },
    ] },
  { id: 'ruins', title: 'Precursor Ruins', image: 'temple',
    needsPlanet: (p) => p.type !== 'gas',
    text: (x) => `Surveyors on ${name(x)} have uncovered a vault older than any known species. Its walls hum with dormant power.`,
    options: [
      { label: 'Study it carefully', effect: '+ research progress', ai: (c) => 1 + c.personality.science * 2, apply: ({ civ }) => { civ.tech.progress += 1500 + civ.research * 12; ig(civ, 'academy', 10); } },
      { label: 'Sell the artefacts', effect: '+12,000 credits, Academy −10', ai: (c) => 1 + c.personality.trade, apply: ({ civ }) => { civ.treasury += 12000; ig(civ, 'academy', -10); } },
      { label: 'Seal it away', effect: 'Stability +5', ai: () => 0.6, apply: ({ civ }) => { civ.stability = clamp(civ.stability + 5, 0, 100); } },
    ] },
  { id: 'plague', title: 'Xenoplague Outbreak', image: 'medicine',
    needsPlanet: (p) => planetPop(p) > 20,
    text: (x) => `A pathogen from the local biosphere is spreading through the habitation blocks of ${name(x)}.`,
    options: [
      { label: 'Full quarantine', effect: 'Market access cut on the planet, few deaths', ai: () => 1.5, apply: ({ p }) => { if (p) { p.access = 0.2; popMul(p, 0.99); } } },
      { label: 'Emergency vaccine programme', effect: '−8,000 credits, Academy +8', ai: (c) => (c.treasury > 15000 ? 2 : 0.3), apply: ({ civ }) => { civ.treasury -= 8000; ig(civ, 'academy', 8); } },
      { label: 'Keep the markets open', effect: 'Population −6%, unrest +20', ai: (c) => c.personality.trade, apply: ({ p }) => { if (p) { popMul(p, 0.94); p.unrest = clamp(p.unrest + 20, 0, 100); } } },
    ] },
  { id: 'crash', title: 'Market Panic', image: 'chart',
    cond: ({ civ }) => civ.tradeVolume > 500 || civ.treasury > 30000,
    text: () => 'A speculative bubble in orbital real estate has burst. Banks are failing across the realm.',
    options: [
      { label: 'Bail out the banks', effect: '−15% treasury, Merchants +15', ai: () => 1, apply: ({ civ }) => { civ.treasury *= 0.85; ig(civ, 'merchants', 15); } },
      { label: 'Let them fail', effect: 'Merchants −20, Labour −10, Stability −8', ai: (c) => (c.gov === 'collective' ? 2 : 0.6), apply: ({ civ }) => { ig(civ, 'merchants', -20); ig(civ, 'labor', -10); civ.stability = clamp(civ.stability - 8, 0, 100); } },
    ] },
  { id: 'prophet', title: 'The Prophet of the Deep', image: 'enlight',
    needsPlanet: (p, c) => p.id !== c.capitalPlanetId,
    text: (x) => `A charismatic preacher on ${name(x)} proclaims that the world owes nothing to distant rulers. Crowds swell by the day.`,
    options: [
      { label: 'Grant local concessions', effect: 'Autonomy +15, unrest −20', ai: () => 1, apply: ({ p }) => { if (p) { p.autonomy = clamp(p.autonomy + 15, 0, 100); p.unrest = clamp(p.unrest - 20, 0, 100); } } },
      { label: 'Arrest the prophet', effect: 'Unrest +15, Autonomy −20, Civil Service +5', ai: (c) => (c.gov === 'throne' || c.gov === 'directorate' ? 2 : 0.7), apply: ({ civ, p }) => { if (p) { p.unrest = clamp(p.unrest + 15, 0, 100); p.autonomy = clamp(p.autonomy - 20, 0, 100); } ig(civ, 'bureaucrats', 5); } },
      { label: 'Invite them to the capital', effect: '−3,000 credits, Autonomists +10', ai: () => 0.8, apply: ({ civ }) => { civ.treasury -= 3000; ig(civ, 'autonomists', 10); } },
    ] },
  { id: 'asteroid', title: 'Rogue Asteroid', image: 'target',
    needsPlanet: (p) => planetPop(p) > 5 && p.type !== 'gas',
    text: (x) => `Tracking stations report a rogue asteroid on a collision course with ${name(x)}. Impact in eleven days.`,
    options: [
      { label: 'Scramble the fleet', effect: '−10 navy capacity, disaster averted', ai: () => 2, apply: ({ civ }) => { civ.navyPoints = Math.max(0, civ.navyPoints - 10); } },
      { label: 'Evacuate the impact zone', effect: '−6,000 credits, a mine is destroyed', ai: () => 1, apply: ({ civ, p }) => { civ.treasury -= 6000; if (p && p.buildings.mine) p.buildings.mine = Math.max(0, p.buildings.mine - 1); } },
      { label: 'Mine it on arrival', effect: 'Risky: metals richness +50%, population −4%', ai: (c) => c.personality.aggression, apply: ({ p }) => { if (p) { p.rich.metals = Math.min(2.5, p.rich.metals * 1.5); popMul(p, 0.96); } } },
    ] },
  { id: 'genius', title: 'A Generational Genius', image: 'scholar',
    text: ({ civ }) => `A young ${civ.adjective} physicist has published a theory that may upend our understanding of hyperspace.`,
    options: [
      { label: 'Fund her institute', effect: '−5,000 credits, research +30% for this project', ai: (c) => 1 + c.personality.science, apply: ({ civ }) => { civ.treasury -= 5000; civ.tech.progress += civ.research * 8; ig(civ, 'academy', 12); } },
      { label: 'Recruit her for weapons work', effect: '+25 navy capacity, Officer Corps +10', ai: (c) => c.personality.aggression * 2, apply: ({ civ }) => { civ.navyPoints += 25; ig(civ, 'officers', 10); } },
    ] },
  { id: 'border', title: 'Border Incident', image: 'war', needsOther: true,
    text: ({ other }) => `A ${other?.adjective} patrol has fired on one of our freighters near the frontier. The crew is missing.`,
    options: [
      { label: 'Demand reparations', effect: 'Their opinion −15, Officer Corps +5', ai: (c) => c.personality.aggression * 2, apply: ({ civ, other }) => { if (other) other.relations[civ.id].opinion -= 15; ig(civ, 'officers', 5); } },
      { label: 'Quietly let it go', effect: 'Officer Corps −10, their opinion +10', ai: () => 1, apply: ({ civ, other }) => { if (other) other.relations[civ.id].opinion += 10; ig(civ, 'officers', -10); } },
      { label: 'Declare them a rival', effect: 'Rivalry with them', ai: (c) => c.personality.aggression, apply: ({ civ, other }) => { if (other) { civ.relations[other.id].rival = other.relations[civ.id].rival = true; } } },
    ] },
  { id: 'refugees', title: 'Refugee Fleet', image: 'cargo', cond: ({ s }) => s.wars.length > 0,
    text: () => 'A ragged convoy of ships fleeing a distant war begs for sanctuary at our capital.',
    options: [
      { label: 'Welcome them', effect: 'Capital population +3%, Labour −5', ai: (c) => (c.gov === 'republic' || c.gov === 'collective' ? 2 : 0.5), apply: ({ s, civ }) => { popMul(s.planets[civ.capitalPlanetId], 1.03); ig(civ, 'labor', -5); } },
      { label: 'Turn them away', effect: 'Stability −3', ai: () => 1, apply: ({ civ }) => { civ.stability = clamp(civ.stability - 3, 0, 100); } },
    ] },
  { id: 'deposit', title: 'Motherlode', image: 'minerals',
    needsPlanet: (p) => p.type !== 'gas',
    text: (x) => `Deep-core surveyors on ${name(x)} report an immense vein of rare metals.`,
    options: [
      { label: 'Open it to private mining', effect: 'Metals richness +40%, Industrialists +10', ai: () => 1.5, apply: ({ civ, p }) => { if (p) p.rich.metals = Math.min(2.5, p.rich.metals * 1.4); ig(civ, 'industrialists', 10); } },
      { label: 'Nationalise it', effect: '+15,000 credits, Industrialists −15', ai: (c) => (c.gov === 'collective' || c.gov === 'directorate' ? 2 : 0.5), apply: ({ civ }) => { civ.treasury += 15000; ig(civ, 'industrialists', -15); } },
    ] },
  { id: 'coup', title: 'Whispers of a Coup', image: 'military', cond: ({ civ }) => civ.stability < 40,
    text: ({ civ }) => `Intelligence reports that senior admirals are meeting in secret. The ${civ.name} stands on a knife edge.`,
    options: [
      { label: 'Purge the admiralty', effect: 'Officer Corps −30, fleet strength −15%, stability +10', ai: () => 1, apply: ({ s, civ }) => { ig(civ, 'officers', -30); civ.stability = clamp(civ.stability + 10, 0, 100); for (const f of s.fleets) if (f.civId === civ.id) for (const k of ['light', 'medium', 'heavy']) f.ships[k] = Math.floor((f.ships[k] ?? 0) * 0.85); } },
      { label: 'Buy their loyalty', effect: '−10,000 credits, Officer Corps +20', ai: (c) => (c.treasury > 15000 ? 2 : 0.2), apply: ({ civ }) => { civ.treasury -= 10000; ig(civ, 'officers', 20); } },
      { label: 'Ignore the rumours', effect: 'Risky', ai: () => 0.4, apply: ({ civ }) => { civ.stability = clamp(civ.stability - 10, 0, 100); } },
    ] },
  { id: 'festival', title: 'Festival of Lights', image: 'happy', cond: ({ civ }) => civ.stability > 55,
    text: ({ civ }) => `The centenary of the ${civ.name}'s founding charter approaches. Citizens expect a celebration worthy of the date.`,
    options: [
      { label: 'A grand celebration', effect: '−6,000 credits, living standards +6 everywhere', ai: (c) => (c.treasury > 20000 ? 2 : 0.3), apply: ({ s, civ }) => { civ.treasury -= 6000; for (const p of s.planets) if (p.ownerId === civ.id) sol(p, 6); } },
      { label: 'A modest ceremony', effect: 'Stability +3', ai: () => 1, apply: ({ civ }) => { civ.stability = clamp(civ.stability + 3, 0, 100); } },
    ] },
  { id: 'derelict', title: 'Derelict Dreadnought', image: 'fleet',
    text: () => 'Scouts have found an ancient warship drifting in a nebula, its reactor still warm.',
    options: [
      { label: 'Salvage and recommission it', effect: '+1 Dreadnought at the capital', ai: (c) => 1 + c.personality.aggression, apply: ({ s, civ }) => { const f = s.fleets.find((x) => x.civId === civ.id && x.starId === civ.capitalStarId); if (f) f.ships.heavy = (f.ships.heavy ?? 0) + 1; else civ.navyPoints += 24; } },
      { label: 'Strip it for technology', effect: 'Research progress', ai: (c) => 1 + c.personality.science, apply: ({ civ }) => { civ.tech.progress += 2500; } },
    ] },
  { id: 'separatists', title: 'Separatist Congress', image: 'flag',
    needsPlanet: (p, c) => p.id !== c.capitalPlanetId && p.autonomy > 30,
    text: (x) => `Delegates from ${name(x)} have convened a congress to draft a declaration of independence.`,
    options: [
      { label: 'Negotiate a charter', effect: 'Autonomy −30, −5,000 credits', ai: () => 1.5, apply: ({ civ, p }) => { civ.treasury -= 5000; if (p) p.autonomy = clamp(p.autonomy - 30, 0, 100); } },
      { label: 'Dissolve it by force', effect: 'Autonomy −15, unrest +30', ai: (c) => (c.gov === 'throne' ? 2 : 0.5), apply: ({ p }) => { if (p) { p.autonomy = clamp(p.autonomy - 15, 0, 100); p.unrest = clamp(p.unrest + 30, 0, 100); } } },
      { label: 'Let them talk', effect: 'Autonomy +10', ai: () => 0.4, apply: ({ p }) => { if (p) p.autonomy = clamp(p.autonomy + 10, 0, 100); } },
    ] },
];
export const EVENT_MAP = Object.fromEntries(EVENTS.map((e) => [e.id, e]));

function ctxFor(s: GameState, civ: Civ, planetId: number | null, other: number | null): Ctx {
  return { s, civ, p: planetId !== null ? s.planets[planetId] : null, other: other !== null ? s.civs[other] : null };
}
export function eventText(s: GameState) {
  const pe = s.pendingEvent!;
  const def = EVENT_MAP[pe.id];
  return def.text(ctxFor(s, s.civs[pe.civId], pe.planetId, pe.other));
}

export function eventsTick(state: GameState, rng: Rng) {
  for (const civ of state.civs) {
    if (!civ.alive || civ.crisis) continue;
    if (civ.isPlayer && state.pendingEvent) continue;
    // roughly one event every ~4 years per civilisation
    if (!rng.chance(civ.isPlayer ? 1 / 26 : 1 / 48)) continue;
    const planets = state.planets.filter((p) => p.ownerId === civ.id);
    const pool = EVENTS.filter((e) => {
      if (e.needsPlanet && !planets.some((p) => e.needsPlanet!(p, civ))) return false;
      if (e.needsOther && !state.civs.some((c) => c.alive && c.id !== civ.id && !c.crisis)) return false;
      return !e.cond || e.cond(ctxFor(state, civ, null, null));
    });
    if (!pool.length) continue;
    const def = rng.pick(pool);
    const cands = def.needsPlanet ? planets.filter((p) => def.needsPlanet!(p, civ)) : [];
    const planetId = cands.length ? rng.pick(cands).id : def.needsPlanet ? null : null;
    const others = state.civs.filter((c) => c.alive && c.id !== civ.id && !c.crisis);
    const other = def.needsOther ? rng.pick(others).id : null;
    if (civ.isPlayer && !civ.autopilot) {
      state.pendingEvent = { id: def.id, planetId, civId: civ.id, other, tick: state.tick };
      continue;
    }
    const c = ctxFor(state, civ, planetId, other);
    const opt = rng.weighted(def.options, (o) => o.ai(civ));
    opt.apply(c);
    if (civ.isPlayer) addEvent(state, 'crisis', `${def.title}: governors chose “${opt.label}”.`, { civs: [civ.id], planets: planetId !== null ? [planetId] : [] });
  }
}

export function resolveEvent(state: GameState, index: number) {
  const pe = state.pendingEvent;
  if (!pe) return false;
  const def = EVENT_MAP[pe.id];
  const opt = def.options[index];
  if (!opt) return false;
  const c = ctxFor(state, state.civs[pe.civId], pe.planetId, pe.other);
  opt.apply(c);
  addEvent(state, 'crisis', `${def.title}${c.p ? ` on ${c.p.name}` : ''}: the ${c.civ.name} chose to ${opt.label.toLowerCase()}.`, { civs: [pe.civId], planets: pe.planetId !== null ? [pe.planetId] : [] });
  state.pendingEvent = null;
  return true;
}
export { IGS };
