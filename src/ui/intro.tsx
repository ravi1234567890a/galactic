import { useEffect, useState } from 'react';
import { useStore } from '../game/store';
import { generateGalaxy } from '../sim/galaxy';
import { CIV_TEMPLATES, GOVS, PLANET_TYPES } from '../sim/data';
import { listSaves, loadSave, type SaveMeta } from '../game/saves';
import { sfx } from '../game/audio';
import { Diamond } from './common';
import { CreditsPanel } from './panels';

const LINES = [
  'In the 2850th year of the Galactic Era…',
  'seven powers share the hyperlanes of the Veil.',
  'Their markets are bound together. Their borders are not.',
  'Four centuries of history are yet to be written.',
];

function randomSeed() {
  const w = ['ORION', 'VEIL', 'EMBER', 'HALO', 'DRIFT', 'AURORA', 'NADIR', 'ZENITH', 'CINDER', 'TIDE'];
  return `${w[Math.floor(Math.random() * w.length)]}-${Math.floor(Math.random() * 9000 + 1000)}`;
}

export function Intro() {
  const phase = useStore((s) => s.phase);
  const [line, setLine] = useState(0);
  const [seed, setSeed] = useState(randomSeed);
  const [civ, setCiv] = useState(0);
  const [saves, setSaves] = useState<SaveMeta[]>([]);
  const [credits, setCredits] = useState(false);
  useEffect(() => { listSaves().then(setSaves).catch(() => {}); }, [phase]);
  useEffect(() => {
    if (phase !== 'intro') return;
    setLine(0);
    const t = setInterval(() => setLine((l) => l + 1), 2600);
    return () => clearInterval(t);
  }, [phase]);
  useEffect(() => { useStore.setState({ preview: generateGalaxy(seed) }); }, [seed]);
  const preview = useStore((s) => s.preview);
  if (phase === 'playing') return null;
  const showTitle = line >= LINES.length;
  if (phase === 'intro') {
    return (
      <div className="intro" onClick={() => line < LINES.length && setLine(LINES.length)}>
        {!showTitle && <div className="intro-line" key={line}>{LINES[line]}</div>}
        {showTitle && (
          <div className="title-block">
            <div className="title">GALACTIC</div>
            <div className="subtitle">A Grand Strategy of the Veil</div>
            <div className="menu-btns">
              <button className="big" onClick={() => { sfx('start'); useStore.getState().setPhase('setup'); }}>New Game</button>
              {saves[0] && <button className="big ghost" onClick={async () => { const st = await loadSave(saves[0].slot); if (st) useStore.getState().loadGame(st); }}>Continue — {saves[0].civ}, {saves[0].date}</button>}
              <button className="big ghost" onClick={() => setCredits(true)}>Credits</button>
            </div>
          </div>
        )}
        {credits && (
          <div className="modal-wrap" onClick={() => setCredits(false)}>
            <div className="modal m-credits" onClick={(e) => e.stopPropagation()}><div className="modal-head"><h1>Credits</h1><button className="close" onClick={() => setCredits(false)}>×</button></div><div className="modal-body"><CreditsPanel /></div></div>
          </div>
        )}
        <div className="intro-hint">{showTitle ? '' : 'click to skip'}</div>
      </div>
    );
  }
  const t = CIV_TEMPLATES[civ];
  const home = preview ? preview.planets[preview.civs[civ].capitalPlanetId] : null;
  return (
    <div className="setup">
      <div className="setup-panel">
        <h1>Choose your civilisation</h1>
        <div className="seed-row">
          <label>Galaxy seed</label>
          <input value={seed} onChange={(e) => setSeed(e.target.value.toUpperCase())} />
          <button onClick={() => setSeed(randomSeed())}>⟳ Random</button>
          {preview && <span className="dim">{preview.stars.length} systems · {preview.planets.length} worlds</span>}
        </div>
        <div className="civ-cards">
          {CIV_TEMPLATES.map((c, i) => (
            <button key={c.name} className={`civ-card ${civ === i ? 'on' : ''}`} style={{ borderColor: civ === i ? c.color : undefined }} onClick={() => { setCiv(i); sfx('click'); }}>
              <img src={`${import.meta.env.BASE_URL}assets/ships/${c.hulls[2]}_${c.shipVariant}.webp`} alt="" />
              <div className="civ-card-name"><Diamond color={c.color} /> {c.name}</div>
              <div className="dim small">{GOVS[c.gov].name} · {c.ethos}</div>
            </button>
          ))}
        </div>
        <div className="civ-detail" style={{ borderColor: t.color }}>
          <h2 style={{ color: t.color }}>{t.name}</h2>
          <p>{t.lore}</p>
          <div className="row"><span className="grow">Government</span><b>{GOVS[t.gov].name}</b></div>
          <div className="row"><span className="grow">Homeworld</span><b>{home?.name} · {PLANET_TYPES[t.homeType].name}</b></div>
          <div className="row"><span className="grow">Temperament</span><b>Aggression {Math.round(t.personality.aggression * 10)}/10 · Trade {Math.round(t.personality.trade * 10)}/10 · Science {Math.round(t.personality.science * 10)}/10</b></div>
        </div>
        <div className="actions">
          <button onClick={() => useStore.getState().setPhase('intro')}>Back</button>
          <button className="primary big" onClick={() => { sfx('warp'); useStore.getState().newGame(seed, civ); }}>Begin</button>
        </div>
      </div>
    </div>
  );
}
