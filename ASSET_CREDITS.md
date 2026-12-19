# Asset Credits & Licenses

GALACTIC's code is original (MIT, see `LICENSE`). **Every graphical, audio, font and icon asset is a third-party, open-licensed asset**, downloaded and stored locally under `public/assets/` (fonts and icons come from npm packages). No artwork was generated for the game.

Code-generated visuals are limited to what the brief allows: hyperlane lines, orbit paths, selection/siege rings, territory tinting, charts, shader recolouring/masking of the real planet textures, the terrain *height field* (textured with real ground maps), and the sky gradient/day-night lighting.

`scripts/fetch-assets.sh` rebuilds every processed asset from its source, so the provenance of each file can be reproduced.

| Asset pack | Author | License | Attribution required? | Used for | Files |
|---|---|---|---|---|---|
| **Ultimate Spaceships Pack** | Quaternius (quaternius.com) | CC0 1.0 | No (credited anyway) | All warships, fleets and traffic. 11 hulls × 5 colour variants give each civilisation its own look | `public/assets/ships/*.glb`, `*_{blue,green,orange,purple,red}.webp` |
| **KayKit — Space Base Bits 1.0** | Kay Lousberg (kaylousberg.com) | CC0 1.0 | No (credited anyway) | Industrial, mining, energy and spaceport districts of the city view | `public/assets/colony/*.glb` |
| **KayKit — City Builder Bits 1.0** | Kay Lousberg | CC0 1.0 | No (credited anyway) | Residential and commercial towers in the city view | `public/assets/city/*.glb` |
| **Space Kit 2.0** | Kenney (kenney.nl) | CC0 1.0 | No (credited anyway) | Orbital stations, hangars, agri-domes, satellite arrays, turrets, asteroids, flying traffic | `public/assets/kenney/*.dae` |
| **Nature Kit 2.1** | Kenney | CC0 1.0 | No (credited anyway) | Trees, palms, cacti, crops, rocks, alien flora and parks on planetary surfaces | `public/assets/nature/*.dae` |
| **Ground textures** (Ground037/039/062/079/095/098/106, Grass001/005) | ambientCG (ambientcg.com) | CC0 1.0 | No (credited anyway) | Terrain detail layers on planetary surfaces | `public/assets/textures/ground/*.png` |
| **Particle Pack 1.1** | Kenney | CC0 1.0 | No (credited anyway) | Star glows, galactic dust lanes, nebulae, stellar flares | `public/assets/textures/fx/*.png` |
| **Sci-Fi Sounds** / **UI Audio** | Kenney | CC0 1.0 | No (credited anyway) | Interface clicks, warp transitions, alarms | `public/assets/audio/**/*.ogg` |
| **Planet & star textures** | Solar System Scope (solarsystemscope.com/textures) | **CC BY 4.0** | **Yes — "Textures: Solar System Scope, CC BY 4.0"** | Planet surfaces (incl. the four *fictional* dwarf-planet maps), clouds, night lights, rings, stellar surfaces, Milky Way skybox | `public/assets/textures/planets/*.jpg`, `public/assets/textures/sky/*.jpg` |
| **game-icons.net** | Lorc, Delapouite & contributors | **CC BY 3.0** | **Yes — credited here and in the in-game Credits screen** | UI icons and the favicon | `src/ui/icons.generated.ts` (built from `@iconify-json/game-icons`), `public/favicon.svg` |
| **Orbitron**, **Rajdhani**, **Exo 2** | Matt McInerney; Indian Type Foundry; Natanael Gama | SIL OFL 1.1 | Licence travels with the font | Display and interface typography | via `@fontsource/*` npm packages |

## Where the files were downloaded from

This build environment could only reach GitHub and npm, so packs were obtained from the following public repositories that redistribute the original packs (the license files shipped inside each pack were checked):

| Pack | Downloaded from | License file checked |
|---|---|---|
| Quaternius Ultimate Spaceships | `github.com/yolanother/QuaterniusUltimateSpaceships` | `License.txt` — "CC0 1.0 Universal" |
| KayKit Space Base Bits | `github.com/KayKit-Game-Assets/KayKit-Space-Base-Bits-1.0` (official) | `LICENSE.txt` — CC0 |
| KayKit City Builder Bits | `github.com/KayKit-Game-Assets/KayKit-City-Builder-Bits-1.0` (official) | `LICENSE.txt` — CC0 |
| Kenney Space Kit | `github.com/series-ai/jam-ready-assets` (`kenney-space-kit/`) | `License.txt` — CC0 |
| Kenney Nature Kit | `github.com/series-ai/jam-ready-assets` (`kenney-nature-kit/`) | `License.txt` — CC0 |
| ambientCG ground set (128 px tiles) | `github.com/shoemoney/commander-in-chief` (`assets/cc0_extra/ground`, see its `MANIFEST.json`) | `licenses/LICENSE-CC0-ambientcg.txt` |
| Kenney Particle Pack | `github.com/devloglogan/MultiplayerFPSTutorial` (`addons/kenney_particle_pack/`) | `LICENSE.txt` — CC0 |
| Kenney Sci-Fi Sounds / UI Audio | `github.com/shoemoney/commander-in-chief` (`assets/cc0_extra/`) | `licenses/LICENSE-CC0-kenney.txt` |
| Solar System Scope textures | `github.com/LDCastroverde/SolarSystem-Planet-Textures`, `github.com/colinmbo/Space-Shooter`, `github.com/1kaian1/PlanetDemo` | Original licence: CC BY 4.0 (solarsystemscope.com/textures) |

## Processing

- Spaceships and KayKit models were converted from glTF to binary `.glb` with `@gltf-transform/cli` (meshopt geometry compression, WebP textures, 1024 px max). Geometry was not altered.
- Kenney Space Kit models are used unmodified (Collada).
- Planet textures were resized to 2048×1024; the Milky Way panorama is kept at 8K and 4K.
- Particle textures were resized to 256 px.

## Known gaps (reported, not filled with generated art)

- **Nebula textures**: no dedicated, clearly-licensed nebula imagery was reachable. Nebulae are built from Kenney's CC0 smoke particle textures, tinted per nebula.
- **Music**: no music track is included yet. Kenney's *Music Loops* (CC0) would fit; this environment could only reach Git LFS pointer stubs for it. To add it, download it from kenney.nl and drop the files into `public/assets/audio/music/`.
- **High-resolution ground textures**: the ambientCG set reachable here is 128 px per tile; it's layered at several scales over 2K Solar System Scope macro maps. Swapping in the 1K/2K originals from ambientcg.com (same file names) would sharpen close-up terrain.
- **Higher-fidelity capital ships**: Quaternius hulls are stylised low-poly. More detailed CC0/CC-BY hulls from Sketchfab could be swapped into `public/assets/ships/` without code changes (one GLB per hull plus colour-variant textures).
