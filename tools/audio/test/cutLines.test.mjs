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
      expect(Object.keys(m).sort()).toEqual(['file', 'id', 'lead', 'paragraphEnds', 'seconds', 'sha256', 'tail']);
      expect(m.file).toBe(`drivein.0${i + 1}.mp3`);
      expect(m.id).toBe(`detective.0${i + 1}`);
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

  it('--prefix writes <prefix>.NN.mp3 and <prefix>.lines.json with her ids, and leaves the drive in files in the folder alone', () => {
    const shared = join(dir, 'shared');
    mkdirSync(shared);
    expect(run(['--recording', recPath, '--times', timesPath, '--out', shared]).status).toBe(0);
    const before = readdirSync(shared).sort().map((n) => [n, createHash('sha256').update(readFileSync(join(shared, n))).digest('hex')]);
    const res = run(['--recording', recPath, '--times', timesPath, '--out', shared, '--prefix', 'coldline']);
    expect(res.status, res.stderr).toBe(0);
    expect(readdirSync(shared).sort()).toEqual([
      'coldline.01.mp3', 'coldline.02.mp3', 'coldline.03.mp3', 'coldline.04.mp3', 'coldline.lines.json',
      'drivein.01.mp3', 'drivein.02.mp3', 'drivein.03.mp3', 'drivein.04.mp3', 'drivein.lines.json',
    ]);
    const cold = JSON.parse(readFileSync(join(shared, 'coldline.lines.json'), 'utf8'));
    expect(cold.map((m) => [m.file, m.id])).toEqual([1, 2, 3, 4].map((n) => [`coldline.0${n}.mp3`, `her.0${n}`]));
    const after = readdirSync(shared).sort().filter((n) => n.startsWith('drivein.')).map((n) => [n, createHash('sha256').update(readFileSync(join(shared, n))).digest('hex')]);
    expect(after).toEqual(before);
    expect(run(['--check', '--out', shared]).status).toBe(0);
    expect(run(['--check', '--out', shared, '--prefix', 'coldline']).status).toBe(0);
  });

  it('--check fails on an entry with no id or the wrong one', () => {
    const own = join(dir, 'ids');
    mkdirSync(own);
    expect(run(['--recording', recPath, '--times', timesPath, '--out', own]).status).toBe(0);
    const path = join(own, 'drivein.lines.json');
    const good = readFileSync(path, 'utf8');
    const entries = JSON.parse(good);
    delete entries[1].id;
    writeFileSync(path, JSON.stringify(entries));
    const r = run(['--check', '--out', own]);
    expect(r.status).toBe(1);
    expect(r.stdout + r.stderr).toMatch(/drivein\.02\.mp3.*id/);
    writeFileSync(path, good);
    expect(run(['--check', '--out', own]).status).toBe(0);
  });
});

