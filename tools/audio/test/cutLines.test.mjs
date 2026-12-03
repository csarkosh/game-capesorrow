import { describe, expect, it, beforeAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeWav16 } from '../lib/wav.mjs';

const TOOL = new URL('../cutLines.py', import.meta.url).pathname;
const RATE = 44100;
const have = (cmd, arg) => spawnSync(cmd, [arg], { encoding: 'utf8' }).status === 0;
const READY = have('python3', '--version') && have('ffmpeg', '-version');

// A synthetic recording: four "sentences" (tones) with gaps of low noise, each gap holding one notch of true
// silence at a known place that is not the gap's middle. Times are a little inside each tone, as a transcript's are.
const SENTENCES = 4;
const TONE_S = 1.0;
const GAP_S = 0.6;
const NOTCH_S = 0.04;
const LEAD_S = 0.5;

function recording() {
  const total = Math.round((LEAD_S + SENTENCES * TONE_S + SENTENCES * GAP_S) * RATE);
  const x = new Float32Array(total);
  let a = 12345;
  const rand = () => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296) - 0.5;
  for (let i = 0; i < total; i++) x[i] = rand() * 0.02; // room tone
  const times = [];
  const notches = [];
  let t = LEAD_S;
  for (let s = 0; s < SENTENCES; s++) {
    const i0 = Math.round(t * RATE);
    const i1 = Math.round((t + TONE_S) * RATE);
    for (let i = i0; i < i1; i++) x[i] = 0.5 * Math.sin((2 * Math.PI * (300 + 80 * s) * i) / RATE);
    times.push({ sentence: `Sentence number ${s + 1}.`, start: t + 0.02, end: t + TONE_S - 0.02, paragraph_ends: s === 1 });
    // the notch sits 0.1 s before the next tone, not in the gap's middle
    const n0 = t + TONE_S + GAP_S - 0.1 - NOTCH_S;
    notches.push([n0, n0 + NOTCH_S]);
    for (let i = Math.round(n0 * RATE); i < Math.round((n0 + NOTCH_S) * RATE); i++) x[i] = 0;
    t += TONE_S + GAP_S;
  }
  return { wav: encodeWav16([x], RATE, { dither: false }), times, notches };
}

const decodeLength = (file) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 's16le', '-ac', '1', '-ar', String(RATE), '-'], { maxBuffer: 1 << 28 });
  return { samples: r.stdout.length / 2, pcm: new Int16Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length / 2) };
};
const run = (args) => spawnSync('python3', ['-I', TOOL, ...args], { encoding: 'utf8' });

