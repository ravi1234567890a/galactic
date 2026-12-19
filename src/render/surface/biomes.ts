// Per-planet-type surface definitions: ground materials (ambientCG CC0 detail
// textures over Solar System Scope macro maps), terrain shape, water, sky
// palette, weather and native flora (Kenney Nature Kit, CC0).
import type { PlanetType } from '../../sim/types';
import { makeNoise } from './noise';

export type RGB = [number, number, number];
export interface Flora { key: string; w: number; minH?: number; maxSlope?: number; s?: [number, number] }
export interface Biome {
  ground: [string, string, string];
  tints: [RGB, RGB, RGB];
  macro: string;
  amp: number; mountains: number; dunes?: boolean; craters?: boolean;
  water: number | null; waterColor: RGB;
  snow: number | null;
  sky: { zenith: RGB; horizon: RGB; sunset: RGB };
  fog: number; clouds: number; lava?: boolean; airless?: boolean;
  flora: Flora[]; density: number;
  weather: 'snow' | 'dust' | 'embers' | 'ash' | 'spores' | null;
}

const hex = (h: string): RGB => { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
const W: RGB = [1, 1, 1];

const TEMPERATE_SKY = { zenith: hex('#3a78d0'), horizon: hex('#a8cbe9'), sunset: hex('#f2985a') };
const TREES_MIXED: Flora[] = [
  { key: 'nat:tree_oak', w: 3 }, { key: 'nat:tree_default', w: 3 }, { key: 'nat:tree_detailed', w: 2 }, { key: 'nat:tree_tall', w: 2 },
  { key: 'nat:tree_fat', w: 1 }, { key: 'nat:plant_bushLarge', w: 2, s: [0.8, 1.4] }, { key: 'nat:plant_bush', w: 2 },
  { key: 'nat:grass_large', w: 4 }, { key: 'nat:flower_yellowA', w: 1 }, { key: 'nat:flower_purpleA', w: 1 }, { key: 'nat:rock_largeA', w: 0.6 },
];

export const BIOMES: Record<PlanetType, Biome> = {
  terran: {
    ground: ['grass-005-lush-dense-turf', 'ground-037-mossy-grass-mix', 'ground-062s-gritty-dirt-track'], tints: [W, W, [0.85, 0.82, 0.78]], macro: 'rock_ceres',
    amp: 38, mountains: 1, water: -5, waterColor: hex('#1d5a80'), snow: 95, sky: TEMPERATE_SKY, fog: 0.0011, clouds: 0.55,
    flora: TREES_MIXED, density: 1, weather: null,
  },
  forest: {
    ground: ['grass-001-deep-forest-floor', 'ground-037-mossy-grass-mix', 'ground-106-wet-mud'], tints: [W, [0.85, 0.95, 0.8], W], macro: 'rock_ceres',
    amp: 44, mountains: 1.1, water: -6, waterColor: hex('#174f55'), snow: 120, sky: { zenith: hex('#3b7cc0'), horizon: hex('#b8d6d0'), sunset: hex('#e8a070') }, fog: 0.0016, clouds: 0.6,
    flora: [
      { key: 'nat:tree_pineTallA_detailed', w: 3 }, { key: 'nat:tree_pineTallB_detailed', w: 3 }, { key: 'nat:tree_detailed', w: 2 }, { key: 'nat:tree_oak_dark', w: 2 },
      { key: 'nat:tree_default_dark', w: 2 }, { key: 'nat:tree_pineRoundA', w: 2 }, { key: 'nat:mushroom_redTall', w: 0.5, s: [1, 2.2] }, { key: 'nat:plant_bushDetailed', w: 2 },
      { key: 'nat:grass_leafsLarge', w: 3 }, { key: 'nat:log_large', w: 0.4 }, { key: 'nat:stump_old', w: 0.4 },
    ], density: 2.4, weather: 'spores',
  },
  agricultural: {
    ground: ['grass-005-lush-dense-turf', 'ground-095a-dry-cracked-earth', 'ground-062s-gritty-dirt-track'], tints: [[1, 1, 0.82], [1.05, 0.95, 0.7], W], macro: 'arid_makemake',
    amp: 18, mountains: 0.5, water: -4, waterColor: hex('#2a6380'), snow: null, sky: { zenith: hex('#4683d8'), horizon: hex('#cfe0ee'), sunset: hex('#f5a860') }, fog: 0.0009, clouds: 0.4,
    flora: [{ key: 'nat:tree_default', w: 2 }, { key: 'nat:tree_oak', w: 1 }, { key: 'nat:plant_bush', w: 2 }, { key: 'nat:grass_large', w: 4 }, { key: 'nat:flower_redA', w: 1 }],
    density: 0.5, weather: null,
  },
  ocean: {
    ground: ['ground-079l-fine-pale-sand', 'grass-005-lush-dense-turf', 'ground-062s-gritty-dirt-track'], tints: [[1.05, 1, 0.9], W, W], macro: 'ice_haumea',
    amp: 30, mountains: 0.7, water: -2, waterColor: hex('#0f6a8c'), snow: null, sky: { zenith: hex('#2f7fd8'), horizon: hex('#bde3f3'), sunset: hex('#f6a070') }, fog: 0.0012, clouds: 0.5,
    flora: [{ key: 'nat:tree_palmTall', w: 3, maxSlope: 0.4 }, { key: 'nat:tree_palmDetailedTall', w: 3 }, { key: 'nat:tree_palmBend', w: 2 }, { key: 'nat:plant_bushLarge', w: 2 }, { key: 'nat:grass_large', w: 3 }],
    density: 0.8, weather: null,
  },
  desert: {
    ground: ['ground-098-dune-ripple-sand', 'ground-062l-warm-tan-sand', 'ground-095a-dry-cracked-earth'], tints: [[1.1, 0.88, 0.7], [1.05, 0.85, 0.7], [0.95, 0.75, 0.6]], macro: 'desert_red',
    amp: 26, mountains: 0.8, dunes: true, water: null, waterColor: W, snow: null,
    sky: { zenith: hex('#b07e58'), horizon: hex('#e7bf92'), sunset: hex('#5c7fb0') }, fog: 0.0017, clouds: 0.08,
    flora: [{ key: 'nat:cactus_tall', w: 2 }, { key: 'nat:cactus_short', w: 2 }, { key: 'nat:rock_tallA', w: 2, s: [1, 2.5] }, { key: 'nat:rock_largeB', w: 2 }, { key: 'nat:stone_tallB', w: 1, s: [1.5, 3] }],
    density: 0.35, weather: 'dust',
  },
  arid: {
    ground: ['ground-095a-dry-cracked-earth', 'ground-062l-warm-tan-sand', 'ground-062s-gritty-dirt-track'], tints: [[1.05, 0.92, 0.78], [1.0, 0.88, 0.72], [0.9, 0.8, 0.7]], macro: 'arid_makemake',
    amp: 34, mountains: 1, water: null, waterColor: W, snow: null,
    sky: { zenith: hex('#6f8ab0'), horizon: hex('#e2c9a2'), sunset: hex('#f08850') }, fog: 0.0013, clouds: 0.15,
    flora: [{ key: 'nat:tree_plateau', w: 2 }, { key: 'nat:tree_thin', w: 1 }, { key: 'nat:cactus_short', w: 1 }, { key: 'nat:rock_largeC', w: 2 }, { key: 'nat:rock_tallB', w: 1.5, s: [1, 2] }, { key: 'nat:grass', w: 2 }],
    density: 0.4, weather: 'dust',
  },
  frozen: {
    ground: ['ground-079l-fine-pale-sand', 'ground-079l-fine-pale-sand', 'ground-062s-gritty-dirt-track'], tints: [[1.15, 1.2, 1.28], [1.05, 1.12, 1.22], [0.62, 0.68, 0.78]], macro: 'ice_eris',
    amp: 52, mountains: 1.4, water: null, waterColor: W, snow: -999,
    sky: { zenith: hex('#5d8fcc'), horizon: hex('#dbe9f6'), sunset: hex('#e89a90') }, fog: 0.0016, clouds: 0.45,
    flora: [{ key: 'nat:tree_cone_dark', w: 2 }, { key: 'nat:tree_pineRoundC', w: 1 }, { key: 'nat:stone_tallA', w: 2, s: [1, 2.5] }, { key: 'nat:stone_largeA', w: 2 }],
    density: 0.35, weather: 'snow',
  },
  volcanic: {
    ground: ['ground-039-scorched-ash', 'ground-039-scorched-ash', 'ground-062s-gritty-dirt-track'], tints: [[0.55, 0.5, 0.5], [0.4, 0.36, 0.36], [0.45, 0.35, 0.32]], macro: 'barren_grey',
    amp: 70, mountains: 1.8, water: null, waterColor: W, snow: null, lava: true,
    sky: { zenith: hex('#2a1410'), horizon: hex('#8a3a1c'), sunset: hex('#d85a20') }, fog: 0.0022, clouds: 0.35,
    flora: [{ key: 'nat:rock_tallC', w: 3, s: [1.5, 3.5] }, { key: 'nat:rock_tallE', w: 2, s: [1.5, 3] }, { key: 'nat:rock_largeD', w: 2 }, { key: 'nat:statue_obelisk', w: 0.2 }],
    density: 0.45, weather: 'embers',
  },
  industrial: {
    ground: ['ground-062s-gritty-dirt-track', 'ground-106-wet-mud', 'ground-039-scorched-ash'], tints: [[0.8, 0.76, 0.7], [0.62, 0.6, 0.58], [0.6, 0.55, 0.5]], macro: 'barren_grey',
    amp: 30, mountains: 0.8, water: -6, waterColor: hex('#3a4a40'), snow: null,
    sky: { zenith: hex('#6a6a66'), horizon: hex('#b9a88a'), sunset: hex('#d07840') }, fog: 0.0024, clouds: 0.5,
    flora: [{ key: 'nat:rock_largeE', w: 2 }, { key: 'nat:stump_old', w: 1 }, { key: 'nat:tree_thin', w: 1 }, { key: 'nat:rock_largeA', w: 2 }],
    density: 0.25, weather: 'ash',
  },
  metropolis: {
    ground: ['ground-062s-gritty-dirt-track', 'ground-037-mossy-grass-mix', 'ground-062s-gritty-dirt-track'], tints: [[0.7, 0.7, 0.72], [0.75, 0.8, 0.7], [0.6, 0.6, 0.62]], macro: 'barren_grey',
    amp: 22, mountains: 0.6, water: -5, waterColor: hex('#1a4a66'), snow: null,
    sky: { zenith: hex('#41679a'), horizon: hex('#d6c7a4'), sunset: hex('#f08a50') }, fog: 0.0012, clouds: 0.3,
    flora: [{ key: 'nat:tree_default', w: 2 }, { key: 'nat:tree_cone', w: 1 }, { key: 'nat:plant_bush', w: 2 }],
    density: 0.25, weather: null,
  },
  barren: {
    ground: ['ground-079l-fine-pale-sand', 'ground-062s-gritty-dirt-track', 'ground-039-scorched-ash'], tints: [[0.62, 0.62, 0.64], [0.55, 0.55, 0.56], [0.42, 0.42, 0.44]], macro: 'barren_moon',
    amp: 28, mountains: 0.9, craters: true, water: null, waterColor: W, snow: null, airless: true,
    sky: { zenith: hex('#000000'), horizon: hex('#07080c'), sunset: hex('#101218') }, fog: 0.0, clouds: 0,
    flora: [{ key: 'nat:stone_largeC', w: 2 }, { key: 'nat:stone_tallA', w: 1, s: [0.8, 1.8] }, { key: 'nat:rock_largeA', w: 2 }],
    density: 0.25, weather: null,
  },
  gas: {
    ground: ['ground-062s-gritty-dirt-track', 'ground-062s-gritty-dirt-track', 'ground-062s-gritty-dirt-track'], tints: [W, W, W], macro: 'barren_grey',
    amp: 10, mountains: 0, water: null, waterColor: W, snow: null, sky: TEMPERATE_SKY, fog: 0.002, clouds: 0.9, flora: [], density: 0, weather: null,
  },
};

export const CITY_FLAT = 1.0; // multiplier on city radius where terrain is levelled

/** Terrain height field shared by the mesh, water, scatter and city placement. */
export function makeTerrain(seed: number, b: Biome, cityR: number) {
  const nz = makeNoise(seed);
  const craters = b.craters ? Array.from({ length: 22 }, () => ({ x: (nz.rnd() - 0.5) * 2000, z: (nz.rnd() - 0.5) * 2000, r: 30 + nz.rnd() * 110 })) : [];
  const flatR = cityR * CITY_FLAT + 30;
  function raw(x: number, z: number) {
    const f = 0.0032;
    let h = nz.fbm(x * f, z * f, 5) * b.amp;
    const r = nz.ridged(x * f * 0.7 + 40, z * f * 0.7 - 20, 5);
    h += Math.pow(Math.max(0, r - 0.55), 2) * b.amp * 6 * b.mountains;
    if (b.dunes) h += Math.sin(x * 0.02 + nz.n2(x * 0.003, z * 0.003) * 6) * 6 + Math.sin(z * 0.013) * 3;
    for (const c of craters) {
      const d = Math.hypot(x - c.x, z - c.z) / c.r;
      if (d < 1.4) h += d < 1 ? -(1 - d * d) * c.r * 0.22 : Math.sin((d - 1) / 0.4 * Math.PI) * c.r * 0.06;
    }
    return h;
  }
  function height(x: number, z: number) {
    const d = Math.hypot(x, z);
    const t = smooth(flatR, flatR + 170, d);
    let h = raw(x, z) * t;
    if (b.water !== null) h += (b.water - 4) * t * (b === BIOMES.ocean ? 2.6 : 0.4); // lowlands sink toward the sea
    return h + (1 - t) * 0.0;
  }
  return { height, noise: nz };
}

export function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
