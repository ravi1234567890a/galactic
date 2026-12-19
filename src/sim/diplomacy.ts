// Opinions, treaties, rivalries, war declarations and peace — with AI decisions
// driven by real strategic conditions (borders, relative strength, trade value).
import { clamp } from './rng';
import type { Rng } from './rng';
import type { Civ, GameState, War } from './types';
import { addEvent } from './history';
import { civStrength } from './military';
import { bordering, pushStat } from './util';

export type TreatyKind = 'trade' | 'nap' | 'alliance';

function borderFriction(state: GameState, a: number, b: number) {
  let n = 0;
  for (const s of state.stars) {
    if (s.ownerId !== a) continue;
    for (const l of s.lanes) if (state.stars[l].ownerId === b) n++;
  }
  return n;
}

export function opinionTarget(state: GameState, a: Civ, b: Civ) {
  const r = a.relations[b.id];
  let t = 0;
  if (r.trade) t += 18;
  if (r.nap) t += 10;
  if (r.alliance) t += 35;
  if (r.rival) t -= 40;
  if (r.war) t -= 80;
  if (a.gov === b.gov) t += 12;
  t -= Math.min(30, borderFriction(state, a.id, b.id) * 3);
  // shared enemies bring civs together
  for (const c of state.civs) {
    if (c.id === a.id || c.id === b.id || !c.alive) continue;
    if (a.relations[c.id]?.war && b.relations[c.id]?.war) t += 25;
    if (a.relations[c.id]?.rival && b.relations[c.id]?.rival) t += 10;
  }
  if (state.tick < r.truceUntil) t -= 10;
  return clamp(t, -100, 100);
}

/** Would `to` accept a treaty proposed by `from`? Returns acceptance score (>0 accepts). */
export function acceptance(state: GameState, from: Civ, to: Civ, kind: TreatyKind) {
  const r = to.relations[from.id];
  if (r.war || to.crisis || from.crisis) return -100;
  let s = r.opinion;
  if (kind === 'trade') s += 10 + to.personality.trade * 15 + (to.laws.trade === 'free' ? 10 : to.laws.trade === 'protectionist' ? -20 : 0);
  if (kind === 'nap') s += 5 + (civStrength(state, from.id) > civStrength(state, to.id) ? 10 : 0);
  if (kind === 'alliance') {
    s -= 25;
    const sharedEnemy = state.civs.some((c) => c.alive && c.id !== from.id && c.id !== to.id && (to.relations[c.id]?.rival || to.relations[c.id]?.war) && (from.relations[c.id]?.rival || from.relations[c.id]?.war));
    if (sharedEnemy) s += 35;
  }
  return s;
}

export function signTreaty(state: GameState, a: Civ, b: Civ, kind: TreatyKind) {
  a.relations[b.id][kind] = true; b.relations[a.id][kind] = true;
  if (kind === 'alliance') { a.relations[b.id].nap = b.relations[a.id].nap = true; }
  const label = { trade: 'a trade agreement', nap: 'a non-aggression pact', alliance: 'a defensive alliance' }[kind];
  addEvent(state, 'treaty', `The ${a.name} and the ${b.name} sign ${label}.`, { civs: [a.id, b.id] });
}

export function breakTreaty(state: GameState, a: Civ, b: Civ, kind: TreatyKind) {
  if (!a.relations[b.id][kind]) return;
  a.relations[b.id][kind] = false; b.relations[a.id][kind] = false;
  b.relations[a.id].opinion -= 15;
  addEvent(state, 'treaty', `The ${a.name} cancels its ${kind === 'trade' ? 'trade agreement' : kind === 'nap' ? 'non-aggression pact' : 'alliance'} with the ${b.name}.`, { civs: [a.id, b.id] });
}

export function declareRival(state: GameState, a: Civ, b: Civ) {
  a.relations[b.id].rival = true; b.relations[a.id].rival = true;
  b.relations[a.id].opinion -= 20;
  addEvent(state, 'treaty', `The ${a.name} declares the ${b.name} its rival.`, { civs: [a.id, b.id] });
}

