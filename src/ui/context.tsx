import { useState } from 'react';
import { useStore } from '../game/store';
import type { BuildingId, GameState, Planet, StratumId } from '../sim/types';
import { STRATA, dateLabel } from '../sim/types';
import { BUILDINGS, GOOD_INFO, HULL_CLASSES, PLANET_TYPES, STRATUM_INFO, WORKFORCE } from '../sim/data';
import { canBuild, canColonize, canOutpost, colonyCost, outpostCost } from '../sim/development';
import { capacityOf } from '../sim/economy';
import { fleetPower } from '../sim/military';
import { planetPop, techFx } from '../sim/util';
import { Bar, Chart, Diamond, Icon, Section, Stat, fmt, fmtPop, pct, planetSol } from './common';
import type { IconName } from './icons.generated';

export function ContextPanel() {
  const { game, starId, planetId, fleetId, view } = useStore();
  if (!game) return null;
  const fleet = fleetId !== null ? game.fleets.find((f) => f.id === fleetId) : null;
  if (fleet && view !== 'planet' && view !== 'city') return <FleetPanel game={game} fleetId={fleet.id} />;
  if (planetId !== null && (view !== 'galaxy' || starId === game.planets[planetId].starId)) return <PlanetPanel game={game} planet={game.planets[planetId]} />;
  if (starId !== null) return <StarPanel game={game} starId={starId} />;
  return null;
}

function Close() {
  return <button className="close" onClick={() => useStore.getState().select({ starId: null, planetId: null, fleetId: null })}>×</button>;
}

function StarPanel({ game, starId }: { game: GameState; starId: number }) {
  const s = game.stars[starId];
  const owner = s.ownerId !== null ? game.civs[s.ownerId] : null;
  const me = game.civs[game.playerCivId];
  const { select, go, command } = useStore.getState();
  const outpostErr = canOutpost(game, me, s.id);
  return (
    <div className="ctx">
      <Close />
      <div className="ctx-kicker">{game.regions[s.regionId].name} · Class {s.cls} star</div>
      <h2>{s.name}</h2>
      <div className="ctx-owner">{owner ? <><Diamond color={owner.color} /> {owner.name}</> : <span className="dim">Unclaimed space</span>}</div>
      {s.feature && <div className="tag gold">{s.feature}</div>}
      {s.nebulaId !== null && <div className="tag violet">{game.nebulae[s.nebulaId].name} — slows fleets</div>}
      {s.siege && <div className="tag red">Under siege by the {game.civs[s.siege.civId].name} — {pct(s.siege.progress)}</div>}
      <Section title={`Planets (${s.planetIds.length})`}>
        {s.planetIds.map((id) => {
          const p = game.planets[id];
          const po = p.ownerId !== null ? game.civs[p.ownerId] : null;
          return (
            <div key={id} className="row click" onClick={() => select({ planetId: id })} onDoubleClick={() => go('planet', { planetId: id, starId })}>
              <span className="planet-dot" style={{ background: PLANET_TYPES[p.type].color }} />
              <span className="grow">{p.name}<span className="dim"> · {PLANET_TYPES[p.type].name}</span></span>
              {po ? <span style={{ color: po.color }}>{fmtPop(planetPop(p))}</span> : <span className="dim">{pct(p.habitability)} hab</span>}
            </div>
          );
        })}
      </Section>
      <Section title="Hyperlanes">
        <div className="chips">{s.lanes.map((l) => <button key={l} className="chip" onClick={() => select({ starId: l, planetId: null })}>{game.stars[l].name}</button>)}</div>
      </Section>
      <div className="actions">
        <button className="primary" onClick={() => go('system', { starId })}>Enter system</button>
        {s.ownerId === null && <button disabled={!!outpostErr} title={outpostErr ?? ''} onClick={() => command({ type: 'outpost', starId })}>Build outpost ({fmt(outpostCost(game, me))})</button>}
      </div>
      <HistoryList game={game} filter={(e) => e.stars.includes(starId)} />
    </div>
  );
}

const TABS = ['Overview', 'Population', 'Industry', 'History'] as const;

