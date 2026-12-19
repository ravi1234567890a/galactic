// Sound effects: Kenney "Sci-Fi Sounds" and "UI Audio" packs (CC0).
const BASE = `${import.meta.env.BASE_URL}assets/audio/`;
const MAP = {
  click: ['ui/click1.ogg', 0.35], hover: ['ui/rollover3.ogg', 0.15], confirm: ['ui/switch10.ogg', 0.4],
  deny: ['ui/switch25.ogg', 0.35], open: ['ui/switch5.ogg', 0.3], warp: ['sfx/forceField_000.ogg', 0.35],
  alarm: ['sfx/lowFrequency_explosion_000.ogg', 0.3], laser: ['sfx/laserLarge_000.ogg', 0.25],
  boom: ['sfx/explosionCrunch_000.ogg', 0.3], engine: ['sfx/spaceEngineSmall_000.ogg', 0.25], start: ['sfx/thrusterFire_000.ogg', 0.4],
} as const;
export type Sfx = keyof typeof MAP;
const cache = new Map<string, HTMLAudioElement>();
let enabled = true;
let master = 0.8;
export function setVolume(v: number) { master = v; }
export function setSound(on: boolean) { enabled = on; }
export function soundOn() { return enabled; }
export function sfx(name: Sfx) {
  if (!enabled || typeof Audio === 'undefined') return;
  const [file, vol] = MAP[name];
  let a = cache.get(file);
  if (!a) { a = new Audio(BASE + file); cache.set(file, a); }
  const inst = a.cloneNode(true) as HTMLAudioElement;
  inst.volume = Math.min(1, vol * master);
  inst.play().catch(() => {});
}
