// Core data model for the GALACTIC simulation. Everything here is plain JSON so
// the whole GameState can be structured-cloned to the UI and saved to disk.

export const GOODS = ['food', 'water', 'metals', 'energy', 'fuel', 'materials', 'components', 'consumer'] as const;
export type GoodId = (typeof GOODS)[number];
export type GoodMap = Record<GoodId, number>;

export const STRATA = [
  'workers', 'farmers', 'engineers', 'merchants', 'industrialists',
  'scientists', 'officials', 'military', 'elites',
] as const;
export type StratumId = (typeof STRATA)[number];

export type PlanetType =
  | 'metropolis' | 'terran' | 'ocean' | 'forest' | 'agricultural' | 'desert' | 'arid'
  | 'frozen' | 'volcanic' | 'industrial' | 'barren' | 'gas';

export type StarClass = 'O' | 'B' | 'A' | 'F' | 'G' | 'K' | 'M';

export type BuildingId =
  | 'farm' | 'waterworks' | 'mine' | 'power' | 'harvester' | 'foundry' | 'fabricator'
  | 'consumer' | 'lab' | 'admin' | 'tradehub' | 'shipyard' | 'spaceport' | 'housing' | 'defense';

export type GovId = 'republic' | 'directorate' | 'throne' | 'syndicate' | 'collective';
export type IgId = 'industrialists' | 'merchants' | 'academy' | 'agrarians' | 'labor' | 'officers' | 'bureaucrats' | 'autonomists';

export type LawGroup = 'taxes' | 'trade' | 'labor' | 'colonial' | 'research' | 'service';

export interface PopGroup {
  size: number; // millions
  employed: number; // millions
  income: number; // credits per million per month
  sol: number; // standard of living 0..100
}

export interface Moon { name: string; type: PlanetType; size: number; orbit: number }

export interface Planet {
  id: number;
  name: string;
  starId: number;
  orbitIndex: number;
  orbitRadius: number; // system units
  orbitPhase: number;
  size: number; // 1..10 (gas giants 8..14)
  type: PlanetType;
  habitability: number; // 0..1
  rich: GoodMap; // resource richness multipliers (0..2)
  moons: Moon[];
  rings: boolean;
  tilt: number;
  ownerId: number | null;
  founded: number | null; // tick colonised
  pops: Record<StratumId, PopGroup>;
  buildings: Partial<Record<BuildingId, number>>;
  construction: { building: BuildingId; progress: number; total: number }[];
  access: number; // 0..1 trade access to owner's market
  unrest: number; // 0..100
  autonomy: number; // 0..100 separatist strength
  specialization: string;
  culture: number; // civ id of original settlers
  occupiedBy: number | null;
  history: number[];
  stats: { pop: number[]; sol: number[] };
}

export interface Star {
  id: number;
  name: string;
  x: number; y: number; z: number;
  regionId: number;
  cls: StarClass;
  planetIds: number[];
  lanes: number[];
  ownerId: number | null;
  nebulaId: number | null;
  belt: boolean;
  feature: string | null; // strategic feature
  siege: { civId: number; progress: number } | null;
}

export interface Region { id: number; name: string; desc: string; cx: number; cz: number }
export interface Nebula { id: number; name: string; x: number; z: number; radius: number; hue: number }

export interface InterestGroup {
  id: IgId;
  clout: number; // 0..1 share
  approval: number; // -100..100
  inGovernment: boolean;
}

export interface Movement { id: number; igId: IgId; group: LawGroup; demand: string; strength: number; since: number }

export interface Market {
  price: GoodMap;
  supply: GoodMap;
  demand: GoodMap;
  fill: GoodMap; // fraction of demand satisfied last tick
  imports: GoodMap;
  history: Record<GoodId, number[]>;
}

export interface Relation {
  opinion: number;
  trade: boolean;
  nap: boolean;
  alliance: boolean;
  rival: boolean;
  war: boolean;
  truceUntil: number;
}

