// Static game data: goods, strata, buildings, governments, interest groups, laws,
// technologies and the original civilisations of the Veil Galaxy.
import type { BuildingId, GoodId, GovId, IgId, LawGroup, PlanetType, StratumId } from './types';
import { extendedTechs } from './campaign';

export const GOOD_INFO: Record<GoodId, { name: string; base: number; icon: string; color: string }> = {
  food: { name: 'Food', base: 10, icon: 'food', color: '#9bd06a' },
  water: { name: 'Water', base: 6, icon: 'water', color: '#5ab8f0' },
  metals: { name: 'Metals', base: 14, icon: 'metals', color: '#b8c2cc' },
  energy: { name: 'Energy', base: 9, icon: 'energy', color: '#f5d35a' },
  fuel: { name: 'Fuel', base: 18, icon: 'fuel', color: '#e48a4c' },
  materials: { name: 'Industrial Materials', base: 26, icon: 'materials', color: '#c99b6e' },
  components: { name: 'Advanced Components', base: 60, icon: 'components', color: '#7fe3d4' },
  consumer: { name: 'Consumer Goods', base: 30, icon: 'consumer', color: '#e27ad0' },
};

export const STRATUM_INFO: Record<StratumId, {
  name: string; icon: string; wealth: number; // relative income weight
  needs: Partial<Record<GoodId, number>>; // per million per month
}> = {
  workers: { name: 'Workers', icon: 'worker', wealth: 1, needs: { food: 1, water: 0.8, consumer: 0.25, energy: 0.3 } },
  farmers: { name: 'Farmers', icon: 'farmer', wealth: 0.9, needs: { food: 1, water: 0.9, consumer: 0.15, energy: 0.2 } },
  engineers: { name: 'Engineers', icon: 'engineer', wealth: 2.2, needs: { food: 1, water: 0.8, consumer: 0.6, energy: 0.6 } },
  merchants: { name: 'Merchants', icon: 'merchant', wealth: 3, needs: { food: 1.1, water: 0.8, consumer: 0.9, energy: 0.6, fuel: 0.1 } },
  industrialists: { name: 'Industrialists', icon: 'industry', wealth: 8, needs: { food: 1.2, water: 1, consumer: 2, energy: 1, fuel: 0.3 } },
  scientists: { name: 'Scientists', icon: 'scholar', wealth: 2.6, needs: { food: 1, water: 0.8, consumer: 0.7, energy: 0.8, components: 0.05 } },
  officials: { name: 'Government Officials', icon: 'official', wealth: 2.4, needs: { food: 1, water: 0.8, consumer: 0.7, energy: 0.5 } },
  military: { name: 'Military Personnel', icon: 'military', wealth: 1.6, needs: { food: 1.3, water: 1, consumer: 0.3, energy: 0.4, fuel: 0.1 } },
  elites: { name: 'Wealthy Elites', icon: 'elite', wealth: 20, needs: { food: 1.5, water: 1.2, consumer: 4, energy: 1.5, fuel: 0.6, components: 0.1 } },
};

export interface BuildingDef {
  name: string;
  desc: string;
  icon: string;
  district: 'residential' | 'commercial' | 'industrial' | 'agricultural' | 'infrastructure' | 'military' | 'science';
  jobs: Partial<Record<StratumId, number>>; // millions per level
  inputs: Partial<Record<GoodId, number>>; // per level per month
  outputs: Partial<Record<GoodId, number>>;
  research?: number;
  navy?: number;
  admin?: number;
  trade?: number;
  housing?: number;
  cost: number;
  time: number; // months
  richness?: GoodId; // output scaled by planet richness of this good
  requires?: string; // tech id
  gasOnly?: boolean;
  ownerShare: Partial<Record<StratumId, number>>; // who receives profits
}

