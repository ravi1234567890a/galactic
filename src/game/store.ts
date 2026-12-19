import { create } from 'zustand';
import type { GameState } from '../sim/types';
import type { Command } from '../sim/engine';
import type { WorkerIn, WorkerOut } from '../sim/worker';
import { sfx, setVolume } from './audio';

export type View = 'galaxy' | 'system' | 'planet' | 'city';
export type Panel = null | 'market' | 'politics' | 'diplomacy' | 'tech' | 'military' | 'history' | 'ledger' | 'menu' | 'credits' | 'projects' | 'victory';

export interface Settings { quality: 'low' | 'medium' | 'high'; volume: number; bloom: boolean }
const loadSettings = (): Settings => {
  try { return { quality: 'medium', volume: 0.8, bloom: true, ...JSON.parse(localStorage.getItem('galactic-settings') ?? '{}') }; } catch { return { quality: 'medium', volume: 0.8, bloom: true }; }
};

interface Toast { id: number; text: string; kind: string }

interface Store {
  game: GameState | null;
  preview: GameState | null;
  phase: 'intro' | 'setup' | 'playing';
  view: View;
  starId: number | null;
  planetId: number | null;
  fleetId: number | null;
  hoverStar: number | null;
  speed: number;
  panel: Panel;
  transition: number; // increments to trigger the warp overlay
  toasts: Toast[];
  seenNotes: number;
  settings: Settings;
  setSettings: (p: Partial<Settings>) => void;
  setPhase: (p: Store['phase']) => void;
  newGame: (seed: string, civ: number) => void;
  loadGame: (s: GameState) => void;
  setSpeed: (s: number) => void;
  command: (c: Command) => Promise<{ ok: boolean; message: string }>;
  go: (view: View, ids?: { starId?: number | null; planetId?: number | null }) => void;
  back: () => void;
  select: (ids: { starId?: number | null; planetId?: number | null; fleetId?: number | null }) => void;
  setHover: (id: number | null) => void;
  openPanel: (p: Panel) => void;
  toast: (text: string, kind?: string) => void;
}

let worker: Worker | null = null;
let reqId = 0;
const seenKeys = new Set<string>();
const pending = new Map<number, (r: { ok: boolean; message: string }) => void>();

function getWorker(set: (p: Partial<Store>) => void, get: () => Store) {
  if (worker) return worker;
  worker = new Worker(new URL('../sim/worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<WorkerOut>) => {
    const m = e.data;
    if (m.type === 'state') {
      // surface new notifications as toasts
      const fresh = m.state.notifications.filter((n) => !seenKeys.has(`${n.tick}|${n.text}`));
      for (const n of fresh) seenKeys.add(`${n.tick}|${n.text}`);
      if (get().game) {
        for (const n of fresh.slice(-4)) {
          get().toast(n.text, n.kind);
          if (n.kind === 'war' || n.kind === 'conquest') sfx('alarm');
        }
      }
      set({ game: m.state });
    } else {
      pending.get(m.id)?.(m);
      pending.delete(m.id);
    }
  };
  return worker;
}

const post = (w: Worker, m: WorkerIn) => w.postMessage(m);

export const useStore = create<Store>((set, get) => ({
  game: null,
  preview: null,
  phase: 'intro',
  view: 'galaxy',
  starId: null,
  planetId: null,
  fleetId: null,
  hoverStar: null,
  speed: 0,
  panel: null,
  transition: 0,
  toasts: [],
  seenNotes: 0,
  settings: loadSettings(),
  setSettings: (p) => { const settings = { ...get().settings, ...p }; try { localStorage.setItem('galactic-settings', JSON.stringify(settings)); } catch { /* ignore */ } setVolume(settings.volume); set({ settings }); },
  setPhase: (phase) => set({ phase }),
  newGame: (seed, civ) => {
    const w = getWorker(set, get);
    seenKeys.clear();
    set({ game: null });
    post(w, { type: 'new', seed, civ });
    set({ phase: 'playing', view: 'galaxy', starId: null, planetId: null, speed: 0 });
  },
  loadGame: (s) => {
    const w = getWorker(set, get);
    for (const n of s.notifications) seenKeys.add(`${n.tick}|${n.text}`);
    set({ game: s });
    post(w, { type: 'load', state: s });
    set({ phase: 'playing', view: 'galaxy', starId: null, planetId: null, speed: 0 });
  },
  setSpeed: (speed) => {
    const w = getWorker(set, get);
    post(w, { type: 'speed', speed });
    set({ speed });
  },
  command: (cmd) => new Promise((resolve) => {
    const w = getWorker(set, get);
    const id = ++reqId;
    pending.set(id, (r) => {
      if (!r.ok) get().toast(r.message, 'error'); else get().toast(r.message, 'ok');
      sfx(r.ok ? 'confirm' : 'deny');
      resolve(r);
    });
    post(w, { type: 'cmd', cmd, id });
  }),
  go: (view, ids = {}) => {
    const cur = get();
    if (view !== cur.view) { set({ transition: cur.transition + 1 }); sfx('warp'); }
    set({ view, ...('starId' in ids ? { starId: ids.starId ?? null } : {}), ...('planetId' in ids ? { planetId: ids.planetId ?? null } : {}) });
  },
  back: () => {
    const { view } = get();
    if (view === 'city') get().go('planet');
    else if (view === 'planet') get().go('system');
    else if (view === 'system') get().go('galaxy');
  },
  select: (ids) => { sfx('click'); set({ ...ids }); },
  setHover: (hoverStar) => set({ hoverStar }),
  openPanel: (panel) => { sfx('click'); set({ panel: get().panel === panel ? null : panel }); },
  toast: (text, kind = 'info') => {
    const id = Date.now() + Math.random();
    set({ toasts: [...get().toasts.slice(-5), { id, text, kind }] });
    setTimeout(() => set({ toasts: get().toasts.filter((t) => t.id !== id) }), 7000);
  },
}));
