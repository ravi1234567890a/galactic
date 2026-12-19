// Local persistence in IndexedDB (saves can be several MB, beyond localStorage limits).
import type { GameState } from '../sim/types';
const DB = 'galactic', STORE = 'saves';
function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
export interface SaveMeta { slot: string; civ: string; date: string; seed: string; savedAt: number }
export async function saveGame(slot: string, state: GameState, meta: Omit<SaveMeta, 'slot' | 'savedAt'>) {
  const db = await open();
  await new Promise<void>((res, rej) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put({ meta: { ...meta, slot, savedAt: Date.now() }, state }, slot);
    tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error);
  });
}
export async function listSaves(): Promise<SaveMeta[]> {
  const db = await open();
  return new Promise((res) => {
    const out: SaveMeta[] = [];
    const req = db.transaction(STORE).objectStore(STORE).openCursor();
    req.onsuccess = () => { const c = req.result; if (c) { out.push((c.value as { meta: SaveMeta }).meta); c.continue(); } else res(out.sort((a, b) => b.savedAt - a.savedAt)); };
    req.onerror = () => res([]);
  });
}
export async function loadSave(slot: string): Promise<GameState | null> {
  const db = await open();
  return new Promise((res) => {
    const req = db.transaction(STORE).objectStore(STORE).get(slot);
    req.onsuccess = () => res((req.result as { state: GameState } | undefined)?.state ?? null);
    req.onerror = () => res(null);
  });
}
export async function deleteSave(slot: string) {
  const db = await open();
  db.transaction(STORE, 'readwrite').objectStore(STORE).delete(slot);
}