export const BUILDINGS: Record<BuildingId, BuildingDef> = {
  farm: { name: 'Agri-Domes', desc: 'Hydroponic and open-field agriculture.', icon: 'sprout', district: 'agricultural',
    jobs: { farmers: 0.6, workers: 0.1 }, inputs: { water: 1.0, energy: 0.3 }, outputs: { food: 6 }, richness: 'food',
    cost: 300, time: 6, ownerShare: { farmers: 0.5, elites: 0.5 } },
  waterworks: { name: 'Water Reclamation', desc: 'Ice mining, desalination and atmospheric condensers.', icon: 'water', district: 'infrastructure',
    jobs: { workers: 0.4, engineers: 0.05 }, inputs: { energy: 0.6 }, outputs: { water: 7 }, richness: 'water',
    cost: 260, time: 5, ownerShare: { industrialists: 0.6, elites: 0.4 } },
  mine: { name: 'Deep Mines', desc: 'Crust and asteroid mining of base metals.', icon: 'mining', district: 'industrial',
    jobs: { workers: 0.6, engineers: 0.08 }, inputs: { energy: 0.8 }, outputs: { metals: 5 }, richness: 'metals',
    cost: 320, time: 6, ownerShare: { industrialists: 0.6, elites: 0.4 } },
  power: { name: 'Power Grid', desc: 'Fusion plants and orbital solar collectors.', icon: 'power', district: 'infrastructure',
    jobs: { workers: 0.25, engineers: 0.12 }, inputs: { fuel: 0.12 }, outputs: { energy: 9 }, richness: 'energy',
    cost: 340, time: 6, ownerShare: { industrialists: 0.5, elites: 0.5 } },
  harvester: { name: 'Gas Harvesters', desc: 'Atmospheric scoops refining starship fuel.', icon: 'oil', district: 'industrial',
    jobs: { workers: 0.3, engineers: 0.12 }, inputs: { energy: 0.5 }, outputs: { fuel: 5 }, richness: 'fuel',
    cost: 380, time: 7, ownerShare: { industrialists: 0.6, elites: 0.4 } },
  foundry: { name: 'Foundries', desc: 'Smelts metals into alloys, polymers and structural materials.', icon: 'anvil', district: 'industrial',
    jobs: { workers: 0.55, engineers: 0.15, industrialists: 0.03 }, inputs: { metals: 4, energy: 1.5 }, outputs: { materials: 4 },
    cost: 420, time: 8, ownerShare: { industrialists: 0.8, elites: 0.2 } },
  fabricator: { name: 'Nanofabricators', desc: 'Precision manufacturing of advanced components.', icon: 'components', district: 'industrial',
    jobs: { engineers: 0.35, workers: 0.25, scientists: 0.04, industrialists: 0.03 }, inputs: { materials: 2.5, energy: 1.5, metals: 0.5 },
    outputs: { components: 2.2 }, cost: 600, time: 10, requires: 'nanofab', ownerShare: { industrialists: 0.8, elites: 0.2 } },
  consumer: { name: 'Consumer Factories', desc: 'Produce the goods that define a civilisation\'s standard of living.', icon: 'consumer', district: 'commercial',
    jobs: { workers: 0.5, merchants: 0.08, industrialists: 0.03 }, inputs: { materials: 1, food: 0.8, energy: 0.6 }, outputs: { consumer: 4 },
    cost: 400, time: 7, ownerShare: { industrialists: 0.6, merchants: 0.2, elites: 0.2 } },
  lab: { name: 'Research Institutes', desc: 'Universities and laboratories advancing technology.', icon: 'science', district: 'science',
    jobs: { scientists: 0.4, engineers: 0.08 }, inputs: { energy: 1, components: 0.15 }, outputs: {}, research: 4,
    cost: 450, time: 8, ownerShare: {} },
  admin: { name: 'Administrative Spires', desc: 'Bureaucracy that holds a far-flung realm together.', icon: 'official', district: 'commercial',
    jobs: { officials: 0.35 }, inputs: { consumer: 0.3, energy: 0.4 }, outputs: {}, admin: 6,
    cost: 380, time: 6, ownerShare: {} },
  tradehub: { name: 'Trade Exchange', desc: 'Markets, banks and shipping brokers.', icon: 'trade', district: 'commercial',
    jobs: { merchants: 0.35, workers: 0.1 }, inputs: { energy: 0.3 }, outputs: {}, trade: 25,
    cost: 420, time: 7, ownerShare: { merchants: 0.7, elites: 0.3 } },
  shipyard: { name: 'Orbital Shipyards', desc: 'Construct and refit warships.', icon: 'rocket', district: 'military',
    jobs: { military: 0.15, engineers: 0.15, workers: 0.2 }, inputs: { components: 0.6, materials: 1, fuel: 0.6 }, outputs: {}, navy: 3,
    cost: 650, time: 10, ownerShare: {} },
  spaceport: { name: 'Spaceport', desc: 'Freight terminals linking the planet to interstellar trade.', icon: 'cargo', district: 'infrastructure',
    jobs: { workers: 0.2, merchants: 0.06, military: 0.03 }, inputs: { fuel: 0.4 }, outputs: {}, trade: 12,
    cost: 350, time: 6, ownerShare: { merchants: 0.6, elites: 0.4 } },
  housing: { name: 'Habitation Arcologies', desc: 'Dense residential districts.', icon: 'house', district: 'residential',
    jobs: { merchants: 0.03 }, inputs: { energy: 0.3, water: 0.2 }, outputs: {}, housing: 5,
    cost: 250, time: 5, ownerShare: {} },
  defense: { name: 'Planetary Defense Grid', desc: 'Garrisons, shield batteries and orbital platforms.', icon: 'shield', district: 'military',
    jobs: { military: 0.25 }, inputs: { energy: 0.6, components: 0.1 }, outputs: {},
    cost: 380, time: 6, ownerShare: {} },
};