export interface HullDef { id: string; name: string; cls: string; power: number; cost: number; upkeep: number }

export interface Fleet {
  id: number;
  civId: number;
  name: string;
  starId: number;
  path: number[]; // remaining star ids
  progress: number; // 0..1 along current lane
  ships: Record<string, number>; // hull id -> count
  supply: number; // 0..1
  mission: 'idle' | 'patrol' | 'attack' | 'defend' | 'move';
  targetStarId: number | null;
}

export interface Civ {
  id: number;
  name: string;
  adjective: string;
  species: string;
  color: string;
  shipVariant: 'blue' | 'green' | 'orange' | 'purple' | 'red';
  hulls: string[];
  ethos: string;
  gov: GovId;
  capitalPlanetId: number;
  capitalStarId: number;
  alive: boolean;
  isPlayer: boolean;
  autopilot: boolean; // let AI governors manage construction & colonisation
  treasury: number;
  income: number;
  expenses: number;
  budget: { taxes: number; tariffs: number; admin: number; military: number; research: number; construction: number; welfare: number };
  laws: Record<LawGroup, string>;
  pendingLaw: { group: LawGroup; option: string; progress: number } | null;
  igs: InterestGroup[];
  movements: Movement[];
  stability: number;
  legitimacy: number;
  nextElection: number | null;
  tech: { done: string[]; current: string | null; progress: number; rate: number };
  research: number;
  navyPoints: number;
  relations: Record<number, Relation>;
  personality: { aggression: number; expansion: number; trade: number; science: number };
  market: Market;
  stats: { pop: number[]; gdp: number[]; treasury: number[]; stability: number[]; strength: number[] };
  warExhaustion: number;
  colonies: { planetId: number; eta: number }[];
  projects: { id: string; progress: number; active: boolean; done: boolean }[];
  crisis?: boolean;
  econMonths: number;
  score: number;
  admin: { capacity: number; used: number };
  tradeVolume: number;
  founded: number; // year
  lore: string;
}

export interface War {
  id: number;
  attackers: number[];
  defenders: number[];
  start: number;
  goal: string;
  score: number; // positive = attackers winning
  claims: number[]; // star ids
  crisis?: boolean;
}

export type EventKind =
  | 'founding' | 'colonization' | 'war' | 'peace' | 'battle' | 'conquest' | 'treaty' | 'crisis'
  | 'reform' | 'election' | 'tech' | 'government' | 'independence' | 'discovery' | 'movement' | 'era';

export interface HistoryEvent {
  id: number;
  tick: number;
  kind: EventKind;
  text: string;
  civs: number[];
  planets: number[];
  stars: number[];
}

export interface GameState {
  version: number;
  seed: string;
  tick: number; // months since epoch
  epochYear: number;
  rng: number;
  stars: Star[];
  planets: Planet[];
  regions: Region[];
  nebulae: Nebula[];
  civs: Civ[];
  fleets: Fleet[];
  wars: War[];
  events: HistoryEvent[];
  playerCivId: number;
  nextId: number;
  galaxyRadius: number;
  notifications: { tick: number; text: string; kind: EventKind }[];
  endYear: number;
  era: string;
  victory: { civId: number; type: string; tick: number; seen: boolean } | null;
  pendingEvent: { id: string; planetId: number | null; civId: number; other: number | null; tick: number } | null;
  crisis: { civId: number; spawned: number; waves: number; defeated: boolean } | null;
  crisisYear: number;
}

export const emptyGoods = (v = 0): GoodMap =>
  Object.fromEntries(GOODS.map((g) => [g, v])) as GoodMap;

export function dateLabel(state: Pick<GameState, 'tick' | 'epochYear'>, tick = state.tick): string {
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const y = state.epochYear + Math.floor(tick / 12);
  const m = ((tick % 12) + 12) % 12;
  return `${MONTHS[m]} ${y} GE`;
}
