// Resizes/renames the Solar System Scope source textures for the web build.
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
const [src, out] = process.argv.slice(2);
mkdirSync(`${out}/planets`, { recursive: true });
mkdirSync(`${out}/sky`, { recursive: true });
const P = {
  'mars.jpg': 'desert_red', 'venus.jpg': 'desert_sulfur', 'mercury.jpg': 'barren_grey',
  'moon.jpg': 'barren_moon', 'jupiter.jpg': 'gas_banded', 'saturn.jpg': 'gas_gold',
  'uranus.jpg': 'gas_ice', 'neptune.jpg': 'gas_azure', 'Sun.jpg': 'star_surface',
  '2k_ceres_fictional.jpg': 'rock_ceres', '2k_eris_fictional.jpg': 'ice_eris',
  '2k_haumea_fictional.jpg': 'ice_haumea', '2k_makemake_fictional.jpg': 'arid_makemake',
  '2k_earth_daymap.jpg': 'terran_day', '8k_earth_nightmap.jpg': 'city_lights',
  '8k_earth_clouds.jpg': 'clouds',
};
for (const [f, name] of Object.entries(P)) {
  await sharp(`${src}/${f}`).resize(2048, 1024, { fit: 'fill' }).jpeg({ quality: 86, mozjpeg: true })
    .toFile(`${out}/planets/${name}.jpg`);
  console.log('planet', name);
}
await sharp(`${src}/saturnRing.jpg`).jpeg({ quality: 88 }).toFile(`${out}/planets/ring.jpg`);
await sharp(`${src}/8k_stars_milky_way.jpg`).jpeg({ quality: 90, mozjpeg: true }).toFile(`${out}/sky/milky_way_8k.jpg`);
await sharp(`${src}/8k_stars_milky_way.jpg`).resize(4096, 2048).jpeg({ quality: 88 }).toFile(`${out}/sky/milky_way_4k.jpg`);
console.log('sky done');
