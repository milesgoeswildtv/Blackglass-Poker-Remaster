// Original procedural foley. Production assets require no third-party recordings.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { sampleCounts } from '../src/audio/sound-library.js';

const encode = promisify(execFile);
const rate = 44100;
const output = new URL('../public/assets/poker-foley/', import.meta.url);
const scratch = await mkdtemp(join(tmpdir(), 'poker-foley-'));
const tau = 2 * Math.PI;

function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function render(name, variant) {
  const seed = [...name].reduce((hash, ch) => Math.imul(hash ^ ch.charCodeAt(0), 16777619), variant * 102151);
  const rng = random(seed);
  const pitch = .95 + rng() * .1;
  const signal = new Float32Array(rate * 1.15);
  let end = 0;

  function layer(start, duration, fn) {
    const offset = Math.round(start * rate);
    const count = Math.round(duration * rate);
    end = Math.max(end, offset + count);
    for (let i = 0; i < count; i++) signal[offset + i] += fn(i / rate);
  }

  function brush(start, duration, amplitude, low, high, attack, decay) {
    let upper = 0, lower = 0;
    const alpha = hz => 1 - Math.exp(-tau * hz / rate);
    const top = alpha(high), bottom = alpha(low);
    layer(start, duration, t => {
      const white = 2 * rng() - 1;
      upper += top * (white - upper);
      lower += bottom * (white - lower);
      const grain = .83 + .17 * Math.sin(tau * 75 * t);
      return (upper - lower) * amplitude * grain * (1 - Math.exp(-t / attack)) * Math.exp(-t / decay);
    });
  }

  function strike(start, frequency, amplitude, decay, ratios) {
    const phases = ratios.map(() => rng() * tau);
    layer(start, 6 * decay, t => ratios.reduce((sum, ratio, i) => sum + Math.sin(tau * frequency * ratio * pitch * t + phases[i])
      * Math.exp(-t / (decay / (1 + i * .48))) * Math.pow(.56, i), 0) * amplitude * Math.min(1, t / .0015));
  }

  function card(start, volume = 1, length = .078) {
    brush(start, length, .43 * volume, 870, 9650, .006, length * .42);
    brush(start + length * .68, .048, .44 * volume, 1550, 10800, .0009, .010);
    strike(start + length * .73, 265, .16 * volume, .020, [1, 1.71, 3.13]);
  }

  function clay(start, volume = 1, weight = 1) {
    brush(start, .042, .37 * volume, 1050, 7800, .0008, .008);
    strike(start, 355 / weight, .40 * volume, .029 * weight, [1, 1.61, 2.72, 4.59, 6.27]);
    strike(start + .003, 190 / weight, .13 * volume, .023, [1, 2.2]);
  }

  function wood(start, volume = 1) {
    brush(start, .038, .18 * volume, 360, 4300, .001, .008);
    strike(start, 219, .63 * volume, .029, [1, 1.39, 2.24]);
  }

  function metal(start, frequency, volume = 1, decay = .071) {
    strike(start, frequency, .44 * volume, decay, [1, 1.98, 2.82, 4.14]);
    brush(start, .043, .13 * volume, 2400, 9200, .0017, .008);
  }

  function stack(start, times, scale = 1, weight = 1) {
    times.forEach((t, i) => clay(start + t + rng() * .006, scale * (.71 + i / (times.length + 1) * .42), weight));
  }

  switch (name) {
    case 'deal': card(.005, .8, .070); card(.082, .72, .064); break;
    case 'flip': card(.006, .98, .071); brush(.052, .093, .21, 1100, 6500, .003, .031); break;
    case 'flop': [0, .039, .077].forEach(at => card(at + .005, .67, .088)); break;
    case 'fold': brush(.001, .19, .49, 530, 5900, .012, .064); card(.068, .45, .079); break;
    case 'check': wood(.004, .83); wood(.069, .54); break;
    case 'chips': stack(.006, [0, .035, .073], .76); break;
    case 'call': clay(.014, .88); clay(.047, .57); break;
    case 'raise': stack(.010, [0, .029, .060, .107], .77); break;
    case 'allin':
      brush(.003, .22, .44, 390, 4110, .013, .068);
      stack(.021, [0, .028, .043, .091, .131, .188], .71, 1.26); break;
    case 'collect':
      brush(.008, .27, .45, 570, 5430, .019, .10);
      stack(.057, [0, .036, .071, .135, .165], .57); break;
    case 'turn': wood(.003, .45); metal(.029, 528 + variant * 9, .91, .065); break;
    case 'warning': wood(.003, .7); metal(.066, 408 + variant * 13, .67, .049); break;
    case 'showdown': card(.002, .69, .094); card(.097, .71, .10); break;
    case 'win': metal(.018, 440 + variant * 4, .8); metal(.111, 555 + variant * 5, .65); break;
    case 'split': metal(.017, 455, .74); metal(.107, 455, .64); wood(.202, .35); break;
    case 'major': metal(.015, 396, .75); metal(.106, 496, .72); metal(.216, 592, .61, .098); break;
    case 'bust': wood(.007, .81); brush(.04, .16, .36, 330, 4550, .006, .061); break;
    case 'navigate': wood(.003, .53); brush(.003, .069, .24, 950, 6600, .001, .014); break;
    case 'confirm': wood(.003, .39); metal(.032, 610, .55, .045); break;
    case 'cancel': wood(.006, .44); brush(.012, .083, .21, 380, 4900, .002, .024); break;
    case 'accent-neon': metal(.009, 286, .67, .094); metal(.045, 471, .48, .08); break;
    case 'accent-satanic': strike(.01, 147, .5, .12, [1, 1.51, 2.9]); break;
    case 'accent-baddie': metal(.016, 830, .53, .051); metal(.055, 1085, .42, .063); break;
    case 'accent-royalty': metal(.012, 392, .55, .115); metal(.086, 594, .38, .091); break;
    case 'accent-junkie': stack(.007, [0, .023, .074], .68, 1.27); brush(.051, .136, .31, 200, 3200, .002, .038); break;
    default: throw Error(`No recipe for ${name}`);
  }

  const length = Math.min(signal.length, end + 220);
  const peak = signal.subarray(0, length).reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
  const trim = .003 * rate;
  const target = name.startsWith('accent-') ? .42 : .57;
  const pcm = Buffer.alloc(44 + 2 * length);
  pcm.write('RIFF', 0); pcm.writeUInt32LE(pcm.length - 8, 4); pcm.write('WAVEfmt ', 8);
  pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22);
  pcm.writeUInt32LE(rate, 24); pcm.writeUInt32LE(rate * 2, 28);
  pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34);
  pcm.write('data', 36); pcm.writeUInt32LE(2 * length, 40);
  for (let i = 0; i < length; i++) {
    const fade = Math.min(1, i / trim, (length - i - 1) / trim);
    pcm.writeInt16LE(Math.round(signal[i] * target / peak * fade * 32767), 44 + i * 2);
  }
  return pcm;
}

try {
  await mkdir(output, { recursive: true });
  for (const [name, count] of Object.entries(sampleCounts)) {
    for (let variant = 1; variant <= count; variant++) {
      const source = join(scratch, 'source.wav');
      await writeFile(source, render(name, variant));
      await encode('ffmpeg', ['-y', '-v', 'error', '-i', source, '-map_metadata', '-1',
        '-c:a', 'libmp3lame', '-b:a', '96k', new URL(`${name}-${variant}.mp3`, output).pathname]);
    }
  }
} finally {
  await rm(scratch, { recursive: true, force: true });
}
