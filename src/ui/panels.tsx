import { useEffect, useState } from 'react';
import { useStore } from '../game/store';
import type { GameState, GoodId, LawGroup } from '../sim/types';
import { GOODS, dateLabel } from '../sim/types';
import { GOOD_INFO, GOVS, HULL_CLASSES, IGS, LAWS, TECHS, TECH_MAP } from '../sim/data';
import type { HullClass } from '../sim/data';
import { availableTechs, techCost } from '../sim/development';
import { acceptance } from '../sim/diplomacy';
import { civStrength, fleetPower } from '../sim/military';
import { lawOption } from '../sim/politics';
import { planetPop } from '../sim/util';
import { Bar, Chart, Diamond, Icon, Section, fmt, fmtPop, pct, signed } from './common';
import type { IconName } from './icons.generated';
import { deleteSave, listSaves, loadSave, saveGame, type SaveMeta } from '../game/saves';

export function Panels() {
  const panel = useStore((s) => s.panel);
  const game = useStore((s) => s.game);
  const openPanel = useStore((s) => s.openPanel);
  if (!panel || !game) return null;
  const titles: Record<string, [string, IconName]> = {
    market: ['Economy & Markets', 'trade'], politics: ['Government & Politics', 'temple'], diplomacy: ['Diplomacy', 'treaty'],
    tech: ['Technology', 'atom'], military: ['Military Command', 'fleet'], history: ['Galactic History', 'history'],
    ledger: ['Galactic Ledger', 'globe'], menu: ['Menu', 'cog'], credits: ['Credits & Licenses', 'book'],
    projects: ['Wonders of the Veil', 'enlight'], victory: ['Campaign & Victory', 'crown'],
  };
  const [title, icon] = titles[panel];
  return (
    <div className="modal-wrap" onClick={() => openPanel(null)}>
      <div className={`modal m-${panel}`} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head"><Icon name={icon} size={22} /> <h1>{title}</h1><button className="close" onClick={() => openPanel(null)}>×</button></div>
        <div className="modal-body">
          {panel === 'market' && <MarketPanel game={game} />}
          {panel === 'politics' && <PoliticsPanel game={game} />}
          {panel === 'diplomacy' && <DiplomacyPanel game={game} />}
          {panel === 'tech' && <TechPanel game={game} />}
          {panel === 'military' && <MilitaryPanel game={game} />}
          {panel === 'history' && <HistoryPanel game={game} />}
          {panel === 'ledger' && <LedgerPanel game={game} />}
          {panel === 'menu' && <MenuPanel game={game} />}
          {panel === 'credits' && <CreditsPanel />}
          {panel === 'projects' && <ProjectsPanel game={game} />}
          {panel === 'victory' && <VictoryPanel game={game} />}
        </div>
      </div>
    </div>
  );
}

