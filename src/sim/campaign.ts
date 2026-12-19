// Long-campaign content: the extended technology tree (5 tiers), eras,
// megaprojects and victory conditions. Built to sustain a multi-century game.
import type { TechDef } from './data';
import type { BuildingId } from './types';

// ---------------------------------------------------------------------------
// Extended tech tree. The original 25 technologies stay as the opening (tiers 1–2);
// this adds tiers 2–5 per field, with exponentially rising costs and cross-field
// prerequisites, so the tree takes centuries to complete.
const TIER_COST = [0, 900, 3200, 8500, 19000, 38000];
const FIELDS: Record<string, { roots: string[]; names: string[][]; fx: (m: number, i: number) => TechDef['fx'] }> = {
  Energy: { roots: ['fusion2', 'gasrefine', 'darkmatter'],
    names: [['Superconducting Grids', 'Helium-3 Extraction'], ['Antimatter Containment', 'Orbital Solar Mirrors', 'Plasma Lattices'], ['Zero-Point Taps', 'Stellar Siphons', 'Quantum Batteries'], ['Stellar Engineering', 'Vacuum Energy Wells']],
    fx: (m, i) => (i % 2 ? { prod: { harvester: m * 1.5 } } : { prod: { power: m * 1.5 } }) },
  Agriculture: { roots: ['gengineering', 'hydro'],
    names: [['Vertical Farming', 'Soil Microbiomes'], ['Protein Synthesis', 'Weather Control', 'Ocean Ranching'], ['Gaia Seeding', 'Synthetic Photosynthesis', 'Matter Replicated Food'], ['Living Worlds', 'Biosphere Architecture']],
    fx: (m, i) => (i % 2 ? { prod: { waterworks: m * 1.5 }, hab: m * 0.3 } : { prod: { farm: m * 1.5 } }) },
  Manufacturing: { roots: ['automation', 'nanofab'],
    names: [['Robotic Assembly Lines', 'Metamaterials'], ['Self-Replicating Factories', 'Asteroid Smelting', 'Molecular Printing'], ['Programmable Matter', 'Orbital Foundries', 'Femtotech Tooling'], ['Universal Fabrication', 'Matter Compilers']],
    fx: (m, i) => (i % 2 ? { prod: { mine: m * 1.5, foundry: m } } : { prod: { fabricator: m * 1.3, consumer: m * 1.3 } }) },
  Communications: { roots: ['subspace', 'galnet'],
    names: [['Tachyon Messaging', 'Interstellar Banking'], ['Galactic Stock Exchange', 'Instant Translation', 'Neural Broadcast'], ['Ansible Network', 'Cultural Synthesis', 'Trade Algorithms'], ['Unified Galactic Net', 'Post-Scarcity Markets']],
    fx: (m, i) => (i % 2 ? { trade: m * 1.6 } : { admin: Math.round(m * 120), trade: m * 0.5 }) },
  Propulsion: { roots: ['warpcoils', 'hyperlanes2'],
    names: [['Inertial Dampeners', 'Fold-Space Navigation'], ['Hyperlane Stabilisers', 'Ion Drive Swarms', 'Gravitic Sails'], ['Quantum Slipstream', 'Wormhole Mapping', 'Spacetime Anchors'], ['Instant Transit', 'Galactic Gate Network']],
    fx: (m, i) => (i % 3 === 2 ? { speed: m * 1.5, range: 1 } : { speed: m * 2 }) },
  Medicine: { roots: ['medgel', 'genmed', 'xenobio'],
    names: [['Nanomedicine', 'Cybernetic Implants'], ['Organ Printing', 'Pandemic Shields', 'Cognitive Enhancement'], ['Mind Uploading', 'Biological Immortality', 'Adaptive Genomes'], ['Transhuman Evolution', 'Consciousness Transfer']],
    fx: (m, i) => (i % 2 ? { growth: m * 1.2, hab: m * 0.3 } : { growth: m * 1.5 }) },
  Computing: { roots: ['quantumcomp', 'ai_admin'],
    names: [['Photonic Processors', 'Predictive Governance'], ['Sentient Assistants', 'Distributed Cognition', 'Probability Engines'], ['Matrioshka Logic', 'Artificial Genius', 'Causal Simulation'], ['Ascension Theory', 'Omniscient Archives']],
    fx: (m, i) => (i % 2 ? { admin: Math.round(m * 100), research: m * 0.5 } : { research: m * 1.4 }) },
  Military: { roots: ['railguns', 'shields', 'lances', 'logistics'],
    names: [['Fighter Wings', 'Ablative Armour'], ['Neutronium Plating', 'Torpedo Swarms', 'Fortress Worlds'], ['Phase Shields', 'Singularity Cannons', 'Titan Hulls'], ['Planet Crackers', 'Perfect Defence Grids']],
    fx: (m, i) => (i % 3 === 2 ? { defense: m * 3, fleet: m } : { fleet: m * 2 }) },
  'Space Exploration': { roots: ['terraform', 'jumpgates'],
    names: [['Deep Space Probes', 'Habitat Domes'], ['Orbital Habitats', 'Exoplanet Surveys', 'Climate Engines'], ['World Shapers', 'Ringworld Theory', 'Dyson Swarms'], ['Galactic Cartography', 'Star Lifting']],
    fx: (m, i) => (i % 2 ? { hab: m * 0.8, range: 1 } : { hab: m * 0.6 }) },
  Infrastructure: { roots: ['arcology', 'megastruct'],
    names: [['Space Elevators', 'Mass Transit Grids'], ['Underground Cities', 'Gravity Towers', 'Smart Infrastructure'], ['Ecumenopolis Planning', 'Orbital Rings', 'Climate Domes'], ['Megacity Cores', 'Planetary Engineering']],
    fx: (m, i) => (i % 2 ? { prod: { housing: m * 1.5, all: m * 0.3 } } : { prod: { all: m * 0.5 } }) },
};
const MAG = [0, 0.1, 0.1, 0.12, 0.14, 0.18];
const ORDER = Object.keys(FIELDS);