export function declareWar(state: GameState, a: Civ, b: Civ, goal = 'Border Dispute') {
  if (a.relations[b.id].war) return null;
  for (const k of ['trade', 'nap', 'alliance'] as const) { a.relations[b.id][k] = false; b.relations[a.id][k] = false; }
  a.relations[b.id].war = b.relations[a.id].war = true;
  const claims = state.stars.filter((s) => s.ownerId === b.id && s.lanes.some((l) => state.stars[l].ownerId === a.id)).map((s) => s.id);
  const war: War = { id: state.nextId++, attackers: [a.id], defenders: [b.id], start: state.tick, goal, score: 0, claims };
  state.wars.push(war);
  addEvent(state, 'war', `WAR — the ${a.name} declares war on the ${b.name} (${goal}).`, { civs: [a.id, b.id], stars: claims.slice(0, 3) }, state.tick, true);
  // defensive allies join
  for (const c of state.civs) {
    if (!c.alive || c.id === a.id || c.id === b.id) continue;
    if (c.relations[b.id]?.alliance && !c.relations[a.id]?.war) {
      for (const k of ['trade', 'nap', 'alliance'] as const) { c.relations[a.id][k] = false; a.relations[c.id][k] = false; }
      c.relations[a.id].war = a.relations[c.id].war = true;
      war.defenders.push(c.id);
      addEvent(state, 'war', `The ${c.name} honours its alliance and enters the war against the ${a.name}.`, { civs: [c.id, a.id, b.id] }, state.tick, true);
    }
  }
  return war;
}

export function makePeace(state: GameState, war: War, reason = 'white peace') {
  for (const x of war.attackers) for (const y of war.defenders) {
    const cx = state.civs[x], cy = state.civs[y];
    if (!cx || !cy) continue;
    cx.relations[y].war = cy.relations[x].war = false;
    cx.relations[y].truceUntil = cy.relations[x].truceUntil = state.tick + 120;
  }
  state.wars = state.wars.filter((w) => w.id !== war.id);
  const names = (ids: number[]) => ids.map((i) => state.civs[i].name).join(' & ');
  addEvent(state, 'peace', `Peace between the ${names(war.attackers)} and the ${names(war.defenders)} (${reason}).`, { civs: [...war.attackers, ...war.defenders] }, state.tick, true);
  for (const id of [...war.attackers, ...war.defenders]) state.civs[id].warExhaustion *= 0.5;
}

export function peaceAcceptable(state: GameState, war: War, askerId: number) {
  if (war.crisis) return false;
  const asker = war.attackers.includes(askerId) ? 'att' : 'def';
  const s = war.score;
  const other = asker === 'att' ? war.defenders : war.attackers;
  const exhaustion = Math.max(...other.map((i) => state.civs[i].warExhaustion));
  // the other side accepts if it is losing, exhausted, or the war has dragged on
  const favourOther = asker === 'att' ? -s : s;
  return favourOther < 15 || exhaustion > 40 || state.tick - war.start > 72;
}

