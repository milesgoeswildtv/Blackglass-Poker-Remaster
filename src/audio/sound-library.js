export const tableSamples = Object.freeze({
  deal: 3, flip: 3, flop: 1, check: 2, fold: 2, call: 3, raise: 2,
  allin: 2, showdown: 2, win: 1, split: 1
});

export const interfaceCues = Object.freeze({ panel: .56, confirm: .66, reject: .52, ready: .76 });
export const sampleCounts = Object.freeze({ ...tableSamples, panel: 1, confirm: 1, reject: 1, ready: 1 });

export function samplePath(cue, variant) {
  return `/assets/poker-foley/${tableSamples[cue] ? 'table/' : 'interface/'}${cue}-${variant}.mp3`;
}

export const styles = Object.freeze({
  default: { name: 'Default · Clean felt', cutoff: 11200, presence: 0, speed: 1, room: 0 },
  neon: { name: 'Neon · Industrial', cutoff: 9700, presence: 3.4, speed: 1.05, room: .11 },
  satanic: { name: 'Satanic · Gothic', cutoff: 4200, presence: -4, speed: .92, room: .19 },
  baddie: { name: 'Baddie · Flash', cutoff: 12300, presence: 4.2, speed: 1.09, room: .12 },
  royalty: { name: 'Royalty · Salon', cutoff: 8500, presence: 1, speed: .98, room: .22 },
  junkie: { name: 'Junkie · Last call', cutoff: 5300, presence: -2, speed: .95, room: .07 }
});

export const gameplayCues = Object.freeze({
  deal: .42, flip: .57, flop: .55, check: .60, fold: .58, call: .58, raise: .62,
  allin: .64, showdown: .52, win: .63, split: .65
});
