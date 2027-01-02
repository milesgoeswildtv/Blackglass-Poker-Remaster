import { randomBytes } from 'node:crypto';

export function seededRandom(seed) {
  let state = Number(seed) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

export function suppliedCount(value, fallback, label) {
  const number = Number(value ?? fallback);
  if (!Number.isSafeInteger(number) || number < 1) throw new Error(`${label} must be a positive integer`);
  return number;
}

export function suppliedSeed(value = process.env.BREAKPOINT_SEED) {
  return value === 'random' ? randomBytes(4).readUInt32BE() : suppliedCount(value, 3172026, 'Seed');
}

export function shuffled(list, random) {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i--) {
    const selected = Math.floor(random() * (i + 1));
    [result[i], result[selected]] = [result[selected], result[i]];
  }
  return result;
}

// Only called inside the isolated, synchronous, in-process game simulator.
export function withSimulationEntropy(random, run) {
  if (process.env.BREAKPOINT_ENGINE_TEST !== '1') throw new Error('Enable only in an isolated engine test process.');
  const override = Object.getOwnPropertyDescriptor(crypto, 'getRandomValues');
  Object.defineProperty(crypto, 'getRandomValues', {
    configurable: true,
    value: array => {
      if (!(array instanceof Uint32Array)) throw new Error('Unexpected simulation entropy request.');
      for (let index = 0; index < array.length; index++) array[index] = Math.floor(random() * 2 ** 32);
      return array;
    },
  });
  try { return run(); }
  finally {
    if (override) Object.defineProperty(crypto, 'getRandomValues', override);
    else delete crypto.getRandomValues;
  }
}