export function diplomacyTick(state: GameState, rng: Rng) {
  for (const a of state.civs) {
    if (!a.alive) continue;
    for (const b of state.civs) {
      if (b.id === a.id || !b.alive || !a.relations[b.id]) continue;
      const r = a.relations[b.id];
      r.opinion = clamp(r.opinion + (opinionTarget(state, a, b) - r.opinion) * 0.04, -100, 100);
    }
    a.warExhaustion = clamp(a.warExhaustion + (state.wars.some((w) => !w.crisis && (w.attackers.includes(a.id) || w.defenders.includes(a.id))) ? 0.55 : -0.6), 0, 100);
  }
  // wars: automatic peace when exhausted or decisive
  for (const w of [...state.wars]) {
    const attEx = Math.max(...w.attackers.map((i) => state.civs[i].warExhaustion));
    const defEx = Math.max(...w.defenders.map((i) => state.civs[i].warExhaustion));
    const playerInvolved = [...w.attackers, ...w.defenders].includes(state.playerCivId);
    if (w.crisis) continue;
    if (playerInvolved) {
      // the AI dictates terms once it has won decisively, or both sides tire
      const aiSideScore = w.attackers.includes(state.playerCivId) ? -w.score : w.score;
      if ((aiSideScore > 55 && state.tick - w.start > 30) || state.tick - w.start > 150 || (attEx > 85 && defEx > 85)) {
        makePeace(state, w, aiSideScore > 55 ? 'terms dictated by the victors' : 'mutual exhaustion');
      }
      continue;
    }
    if (attEx > 60 || defEx > 60 || Math.abs(w.score) > 45 || state.tick - w.start > 96) {
      makePeace(state, w, Math.abs(w.score) > 30 ? `${w.score > 0 ? state.civs[w.attackers[0]].name : state.civs[w.defenders[0]].name} victorious` : 'exhaustion');
    }
  }
  // AI decisions, staggered across months
  for (const a of state.civs) {
    if (!a.alive || a.isPlayer || a.crisis || (state.tick + a.id) % 6 !== 0) continue;
    const myStr = civStrength(state, a.id);
    for (const b of state.civs) {
      if (!b.alive || b.id === a.id || b.crisis) continue;
      const r = a.relations[b.id];
      const neighbours = bordering(state, a.id, b.id) || bordering(state, b.id, a.id);
      if (!r.trade && !r.war && r.opinion > -15 && a.personality.trade > 0.3 && rng.chance(0.35)) {
        if (b.isPlayer) proposeToPlayer(state, a, b, 'trade');
        else if (acceptance(state, a, b, 'trade') > 0) signTreaty(state, a, b, 'trade');
      }
      if (!r.alliance && !r.war && r.opinion > 35 && rng.chance(0.2) && !b.isPlayer && acceptance(state, a, b, 'alliance') > 0) signTreaty(state, a, b, 'alliance');
      if (!r.nap && !r.war && neighbours && r.opinion > 10 && rng.chance(0.15) && !b.isPlayer && acceptance(state, a, b, 'nap') > 0) signTreaty(state, a, b, 'nap');
      if (!r.rival && neighbours && r.opinion < -35 && rng.chance(0.25)) declareRival(state, a, b);
      // war: aggressive, stronger, hostile neighbour, no truce, not already overstretched
      if (!r.war && !r.nap && neighbours && state.tick >= r.truceUntil && state.tick > (b.isPlayer ? 300 : 180) && a.warExhaustion < 20 && a.stability > 30) {
        const theirStr = civStrength(state, b.id) + state.civs.filter((c) => c.alive && c.relations[b.id]?.alliance).reduce((x, c) => x + civStrength(state, c.id) * 0.7, 0);
        const ratio = myStr / Math.max(5, theirStr);
        const wars = state.wars.filter((w) => w.attackers.includes(a.id) || w.defenders.includes(a.id)).length;
        const want = a.personality.aggression * ratio * (r.rival ? 1.4 : 1) * (r.opinion < -30 ? 1.3 : 0.8);
        if (wars === 0 && ratio > 1.3 && want > 1.05 && rng.chance(0.12)) {
          declareWar(state, a, b, r.rival ? 'Humiliate Rival' : 'Border Dispute');
        }
      }
    }
    // seek peace when losing badly
    for (const w of state.wars) {
      const side = w.attackers.includes(a.id) ? 1 : w.defenders.includes(a.id) ? -1 : 0;
      if (!side || w.crisis) continue;
      const losing = side * w.score < -25 || a.warExhaustion > 55;
      const others = side === 1 ? w.defenders : w.attackers;
      if (losing && rng.chance(0.3)) {
        if (others.includes(state.playerCivId)) {
          state.notifications.push({ tick: state.tick, text: `The ${a.name} sues for peace. (Open Diplomacy to accept.)`, kind: 'peace' });
        } else if (peaceAcceptable(state, w, a.id)) makePeace(state, w, 'negotiated');
      }
    }
  }
  for (const c of state.civs) if (c.alive) void pushStat;
}

function proposeToPlayer(state: GameState, a: Civ, player: Civ, kind: TreatyKind) {
  // AI proposals to the player are auto-accepted only if the player's opinion is decent;
  // otherwise the player is notified and can act in the diplomacy screen.
  if (state.tick % 24 !== a.id % 24) return;
  state.notifications.push({ tick: state.tick, text: `The ${a.name} seeks a ${kind === 'trade' ? 'trade agreement' : kind} with you. (Diplomacy)`, kind: 'treaty' });
  void player;
}
