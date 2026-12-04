import { describe, expect, it } from 'vitest';
import { MOTIF_FILES, SEQUENCE_ORDER, parseMotifArgs, sequence } from '../lib/motifTool.mjs';

describe('parseMotifArgs', () => {
  it('writes to the lab disk by default, or to --out, at 48 kHz unless told', () => {
    expect(parseMotifArgs([], { ENGINE_LAB: '/Volumes/Lab' })).toEqual({ out: '/Volumes/Lab/sound/motif', rate: 48000, gap: 10 });
    expect(parseMotifArgs(['--out', '/tmp/m', '--rate', '44100', '--gap', '8'], {})).toEqual({ out: '/tmp/m', rate: 44100, gap: 8 });
  });
  it('refuses what it cannot use', () => {
    expect(parseMotifArgs([], {})).toEqual({ error: '--out is required when ENGINE_LAB is not set' });
    expect(parseMotifArgs(['--out'], {})).toEqual({ error: '--out needs a value' });
    expect(parseMotifArgs(['--out', 'd', '--rate', 'fast'], {})).toEqual({ error: '--rate needs a sample rate from 8000 to 192000' });
    expect(parseMotifArgs(['--out', 'd', '--gap', '-1'], {})).toEqual({ error: '--gap needs seconds, 0 or more' });
    expect(parseMotifArgs(['--out', 'd', '--loud'], {})).toEqual({ error: 'unknown argument "--loud"' });
  });
});

describe('the files rendered', () => {
  it('names every variant once, and the sequence plays the omen then the five appearances', () => {
    expect(MOTIF_FILES).toEqual({
      omen: 'motif-omen.wav', a0: 'motif-a0.wav', a1: 'motif-a1.wav', a2: 'motif-a2.wav', a3: 'motif-a3.wav', a4: 'motif-a4.wav',
      fall: 'motif-fall.wav', catch: 'motif-catch.wav',
    });
    expect(SEQUENCE_ORDER).toEqual(['omen', 'a0', 'a1', 'a2', 'a3', 'a4']);
  });
});

describe('sequence', () => {
  const clip = (n, v, phraseEnd) => ({ left: new Float32Array(n).fill(v), right: new Float32Array(n).fill(-v), phraseEnd });

  it('starts each clip a gap after the last one\'s phrase ended, its tail ringing into the gap', () => {
    // Rate 10: clip one is 3 s long, its phrase over at 2 s; clip two begins 4 s after that.
    const s = sequence([clip(30, 0.25, 2), clip(20, 0.5, 1)], 10, 4, 0.5);
    expect(s.starts).toEqual([0.5, 6.5]);
    expect(s.left.length).toBe(85);
    expect(s.left[4]).toBe(0);
    expect(s.left[5]).toBe(0.25);
    expect(s.right[34]).toBe(-0.25);
    expect(s.left[35]).toBe(0);
    expect(s.left[65]).toBe(0.5);
    expect(s.left[84]).toBe(0.5);
  });

  it('adds where clips overlap, and never past 0.98', () => {
    const s = sequence([clip(30, 0.6, 1), clip(30, 0.6, 1)], 10, 0, 0);
    expect(s.starts).toEqual([0, 1]);
    expect(s.left[5]).toBeCloseTo(0.6, 6);
    expect(s.left[15]).toBeCloseTo(0.98, 6);
    expect(s.right[15]).toBeCloseTo(-0.98, 6);
  });
});
