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
        <div className="speeds">
          {[0, 1, 2, 3, 4].map((s) => (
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
      else if (e.key >= '1' && e.key <= '4') setSpeed(+e.key);
      else if (e.key === 'Escape') openPanel(s.panel ? s.panel : 'menu');
      else if (e.key === 'Backspace') back();
      else {
        const m: Record<string, Parameters<typeof openPanel>[0]> = { e: 'market', p: 'politics', d: 'diplomacy', t: 'tech', m: 'military', h: 'history', l: 'ledger' };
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
