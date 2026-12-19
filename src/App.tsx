import { useEffect } from 'react';
import { Scene } from './render/Scene';
import { useStore } from './game/store';
import { Breadcrumb, EventModal, Hotkeys, Outliner, SoundToggle, SurfaceHud, Toasts, TopBar, VictoryModal, Warp } from './ui/hud';
import { ContextPanel } from './ui/context';
import { Panels } from './ui/panels';
import { Intro } from './ui/intro';
import { saveGame } from './game/saves';
import { dateLabel } from './sim/types';

function Autosave() {
  const tick = useStore((s) => s.game?.tick);
  useEffect(() => {
    const g = useStore.getState().game;
    if (!g || !tick || tick % 12 !== 0) return;
    const me = g.civs[g.playerCivId];
    saveGame('Autosave', g, { civ: me.name, date: dateLabel(g), seed: g.seed }).catch(() => {});
  }, [tick]);
  return null;
}

export default function App() {
  const phase = useStore((s) => s.phase);
  const game = useStore((s) => s.game);
  const view = useStore((s) => s.view);
  return (
    <div className="app">
      <Scene />
      <Warp />
      {phase === 'playing' && game && (
        <>
          <TopBar />
          <Breadcrumb />
          <Outliner />
          {view !== 'city' && <ContextPanel />}
          {view === 'city' && <SurfaceHud />}
          <Panels />
          <Hotkeys />
          <Autosave />
          <EventModal />
          <VictoryModal />
        </>
      )}
      {phase === 'playing' && !game && <div className="loading">Charting the Veil…</div>}
      <Intro />
      <Toasts />
      <SoundToggle />
    </div>
  );
}
