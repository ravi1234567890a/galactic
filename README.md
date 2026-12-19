# GALACTIC
### A Grand Strategy of the Veil

*In the 2850th year of the Galactic Era, seven powers share the hyperlanes of the Veil. Their markets are bound together. Their borders are not.*

GALACTIC is an original science-fiction grand strategy game that runs in your browser. A campaign spans **four centuries (2850–3250 GE)** and is built to be played over many sessions. It takes its civilisation-building from *Civilization*, its interlocking economy and politics from *Victoria*, and its galactic scale from *Stellaris*. Govern an interstellar civilisation: develop its worlds, balance its markets, keep its interest groups loyal, and steer it through alliances, trade wars and shooting wars.

![Title](docs/screenshots/title.jpg)

| Galaxy | Star system |
|---|---|
| ![Galaxy](docs/screenshots/galaxy.jpg) | ![System](docs/screenshots/system.jpg) |
| **Planet** | **Surface — forest world** |
| ![Planet](docs/screenshots/planet.jpg) | ![City](docs/screenshots/city.jpg) |
| **Surface — desert world** | **Surface — ocean world at night** |
| ![Desert](docs/screenshots/surface_desert.jpg) | ![Ocean night](docs/screenshots/surface_ocean_night.jpg) |
| **Surface — frozen world** | **Surface — volcanic world** |
| ![Frozen](docs/screenshots/surface_frozen.jpg) | ![Volcanic](docs/screenshots/surface_volcanic.jpg) |
| **Economy** | **Politics** |
| ![Economy](docs/screenshots/economy.jpg) | ![Politics](docs/screenshots/politics.jpg) |

## Play

```bash
npm install
npm run dev        # then open http://localhost:5173
```

Or build a static copy that runs from any web server:

```bash
npm run build      # output in dist/
npm run preview
```

Requires Node 18+ and a WebGL2-capable browser. Everything runs locally: no accounts, servers or AI services.

## What's in it

- **A procedurally generated galaxy** from a shareable seed: 190 star systems on four spiral arms, seven named regions, nebulae, hyperlane chokepoints, about 800 planets across 12 distinct world types, plus moons, rings and asteroid belts.
- **Seven original civilisations**, each with its own government, temperament, lore, colours and ship designs: the mercantile Aurelian Concord, the technocratic Vashti Directorate, the martial Throne of Kesh, the corporate Halcyon Syndicate, the worker-run Orrin Collective, the expansionist Myrr Hegemony and the federal Selune Compact.
- **Victoria-style economy**: 8 goods, 15 building types and a market for each civilisation. Prices follow supply and demand, trade agreements link markets, and blockades cut colonies off. Nine population strata each have their own jobs, income, consumption and standard of living, and pops grow, change profession and migrate.
- **Politics with consequences**: 5 government types, 8 interest groups, 6 law groups, elections and coalitions, political movements, revolutions, planetary unrest and independence movements that can break worlds away from your realm.
- **Diplomacy and AI**: trade agreements, non-aggression pacts, alliances, rivalries, wars and peace. AI civilisations decide based on real borders, fleet strength, opinion and trade value, and play by the same rules you do.
- **Warfare**: shipyards, navy capacity, three hull classes per civilisation, fleets moving along hyperlanes, supply lines, battles, sieges and conquest.
- **A long campaign**: five eras, from the Age of Contact to the late-game arrival of an extragalactic threat, the *Hollow Tide*. Four victory paths: **Domination** (half the galaxy's population and 40% of its systems), **Economic** (40% of galactic GDP sustained for 20 years), **Scientific** (build the Ascension Engine) and **Score** at 3250. You can keep playing after a victory.
- **Technology**: about 135 technologies in 5 tiers across 10 fields, with costs rising steeply and cross-field prerequisites. Finishing the tree takes centuries.
- **Wonders**: six decades-long megaprojects (Galactic Exchange, Genesis Arks, Citadel of Stars, Dyson Lattice, Gate Network, Ascension Engine), paid month by month. Rivals race you for them.
- **Decisions**: narrative events such as strikes, plagues, precursor ruins, coups, separatist congresses, market panics and derelict dreadnoughts. Each offers real trade-offs, and the game pauses for your choice.
- **Paced for the long game**: expansion costs scale with empire size, colonies take years to found and grow, AI powers keep the peace for the first decades, wars are limited and end in negotiated terms rather than total annihilation, and there are five speeds from contemplative to fast-forward.
- **A living history**: every founding, war, battle, treaty, reform, election, discovery and secession is recorded, from the pre-game centuries onward, and can be browsed per planet, per civilisation or for the whole galaxy.
- **Living planetary surfaces**: sculpted terrain per world type (dune seas, frozen ranges, volcanic badlands with lava, archipelagos, forests), an atmospheric sky with a full day/night cycle, sister worlds and moons hanging overhead, weather (snow, dust storms, embers, spores), and a city planned from the planet's actual economy. Street grids, skylines that grow with population, industrial and research districts, farmland, mines, wind and solar farms, defence turrets, traffic, air cars, and starships landing at the spaceport.
- **Seamless navigation** from galaxy to star system to planet to surface, with cinematic camera flights.
- **Settings**: graphics quality (low/medium/high), bloom, and volume.
- **Saves**: manual saves in IndexedDB, a yearly autosave, and Continue from the title screen.

## Controls

| Action | Input |
|---|---|
| Pan / zoom / rotate | Drag · scroll · right-drag |
| Select | Click a star, planet or fleet |
| Enter a system / planet | Double-click, or use the breadcrumb's **Enter ›** button |
| Move the selected fleet | Right-click a star on the galaxy map |
| Pause / speed | `Space` · `1`–`5` |
| Screens | `E` economy · `P` politics · `D` diplomacy · `T` tech · `M` military · `H` history · `L` ledger · `W` wonders · `V` victory · `Esc` menu |
| Back up a level | `Backspace` |

**Tips:** choose a research project early (the top bar flashes *idle*). Keep food, water and energy satisfied in the Economy screen. Watch interest-group approval before passing laws. Build a few shipyards before your neighbours notice you're rich. If you'd rather focus on politics and diplomacy, tick **Delegate to AI governors** in the Economy screen.

## Development

```bash
npm test            # simulation test suite (Vitest)
npm run build       # type-check + production build
bash scripts/fetch-assets.sh   # rebuild all third-party assets from their sources
```

- [`ARCHITECTURE.md`](ARCHITECTURE.md): how the simulation, worker, renderer and UI fit together
- [`ROADMAP.md`](ROADMAP.md): milestone status and next steps
- [`ASSET_CREDITS.md`](ASSET_CREDITS.md): every asset, its author, license and source

## Credits

Code: MIT (see `LICENSE`). Assets: Quaternius, Kay Lousberg (KayKit) and Kenney (all CC0); planet and sky textures by [Solar System Scope](https://www.solarsystemscope.com/textures/) (CC BY 4.0); icons by [game-icons.net](https://game-icons.net) (CC BY 3.0); Orbitron, Rajdhani and Exo 2 fonts (OFL). Full details in [`ASSET_CREDITS.md`](ASSET_CREDITS.md).
