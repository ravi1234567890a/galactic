import type { Rng } from './rng';

const START = ['Ae', 'Al', 'An', 'Ar', 'Ash', 'Bel', 'Cal', 'Cer', 'Cor', 'Dar', 'Del', 'Dra', 'El', 'Er', 'Fen', 'Gal', 'Hal', 'Ix', 'Is', 'Jor', 'Kae', 'Kar', 'Kel', 'Ly', 'Mar', 'Mer', 'Myr', 'Nar', 'Nev', 'Ny', 'Or', 'Pel', 'Qua', 'Rha', 'Sar', 'Sel', 'Sol', 'Tal', 'Tes', 'Thal', 'Ul', 'Val', 'Vex', 'Vor', 'Xan', 'Yr', 'Zan', 'Zeph'];
const MID = ['a', 'e', 'i', 'o', 'u', 'ae', 'ia', 'or', 'an', 'el', 'is', 'ar', 'en', 'ir', 'ys', 'on'];
const END = ['dor', 'ra', 'ris', 'thos', 'nia', 'lon', 'vex', 'mir', 'dra', 'ne', 'tis', 'ron', 'sus', 'lia', 'gar', 'des', 'vin', 'thar', 'cyon', 'phis', 'mos', 'nar', 'quis', 'ven', 'xis', 'ore', 'eth'];
const SUFFIX = ['Prime', 'Major', 'Minor', 'Secundus', 'Tertius', 'Reach', 'Gate', 'Hold', 'Station', 'Deep', 'Crossing', 'Haven'];
const GREEK = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta', 'Eta', 'Theta', 'Iota', 'Kappa', 'Lambda', 'Sigma', 'Tau', 'Omega'];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

export class NameGen {
  used = new Set<string>();
  constructor(private rng: Rng) {}
  word(): string {
    const r = this.rng;
    for (let i = 0; i < 50; i++) {
      let w = r.pick(START);
      if (r.chance(0.55)) w += r.pick(MID);
      w += r.pick(END);
      if (!this.used.has(w)) {
        this.used.add(w);
        return w;
      }
    }
    return r.pick(START) + r.int(10, 99);
  }
  star(): string {
    const r = this.rng;
    const roll = r.next();
    if (roll < 0.12) return `${r.pick(GREEK)} ${this.word()}`;
    if (roll < 0.2) return `${this.word()} ${r.pick(SUFFIX)}`;
    return this.word();
  }
  planet(starName: string, index: number): string {
    const r = this.rng;
    if (r.chance(0.35)) return this.word();
    return `${starName.split(' ').pop()} ${ROMAN[index] ?? index + 1}`;
  }
  moon(planetName: string, i: number): string {
    return `${planetName.split(' ')[0]} ${String.fromCharCode(97 + i)}`;
  }
  nebula(): string {
    const r = this.rng;
    const kinds = ['Nebula', 'Veil', 'Shroud', 'Cloud', 'Drift', 'Expanse'];
    return `${this.word()} ${r.pick(kinds)}`;
  }
  fleet(adjective: string, n: number): string {
    const ord = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'];
    const kinds = ['Fleet', 'Armada', 'Battle Group', 'Squadron', 'Strike Force'];
    return `${ord[n % ord.length]} ${adjective} ${this.rng.pick(kinds)}`;
  }
}