// Labour intensity: each building level employs JOB_SCALE x the listed jobs.
export const JOB_SCALE = 1.6;
for (const b of Object.values(BUILDINGS)) for (const k of Object.keys(b.jobs) as StratumId[]) b.jobs[k] = (b.jobs[k] ?? 0) * JOB_SCALE;
// Construction costs scale with the size of planetary economies.
export const COST_SCALE = 4;
for (const b of Object.values(BUILDINGS)) { b.cost *= COST_SCALE; b.time = Math.round(b.time * 1.6); }
/** Share of a population that is of working age and seeking employment. */
export const WORKFORCE = 0.5;

export const PLANET_TYPES: Record<PlanetType, {
  name: string; hab: number; bias: Partial<Record<GoodId, number>>; color: string; desc: string;
}> = {
  metropolis: { name: 'Metropolitan World', hab: 0.85, bias: { energy: 1.2, water: 0.7, food: 0.3 }, color: '#e8c36a', desc: 'A planet-spanning city of arcologies and sky-lanes.' },
  terran: { name: 'Temperate World', hab: 0.9, bias: { food: 1.3, water: 1.3 }, color: '#6aa8e8', desc: 'Oceans, continents and a breathable atmosphere.' },
  ocean: { name: 'Ocean World', hab: 0.7, bias: { water: 2, food: 1.1, metals: 0.4 }, color: '#3c7fd8', desc: 'A single global sea broken by scattered archipelagos.' },
  forest: { name: 'Forest World', hab: 0.75, bias: { food: 1.4, water: 1.2, energy: 0.8 }, color: '#4fae6a', desc: 'Continental canopies hundreds of metres tall.' },
  agricultural: { name: 'Agricultural World', hab: 0.85, bias: { food: 2, water: 1.1 }, color: '#c9c05a', desc: 'Endless cultivated plains feeding entire sectors.' },
  desert: { name: 'Desert World', hab: 0.45, bias: { metals: 1.3, energy: 1.6, water: 0.3, food: 0.4 }, color: '#d8844a', desc: 'Dune seas and sun-baked mesas rich in ores.' },
  arid: { name: 'Arid World', hab: 0.5, bias: { metals: 1.2, energy: 1.3, food: 0.6, water: 0.5 }, color: '#c9935a', desc: 'Dry steppe and salt flats under an amber sky.' },
  frozen: { name: 'Frozen World', hab: 0.35, bias: { water: 1.8, metals: 1.1, food: 0.3, energy: 0.6 }, color: '#bfe0f0', desc: 'Glaciers kilometres deep over a dark ocean.' },
  volcanic: { name: 'Volcanic World', hab: 0.2, bias: { metals: 1.8, energy: 1.5, food: 0.1, water: 0.3 }, color: '#e0543a', desc: 'Molten rivers and sulphur skies; a miner\'s fortune.' },
  industrial: { name: 'Industrial World', hab: 0.55, bias: { metals: 1.4, energy: 1.2, food: 0.4 }, color: '#a89a8a', desc: 'Strip-mined continents beneath foundry smog.' },
  barren: { name: 'Barren World', hab: 0.1, bias: { metals: 1.5, energy: 0.8, food: 0, water: 0.2 }, color: '#9a9a9a', desc: 'Airless rock scarred by impact craters.' },
  gas: { name: 'Gas Giant', hab: 0, bias: { fuel: 2, energy: 1, food: 0, water: 0.3, metals: 0.2 }, color: '#d8a86a', desc: 'Storm bands of hydrogen and helium — fuel for a thousand fleets.' },
};