function MarketPanel({ game }: { game: GameState }) {
  const me = game.civs[game.playerCivId];
  const m = me.market;
  const [sel, setSel] = useState<GoodId>('food');
  const b = me.budget;
  return (
    <div className="market">
      <div className="goods-table">
        <div className="gt-head"><span>Good</span><span>Price</span><span>vs base</span><span>Supply</span><span>Demand</span><span>Satisfied</span><span>Imports</span></div>
        {GOODS.map((g) => {
          const ratio = m.price[g] / GOOD_INFO[g].base;
          return (
            <div key={g} className={`gt-row ${sel === g ? 'sel' : ''}`} onClick={() => setSel(g)}>
              <span><Icon name={GOOD_INFO[g].icon as IconName} color={GOOD_INFO[g].color} /> {GOOD_INFO[g].name}</span>
              <span>{m.price[g].toFixed(1)}</span>
              <span className={ratio > 1.25 ? 'neg' : ratio < 0.8 ? 'pos' : ''}>{signed((ratio - 1) * 100)}%</span>
              <span>{fmt(m.supply[g], 1)}</span>
              <span>{fmt(m.demand[g], 1)}</span>
              <span><Bar value={m.fill[g]} color={m.fill[g] < 0.85 ? '#e05a5a' : '#5fd08a'} /></span>
              <span>{m.imports[g] > 0.05 ? fmt(m.imports[g], 1) : '—'}</span>
            </div>
          );
        })}
      </div>
      <div className="market-side">
        <Section title={`${GOOD_INFO[sel].name} price history`}>
          <Chart series={[m.history[sel]]} width={360} height={120} colors={[GOOD_INFO[sel].color]} />
          <p className="dim small">Prices rise when demand outstrips supply and fall with gluts. Shortages starve industries of inputs and cut living standards; trade agreements import goods from cheaper markets — and wars or blockades cut them off.</p>
        </Section>
        <Section title="Treasury">
          <Chart series={[me.stats.treasury]} width={360} height={80} colors={['#f5d35a']} />
          <div className="budget">
            <div><span>Taxes</span><b className="pos">+{fmt(b.taxes)}</b></div>
            <div><span>Tariffs</span><b className="pos">+{fmt(b.tariffs)}</b></div>
            <div><span>Administration</span><b className="neg">−{fmt(b.admin)}</b></div>
            <div><span>Military</span><b className="neg">−{fmt(b.military)}</b></div>
            <div><span>Research</span><b className="neg">−{fmt(b.research)}</b></div>
            <div><span>Welfare</span><b className="neg">−{fmt(b.welfare * 0.35)}</b></div>
            <div className="total"><span>Net / month</span><b className={me.income - me.expenses >= 0 ? 'pos' : 'neg'}>{signed(me.income - me.expenses)}</b></div>
          </div>
        </Section>
        <Section title="GDP & trade">
          <Chart series={[me.stats.gdp]} width={360} height={70} colors={['#9bd06a']} />
          <div className="row"><span className="grow">Interstellar trade volume</span><b>{fmt(me.tradeVolume)}</b></div>
          <div className="row"><span className="grow">Trade policy</span><b>{lawOption('trade', me.laws.trade).name}</b></div>
        </Section>
        <AutopilotToggle game={game} />
      </div>
    </div>
  );
}

function AutopilotToggle({ game }: { game: GameState }) {
  const me = game.civs[game.playerCivId];
  return (
    <label className="toggle">
      <input type="checkbox" checked={me.autopilot} onChange={(e) => useStore.getState().command({ type: 'autopilot', on: e.target.checked })} />
      <span>Delegate construction, colonisation and navy to AI governors</span>
    </label>
  );
}

function PoliticsPanel({ game }: { game: GameState }) {
  const me = game.civs[game.playerCivId];
  const gov = GOVS[me.gov];
  const { command } = useStore.getState();
  const igs = [...me.igs].sort((a, b) => b.clout - a.clout);
  return (
    <div className="politics">
      <div className="pol-left">
        <Section title="Government">
          <h3>{gov.name}</h3>
          <p className="desc">{gov.desc}</p>
          <div className="grid2">
            <div><div className="stat-label">Stability</div><Bar value={me.stability} max={100} color="#5fd08a" height={8} /><b>{Math.round(me.stability)}</b></div>
            <div><div className="stat-label">Legitimacy</div><Bar value={me.legitimacy} max={100} color="#7fa8ff" height={8} /><b>{Math.round(me.legitimacy)}</b></div>
          </div>
          {gov.elections && me.nextElection !== null && <div className="row"><span className="grow">Next election</span><b>{dateLabel(game, me.nextElection)}</b></div>}
          <Chart series={[me.stats.stability]} width={330} height={60} colors={['#5fd08a']} min={0} />
        </Section>
        <Section title="Interest groups">
          {igs.map((ig) => (
            <div key={ig.id} className="ig">
              <Icon name={IGS[ig.id].icon as IconName} color={IGS[ig.id].color} size={20} />
              <div className="grow">
                <div className="ig-name">{IGS[ig.id].name} {ig.inGovernment && <span className="tag sm gold">In government</span>}</div>
                <div className="ig-bars"><Bar value={ig.clout} max={0.5} color={IGS[ig.id].color} /><span className="dim">clout {pct(ig.clout)}</span></div>
              </div>
              <div className={`approval ${ig.approval > 20 ? 'pos' : ig.approval < -20 ? 'neg' : ''}`}>{signed(ig.approval)}</div>
            </div>
          ))}
        </Section>
        {me.movements.length > 0 && (
          <Section title="Political movements">
            {me.movements.map((mv) => (
              <div key={mv.id} className="row"><span className="grow">{IGS[mv.igId].name} demand <b>{lawOption(mv.group, mv.demand).name}</b></span><Bar value={mv.strength} max={100} color="#e05a5a" /></div>
            ))}
          </Section>
        )}
      </div>
      <div className="pol-right">
        <Section title="Laws" right={me.pendingLaw ? <span className="tag gold sm">Debating {lawOption(me.pendingLaw.group, me.pendingLaw.option).name} — {Math.max(0, Math.round(me.pendingLaw.progress))}%</span> : undefined}>
          {(Object.keys(LAWS) as LawGroup[]).map((g) => (
            <div key={g} className="law">
              <div className="law-name">{LAWS[g].name}</div>
              <div className="law-opts">
                {LAWS[g].options.map((o) => {
                  const cur = me.laws[g] === o.id;
                  const reactions = Object.entries(o.ig).map(([ig, v]) => `${IGS[ig as keyof typeof IGS].name} ${signed(v as number)}`).join('\n');
                  return (
                    <button key={o.id} className={`law-opt ${cur ? 'cur' : ''}`} disabled={cur || !!me.pendingLaw} title={`${o.desc}\n${reactions}`}
                      onClick={() => command({ type: 'law', group: g, option: o.id })}>{o.name}</button>
                  );
                })}
              </div>
            </div>
          ))}
          <p className="dim small">Bills pass faster when interest groups in government support them. Laws change interest-group approval, which drives stability, movements and — at the extreme — revolution.</p>
        </Section>
      </div>
    </div>
  );
}

