// Runs the simulation off the main thread. The UI sends commands; the worker
// advances months at the selected speed and posts state snapshots back.
import { applyCommand, createGame, tick } from './engine';
import type { Command } from './engine';
import type { GameState } from './types';

export type WorkerIn =
  | { type: 'new'; seed: string; civ: number }
  | { type: 'load'; state: GameState }
  | { type: 'speed'; speed: number }
  | { type: 'cmd'; cmd: Command; id: number }
  | { type: 'step' };
export type WorkerOut =
  | { type: 'state'; state: GameState }
  | { type: 'result'; id: number; ok: boolean; message: string };

// Speed 1 is a contemplative pace (one month every 4 s); speed 5 is for long quiet stretches.
const SPEED_MS = [0, 4000, 2000, 900, 350, 110];
let state: GameState | null = null;
let speed = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

const post = (m: WorkerOut) => (self as unknown as Worker).postMessage(m);
const publish = () => state && post({ type: 'state', state });

function loop() {
  timer = null;
  if (!state || speed === 0) return;
  tick(state);
  publish();
  if (state.pendingEvent && state.civs[state.pendingEvent.civId]?.isPlayer) return; // wait for the player's decision
  if (state.victory && !state.victory.seen) return;
  timer = setTimeout(loop, SPEED_MS[speed]);
}

self.onmessage = (e: MessageEvent<WorkerIn>) => {
  const m = e.data;
  switch (m.type) {
    case 'new': state = createGame(m.seed, m.civ); publish(); break;
    case 'load': state = m.state; publish(); break;
    case 'speed':
      speed = m.speed;
      if (timer) { clearTimeout(timer); timer = null; }
      if (speed > 0) timer = setTimeout(loop, SPEED_MS[speed]);
      break;
    case 'step': if (state) { tick(state); publish(); } break;
    case 'cmd': {
      if (!state) return;
      const r = applyCommand(state, m.cmd);
      post({ type: 'result', id: m.id, ...r });
      publish();
      if ((m.cmd.type === 'eventChoice' || m.cmd.type === 'ackVictory') && speed > 0 && !timer) timer = setTimeout(loop, SPEED_MS[speed]);
      break;
    }
  }
};
