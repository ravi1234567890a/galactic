import type { EventKind, GameState } from './types';

/** Append an event to the persistent galactic record and index it on planets. */
export function addEvent(
  state: GameState,
  kind: EventKind,
  text: string,
  refs: { civs?: number[]; planets?: number[]; stars?: number[] } = {},
  tick = state.tick,
  notifyPlayer = false,
): number {
  const id = state.nextId++;
  const ev = { id, tick, kind, text, civs: refs.civs ?? [], planets: refs.planets ?? [], stars: refs.stars ?? [] };
  state.events.push(ev);
  for (const pid of ev.planets) state.planets[pid]?.history.push(id);
  if (notifyPlayer || ev.civs.includes(state.playerCivId)) {
    if (tick >= 0) state.notifications.push({ tick, text, kind });
    if (state.notifications.length > 60) state.notifications.splice(0, state.notifications.length - 60);
  }
  return id;
}