function DiplomacyPanel({ game }: { game: GameState }) {
  const me = game.civs[game.playerCivId];
  const { command } = useStore.getState();
  const others = game.civs.filter((c) => c.alive && c.id !== me.id);
  return (
    <div className="diplomacy">
      {game.wars.filter((w) => w.attackers.includes(me.id) || w.defenders.includes(me.id)).map((w) => {
        const att = w.attackers.includes(me.id);
        const score = att ? w.score : -w.score;
        return (
          <div key={w.id} className="war-card">
            <Icon name="war" size={22} color="#e05a5a" />
            <div className="grow">
              <b>{w.attackers.map((i) => game.civs[i].name).join(' & ')}</b> vs <b>{w.defenders.map((i) => game.civs[i].name).join(' & ')}</b>
              <div className="dim">{w.goal} · since {dateLabel(game, w.start)} · war score <span className={score >= 0 ? 'pos' : 'neg'}>{signed(score)}</span> · exhaustion {Math.round(me.warExhaustion)}</div>
            </div>
            <button onClick={() => command({ type: 'peace', warId: w.id })}>Propose peace</button>
          </div>
        );
      })}
      <div className="dip-grid">
        {others.map((c) => {
          const r = me.relations[c.id];
          const theirs = c.relations[me.id];
          return (
            <div key={c.id} className="dip-card" style={{ borderColor: c.color }}>
              <div className="dip-head"><Diamond color={c.color} size={14} /><b>{c.name}</b><span className="dim">{GOVS[c.gov].name}</span></div>
              <div className="dip-lore">{c.lore}</div>
              <div className="row"><span className="grow">Their opinion of us</span><b className={theirs.opinion > 20 ? 'pos' : theirs.opinion < -20 ? 'neg' : ''}>{signed(theirs.opinion)}</b></div>
              <div className="row"><span className="grow">Fleet strength</span><b>{fmt(civStrength(game, c.id))}</b><span className="dim"> vs {fmt(civStrength(game, me.id))}</span></div>
              <div className="row"><span className="grow">Population</span><b>{fmtPop(game.planets.filter((p) => p.ownerId === c.id).reduce((a, p) => a + planetPop(p), 0))}</b></div>
              <div className="chips">
                {r.war && <span className="tag red sm">At war</span>}
                {r.trade && <span className="tag sm">Trade agreement</span>}
                {r.nap && <span className="tag sm">Non-aggression</span>}
                {r.alliance && <span className="tag gold sm">Alliance</span>}
                {r.rival && <span className="tag red sm">Rival</span>}
                {game.tick < r.truceUntil && <span className="tag sm">Truce</span>}
              </div>
              <div className="dip-actions">
                {!r.war && (['trade', 'nap', 'alliance'] as const).map((k) => r[k]
                  ? <button key={k} onClick={() => command({ type: 'breakTreaty', civId: c.id, kind: k })}>End {k === 'nap' ? 'pact' : k}</button>
                  : <button key={k} className={acceptance(game, me, c, k) > 0 ? 'likely' : ''} title={acceptance(game, me, c, k) > 0 ? 'Likely to accept' : 'Likely to refuse'} onClick={() => command({ type: 'treaty', civId: c.id, kind: k })}>
                      Propose {k === 'nap' ? 'non-aggression' : k}
                    </button>)}
                {!r.rival && !r.war && <button onClick={() => command({ type: 'rival', civId: c.id })}>Declare rival</button>}
                {!r.war && <button className="danger" onClick={() => command({ type: 'war', civId: c.id })}>Declare war</button>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TechPanel({ game }: { game: GameState }) {
  const me = game.civs[game.playerCivId];
  const { command } = useStore.getState();
  const avail = new Set(availableTechs(me).map((t) => t.id));
  const cats = [...new Set(TECHS.map((t) => t.cat))];
  const cur = me.tech.current ? TECH_MAP[me.tech.current] : null;
  return (
    <div className="tech">
      <div className="tech-status">
        {cur ? <>Researching <b>{cur.name}</b> — <Bar value={me.tech.progress} max={techCost(me, cur.id)} color="#5ad0e8" height={8} /> {fmt(me.tech.progress)} / {fmt(techCost(me, cur.id))} ({fmt(me.research, 0)}/month)</>
          : <span className="neg">No active research. Choose a technology below.</span>}
      </div>
      <div className="tech-grid">
        {cats.map((cat) => (
          <div key={cat} className="tech-col">
            <div className="tech-cat">{cat}</div>
            {TECHS.filter((t) => t.cat === cat).sort((a, b) => (a.tier ?? 1) - (b.tier ?? 1)).map((t) => {
              const done = me.tech.done.includes(t.id);
              const can = avail.has(t.id);
              return (
                <button key={t.id} className={`tech-card ${done ? 'done' : can ? 'avail' : 'locked'} ${me.tech.current === t.id ? 'cur' : ''}`} disabled={!can}
                  onClick={() => command({ type: 'research', techId: t.id })} title={t.req.length ? `Requires: ${t.req.map((r) => TECH_MAP[r].name).join(', ')}` : ''}>
                  <div className="tech-name"><span className="tier">{['', 'I', 'II', 'III', 'IV', 'V'][t.tier ?? 1]}</span>{t.name}</div>
                  <div className="tech-desc">{t.desc}</div>
                  <div className="tech-cost">{done ? '✓ Researched' : `${fmt(techCost(me, t.id))} pts`}</div>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function MilitaryPanel({ game }: { game: GameState }) {
  const me = game.civs[game.playerCivId];
  const { command, select, openPanel, go } = useStore.getState();
  const fleets = game.fleets.filter((f) => f.civId === me.id);
  return (
    <div className="military">
      <Section title="Shipyards">
        <p className="dim small">Orbital shipyards generate navy capacity each month ({fmt(me.navyPoints)} available). New hulls are commissioned at the capital and drawn from the treasury. Each ship consumes fuel and advanced components from the market while in service.</p>
        <div className="hulls">
          {(Object.keys(HULL_CLASSES) as HullClass[]).map((k, i) => {
            const h = HULL_CLASSES[k];
            return (
              <div key={k} className="hull">
                <img src={`${import.meta.env.BASE_URL}assets/ships/${me.hulls[i]}_${me.shipVariant}.webp`} alt="" />
                <b>{h.name}</b><span className="dim">{me.hulls[i]} class</span>
                <div className="small">Power {h.power} · Upkeep {h.upkeep}/m</div>
                <button disabled={me.navyPoints < h.navy || me.treasury < h.cost} onClick={() => command({ type: 'ship', cls: k })}>Build — {fmt(h.cost)} cr · {h.navy} navy</button>
              </div>
            );
          })}
        </div>
      </Section>
      <Section title="Fleets">
        {fleets.map((f) => (
          <div key={f.id} className="row click" onClick={() => { select({ fleetId: f.id, starId: f.starId }); go('galaxy'); openPanel(null); }}>
            <span className="grow"><b>{f.name}</b> <span className="dim">at {game.stars[f.starId].name}{f.path.length ? ` → ${game.stars[f.path[f.path.length - 1]].name}` : ''}</span></span>
            <span>{f.ships.light ?? 0}/{f.ships.medium ?? 0}/{f.ships.heavy ?? 0}</span>
            <b style={{ width: 70, textAlign: 'right' }}>{fmt(fleetPower(game, f), 1)}</b>
          </div>
        ))}
        {!fleets.length && <p className="dim">No fleets in service.</p>}
      </Section>
      <Section title="Relative strength">
        <Chart series={game.civs.filter((c) => c.alive && c.stats.strength.length > 1).map((c) => c.stats.strength)} colors={game.civs.filter((c) => c.alive && c.stats.strength.length > 1).map((c) => c.color)} width={700} height={120} fill={false} />
      </Section>
    </div>
  );
}

function HistoryPanel({ game }: { game: GameState }) {
  const [civ, setCiv] = useState<number | -1>(-1);
  const [kind, setKind] = useState<string>('all');
  const kinds = ['all', 'war', 'peace', 'battle', 'conquest', 'treaty', 'colonization', 'tech', 'reform', 'election', 'government', 'independence', 'crisis', 'founding'];
  const evs = game.events.filter((e) => (civ === -1 || e.civs.includes(civ)) && (kind === 'all' || e.kind === kind)).slice(-300).reverse();
  return (
    <div className="historyp">
      <div className="filters">
        <select value={civ} onChange={(e) => setCiv(+e.target.value)}>
          <option value={-1}>All civilisations</option>
          {game.civs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <div className="chips">{kinds.map((k) => <button key={k} className={`chip ${kind === k ? 'on' : ''}`} onClick={() => setKind(k)}>{k}</button>)}</div>
      </div>
      <div className="history big">
        {evs.map((e) => (
          <div key={e.id} className={`hist ${e.kind}`}>
            <span className="hist-date">{dateLabel(game, e.tick)}</span>
            <span className="hist-kind">{e.kind}</span>
            <span>{e.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function LedgerPanel({ game }: { game: GameState }) {
  const civs = game.civs.filter((c) => c.alive);
  const rows = civs.map((c) => {
    const ps = game.planets.filter((p) => p.ownerId === c.id);
    return { c, planets: ps.length, systems: game.stars.filter((s) => s.ownerId === c.id).length, pop: ps.reduce((a, p) => a + planetPop(p), 0), gdp: c.stats.gdp.at(-1) ?? 0, str: civStrength(game, c.id), tech: c.tech.done.length };
  }).sort((a, b) => b.pop - a.pop);
  return (
    <div className="ledger">
      <div className="lg-head"><span>Civilisation</span><span>Government</span><span>Systems</span><span>Worlds</span><span>Population</span><span>GDP</span><span>Fleet</span><span>Techs</span><span>Stability</span></div>
      {rows.map((r) => (
        <div key={r.c.id} className={`lg-row ${r.c.isPlayer ? 'me' : ''}`}>
          <span><Diamond color={r.c.color} /> {r.c.name}</span><span className="dim">{GOVS[r.c.gov].name}</span><span>{r.systems}</span><span>{r.planets}</span>
          <span>{fmtPop(r.pop)}</span><span>{fmt(r.gdp)}</span><span>{fmt(r.str)}</span><span>{r.tech}</span><span>{Math.round(r.c.stability)}</span>
        </div>
      ))}
      <div className="grid2" style={{ marginTop: 16 }}>
        <Section title="Population"><Chart series={civs.map((c) => c.stats.pop)} colors={civs.map((c) => c.color)} width={420} height={140} fill={false} /></Section>
        <Section title="GDP"><Chart series={civs.map((c) => c.stats.gdp)} colors={civs.map((c) => c.color)} width={420} height={140} fill={false} /></Section>
      </div>
    </div>
  );
}

function MenuPanel({ game }: { game: GameState }) {
  const [saves, setSaves] = useState<SaveMeta[]>([]);
  const [name, setName] = useState('');
  const refresh = () => listSaves().then(setSaves);
  useEffect(() => { refresh(); }, []);
  const { toast, loadGame, openPanel, setPhase, setSpeed } = useStore.getState();
  const me = game.civs[game.playerCivId];
  const doSave = async (slot: string) => {
    await saveGame(slot, game, { civ: me.name, date: dateLabel(game), seed: game.seed });
    toast(`Saved “${slot}”`, 'ok'); refresh();
  };
  return (
    <div className="menu">
      <Section title="Save game">
        <div className="row"><input placeholder="Save name" value={name} onChange={(e) => setName(e.target.value)} /><button className="primary" onClick={() => doSave(name || `${me.adjective} ${dateLabel(game)}`)}>Save</button></div>
      </Section>
      <Section title="Load game">
        {saves.map((s) => (
          <div key={s.slot} className="row">
            <span className="grow"><b>{s.slot}</b> <span className="dim">{s.civ} · {s.date} · seed {s.seed}</span></span>
            <button onClick={async () => { const st = await loadSave(s.slot); if (st) { loadGame(st); openPanel(null); toast(`Loaded “${s.slot}”`, 'ok'); } }}>Load</button>
            <button className="x" onClick={async () => { await deleteSave(s.slot); refresh(); }}>×</button>
          </div>
        ))}
        {!saves.length && <p className="dim">No saves yet. The game also autosaves every year.</p>}
      </Section>
      <SettingsSection />
      <div className="actions">
        <button onClick={() => openPanel('credits')}>Credits & asset licenses</button>
        <button className="danger" onClick={() => { setSpeed(0); openPanel(null); setPhase('intro'); }}>Exit to title</button>
      </div>
      <p className="dim small">Seed <b>{game.seed}</b> — share it to play the same galaxy. Controls: drag to pan, scroll to zoom, right-drag to rotate · click to select · double-click to enter · right-click a star to move the selected fleet · Space pauses · 1–4 set speed.</p>
    </div>
  );
}

export function CreditsPanel() {
  return (
    <div className="credits">
      <p>GALACTIC is an original setting. All 3D models, textures, sounds, fonts and icons are third-party open-licensed assets, downloaded and bundled locally. Full details: <code>ASSET_CREDITS.md</code>.</p>
      <ul>
        <li><b>Spaceships</b> — Ultimate Spaceships Pack by Quaternius (CC0)</li>
        <li><b>Colony & city buildings</b> — KayKit Space Base Bits and City Builder Bits by Kay Lousberg (CC0)</li>
        <li><b>Stations, hangars, turrets, crafts, asteroids</b> — Space Kit by Kenney (CC0)</li>
        <li><b>Particles (stars, nebulae, glows)</b> — Particle Pack by Kenney (CC0)</li>
        <li><b>Sound effects</b> — Sci-Fi Sounds and UI Audio by Kenney (CC0)</li>
        <li><b>Planet, star and Milky Way textures</b> — Solar System Scope, solarsystemscope.com (CC BY 4.0)</li>
        <li><b>UI icons</b> — game-icons.net by Lorc, Delapouite & contributors (CC BY 3.0)</li>
        <li><b>Fonts</b> — Orbitron, Rajdhani, Exo 2 (SIL Open Font License) via Fontsource</li>
        <li><b>Engine</b> — three.js, React Three Fiber, drei, postprocessing (MIT)</li>
      </ul>
    </div>
  );
}

function SettingsSection() {
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  return (
    <Section title="Settings">
      <div className="row"><span className="grow">Graphics quality</span>
        {(['low', 'medium', 'high'] as const).map((q) => <button key={q} className={settings.quality === q ? 'primary' : ''} onClick={() => setSettings({ quality: q })}>{q}</button>)}
      </div>
      <div className="row"><span className="grow">Bloom & vignette</span><input type="checkbox" checked={settings.bloom} onChange={(e) => setSettings({ bloom: e.target.checked })} /></div>
      <div className="row"><span className="grow">Effects volume</span><input type="range" min={0} max={1} step={0.05} value={settings.volume} onChange={(e) => setSettings({ volume: +e.target.value })} /></div>
    </Section>
  );
}

import { PROJECTS, ERAS } from '../sim/campaign';
import { canStartProject, victoryProgress } from '../sim/endgame';
import { VICTORY } from '../sim/campaign';

function ProjectsPanel({ game }: { game: GameState }) {
  const me = game.civs[game.playerCivId];
  const { command } = useStore.getState();
  return (
    <div className="projects">
      <p className="dim">Megaprojects take decades. Each drains its cost from the treasury month by month (construction stalls while you're broke) and grants a permanent, realm-wide bonus. Only one can be under way at a time. Rivals build them too — watch the Ascension Engine.</p>
      <div className="proj-grid">
        {PROJECTS.map((d) => {
          const pr = me.projects.find((p) => p.id === d.id);
          const err = canStartProject(game, me, d.id);
          const rivals = game.civs.filter((c) => c.id !== me.id && c.alive && c.projects.some((p) => p.id === d.id && (p.active || p.done)));
          return (
            <div key={d.id} className={`proj ${pr?.done ? 'done' : pr?.active ? 'active' : ''} ${d.id === 'ascension' ? 'asc' : ''}`}>
              <div className="proj-head"><Icon name={d.icon as IconName} size={26} color="#e8c36a" /><b>{d.name}</b></div>
              <div className="dip-lore">{d.desc}</div>
              <div className="row"><span className="grow">Effect</span><b>{d.effect}</b></div>
              <div className="row"><span className="grow">Cost</span><b>{fmt(d.cost)} over {Math.round(d.months / 12)} years ({fmt(d.cost / d.months)}/month)</b></div>
              <div className="row"><span className="grow">Requires</span><b className={me.tech.done.includes(d.tech) ? 'pos' : 'neg'}>{TECH_MAP[d.tech].name}</b></div>
              {pr && <Bar value={pr.progress} max={1} color="#e8c36a" height={8} />}
              {rivals.length > 0 && <div className="small neg">Also pursued by: {rivals.map((c) => `${c.name} (${Math.round((c.projects.find((p) => p.id === d.id)!.progress) * 100)}%)`).join(', ')}</div>}
              <div className="actions">
                {pr?.done ? <span className="tag gold">Completed</span>
                  : pr?.active ? <button onClick={() => command({ type: 'project', id: d.id, start: false })}>Pause</button>
                  : <button className="primary" disabled={!!err} title={err ?? ''} onClick={() => command({ type: 'project', id: d.id, start: true })}>{pr ? 'Resume' : 'Begin construction'}</button>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function VictoryPanel({ game }: { game: GameState }) {
  const me = game.civs[game.playerCivId];
  const v = victoryProgress(game, me);
  const year = game.epochYear + Math.floor(game.tick / 12);
  const ranking = game.civs.filter((c) => !c.crisis && c.alive).sort((a, b) => b.score - a.score);
  return (
    <div className="victoryp">
      <div className="era-track">
        {ERAS.map((e) => <div key={e.name} className={`era ${game.era === e.name ? 'cur' : ''}`}><b>{e.name}</b><span>{e.name === 'The Hollow Tide' ? '???' : `from ${e.year}`}</span></div>)}
      </div>
      <p className="dim">Year {year} of a campaign that ends in {game.endYear} GE ({game.endYear - year} years remain). {game.crisis ? (game.crisis.defeated ? 'The Hollow Tide has been broken.' : 'The Hollow Tide is upon the Veil.') : year > game.crisisYear - 40 ? 'Deep-space listening posts report anomalous signals beyond the rim…' : ''}</p>
      <div className="grid2">
        <Section title="Domination">
          <div className="row"><span className="grow">Share of galactic population</span><b>{pct(v.popShare)} / {pct(VICTORY.dominationPop)}</b></div>
          <Bar value={v.popShare} max={VICTORY.dominationPop} color="#e05a5a" height={8} />
          <div className="row"><span className="grow">Share of star systems</span><b>{pct(v.sysShare)} / {pct(VICTORY.dominationSystems)}</b></div>
          <Bar value={v.sysShare} max={VICTORY.dominationSystems} color="#e05a5a" height={8} />
        </Section>
        <Section title="Economic">
          <div className="row"><span className="grow">Share of galactic GDP</span><b>{pct(v.gdpShare)} / {pct(VICTORY.economicShare)}</b></div>
          <Bar value={v.gdpShare} max={VICTORY.economicShare} color="#e8c36a" height={8} />
          <div className="row"><span className="grow">Sustained for</span><b>{Math.floor(v.econMonths / 12)} / {VICTORY.economicMonths / 12} years</b></div>
          <Bar value={v.econMonths} max={VICTORY.economicMonths} color="#e8c36a" height={8} />
        </Section>
        <Section title="Scientific">
          <div className="row"><span className="grow">Ascension Engine</span><b>{v.ascensionUnlocked ? pct(v.ascension) : 'Requires Ascension Theory'}</b></div>
          <Bar value={v.ascension} max={1} color="#5ad0e8" height={8} />
          <p className="dim small">Research through all five tiers of Computing, then build the Ascension Engine (Wonders).</p>
        </Section>
        <Section title={`Score — leader at ${game.endYear} wins`}>
          {ranking.map((c, i) => <div key={c.id} className={`row ${c.isPlayer ? 'me' : ''}`}><span className="grow">{i + 1}. <Diamond color={c.color} /> {c.name}</span><b>{c.score}</b></div>)}
        </Section>
      </div>
    </div>
  );
}
