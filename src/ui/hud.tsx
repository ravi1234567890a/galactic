import { useEffect, useState } from 'react';
import { useStore } from '../game/store';
import { dateLabel } from '../sim/types';
import { Icon, fmt, fmtPop, signed, Diamond, planetSol } from './common';
import { TECH_MAP, GOVS } from '../sim/data';
import { techCost } from '../sim/development';
import { civStrength } from '../sim/military';
import { planetPop } from '../sim/util';
import { sfx, setSound, soundOn } from '../game/audio';
import type { IconName } from './icons.generated';

export function TopBar() {
  const game = useStore((s) => s.game)!;
  const speed = useStore((s) => s.speed);
  const setSpeed = useStore((s) => s.setSpeed);
  const openPanel = useStore((s) => s.openPanel);
  const panel = useStore((s) => s.panel);
  const me = game.civs[game.playerCivId];
  const pop = game.planets.filter((p) => p.ownerId === me.id).reduce((a, p) => a + planetPop(p), 0);
  const net = me.income - me.expenses;
  const tech = me.tech.current ? TECH_MAP[me.tech.current] : null;
  const str = civStrength(game, me.id);
  const btn = (p: Parameters<typeof openPanel>[0], icon: IconName, label: string, key: string) => (
    <button className={`nav-btn ${panel === p ? 'on' : ''}`} onClick={() => openPanel(p)} title={`${label} (${key})`}>
      <Icon name={icon} size={18} /><span>{label}</span>
    </button>
  );
  return (
    <div className="topbar">
      <div className="tb-civ" onClick={() => openPanel('politics')} title="Government">
        <Diamond color={me.color} size={14} />
        <div>
          <div className="tb-civ-name">{me.name}</div>
          <div className="tb-civ-gov">{GOVS[me.gov].name}</div>
        </div>
      </div>
      <div className="tb-res">
        <div className="tb-item" title={`Treasury — income ${fmt(me.income)} / expenses ${fmt(me.expenses)} per month`}>
          <Icon name="credits" color="#f5d35a" /><b>{fmt(me.treasury)}</b><span className={net >= 0 ? 'pos' : 'neg'}>{signed(net)}</span>
        </div>
        <div className="tb-item" title="Population"><Icon name="pop" color="#9fd8ff" /><b>{fmtPop(pop)}</b></div>
        <div className="tb-item" title="Gross domestic product (monthly)"><Icon name="chart" color="#9bd06a" /><b>{fmt(me.stats.gdp.at(-1) ?? 0)}</b></div>
        <div className="tb-item" title={tech ? `Researching ${tech.name}` : 'No research project — open Technology'} onClick={() => openPanel('tech')}>
          <Icon name="science" color="#5ad0e8" /><b>{fmt(me.research, 0)}</b>
          <span className={tech ? '' : 'neg blink'}>{tech ? `${Math.floor((me.tech.progress / techCost(me, tech.id)) * 100)}%` : 'idle'}</span>
        </div>
        <div className="tb-item" title="Fleet strength / navy capacity points"><Icon name="fleet" color="#e0504a" /><b>{fmt(str)}</b><span>{fmt(me.navyPoints)}</span></div>
        <div className="tb-item" title="Government stability"><Icon name={me.stability > 40 ? 'happy' : 'despair'} color={me.stability > 60 ? '#5fd08a' : me.stability > 35 ? '#f5d35a' : '#e05a5a'} /><b>{Math.round(me.stability)}</b></div>
        <div className="tb-item" title="Administrative capacity used"><Icon name="official" color="#b08ae0" /><b>{Math.round(me.admin.used)}</b><span>/{Math.round(me.admin.capacity)}</span></div>
      </div>
      <div className="tb-time">
        <div className="tb-date">{dateLabel(game)}</div>
        <div className="tb-era" title={`Campaign ends ${game.endYear} GE`}>{game.era}</div>
        <div className="speeds">
          {[0, 1, 2, 3, 4, 5].map((s) => (
            <button key={s} className={speed === s ? 'on' : ''} onClick={() => { setSpeed(s); sfx('click'); }} title={s === 0 ? 'Pause (Space)' : `Speed ${s}`}>
              {s === 0 ? <Icon name="pause" size={14} /> : '▸'.repeat(s)}
            </button>
          ))}
        </div>
      </div>
      <div className="tb-nav">
        {btn('market', 'trade', 'Economy', 'E')}
        {btn('politics', 'temple', 'Politics', 'P')}
        {btn('diplomacy', 'treaty', 'Diplomacy', 'D')}
        {btn('tech', 'atom', 'Technology', 'T')}
        {btn('military', 'fleet', 'Military', 'M')}
        {btn('projects', 'enlight', 'Wonders', 'W')}
        {btn('victory', 'crown', 'Victory', 'V')}
        {btn('history', 'history', 'History', 'H')}
        {btn('ledger', 'globe', 'Ledger', 'L')}
        {btn('menu', 'cog', 'Menu', 'Esc')}
      </div>
    </div>
  );
}