export function extendedTechs(): TechDef[] {
  const out: TechDef[] = [];
  ORDER.forEach((cat, ci) => {
    const f = FIELDS[cat];
    let prev: string[] = f.roots;
    f.names.forEach((tierNames, ti) => {
      const tier = ti + 2;
      const ids: string[] = [];
      tierNames.forEach((name, ni) => {
        const id = `${cat.toLowerCase().replace(/[^a-z]/g, '')}_${tier}_${ni}`;
        const neighbour = FIELDS[ORDER[(ci + 1 + ni) % ORDER.length]];
        const req = [prev[ni % prev.length]];
        if (tier >= 4) req.push(`${ORDER[(ci + 1 + ni) % ORDER.length].toLowerCase().replace(/[^a-z]/g, '')}_${tier - 1}_0`);
        void neighbour;
        const fx = f.fx(MAG[tier], ni);
        out.push({ id, name, cat, cost: Math.round(TIER_COST[tier] * (1 + ni * 0.12)), req, desc: describe(fx), fx, tier } as TechDef & { tier: number });
        ids.push(id);
      });
      prev = ids;
    });
  });
  return out;
}

function describe(fx: TechDef['fx']) {
  const p: string[] = [];
  const pct = (v: number) => `+${Math.round(v * 100)}%`;
  for (const [k, v] of Object.entries(fx.prod ?? {})) p.push(`${pct(v as number)} ${k === 'all' ? 'all production' : k}`);
  if (fx.research) p.push(`${pct(fx.research)} research`);
  if (fx.fleet) p.push(`${pct(fx.fleet)} fleet strength`);
  if (fx.defense) p.push(`${pct(fx.defense)} planetary defence`);
  if (fx.speed) p.push(`${pct(fx.speed)} fleet speed`);
  if (fx.growth) p.push(`${pct(fx.growth)} pop growth`);
  if (fx.hab) p.push(`${pct(fx.hab)} habitability`);
  if (fx.trade) p.push(`${pct(fx.trade)} trade`);
  if (fx.admin) p.push(`+${fx.admin} admin capacity`);
  if (fx.range) p.push(`+${fx.range} colonisation range`);
  return p.join(', ') + '.';
}

// ---------------------------------------------------------------------------
// Eras
export const ERAS = [
  { year: 2850, name: 'Age of Contact', desc: 'Seven powers share the hyperlanes. Borders are drawn in ink, not yet in blood.' },
  { year: 2910, name: 'Age of Expansion', desc: 'The frontier fills. Every unclaimed star is a prize — and a provocation.' },
  { year: 2990, name: 'Age of Empires', desc: 'Great powers contest the Veil. Markets span sectors; so do wars.' },
  { year: 3080, name: 'Age of Ascension', desc: 'Science brushes against the impossible. Whoever masters it may outgrow the galaxy itself.' },
  { year: 3140, name: 'The Hollow Tide', desc: 'Something has come from beyond the rim.' },
];
export function eraFor(year: number) {
  let e = ERAS[0];
  for (const x of ERAS) if (year >= x.year) e = x;
  return e;
}

// ---------------------------------------------------------------------------
// Megaprojects: multi-decade wonders. Each drains the treasury monthly while
// under construction and creates demand for materials and components.
export interface ProjectDef { id: string; name: string; desc: string; cost: number; months: number; tech: string; effect: string; icon: string }
export const PROJECTS: ProjectDef[] = [
  { id: 'exchange', name: 'Galactic Exchange', desc: 'A trading floor spanning a moon, clearing the commerce of a hundred worlds.', cost: 90000, months: 96, tech: 'communications_3_0', effect: '+50% trade capacity, +10% GDP', icon: 'bank' },
  { id: 'ark', name: 'Genesis Arks', desc: 'Seed-ships that terraform worlds ahead of the colonists.', cost: 110000, months: 120, tech: 'spaceexploration_3_0', effect: '+25% habitability, +20% growth', icon: 'sprout' },
  { id: 'citadel', name: 'Citadel of Stars', desc: 'An impregnable fortress-station at the heart of the realm.', cost: 140000, months: 120, tech: 'military_4_0', effect: '+40% fleet strength, +100% planetary defence', icon: 'shield' },
  { id: 'dyson', name: 'Dyson Lattice', desc: 'A web of collectors encircling the capital star.', cost: 220000, months: 180, tech: 'energy_5_0', effect: '+60% energy output, +15% all production', icon: 'sun' },
  { id: 'gates', name: 'Gate Network', desc: 'Stable wormholes linking every world of the realm.', cost: 200000, months: 168, tech: 'propulsion_5_1', effect: '+150% fleet speed, full market access everywhere', icon: 'teleport' },
  { id: 'ascension', name: 'Ascension Engine', desc: 'The final project of science: a civilisation transcends physical limits. Completing it wins the game.', cost: 400000, months: 240, tech: 'computing_5_0', effect: 'SCIENTIFIC VICTORY', icon: 'enlight' },
];
export const PROJECT_MAP = Object.fromEntries(PROJECTS.map((p) => [p.id, p]));

export const VICTORY = {
  dominationPop: 0.5, dominationSystems: 0.4,
  economicShare: 0.4, economicMonths: 240,
};

export type ProjectBuilding = BuildingId;