export const GOVS: Record<GovId, { name: string; desc: string; favored: IgId[]; elections: boolean; mods: { research?: number; trade?: number; stability?: number; admin?: number; growth?: number } }> = {
  republic: { name: 'Concord Republic', desc: 'An elected senate governs; coalitions rise and fall at the ballot.', favored: ['merchants', 'labor'], elections: true, mods: { trade: 0.1, stability: 0 } },
  directorate: { name: 'Technocratic Directorate', desc: 'Rule by councils of scientists and engineers.', favored: ['academy', 'bureaucrats'], elections: false, mods: { research: 0.25 } },
  throne: { name: 'Ascendant Throne', desc: 'A hereditary sovereign backed by the officer corps.', favored: ['officers', 'bureaucrats'], elections: false, mods: { stability: 8, admin: 0.15 } },
  syndicate: { name: 'Corporate Syndicate', desc: 'Megacorporations hold the seats of power.', favored: ['industrialists', 'merchants'], elections: false, mods: { trade: 0.25 } },
  collective: { name: 'Workers\' Collective', desc: 'Federated councils of workers and farmers.', favored: ['labor', 'agrarians'], elections: true, mods: { growth: 0.15 } },
};

export const IGS: Record<IgId, { name: string; desc: string; strata: Partial<Record<StratumId, number>>; color: string; icon: string }> = {
  industrialists: { name: 'Industrial Consortium', desc: 'Factory owners and mining magnates.', strata: { industrialists: 1, elites: 0.5, engineers: 0.2 }, color: '#c9935a', icon: 'industry' },
  merchants: { name: 'Merchant Guilds', desc: 'Traders, shippers and financiers.', strata: { merchants: 1, elites: 0.3 }, color: '#e8c36a', icon: 'merchant' },
  academy: { name: 'Scientific Academy', desc: 'Researchers and the technical intelligentsia.', strata: { scientists: 1, engineers: 0.5 }, color: '#5ad0e8', icon: 'scholar' },
  agrarians: { name: 'Agrarian League', desc: 'Farmers and rural landholders.', strata: { farmers: 1, elites: 0.2 }, color: '#8acb5a', icon: 'farmer' },
  labor: { name: 'Labour Federation', desc: 'Organised workers of mine, foundry and dock.', strata: { workers: 1, engineers: 0.3 }, color: '#e05a5a', icon: 'worker' },
  officers: { name: 'Officer Corps', desc: 'The admiralty and planetary garrisons.', strata: { military: 1, elites: 0.2 }, color: '#8a9aaa', icon: 'military' },
  bureaucrats: { name: 'Civil Service', desc: 'Administrators of the interstellar state.', strata: { officials: 1 }, color: '#b08ae0', icon: 'official' },
  autonomists: { name: 'Planetary Autonomists', desc: 'Colonial movements demanding self-rule.', strata: {}, color: '#5ae0a0', icon: 'flag' },
};