// Ready-made files, one a line: each is re-encoded as it stands, and its lead and tail are measured from its sound.
describe.skipIf(!READY)('cutLines.py --files', () => {
  const LEADS = [0.30, 0.05, 0.60];
  const TAILS = [0.20, 0.45, 0.10];
  const BODY = [1.2, 0.7, 0.4];
  let dir, out, inputs, manifest;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'cutlines-files-'));
    out = join(dir, 'out');
    inputs = LEADS.map((lead, i) => {
      const total = Math.round((lead + BODY[i] + TAILS[i]) * RATE);
      const x = new Float32Array(total);
      let a = 777 + i;
      for (let k = 0; k < total; k++) x[k] = (((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296) - 0.5) * 0.002; // room tone
      const from = Math.round(lead * RATE);
      const to = Math.round((lead + BODY[i]) * RATE);
      for (let k = from; k < to; k++) x[k] = 0.5 * Math.sin((2 * Math.PI * (330 + 90 * i) * k) / RATE);
      const path = join(dir, `ready-${i}.wav`);
      writeFileSync(path, encodeWav16([x], RATE, { dither: false }));
      return path;
    });
    const res = run(['--files', ...inputs, '--out', out, '--prefix', 'coldline']);
    expect(res.status, res.stderr).toBe(0);
    manifest = JSON.parse(readFileSync(join(out, 'coldline.lines.json'), 'utf8'));
    return () => rmSync(dir, { recursive: true, force: true });
  });

  it('writes one mono 44.1 kHz 128 kbit/s mp3 a file, in the order given, and a manifest with her ids', () => {
    expect(readdirSync(out).sort()).toEqual(['coldline.01.mp3', 'coldline.02.mp3', 'coldline.03.mp3', 'coldline.lines.json']);
    manifest.forEach((m, i) => {
      expect(Object.keys(m).sort()).toEqual(['file', 'id', 'lead', 'paragraphEnds', 'seconds', 'sha256', 'tail', 'voiced']);
      expect(m.file).toBe(`coldline.0${i + 1}.mp3`);
      expect(m.id).toBe(`her.0${i + 1}`);
      expect(m.paragraphEnds).toBe(false);
      expect(m.sha256).toBe(createHash('sha256').update(readFileSync(join(out, m.file))).digest('hex'));
      const info = spawnSync('ffmpeg', ['-hide_banner', '-i', join(out, m.file)], { encoding: 'utf8' }).stderr;
      expect(info).toMatch(/Audio: mp3.*44100 Hz, mono.*128 kb\/s/);
    });
  });

  it("keeps each file's own length and measures the quiet before its first sound and after its last", () => {
    manifest.forEach((m, i) => {
      expect(Math.abs(m.seconds - (LEADS[i] + BODY[i] + TAILS[i]))).toBeLessThan(0.06);
      expect(Math.abs(m.lead - LEADS[i])).toBeLessThan(0.02);
      expect(Math.abs(m.tail - TAILS[i])).toBeLessThan(0.02);
      const { samples } = decodeLength(join(out, m.file));
      expect(Math.abs(samples / RATE - m.seconds)).toBeLessThan(0.0015);
    });
  });

  it("says where each file's clear voice ends (`voiced`: its last 10 ms over an eighth of its peak), before a ring under it", () => {
    manifest.forEach((m, i) => {
      expect(Math.abs(m.voiced - (LEADS[i] + BODY[i])), m.file).toBeLessThan(0.02);
    });
    // A voice that rings on in a room: its words end where it falls under an eighth of its peak, its sound where it falls under 2 %.
    const total = Math.round(2 * RATE);
    const x = new Float32Array(total);
    for (let k = 0; k < Math.round(1 * RATE); k++) x[k] = 0.5 * Math.sin((2 * Math.PI * 300 * k) / RATE);
    for (let k = Math.round(1 * RATE); k < Math.round(1.6 * RATE); k++) x[k] = 0.04 * Math.sin((2 * Math.PI * 300 * k) / RATE);
    const ring = join(dir, 'ring.wav');
    writeFileSync(ring, encodeWav16([x], RATE, { dither: false }));
    const at = join(dir, 'ring-out');
    expect(run(['--files', ring, '--out', at, '--prefix', 'coldvoice']).status).toBe(0);
    const [r] = JSON.parse(readFileSync(join(at, 'coldvoice.lines.json'), 'utf8'));
    expect(Math.abs(r.voiced - 1)).toBeLessThan(0.02);
    expect(Math.abs(r.seconds - r.tail - 1.6)).toBeLessThan(0.02);
  });

  it('carries no tag, and --check passes', () => {
    for (const m of manifest) {
      const bytes = readFileSync(join(out, m.file));
      expect(bytes.subarray(0, 3).toString('latin1')).not.toBe('ID3');
      expect(bytes.subarray(bytes.length - 128, bytes.length - 125).toString('latin1')).not.toBe('TAG');
    }
    const r = run(['--check', '--out', out, '--prefix', 'coldline']);
    expect(r.status, r.stdout + r.stderr).toBe(0);
  });

  it("names the creature's set (coldvoice) with its own ids, monster.NN, beside hers in the same folder", () => {
    const res = run(['--files', inputs[0], inputs[1], '--out', out, '--prefix', 'coldvoice']);
    expect(res.status, res.stderr).toBe(0);
    const voice = JSON.parse(readFileSync(join(out, 'coldvoice.lines.json'), 'utf8'));
    expect(voice.map((m) => [m.file, m.id])).toEqual([['coldvoice.01.mp3', 'monster.01'], ['coldvoice.02.mp3', 'monster.02']]);
    expect(run(['--check', '--out', out, '--prefix', 'coldvoice']).status).toBe(0);
    // Hers are left as they were.
    expect(run(['--check', '--out', out, '--prefix', 'coldline']).status).toBe(0);
  });

  it('refuses a missing file, and --files with --recording', () => {
    expect(run(['--files', join(dir, 'nope.wav'), '--out', join(dir, 'y'), '--prefix', 'coldline']).status).not.toBe(0);
    expect(run(['--files', inputs[0], '--recording', inputs[0], '--out', join(dir, 'y')]).status).not.toBe(0);
  });
});

// The quiet gaps of one file, and where the sound after each begins: how a line's inner marks are found.
describe.skipIf(!READY)('cutLines.py --gaps', () => {
  it('lists each quiet gap of a file with the quietest point in it and the onset after it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cutlines-gaps-'));
    try {
      const x = new Float32Array(Math.round(4 * RATE));
      for (const [a, b] of [[0.2, 0.9], [1.7, 2.4], [3.2, 3.8]]) {
        for (let k = Math.round(a * RATE); k < Math.round(b * RATE); k++) x[k] = 0.5 * Math.sin((2 * Math.PI * 300 * k) / RATE);
      }
      const path = join(dir, 'gaps.wav');
      writeFileSync(path, encodeWav16([x], RATE, { dither: false }));
      const r = run(['--gaps', path]);
      expect(r.status, r.stderr).toBe(0);
      const rows = JSON.parse(r.stdout);
      expect(rows.map((g) => [Math.round(g.from * 10) / 10, Math.round(g.to * 10) / 10])).toEqual([[0.9, 1.7], [2.4, 3.2]]);
      expect(rows.map((g) => Math.round(g.onset * 20) / 20)).toEqual([1.7, 3.2]);
      for (const g of rows) { expect(g.quietest).toBeGreaterThan(g.from); expect(g.quietest).toBeLessThan(g.to); }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