describe.skipIf(!READY)('cutLines.py', () => {
  let dir, out, recPath, timesPath, notches, manifest, times;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'cutlines-'));
    out = join(dir, 'out');
    mkdirSync(out);
    const r = recording();
    notches = r.notches;
    times = r.times;
    recPath = join(dir, 'rec.wav');
    timesPath = join(dir, 'times.json');
    writeFileSync(recPath, r.wav);
    writeFileSync(timesPath, JSON.stringify(r.times));
    const res = run(['--recording', recPath, '--times', timesPath, '--out', out]);
    expect(res.status, res.stderr).toBe(0);
    manifest = JSON.parse(readFileSync(join(out, 'drivein.lines.json'), 'utf8'));
    return () => rmSync(dir, { recursive: true, force: true });
  });

  it('writes one mp3 per sentence and a manifest in the stated form', () => {
    expect(manifest).toHaveLength(SENTENCES);
    expect(readdirSync(out).sort()).toEqual(['drivein.01.mp3', 'drivein.02.mp3', 'drivein.03.mp3', 'drivein.04.mp3', 'drivein.lines.json']);
    manifest.forEach((m, i) => {
      expect(Object.keys(m).sort()).toEqual(['file', 'lead', 'paragraphEnds', 'seconds', 'sha256', 'tail']);
      expect(m.file).toBe(`drivein.0${i + 1}.mp3`);
      expect(m.paragraphEnds).toBe(i === 1);
      expect(m.sha256).toBe(createHash('sha256').update(readFileSync(join(out, m.file))).digest('hex'));
    });
  });

  it("states each file's real decoded length", () => {
    for (const m of manifest) {
      const { samples } = decodeLength(join(out, m.file));
      expect(Math.abs(samples / RATE - m.seconds)).toBeLessThan(0.0015);
    }
  });

  it('cuts at the quiet notch between sentences, so the files hold one tone each and span the gaps', () => {
    // Where file 0 starts in the recording: the tone's onset (at LEAD_S) is found in the file itself.
    const { pcm } = decodeLength(join(out, manifest[0].file));
    const onset = pcm.findIndex((v) => Math.abs(v) > 5000);
    let at = LEAD_S - onset / RATE;
    expect(at).toBeGreaterThanOrEqual(0);
    expect(at).toBeLessThan(LEAD_S);
    for (let i = 0; i < SENTENCES - 1; i++) {
      at += manifest[i].seconds; // the cut after sentence i, in the recording's time
      expect(at).toBeGreaterThan(notches[i][0] - 0.0015);
      expect(at).toBeLessThan(notches[i][1] + 0.0015);
    }
  });

  it('writes the quiet before the words and after them, from the times and the cut points', () => {
    manifest.forEach((m, i) => {
      const words = times[i].end - times[i].start;
      expect(Math.abs(m.lead + words + m.tail - m.seconds)).toBeLessThan(0.0025);
      if (i > 0) expect(Math.abs(m.lead - (times[i].start - (notches[i - 1][0] + NOTCH_S / 2)))).toBeLessThan(NOTCH_S / 2 + 0.002);
      if (i < SENTENCES - 1) expect(Math.abs(m.tail - (notches[i][0] + NOTCH_S / 2 - times[i].end))).toBeLessThan(NOTCH_S / 2 + 0.002);
      expect(m.lead).toBeGreaterThan(0);
      expect(m.tail).toBeGreaterThan(0);
    });
  });

  it('fades 5 ms at both ends even where the cut falls in loud sound, so no file starts or ends on a click', () => {
    // A steady tone with no quiet place at all: every cut lands in loud sound.
    const x = new Float32Array(3 * RATE);
    for (let i = 0; i < x.length; i++) x[i] = 0.6 * Math.sin((2 * Math.PI * 441 * i) / RATE + 0.7);
    const rec = join(dir, 'tone.wav');
    const times = join(dir, 'tone.json');
    const loud = join(dir, 'loud');
    writeFileSync(rec, encodeWav16([x], RATE, { dither: false }));
    writeFileSync(times, JSON.stringify([
      { sentence: 'One.', start: 0.3, end: 1.0, paragraph_ends: false },
      { sentence: 'Two.', start: 1.05, end: 2.5, paragraph_ends: false },
    ]));
    const res = run(['--recording', rec, '--times', times, '--out', loud]);
    expect(res.status, res.stderr).toBe(0);
    for (const name of ['drivein.01.mp3', 'drivein.02.mp3']) {
      const { pcm } = decodeLength(join(loud, name));
      const peak = (from, to) => Math.max(...Array.from(pcm.slice(from, to), Math.abs));
      expect(peak(0, 3)).toBeLessThan(1500);
      expect(peak(pcm.length - 3, pcm.length)).toBeLessThan(1500);
      expect(peak(Math.round(0.02 * RATE), Math.round(0.04 * RATE))).toBeGreaterThan(5000);
      expect(peak(pcm.length - Math.round(0.04 * RATE), pcm.length - Math.round(0.02 * RATE))).toBeGreaterThan(5000);
    }
  });

  it('writes mono files', () => {
    const r = spawnSync('ffmpeg', ['-hide_banner', '-i', join(out, manifest[0].file)], { encoding: 'utf8' });
    expect(r.stderr).toMatch(/mono/);
    expect(r.stderr).toMatch(/Audio: mp3/);
  });

  it('--check passes on what it wrote and fails on a changed or missing file', () => {
    expect(run(['--check', '--out', out]).status).toBe(0);
    const bytes = readFileSync(join(out, 'drivein.02.mp3'));
    writeFileSync(join(out, 'drivein.02.mp3'), Buffer.concat([bytes, Buffer.from([0])]));
    const bad = run(['--check', '--out', out]);
    expect(bad.status).toBe(1);
    expect(bad.stdout + bad.stderr).toMatch(/drivein\.02\.mp3/);
    writeFileSync(join(out, 'drivein.02.mp3'), bytes);
    expect(run(['--check', '--out', out]).status).toBe(0);
    rmSync(join(out, 'drivein.04.mp3'));
    expect(run(['--check', '--out', out]).status).toBe(1);
  });

  it('--check says so, and fails, where there is no manifest', () => {
    const empty = join(dir, 'empty');
    mkdirSync(empty);
    const r = run(['--check', '--out', empty]);
    expect(r.status).toBe(1);
    expect(r.stdout + r.stderr).toMatch(/no manifest/);
  });

  it('refuses times that are out of order or past the recording', () => {
    const bad = join(dir, 'bad.json');
    writeFileSync(bad, JSON.stringify([{ sentence: 'a.', start: 5, end: 4, paragraph_ends: false }]));
    expect(run(['--recording', recPath, '--times', bad, '--out', join(dir, 'x')]).status).not.toBe(0);
    writeFileSync(bad, JSON.stringify([{ sentence: 'a.', start: 1, end: 999, paragraph_ends: false }]));
    expect(run(['--recording', recPath, '--times', bad, '--out', join(dir, 'x')]).status).not.toBe(0);
  });
});