export interface LawOption { id: string; name: string; desc: string; ig: Partial<Record<IgId, number>> }
export const LAWS: Record<LawGroup, { name: string; options: LawOption[] }> = {
  taxes: { name: 'Taxation', options: [
    { id: 'low', name: 'Low Taxes', desc: '10% tax. Wealthy strata approve; treasury suffers.', ig: { industrialists: 15, merchants: 15, bureaucrats: -10, officers: -5 } },
    { id: 'standard', name: 'Standard Taxes', desc: '18% tax.', ig: {} },
    { id: 'high', name: 'High Taxes', desc: '28% tax. Funds the state at the cost of prosperity.', ig: { industrialists: -20, merchants: -15, bureaucrats: 10, labor: -5 } },
  ] },
  trade: { name: 'Trade Policy', options: [
    { id: 'protectionist', name: 'Protectionism', desc: 'Tariffs shield domestic industry; foreign trade halved.', ig: { industrialists: 15, labor: 5, merchants: -20 } },
    { id: 'mercantile', name: 'Mercantilism', desc: 'Managed trade through licensed companies.', ig: { bureaucrats: 5 } },
    { id: 'free', name: 'Free Trade', desc: 'Open markets; trade agreements double in volume.', ig: { merchants: 20, industrialists: -10, agrarians: -5 } },
  ] },
  labor: { name: 'Labour Rights', options: [
    { id: 'laissez', name: 'Laissez-faire', desc: 'Low wages, high profits.', ig: { industrialists: 20, labor: -25 } },
    { id: 'regulated', name: 'Regulated Labour', desc: 'Minimum wage and safety codes.', ig: { labor: 10, industrialists: -5 } },
    { id: 'councils', name: 'Worker Councils', desc: 'Workers co-own enterprises; wages rise sharply.', ig: { labor: 25, agrarians: 10, industrialists: -30, merchants: -10 } },
  ] },
  colonial: { name: 'Colonial Charter', options: [
    { id: 'centralized', name: 'Centralised Rule', desc: 'Governors appointed from the capital. Autonomy pressure grows.', ig: { bureaucrats: 15, officers: 5, autonomists: -30 } },
    { id: 'federal', name: 'Federation', desc: 'Planets elect local assemblies.', ig: { autonomists: 10 } },
    { id: 'autonomous', name: 'Planetary Autonomy', desc: 'Near-sovereign worlds. Unrest falls, administration weakens.', ig: { autonomists: 30, bureaucrats: -15, officers: -10 } },
  ] },
  research: { name: 'Research Funding', options: [
    { id: 'minimal', name: 'Minimal Funding', desc: 'Cheap; science stagnates.', ig: { academy: -25 } },
    { id: 'funded', name: 'State Grants', desc: '+20% research for 6% of revenue.', ig: { academy: 10 } },
    { id: 'priority', name: 'Scientific Priority', desc: '+50% research for 14% of revenue.', ig: { academy: 25, officers: -5, industrialists: -5 } },
  ] },
  service: { name: 'Military Service', options: [
    { id: 'volunteer', name: 'Volunteer Navy', desc: 'Professional but small.', ig: { labor: 5 } },
    { id: 'standing', name: 'Standing Fleet', desc: '+25% navy production, higher upkeep.', ig: { officers: 15, merchants: -5 } },
    { id: 'conscription', name: 'Conscription', desc: '+60% navy production; unpopular with workers.', ig: { officers: 25, labor: -20, agrarians: -10 } },
  ] },
};