export function Breadcrumb() {
  const { view, starId, planetId, game, go, back } = useStore();
  if (!game) return null;
  const star = starId !== null ? game.stars[starId] : null;
  const planet = planetId !== null ? game.planets[planetId] : null;
  const crumbs: { label: string; v: typeof view; icon: IconName }[] = [{ label: 'Galaxy', v: 'galaxy', icon: 'galaxy' }];
  if (view !== 'galaxy' && star) crumbs.push({ label: star.name, v: 'system', icon: 'system' });
  if ((view === 'planet' || view === 'city') && planet) crumbs.push({ label: planet.name, v: 'planet', icon: 'planet' });
  if (view === 'city' && planet) crumbs.push({ label: 'Capital District', v: 'city', icon: 'city' });
  return (
    <div className="breadcrumb">
      {view !== 'galaxy' && <button className="back" onClick={back} title="Back (Backspace)">‹</button>}
      {crumbs.map((c, i) => (
        <span key={c.v}>
          {i > 0 && <span className="sep">›</span>}
          <button className={view === c.v ? 'cur' : ''} onClick={() => go(c.v)}><Icon name={c.icon} size={14} /> {c.label}</button>
        </span>
      ))}
      {view === 'galaxy' && star && <button className="enter" onClick={() => go('system', { starId: star.id })}>Enter {star.name} ›</button>}
      {view === 'system' && planet && planet.starId === starId && <button className="enter" onClick={() => go('planet')}>Orbit {planet.name} ›</button>}
      {view === 'planet' && planet && planet.ownerId !== null && planet.type !== 'gas' && <button className="enter" onClick={() => go('city')}>Descend to surface ›</button>}
    </div>
  );
}

