export const sampleCounts = Object.freeze({
  deal: 3, flip: 3, flop: 2, check: 3, fold: 3, call: 3, raise: 3, chips: 3,
  allin: 2, collect: 2, turn: 2, warning: 2, showdown: 2, win: 2, split: 2, major: 2,
  bust: 2, navigate: 2, confirm: 2, cancel: 2,
  'accent-neon': 1, 'accent-satanic': 1, 'accent-baddie': 1, 'accent-royalty': 1, 'accent-junkie': 1
});

export const styles = Object.freeze({
  default: { name: 'Default · Clean felt', cutoff: 11200, presence: 0, speed: 1, room: 0 },
  neon: { name: 'Neon · Industrial', cutoff: 9700, presence: 3.4, speed: 1.05, room: .11 },
  satanic: { name: 'Satanic · Gothic', cutoff: 4200, presence: -4, speed: .92, room: .19 },
  baddie: { name: 'Baddie · Flash', cutoff: 12300, presence: 4.2, speed: 1.09, room: .12 },
  royalty: { name: 'Royalty · Salon', cutoff: 8500, presence: 1, speed: .98, room: .22 },
  junkie: { name: 'Junkie · Last call', cutoff: 5300, presence: -2, speed: .95, room: .07 }
});

export const gameplayCues = Object.freeze({
  deal: .66, flip: .61, flop: .66, check: .57, fold: .54, call: .60, raise: .67,
  chips: .47, allin: .71, collect: .54, turn: .76, warning: .70,
  showdown: .62, win: .67, split: .65, major: .73, bust: .53
});