export interface TechDef {
  id: string; name: string; cat: string; cost: number; req: string[]; desc: string; tier?: number;
  fx: {
    prod?: Partial<Record<BuildingId | 'all', number>>;
    unlock?: BuildingId[];
    fleet?: number; speed?: number; growth?: number; research?: number; range?: number;
    hab?: number; trade?: number; admin?: number; defense?: number;
  };
}

const BASE_TECHS: TechDef[] = [
  { id: 'fusion2', name: 'Compact Fusion', cat: 'Energy', cost: 400, req: [], desc: '+20% Power Grid output.', fx: { prod: { power: 0.2 } } },
  { id: 'gengineering', name: 'Crop Gene-Lines', cat: 'Agriculture', cost: 380, req: [], desc: '+20% Agri-Dome output.', fx: { prod: { farm: 0.2 } } },
  { id: 'deepcore', name: 'Deep-Core Drilling', cat: 'Manufacturing', cost: 420, req: [], desc: '+20% mining output.', fx: { prod: { mine: 0.2 } } },
  { id: 'subspace', name: 'Subspace Relays', cat: 'Communications', cost: 450, req: [], desc: '+15 admin capacity, +10% trade.', fx: { admin: 15, trade: 0.1 } },
  { id: 'warpcoils', name: 'Lattice Warp Coils', cat: 'Propulsion', cost: 500, req: [], desc: 'Fleets move 25% faster; colonisation range +1 jump.', fx: { speed: 0.25, range: 1 } },
  { id: 'medgel', name: 'Regenerative Medicine', cat: 'Medicine', cost: 460, req: [], desc: '+15% population growth.', fx: { growth: 0.15 } },
  { id: 'nanofab', name: 'Nanofabrication', cat: 'Manufacturing', cost: 650, req: ['deepcore'], desc: 'Unlocks Nanofabricators (Advanced Components).', fx: { unlock: ['fabricator'] } },
  { id: 'quantumcomp', name: 'Quantum Cognition', cat: 'Computing', cost: 700, req: ['subspace'], desc: '+20% research.', fx: { research: 0.2 } },
  { id: 'railguns', name: 'Mass Drivers', cat: 'Military', cost: 600, req: [], desc: '+15% fleet strength.', fx: { fleet: 0.15 } },
  { id: 'shields', name: 'Deflector Shields', cat: 'Military', cost: 800, req: ['railguns', 'fusion2'], desc: '+20% fleet strength, +30% planetary defense.', fx: { fleet: 0.2, defense: 0.3 } },
  { id: 'terraform', name: 'Atmospheric Terraforming', cat: 'Space Exploration', cost: 900, req: ['gengineering', 'fusion2'], desc: '+15% habitability on all worlds.', fx: { hab: 0.15 } },
  { id: 'arcology', name: 'Arcology Design', cat: 'Infrastructure', cost: 700, req: ['medgel'], desc: '+20% housing, +10% consumer output.', fx: { prod: { housing: 0.2, consumer: 0.1 } } },
  { id: 'automation', name: 'Industrial Automation', cat: 'Manufacturing', cost: 950, req: ['nanofab', 'quantumcomp'], desc: '+15% output of all industry.', fx: { prod: { foundry: 0.15, fabricator: 0.15, consumer: 0.15, mine: 0.1 } } },
  { id: 'gasrefine', name: 'Plasma Refining', cat: 'Energy', cost: 650, req: ['fusion2'], desc: '+25% Gas Harvester output.', fx: { prod: { harvester: 0.25 } } },
  { id: 'hydro', name: 'Closed-Loop Hydrology', cat: 'Agriculture', cost: 600, req: ['gengineering'], desc: '+25% water reclamation.', fx: { prod: { waterworks: 0.25 } } },
  { id: 'hyperlanes2', name: 'Hyperlane Cartography', cat: 'Propulsion', cost: 850, req: ['warpcoils'], desc: 'Fleets +25% speed, +1 colonisation range.', fx: { speed: 0.25, range: 1 } },
  { id: 'logistics', name: 'Fleet Logistics', cat: 'Military', cost: 750, req: ['warpcoils', 'railguns'], desc: '+10% fleet strength; supply lasts longer.', fx: { fleet: 0.1 } },
  { id: 'xenobio', name: 'Xenobiology', cat: 'Medicine', cost: 800, req: ['medgel', 'gengineering'], desc: '+10% habitability, +10% growth.', fx: { hab: 0.1, growth: 0.1 } },
  { id: 'darkmatter', name: 'Dark-Matter Reactors', cat: 'Energy', cost: 1400, req: ['gasrefine', 'quantumcomp'], desc: '+30% power output.', fx: { prod: { power: 0.3 } } },
  { id: 'ai_admin', name: 'Synthetic Administrators', cat: 'Computing', cost: 1200, req: ['quantumcomp'], desc: '+30 admin capacity.', fx: { admin: 30 } },
  { id: 'megastruct', name: 'Megastructural Engineering', cat: 'Infrastructure', cost: 1600, req: ['arcology', 'automation'], desc: '+20% to all production.', fx: { prod: { all: 0.2 } } },
  { id: 'lances', name: 'Particle Lances', cat: 'Military', cost: 1300, req: ['shields'], desc: '+25% fleet strength.', fx: { fleet: 0.25 } },
  { id: 'jumpgates', name: 'Jump Gate Theory', cat: 'Space Exploration', cost: 1800, req: ['hyperlanes2', 'darkmatter'], desc: '+50% fleet speed, +20% trade.', fx: { speed: 0.5, trade: 0.2 } },
  { id: 'genmed', name: 'Genomic Longevity', cat: 'Medicine', cost: 1500, req: ['xenobio', 'quantumcomp'], desc: '+20% growth, +5 stability.', fx: { growth: 0.2 } },
  { id: 'galnet', name: 'Galactic Commerce Net', cat: 'Communications', cost: 1100, req: ['subspace', 'automation'], desc: '+30% trade capacity.', fx: { trade: 0.3 } },
];
for (const t of BASE_TECHS) { t.tier = t.req.length ? 2 : 1; t.cost = Math.round(t.cost * 2.4); }
export const TECHS: TechDef[] = [...BASE_TECHS, ...extendedTechs()];
export const TECH_MAP = Object.fromEntries(TECHS.map((t) => [t.id, t]));