export function Outliner() {
  const game = useStore((s) => s.game)!;
  const select = useStore((s) => s.select);
  const go = useStore((s) => s.go);
  const [open, setOpen] = useState(true);
  const me = game.civs[game.playerCivId];
  const planets = game.planets.filter((p) => p.ownerId === me.id).sort((a, b) => planetPop(b) - planetPop(a));
  const fleets = game.fleets.filter((f) => f.civId === me.id);
  return (
    <div className={`outliner ${open ? '' : 'closed'}`}>
      <div className="outliner-head" onClick={() => setOpen(!open)}>{open ? '▾' : '▸'} Outliner</div>
      {open && (
        <div className="outliner-body">
          <div className="ol-group">Worlds ({planets.length})</div>
          {planets.map((p) => (
            <div key={p.id} className="ol-row" onClick={() => { select({ planetId: p.id, starId: p.starId }); }} onDoubleClick={() => go('planet', { planetId: p.id, starId: p.starId })}>
              <span className="ol-name">{p.id === me.capitalPlanetId && '◆ '}{p.name}</span>
              <span className="ol-meta">{fmtPop(planetPop(p))}</span>
              <span className="ol-sol" style={{ color: planetSol(p) > 55 ? '#5fd08a' : planetSol(p) > 35 ? '#f5d35a' : '#e05a5a' }}>{Math.round(planetSol(p))}</span>
              {p.construction.length > 0 && <span className="ol-build" title="Under construction">⚒</span>}
              {p.unrest > 60 && <span className="ol-warn" title="Unrest">!</span>}
            </div>
          ))}
          {me.colonies.map((c) => <div key={c.planetId} className="ol-row dim">⇢ {game.planets[c.planetId].name} <span className="ol-meta">ETA {c.eta - game.tick}m</span></div>)}
          <div className="ol-group">Fleets ({fleets.length})</div>
          {fleets.map((f) => (
            <div key={f.id} className="ol-row" onClick={() => select({ fleetId: f.id, starId: f.starId })}>
              <span className="ol-name">{f.name}</span>
              <span className="ol-meta">{f.path.length ? `→ ${game.stars[f.targetStarId ?? f.path[f.path.length - 1]].name}` : game.stars[f.starId].name}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return (
    <div className="toasts">
      {toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}
    </div>
  );
}

export function Warp() {
  const n = useStore((s) => s.transition);
  const [on, setOn] = useState(false);
  useEffect(() => { if (!n) return; setOn(true); const t = setTimeout(() => setOn(false), 900); return () => clearTimeout(t); }, [n]);
  return <div className={`warp ${on ? 'on' : ''}`} key={n}><div className="warp-lines" /></div>;
}

export function Hotkeys() {
  const { openPanel, setSpeed, back } = useStore();
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      const s = useStore.getState();
      if (e.code === 'Space') { e.preventDefault(); setSpeed(s.speed === 0 ? 1 : 0); }
      else if (e.key >= '1' && e.key <= '5') setSpeed(+e.key);
      else if (e.key === 'Escape') openPanel(s.panel ? s.panel : 'menu');
      else if (e.key === 'Backspace') back();
      else {
        const m: Record<string, Parameters<typeof openPanel>[0]> = { e: 'market', p: 'politics', d: 'diplomacy', t: 'tech', m: 'military', h: 'history', l: 'ledger', w: 'projects', v: 'victory' };
        if (m[e.key.toLowerCase()]) openPanel(m[e.key.toLowerCase()]);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  return null;
}

export function SoundToggle() {
  const [on, setOn] = useState(soundOn());
  return <button className="sound-toggle" onClick={() => { setSound(!on); setOn(!on); }} title="Sound">{on ? '🔊' : '🔈'}</button>;
}

// ---------------------------------------------------------------------------
// Surface (city) view controls: time of day, cinematic camera, labels
import { surfaceClock } from '../render/surface/SurfaceView';
import { BUILDINGS as BLD, PLANET_TYPES as PT } from '../sim/data';
export function SurfaceHud() {
  const game = useStore((s) => s.game);
  const planetId = useStore((s) => s.planetId);
  const [, setTick] = useState(0);
  const [labels, setLabels] = useState(surfaceClock.labels);
  useEffect(() => { const id = setInterval(() => setTick((t) => t + 1), 250); return () => clearInterval(id); }, []);
  useEffect(() => { document.body.classList.toggle('hide-labels', !labels); surfaceClock.labels = labels; }, [labels]);
  if (!game || planetId === null) return null;
  const p = game.planets[planetId];
  const hours = Math.floor(surfaceClock.t * 24), mins = Math.floor((surfaceClock.t * 24 * 60) % 60);
  const top = (Object.entries(p.buildings) as [keyof typeof BLD, number][]).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return (
    <div className="surface-hud">
      <div className="sh-title">
        <div className="sh-name">{p.name}</div>
        <div className="dim">{PT[p.type].name} · {fmtPop(planetPop(p))} · living standard {Math.round(planetSol(p))}</div>
      </div>
      <div className="sh-time">
        <button onClick={() => { surfaceClock.auto = !surfaceClock.auto; setTick((t) => t + 1); }} title="Pause / resume the day cycle">{surfaceClock.auto ? <Icon name="pause" size={14} /> : <Icon name="play" size={14} />}</button>
        <Icon name="sun" size={16} color="#f5d35a" />
        <input type="range" min={0} max={1} step={0.001} value={surfaceClock.t} onChange={(e) => { surfaceClock.t = +e.target.value; setTick((t) => t + 1); }} />
        <span className="sh-clock">{String(hours).padStart(2, '0')}:{String(mins).padStart(2, '0')}</span>
      </div>
      <div className="sh-toggles">
        <label><input type="checkbox" checked={surfaceClock.cinematic} onChange={(e) => { surfaceClock.cinematic = e.target.checked; setTick((t) => t + 1); }} /> Cinematic camera</label>
        <label><input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} /> District labels</label>
      </div>
      <button className="primary" onClick={() => useStore.getState().go('planet')}>Manage world ›</button>
      <div className="sh-districts">{top.map(([b, n]) => <span key={b} className="tag sm" title={BLD[b].desc}><Icon name={BLD[b].icon as IconName} size={12} /> {BLD[b].name} ×{n}</span>)}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Decision events and the victory screen
import { EVENT_MAP, eventText } from '../sim/events';
export function EventModal() {
  const game = useStore((s) => s.game);
  const command = useStore((s) => s.command);
  const pe = game?.pendingEvent;
  useEffect(() => { if (pe && game?.civs[pe.civId]?.isPlayer) sfx('open'); }, [pe?.tick, pe?.id]);
  if (!game || !pe || !game.civs[pe.civId]?.isPlayer) return null;
  const def = EVENT_MAP[pe.id];
  return (
    <div className="event-wrap">
      <div className="event-card">
        <div className="event-kicker">{dateLabel(game, pe.tick)} · Decision</div>
        <div className="event-head"><Icon name={def.image as IconName} size={34} color="#e8c36a" /><h1>{def.title}</h1></div>
        <p className="event-text">{eventText(game)}</p>
        <div className="event-opts">
          {def.options.map((o, i) => (
            <button key={i} className="event-opt" onClick={() => command({ type: 'eventChoice', index: i })}>
              <b>{o.label}</b><span>{o.effect}</span>
            </button>
          ))}
        </div>
        <div className="dim small">The game is paused until you decide.</div>
      </div>
    </div>
  );
}

export function VictoryModal() {
  const game = useStore((s) => s.game);
  const v = game?.victory;
  if (!game || !v || v.seen) return null;
  const me = game.civs[game.playerCivId];
  const won = v.civId === me.id && !v.type.startsWith('Defeat');
  const ranking = game.civs.filter((c) => !c.crisis && c.alive).sort((a, b) => b.score - a.score);
  return (
    <div className="event-wrap">
      <div className={`event-card victory ${won ? 'won' : 'lost'}`}>
        <div className="event-kicker">{dateLabel(game, v.tick)}</div>
        <h1 className="victory-title">{won ? 'Victory' : v.type.startsWith('Defeat') ? 'Defeat' : 'The Veil Has a Master'}</h1>
        <p className="event-text"><b style={{ color: game.civs[v.civId].color }}>{game.civs[v.civId].name}</b> — {v.type}</p>
        <div className="ranking">{ranking.slice(0, 7).map((c, i) => <div key={c.id} className="row"><span className="grow">{i + 1}. <Diamond color={c.color} /> {c.name}</span><b>{c.score}</b></div>)}</div>
        <div className="actions">
          {me.alive && <button className="primary" onClick={() => useStore.getState().command({ type: 'ackVictory' })}>Continue playing</button>}
          <button onClick={() => { useStore.getState().setSpeed(0); useStore.getState().setPhase('intro'); }}>Exit to title</button>
        </div>
      </div>
    </div>
  );
}
