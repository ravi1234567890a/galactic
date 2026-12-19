# GALACTIC — Development Roadmap

Status key: ✅ done · 🟡 first pass (works, needs depth/polish) · ⬜ not started

## Milestone 1 — Galaxy, systems, planets, real assets, camera, interface ✅
- ✅ Seeded procedural galaxy (190 systems, 4 spiral arms, 7 regions, nebulae, ~800 planets with moons, rings, belts)
- ✅ Hyperlane network (connected minimum spanning tree plus extra non-crossing lanes), strategic features (nexus, ruins, pulsars)
- ✅ 12 planet types: metropolitan, temperate, ocean, forest, agricultural, desert, arid, frozen, volcanic, industrial, barren, gas giant
- ✅ Downloaded open-licensed ships, buildings, stations, textures, particles, sounds, fonts, icons (`ASSET_CREDITS.md`)
- ✅ Galaxy → System → Planet → City navigation with fly-in cameras and warp transitions
- ✅ Main HUD, outliner, context panels, breadcrumb, hotkeys
- ✅ Cinematic title sequence and civilisation selection

## Milestone 2 — Ownership, civilisations, population, basic economy ✅
- ✅ 7 original civilisations with lore, governments, personalities, hull sets and colours
- ✅ 9 population strata with employment, income, living standards, consumption
- ✅ 8 goods; 15 building types; civ-wide markets with dynamic prices; inter-civ trade
- ✅ Growth, profession changes, urbanisation, migration
- ✅ Colonisation and frontier outposts; territorial control and market access

## Milestone 3 — Politics, diplomacy, AI civilisations 🟡
- ✅ 5 government types, 8 interest groups, 6 law groups, elections, coalitions, movements, revolutions
- ✅ Planetary unrest, autonomy movements and secession into new states
- ✅ Opinions, trade agreements, non-aggression pacts, alliances, rivalries, wars, peace
- ✅ AI builds, colonises, legislates, trades, allies and declares war based on actual strength, borders and opinion
- 🟡 Diplomacy UI is functional; AI peace terms are simple (no land-for-peace negotiation yet)
- ⬜ Galactic council / federations, espionage

## Milestone 4 — City development, infrastructure, technology 🟡
- ✅ Surface view rebuilt: terrain per world type, sky and day/night, weather, water, street-grid cities zoned from building data, skylines scaled to population, outskirts (farms, mines, power, defences), traffic, air cars, landing starships
- ✅ GPU instancing for every repeated model (thousands of trees, buildings and props per scene)
- ✅ 25-technology tree across 10 fields, with unlocks and multipliers
- 🟡 Buildings don't yet animate construction; clicking a district doesn't yet open its building
- ⬜ Per-district upgrade tiers with distinct models; infrastructure networks between planets

## Milestone 5 — Military, fleets, warfare 🟡
- ✅ Three hull classes per civilisation; shipyards, navy points, upkeep drawing on fuel and components markets
- ✅ Fleet movement along hyperlanes, supply, battles, sieges, conquest, war score and exhaustion
- ✅ Player fleet orders (select, right-click to move, split)
- 🟡 No tactical battle view yet; combat is resolved in aggregate
- ⬜ Fleet merging UI, admirals, designs and refits, orbital bombardment, ground invasions

## Milestone 6 — Visual polish, optimisation, testing, save/load 🟡
- ✅ Bloom and vignette post-processing, atmospheric planet shaders, animated star surfaces
- ✅ IndexedDB saves plus yearly autosave; continue from the title screen
- ✅ Vitest suite: determinism, connectivity, economic stability, blockades, price shocks, conquest, commands, long runs
- 🟡 Galaxy labels can crowd at high zoom; tooltips are basic
- ⬜ Music (see `ASSET_CREDITS.md` gaps), diff-based worker snapshots, mobile layout

## Milestone 7 — Long campaign ✅
- ✅ Four-century campaign with five eras and an end date
- ✅ About 135 technologies across 5 tiers with scaling costs
- ✅ Six megaprojects (wonders); AI civilisations build them too
- ✅ Domination, Economic, Scientific and Score victories, plus defeat; continue after victory
- ✅ Narrative decision events (14 types) with AI auto-resolution
- ✅ Late-game crisis: the Hollow Tide, an extragalactic swarm that razes worlds in six escalating waves
- ✅ Pacing: scaling expansion costs, slower growth and colonisation, an early peace period, limited wars, reserve decay, 5 game speeds

## Suggested next steps
1. Peace negotiation screen (cede systems, reparations, release vassals).
2. Fleet merge/split UI and a tactical battle replay using the ship models.
3. Planetary events and decisions (strikes, famines, discoveries) with player choices.
4. Trade routes drawn on the galaxy map, showing volumes and disruptions.
5. Music, plus a richer ambient soundscape per view.