export const HULL_CLASSES = {
  light: { name: 'Corvette', power: 1, cost: 400, upkeep: 6, navy: 4 },
  medium: { name: 'Cruiser', power: 3, cost: 1100, upkeep: 16, navy: 10 },
  heavy: { name: 'Dreadnought', power: 8, cost: 2800, upkeep: 40, navy: 24 },
} as const;
export type HullClass = keyof typeof HULL_CLASSES;

export interface CivTemplate {
  name: string; adjective: string; species: string; color: string;
  shipVariant: 'blue' | 'green' | 'orange' | 'purple' | 'red'; hulls: [string, string, string];
  gov: GovId; ethos: string; homeType: PlanetType; personality: { aggression: number; expansion: number; trade: number; science: number };
  lore: string;
}

export const CIV_TEMPLATES: CivTemplate[] = [
  { name: 'Aurelian Concord', adjective: 'Aurelian', species: 'Aureli', color: '#e8b64c', shipVariant: 'orange',
    hulls: ['spitfire', 'challenger', 'imperial'], gov: 'republic', ethos: 'Mercantile Republic', homeType: 'metropolis',
    personality: { aggression: 0.3, expansion: 0.6, trade: 0.9, science: 0.5 },
    lore: 'Descendants of the generation-ark Aurelia, the Concord grew rich brokering trade across the Golden Reach. Its senate is famous for its eloquence and infamous for its gridlock.' },
  { name: 'Vashti Directorate', adjective: 'Vashti', species: 'Vashti', color: '#4cc9e8', shipVariant: 'blue',
    hulls: ['striker', 'omen', 'zenith'], gov: 'directorate', ethos: 'Technocratic Order', homeType: 'frozen',
    personality: { aggression: 0.35, expansion: 0.5, trade: 0.5, science: 1 },
    lore: 'Born on a glacier world beneath a dim red sun, the long-lived Vashti trust numbers over orators. Their Directorate allocates everything — from bread to starships — by algorithm.' },
  { name: 'Throne of Kesh', adjective: 'Keshari', species: 'Keshari', color: '#e0504a', shipVariant: 'red',
    hulls: ['insurgent', 'dispatcher', 'executioner'], gov: 'throne', ethos: 'Martial Autocracy', homeType: 'volcanic',
    personality: { aggression: 0.9, expansion: 0.7, trade: 0.3, science: 0.4 },
    lore: 'Forged on the ash-plains of Kesh Prime, the Keshari crowned their first Ascendant after the Ember Wars. Their admirals are the Throne\'s right hand — and occasionally its executioners.' },
  { name: 'Halcyon Syndicate', adjective: 'Halcyon', species: 'Halcyonites', color: '#5fd08a', shipVariant: 'green',
    hulls: ['bob', 'pancake', 'zenith'], gov: 'syndicate', ethos: 'Corporate Oligarchy', homeType: 'ocean',
    personality: { aggression: 0.4, expansion: 0.6, trade: 1, science: 0.6 },
    lore: 'The Syndicate began as a shipping cartel on the ocean world Halcyon. Today its shareholders own moons, its boards draft law, and its credit is the closest thing the Veil has to a common currency.' },
  { name: 'Orrin Collective', adjective: 'Orrinite', species: 'Orrin', color: '#a77be0', shipVariant: 'purple',
    hulls: ['striker', 'dispatcher', 'imperial'], gov: 'collective', ethos: 'Worker Federation', homeType: 'agricultural',
    personality: { aggression: 0.35, expansion: 0.8, trade: 0.5, science: 0.5 },
    lore: 'After the Granary Revolts overthrew the old landholder houses, the Orrin rebuilt their society around federated councils. They are the breadbasket of the Spinward Marches — and fiercely protective of it.' },
  { name: 'Myrr Hegemony', adjective: 'Myrrhic', species: 'Myrr', color: '#e070b0', shipVariant: 'purple',
    hulls: ['insurgent', 'omen', 'pancake'], gov: 'throne', ethos: 'Expansionist Hegemony', homeType: 'desert',
    personality: { aggression: 0.75, expansion: 1, trade: 0.4, science: 0.5 },
    lore: 'Sand-born and spice-wealthy, the Myrr believe the Veil was promised to them by the Nine Prophets of the Dune Archive. Their Hegemons have pursued that promise for three centuries.' },
  { name: 'Selune Compact', adjective: 'Selunite', species: 'Selunar', color: '#7fa8ff', shipVariant: 'blue',
    hulls: ['bob', 'challenger', 'executioner'], gov: 'republic', ethos: 'Federal Democracy', homeType: 'forest',
    personality: { aggression: 0.3, expansion: 0.6, trade: 0.7, science: 0.7 },
    lore: 'A league of forest-world city-states bound by the Compact of Selune. Selunite diplomats are patient, their navies small, and their alliances many.' },
];

export const REGION_NAMES = [
  ['The Golden Reach', 'Dense, star-rich core-ward lanes; the wealthiest trade routes in the Veil.'],
  ['Spinward Marches', 'Fertile frontier worlds strung along a single great arm.'],
  ['The Emberdeep', 'Old, hot stars and volcanic worlds scarred by the Ember Wars.'],
  ['Shroud Expanse', 'Nebula-choked sectors where sensors fail and smugglers thrive.'],
  ['Halo of Ishar', 'Sparse rimward systems around a ring of ancient dead stars.'],
  ['The Pale Verge', 'Cold, dim systems on the galaxy\'s outer edge.'],
  ['Core Maelstrom', 'The blazing heart of the Veil, perilous and resource-rich.'],
];
