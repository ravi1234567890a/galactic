# GALACTIC — Architecture

## Stack

| Layer | Technology |
|---|---|
| Language | TypeScript (strict) |
| UI | React 18 + plain CSS (glass panels, Orbitron/Rajdhani type) |
| 3D | three.js via React Three Fiber, drei, postprocessing (bloom, vignette) |
| Simulation | Pure TypeScript modules, run in a **Web Worker** |
| State bridge | zustand store on the main thread, receiving worker snapshots |
| Persistence | IndexedDB (saves are 1–2 MB, beyond localStorage limits) |
| Build / test | Vite 6, Vitest |

Everything runs locally after `npm install` — no servers, cloud services or AI APIs.

## Directory map

```
src/
  sim/            ← deterministic simulation (no DOM, no three.js)
    rng.ts          seeded PRNG (mulberry32), string-seed hashing
    types.ts        the whole GameState data model (plain JSON)
    data.ts         goods, strata, buildings, governments, interest groups, laws, techs, civs
    names.ts        procedural original names
    galaxy.ts       galaxy generation: stars, hyperlanes, regions, nebulae, planets, civs, pre-history
    economy.ts      production, markets, prices, inter-civ trade, wages, budgets, population dynamics
    politics.ts     interest groups, approval, stability, laws, elections, movements, unrest, secession
    diplomacy.ts    opinions, treaties, rivalries, wars, peace, AI diplomacy
    military.ts     fleets, movement, supply, battles, sieges, conquest
    development.ts  construction, colonisation, outposts, technology, AI economic & military planning
    history.ts      persistent event log indexed by planet/civ/star
    campaign.ts     extended tech tree, eras, megaproject and victory definitions
    events.ts       narrative decision events
    endgame.ts      eras, megaprojects, scoring, victory checks, the Hollow Tide crisis
    engine.ts       createGame, monthly tick order, player command handling
    worker.ts       Web Worker host: speed control, commands, snapshots
  game/           ← main-thread glue: zustand store, audio, saves
  render/         ← three.js views (galaxy, system, planet, city), shaders, asset loaders
  ui/             ← HUD, context panels, management screens, intro
tests/            ← Vitest suite for the simulation
scripts/          ← asset pipeline (download, convert, icons)
public/assets/    ← downloaded, processed third-party assets
```

## Simulation design

**One month per tick.** `engine.tick()` runs systems in a fixed order:

1. `economyTick` — trade access → employment → production → demand → inter-civ trade → prices → incomes & living standards → budgets
2. `populationTick` — growth, profession changes, urbanisation, migration
3. `constructionTick`, `colonyTick`, `techTick`
4. `politicsTick` — interest-group clout and approval, elections, stability, movements, laws, planetary unrest/autonomy/secession, AI law agenda
5. `diplomacyTick` — opinion drift, AI treaties/rivalries/wars/peace
6. AI economic and military planning (`aiEconomy`, `aiMilitary`)
7. `militaryTick` — movement, supply, battles, sieges, conquest
8. `eventsTick` — decision events (the player's pause the worker until resolved)
9. `campaignTick` — eras, megaprojects, crisis waves, victory checks

**Determinism.** All randomness flows through `Rng`, whose state is stored in `GameState.rng`. The same seed and the same command sequence produce identical games (covered by tests). AI and player go through the same functions (`queueBuilding`, `startColony`, `declareWar`…), so the AI plays by the player's rules.

**Aggregate population.** Pops are aggregated per planet per stratum (nine strata from workers to wealthy elites), never per citizen. Each group tracks size, employment, income and standard of living.

**How the systems connect** (the core loop):

```
 planet resources ─► buildings ─► jobs ─► pops employed ─► wages/profits ─► living standards
        ▲                │                                      │                 │
        │           inputs from market ◄── prices ◄── supply/demand          approval of
   colonisation          │                    ▲                              interest groups
   & conquest       outputs to market ────────┘                                  │
        ▲                ▲          trade agreements (diplomacy)          stability, laws,
        │                │          blockades & cut-off colonies (war)    unrest, secession
     military ◄── navy points from shipyards, upkeep from fuel/components markets
```

- A shortage (e.g. food) raises its price, starves the industries that need it, cuts living standards, angers interest groups, lowers stability and productivity, and drives unrest on badly-hit colonies.
- Trade agreements move goods from cheap to expensive markets; war cancels them, and hostile fleets in a system blockade it, cutting **market access** for planets there or beyond.
- Laws (taxes, trade policy, labour rights, colonial charter, research funding, military service) change budgets, wages, trade volumes and navy output, and each interest group has preferences over them.
- Low living standards → unrest → autonomy movements → (if garrisons are weak) independence: the planet becomes a new civilisation.

## Rendering design

- **One `<Canvas>`**; the active view is swapped on navigation. Each view owns its camera behaviour: map controls for the galaxy, orbit controls for system/planet/city, and a fly-in tween on entry. A CSS warp overlay masks the swap.
- **Selective loading**: models and textures load only when a view needs them (React Suspense + drei caches). The galaxy needs only particle textures and the ship hulls of fleets on screen; city models load only in city view.
- **Level of detail**: galaxy labels appear by camera height; planets use fewer segments in system view than in planet view; fleets show one model on the galaxy map and up to ten ships in system view; asteroid belts are instanced.
- **Planet shading**: `render/materials.ts` composites real texture maps. Temperate worlds domain-warp the base map, so each one gets its own coastlines; ocean worlds drown most land; forest and agricultural worlds recolour land; ecumenopolis worlds use the night-lights map as an urban-density mask; volcanic worlds use stellar plasma as a lava mask.
- **City view** is laid out from the planet's actual buildings: district plot counts follow building levels, tower height follows population, and districts sit in rings (admin and commerce at the core, spaceports and the military at the edge).

## Performance notes

- 190 systems, ~800 planets, 7+ civilisations: a tick costs ~5–10 ms in the worker.
- Snapshots are structured-cloned (~1.5 MB) once per tick. If this becomes a bottleneck, the next step is to send diffs or move to a SharedArrayBuffer for hot numeric data.