function PlanetPanel({ game, planet }: { game: GameState; planet: Planet }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Overview');
  const owner = planet.ownerId !== null ? game.civs[planet.ownerId] : null;
  const me = game.civs[game.playerCivId];
  const mine = planet.ownerId === me.id;
  const { command, go } = useStore.getState();
  const pop = planetPop(planet);
  const colErr = canColonize(game, me, planet);
  const pending = me.colonies.find((c) => c.planetId === planet.id);
  return (
    <div className="ctx wide">
      <Close />
      <div className="ctx-kicker">{PLANET_TYPES[planet.type].name} · {game.stars[planet.starId].name} system</div>
      <h2>{planet.name}</h2>
      <div className="ctx-owner">
        {owner ? <><Diamond color={owner.color} /> {owner.name}{planet.id === owner.capitalPlanetId && <span className="tag gold sm">Capital</span>}</> : <span className="dim">Uninhabited</span>}
        {planet.specialization && owner && <span className="tag sm">{planet.specialization}</span>}
      </div>
      <div className="tabs">{TABS.map((t) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}</div>
      {tab === 'Overview' && (
        <>
          <p className="desc">{PLANET_TYPES[planet.type].desc}</p>
          <div className="grid2">
            <Stat icon="pop" label="Population" value={fmtPop(pop)} sub={owner ? ` / ${fmtPop(capacityOf(planet, techFx(owner).hab))}` : ''} />
            <Stat icon="happy" label="Living standard" value={owner ? Math.round(planetSol(planet)) : '—'} color="#5fd08a" />
            <Stat icon="sprout" label="Habitability" value={pct(planet.habitability)} color="#9bd06a" />
            <Stat icon="trade" label="Market access" value={owner ? pct(planet.access) : '—'} color={planet.access < 0.6 ? '#e05a5a' : '#e8c36a'} />
            <Stat icon="despair" label="Unrest" value={owner ? Math.round(planet.unrest) : '—'} color={planet.unrest > 55 ? '#e05a5a' : '#9fb2cc'} />
            <Stat icon="flag" label="Autonomy movement" value={owner ? Math.round(planet.autonomy) : '—'} color={planet.autonomy > 40 ? '#5ae0a0' : '#9fb2cc'} />
          </div>
          <Section title="Resource deposits">
            <div className="deposits">
              {(Object.keys(GOOD_INFO) as (keyof typeof GOOD_INFO)[]).filter((g) => ['food', 'water', 'metals', 'energy', 'fuel'].includes(g)).map((g) => (
                <div key={g} className="deposit" title={GOOD_INFO[g].name}>
                  <Icon name={GOOD_INFO[g].icon as IconName} color={GOOD_INFO[g].color} />
                  <Bar value={planet.rich[g]} max={2.2} color={GOOD_INFO[g].color} />
                </div>
              ))}
            </div>
          </Section>
          {owner && planet.stats.pop.length > 2 && <Section title="Population trend"><Chart series={[planet.stats.pop]} width={330} height={60} /></Section>}
          {planet.moons.length > 0 && <div className="dim small">Moons: {planet.moons.map((m) => m.name).join(', ')}</div>}
          <div className="actions">
            <button className="primary" onClick={() => go('planet', { planetId: planet.id, starId: planet.starId })}>View planet</button>
            {owner && planet.type !== 'gas' && <button onClick={() => go('city', { planetId: planet.id, starId: planet.starId })}>Visit city</button>}
            {!owner && !pending && <button disabled={!!colErr} title={colErr ?? ''} onClick={() => command({ type: 'colonize', planetId: planet.id })}>Colonise ({fmt(colonyCost(game, me))})</button>}
            {pending && <span className="tag">Colony ship arrives in {pending.eta - game.tick} months</span>}
          </div>
        </>
      )}
      {tab === 'Population' && owner && <PopTab planet={planet} />}
      {tab === 'Industry' && owner && <IndustryTab game={game} planet={planet} mine={mine} />}
      {(tab === 'Population' || tab === 'Industry') && !owner && <p className="dim">No one lives here yet.</p>}
      {tab === 'History' && <HistoryList game={game} filter={(e) => e.planets.includes(planet.id)} limit={60} />}
    </div>
  );
}

function PopTab({ planet }: { planet: Planet }) {
  const total = planetPop(planet);
  return (
    <div className="poptable">
      <div className="pop-head"><span>Stratum</span><span>Size</span><span>Employed</span><span>Income</span><span>Living std.</span></div>
      {STRATA.map((s: StratumId) => {
        const pg = planet.pops[s];
        if (pg.size < 0.005) return null;
        const info = STRATUM_INFO[s];
        const emp = s === 'elites' ? 1 : pg.employed / Math.max(0.0001, pg.size * WORKFORCE);
        return (
          <div key={s} className="pop-row">
            <span><Icon name={info.icon as IconName} /> {info.name}</span>
            <span>{fmtPop(pg.size)} <span className="dim">{pct(pg.size / total)}</span></span>
            <span style={{ color: emp < 0.85 ? '#e0a05a' : '#9fb2cc' }}>{pct(Math.min(1, emp))}</span>
            <span>{fmt(pg.income, 1)}</span>
            <span><Bar value={pg.sol} max={100} color={pg.sol > 55 ? '#5fd08a' : pg.sol > 35 ? '#f5d35a' : '#e05a5a'} /></span>
          </div>
        );
      })}
      <p className="dim small">Employment is measured against the working-age half of each stratum. Living standards combine net income against the price of each stratum's consumption basket with how much of that basket the market can actually supply.</p>
    </div>
  );
}

function IndustryTab({ game, planet, mine }: { game: GameState; planet: Planet; mine: boolean }) {
  const me = game.civs[game.playerCivId];
  const { command } = useStore.getState();
  const ids = Object.keys(BUILDINGS) as BuildingId[];
  return (
    <>
      <Section title="Districts & industry">
        <div className="buildings">
          {ids.filter((b) => (planet.buildings[b] ?? 0) > 0).map((b) => (
            <div key={b} className="bld" title={BUILDINGS[b].desc}>
              <Icon name={BUILDINGS[b].icon as IconName} size={20} />
              <span className="bld-name">{BUILDINGS[b].name}</span>
              <span className="bld-lv">{planet.buildings[b]}</span>
            </div>
          ))}
        </div>
      </Section>
      {planet.construction.length > 0 && (
        <Section title="Construction queue">
          {planet.construction.map((c, i) => (
            <div key={i} className="row">
              <span className="grow">{BUILDINGS[c.building].name}</span>
              <Bar value={c.progress} max={c.total} color="#e8c36a" />
              {mine && <button className="x" onClick={() => command({ type: 'cancelBuild', planetId: planet.id, index: i })}>×</button>}
            </div>
          ))}
        </Section>
      )}
      {mine && (
        <Section title="Build">
          <div className="build-grid">
            {ids.map((b) => {
              const err = canBuild(game, me, planet, b);
              const def = BUILDINGS[b];
              const outs = Object.entries(def.outputs).map(([g, v]) => `+${v} ${GOOD_INFO[g as keyof typeof GOOD_INFO].name}`);
              const ins = Object.entries(def.inputs).map(([g, v]) => `−${v} ${GOOD_INFO[g as keyof typeof GOOD_INFO].name}`);
              const extra = [def.research && `+${def.research} research`, def.navy && `+${def.navy} navy`, def.admin && `+${def.admin} admin`, def.trade && `+${def.trade} trade`, def.housing && `+${def.housing}M housing`].filter(Boolean);
              return (
                <button key={b} className="build-btn" disabled={!!err} onClick={() => command({ type: 'build', planetId: planet.id, building: b })}
                  title={`${def.desc}\n${[...outs, ...extra, ...ins].join('\n')}\nJobs: ${Object.entries(def.jobs).map(([s, j]) => `${(j as number).toFixed(2)}M ${STRATUM_INFO[s as StratumId].name}`).join(', ')}\n${err ?? ''}`}>
                  <Icon name={def.icon as IconName} size={18} />
                  <span>{def.name}</span>
                  <span className="cost">{fmt(def.cost)} · {def.time}m</span>
                </button>
              );
            })}
          </div>
        </Section>
      )}
    </>
  );
}

function FleetPanel({ game, fleetId }: { game: GameState; fleetId: number }) {
  const f = game.fleets.find((x) => x.id === fleetId)!;
  const civ = game.civs[f.civId];
  const mine = f.civId === game.playerCivId;
  const { command } = useStore.getState();
  return (
    <div className="ctx">
      <Close />
      <div className="ctx-kicker"><Diamond color={civ.color} /> {civ.name}</div>
      <h2>{f.name}</h2>
      <div className="grid2">
        <Stat icon="strength" label="Strength" value={fmt(fleetPower(game, f), 1)} color="#e05a5a" />
        <Stat icon="fuel" label="Supply" value={pct(f.supply)} color={f.supply < 0.6 ? '#e05a5a' : '#e48a4c'} />
      </div>
      <Section title="Composition">
        {(['light', 'medium', 'heavy'] as const).map((k, i) => (
          <div key={k} className="row"><span className="grow">{HULL_CLASSES[k].name} <span className="dim">({civ.hulls[i]})</span></span><b>{f.ships[k] ?? 0}</b></div>
        ))}
      </Section>
      <div className="row"><span className="grow">Location</span><b>{game.stars[f.starId].name}</b></div>
      {f.path.length > 0 && <div className="row"><span className="grow">Destination</span><b>{game.stars[f.path[f.path.length - 1]].name}</b> <span className="dim">({f.path.length} jumps)</span></div>}
      <div className="row"><span className="grow">Mission</span><b>{f.mission}</b></div>
      {mine && (
        <>
          <p className="hint">Right-click a star on the galaxy map to send this fleet there. Fleets entering enemy systems besiege them; out of friendly territory, supply drains.</p>
          <div className="actions"><button onClick={() => command({ type: 'splitFleet', fleetId: f.id })}>Split fleet</button></div>
        </>
      )}
    </div>
  );
}

export function HistoryList({ game, filter, limit = 25 }: { game: GameState; filter: (e: GameState['events'][number]) => boolean; limit?: number }) {
  const evs = game.events.filter(filter).slice(-limit).reverse();
  if (!evs.length) return null;
  return (
    <Section title="Chronicle">
      <div className="history">
        {evs.map((e) => (
          <div key={e.id} className={`hist ${e.kind}`}>
            <span className="hist-date">{dateLabel(game, e.tick)}</span>
            <span>{e.text}</span>
          </div>
        ))}
      </div>
    </Section>
  );
}
