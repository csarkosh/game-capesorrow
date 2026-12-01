import { describe, expect, it } from 'vitest';
import { encodeWav16 } from '../lib/wav.mjs';

const ascii = (buf, at, n) => buf.subarray(at, at + n).toString('ascii');

describe('encodeWav16', () => {
  it('writes a 16-bit PCM WAV header for the channels and rate', () => {
    const l = new Float32Array([0, 0.5, -0.5]), r = new Float32Array([1, -1, 0.25]);
    const wav = encodeWav16([l, r], 48000, { dither: false });
    expect(wav.length).toBe(44 + 3 * 2 * 2);
    expect(ascii(wav, 0, 4)).toBe('RIFF');
    expect(wav.readUInt32LE(4)).toBe(wav.length - 8);
    expect(ascii(wav, 8, 4)).toBe('WAVE');
    expect(ascii(wav, 12, 4)).toBe('fmt ');
    expect(wav.readUInt32LE(16)).toBe(16);
    expect(wav.readUInt16LE(20)).toBe(1);
    expect(wav.readUInt16LE(22)).toBe(2);
    expect(wav.readUInt32LE(24)).toBe(48000);
    expect(wav.readUInt32LE(28)).toBe(48000 * 4);
    expect(wav.readUInt16LE(32)).toBe(4);
    expect(wav.readUInt16LE(34)).toBe(16);
    expect(ascii(wav, 36, 4)).toBe('data');
    expect(wav.readUInt32LE(40)).toBe(12);
  });

  it('interleaves the channels and holds full scale without wrapping', () => {
    const l = new Float32Array([0, 0.5, -0.5, 2]), r = new Float32Array([1, -1, 0.25, -2]);
    const wav = encodeWav16([l, r], 44100, { dither: false });
    const got = [];
    for (let i = 44; i < wav.length; i += 2) got.push(wav.readInt16LE(i));
    expect(got).toEqual([0, 32767, 16384, -32767, -16383, 8192, 32767, -32767]);
  });

  it('dithers by at most a step either way, the same every time', () => {
    const quiet = new Float32Array(2000).fill(0.1);
    const a = encodeWav16([quiet], 48000), b = encodeWav16([quiet], 48000);
    expect(a.equals(b)).toBe(true);
    const exact = Math.round(0.1 * 32767);
    const values = new Set();
    for (let i = 44; i < a.length; i += 2) {
      const v = a.readInt16LE(i);
      expect(Math.abs(v - exact)).toBeLessThanOrEqual(1);
      values.add(v);
    }
    expect(values.size).toBeGreaterThan(1);
  });

  it('refuses channels of different lengths or none', () => {
    expect(() => encodeWav16([], 48000)).toThrow();
    expect(() => encodeWav16([new Float32Array(2), new Float32Array(3)], 48000)).toThrow();
  });
});
