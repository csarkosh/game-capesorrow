import { describe, expect, it } from 'vitest';
import {
  COLD_FILES,
  MOCK,
  MOCK_LEVELS,
  addAt,
  auditionPage,
  breathAt,
  parseColdArgs,
  rainStandIn,
  stepTimes,
  softCeiling,
} from '../lib/coldSoundsTool.mjs';
import { centroidHz, peakDb, rmsDb } from '../lib/measure.mjs';

describe('parseColdArgs', () => {
  it('writes to the lab disk by default, or to --out, at 48 kHz unless told', () => {
    expect(parseColdArgs([], { ENGINE_LAB: '/Volumes/Lab/' })).toEqual({ out: '/Volumes/Lab/sound/cold-open', rate: 48000 });
    expect(parseColdArgs(['--out', '/tmp/c', '--rate', '44100'], {})).toEqual({ out: '/tmp/c', rate: 44100 });
  });
  it('refuses what it cannot use', () => {
    expect(parseColdArgs([], {})).toEqual({ error: '--out is required when ENGINE_LAB is not set' });
    expect(parseColdArgs(['--rate'], {})).toEqual({ error: '--rate needs a value' });
    expect(parseColdArgs(['--out', 'd', '--rate', '9'], {})).toEqual({ error: '--rate needs a sample rate from 8000 to 192000' });
    expect(parseColdArgs(['--out', 'd', '--gap', '1'], {})).toEqual({ error: 'unknown argument "--gap"' });
  });
});

describe('the files', () => {
  it('names each sound once, the scene first', () => {
    const names = Object.values(COLD_FILES);
    expect(new Set(names).size).toBe(names.length);
    expect(names[0]).toBe('scene-mock.wav');
    for (const n of names) expect(n).toMatch(/^[a-z0-9-]+\.wav$/);
    expect(COLD_FILES.page).toBeUndefined();
  });
});

describe("the scene's timeline", () => {
  it('runs the beats in order, as the scene is built', () => {
    expect(MOCK.omen).toBe(15);
    expect(MOCK.appearances).toEqual([25, 53, 81]);
    expect(MOCK.lull).toBe(110);
    expect(MOCK.catch).toBe(114);
    expect(MOCK.cut).toBeCloseTo(114.35, 9);
    expect(MOCK.firstCreak).toBeGreaterThan(MOCK.omen);
    expect(MOCK.firstCreak).toBeLessThan(MOCK.appearances[0]);
    expect(MOCK.distances).toEqual([110, 80, 60]);
  });
  it('drops the rain stand-in 6 dB in the lull', () => {
    expect(20 * Math.log10(MOCK_LEVELS.rainLull / MOCK_LEVELS.rain)).toBeCloseTo(-6, 1);
  });
  it('puts the creak under the motif and each appearance louder than the last', () => {
    const c = MOCK_LEVELS.creak;
    for (let i = 1; i < c.length; i++) expect(c[i]).toBeGreaterThan(c[i - 1]);
  });
});

describe('stepTimes', () => {
  it('steps at the cadence between two times, the first at the start', () => {
    const t = stepTimes(0, 2, 2.5);
    expect(t).toEqual([0, 0.4, 0.8, 1.2, 1.6]);
    expect(stepTimes(5, 5, 3)).toEqual([]);
  });
});

describe('breathAt', () => {
  it('is settled before the first appearance, frightened after, and crossfades between', () => {
    expect(breathAt(10)).toEqual({ settled: 1, frightened: 0 });
    expect(breathAt(MOCK.appearances[0] + 5)).toEqual({ settled: 0, frightened: 1 });
    const mid = breathAt(MOCK.appearances[0] + 0.75);
    expect(mid.settled ** 2 + mid.frightened ** 2).toBeCloseTo(1, 6);
    expect(breathAt(MOCK.cut + 0.1)).toEqual({ settled: 0, frightened: 0 });
  });
});

describe('addAt', () => {
  it('adds a clip into a bus at a time, by a gain that may change, and stops at the bus\'s end', () => {
    const bus = new Float32Array(10);
    addAt(bus, Float32Array.from([1, 1, 1, 1]), 0.7, 10, 0.5);
    expect(Array.from(bus)).toEqual([0, 0, 0, 0, 0, 0, 0, 0.5, 0.5, 0.5]);
    const b2 = new Float32Array(4);
    addAt(b2, Float32Array.from([1, 1, 1, 1]), 0, 10, (t) => t * 10);
    expect(Array.from(b2)).toEqual([0, 1, 2, 3]);
  });
});

describe('softCeiling', () => {
  it('leaves what is under 0.7 and never passes 0.98', () => {
    const ch = Float32Array.from([0.5, -0.6, 3, -3]);
    softCeiling(ch);
    expect(ch[0]).toBe(0.5);
    expect(ch[1]).toBeCloseTo(-0.6, 6);
    expect(ch[2]).toBeLessThan(0.98);
    expect(ch[3]).toBeGreaterThan(-0.98);
  });
});

describe('rainStandIn', () => {
  it('is a steady, deterministic noise, different in each ear', () => {
    const a = rainStandIn(2, 8000, 1), b = rainStandIn(2, 8000, 1);
    expect(a.left.length).toBe(16000);
    expect(Array.from(a.left.slice(0, 50))).toEqual(Array.from(b.left.slice(0, 50)));
    expect(a.left[100]).not.toBe(a.right[100]);
    expect(rmsDb(a.left)).toBeGreaterThan(-25);
    expect(rmsDb(a.left)).toBeLessThan(-5);
  });
});

describe('measure', () => {
  it('reads a sine\'s level, peak and centroid', () => {
    const rate = 48000;
    const sine = Float32Array.from({ length: rate }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 1000 * i) / rate));
    expect(peakDb([sine])).toBeCloseTo(-6.02, 1);
    expect(rmsDb(sine)).toBeCloseTo(-9.03, 1);
    expect(centroidHz([sine], rate)).toBeGreaterThan(980);
    expect(centroidHz([sine], rate)).toBeLessThan(1020);
  });
});

describe('auditionPage', () => {
  const page = auditionPage({
    legend: [['0:00', 'arrival']],
    entries: [{ file: 'scene-mock.wav', title: 'The scene', lines: ['All of it.'], facts: '127 s' }, { file: 'a&b.wav', title: 'A <b>', lines: ['x'], facts: '' }],
    note: 'Rain is a stand-in.',
  });
  it('is a plain page: no script, no address off the disk, every path relative', () => {
    expect(page).toMatch(/^<!doctype html>/);
    expect(page).not.toMatch(/<script/i);
    expect(page).not.toMatch(/https?:/);
    for (const m of page.matchAll(/src="([^"]*)"/g)) expect(m[1]).not.toMatch(/^\//);
  });
  it('puts the scene first with its legend, and escapes what it is given', () => {
    expect(page.indexOf('scene-mock.wav')).toBeLessThan(page.indexOf('a&amp;b.wav'));
    expect(page).toContain('arrival');
    expect(page).toContain('A &lt;b&gt;');
    expect(page).toContain('Rain is a stand-in.');
  });
});
