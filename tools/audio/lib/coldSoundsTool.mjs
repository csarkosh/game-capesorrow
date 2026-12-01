// The pure parts of `tools/audio/coldSounds.mjs`: its arguments, the files it writes, the scene's timeline and levels for the mock, the
// mixing arithmetic, the rain's stand-in, and the plain page that plays the files.

export const COLD_USAGE = 'Usage: node tools/audio/coldSounds.mjs [--out <dir>] [--rate <Hz>]';

/** Each file, the scene's first. */
export const COLD_FILES = Object.freeze({
  scene: 'scene-mock.wav',
  walkDry: 'steps-walk-dry.wav',
  walkEcho: 'steps-walk-echo.wav',
  sprintDry: 'steps-sprint-dry.wav',
  sprintEcho: 'steps-sprint-echo.wav',
  breathSettled: 'breath-settled.wav',
  breathFrightened: 'breath-frightened.wav',
  creaks: 'creaks-far-to-near.wav',
  gutter: 'gutter-loop.wav',
  sting: 'sting.wav',
});
/** The page that plays them. */
export const PAGE_FILE = 'audition.html';

/**
 * `{ out, rate }` from the arguments after the script's name, or `{ error }`. `--out` defaults to `sound/cold-open` on the lab disk
 * (`ENGINE_LAB`); `--rate` is the files' sample rate (48000).
 */
export function parseColdArgs(argv, env) {
  let out = env.ENGINE_LAB ? `${env.ENGINE_LAB.replace(/\/+$/, '')}/sound/cold-open` : null;
  let rate = 48000;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg !== '--out' && arg !== '--rate') return { error: `unknown argument ${JSON.stringify(arg)}` };
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) return { error: `${arg} needs a value` };
    i++;
    if (arg === '--out') out = value;
    else {
      if (!/^\d+$/.test(value) || Number(value) < 8000 || Number(value) > 192000) return { error: '--rate needs a sample rate from 8000 to 192000' };
      rate = Number(value);
    }
  }
  if (out === null) return { error: '--out is required when ENGINE_LAB is not set' };
  return { out, rate };
}

/**
 * The scene's timetable as built, seconds: the omen, the first creak just after it, the appearances (and how far each is, m), the lull,
 * the catch's chord struck, the cut on the hit, the silence after the hit and the fall under the title card. The player runs at the walk
 * (5.25 m/s) until the first appearance and sprints (7 m/s) from it.
 */
export const MOCK = Object.freeze({
  stepsFrom: 0.3,
  omen: 15,
  firstCreak: 15.5,
  omenDistance: 160,
  appearances: Object.freeze([25, 53, 81]),
  distances: Object.freeze([110, 80, 60]),
  lull: 110,
  catch: 114,
  cut: 114.35,
  afterHit: 1,
  /** The breath's crossfade from settled to frightened, and the rain's drop into the lull, seconds. */
  breathFade: 1.5,
  lullFade: 1.5,
  /** The gutter: full for this long, then gone by `gutterGone` as the player moves off. */
  gutterHeld: 3,
  gutterGone: 16,
  /** Where the creature is heard, -1 left to 1 right: the omen ahead and to one side, then each appearance. */
  creakPans: Object.freeze([0.55, -0.3, 0.25, -0.15]),
});

const fromDb = (db) => 10 ** (db / 20);

/**
 * The mock's gains, linear, by ear's proxy (the levels they give are measured and printed by the tool): the rain stand-in a bed under
 * everything and 6 dB down in the lull; the gutter near at the start; the steps and breath close and dry; the creak under the motif at
 * each beat (the omen's, then each appearance's, louder as it nears); the motif at its own levels; the sting's riser under the catch
 * chord and the hit the loudest thing in the scene.
 */
export const MOCK_LEVELS = Object.freeze({
  rain: fromDb(-21),
  rainLull: fromDb(-27),
  gutter: fromDb(-6),
  steps: fromDb(-7),
  breath: fromDb(-5),
  creak: Object.freeze([fromDb(-6.9), fromDb(-6.4), fromDb(-4.8), fromDb(-2.4)]),
  motif: 1,
  riser: fromDb(-6),
  hit: fromDb(-0.5),
});

/** Step times from `from` to before `to` at `cadence` steps a second, the first at `from`. */
export function stepTimes(from, to, cadence) {
  const out = [];
  for (let k = 0; ; k++) {
    const t = from + k / cadence;
    if (t >= to) return out;
    out.push(t);
  }
}

/** How much of each breath loop sounds at `t`: settled until the first appearance, an equal-power crossfade, frightened until the cut. */
export function breathAt(t) {
  if (t >= MOCK.cut) return { settled: 0, frightened: 0 };
  const u = (t - MOCK.appearances[0]) / MOCK.breathFade;
  if (u <= 0) return { settled: 1, frightened: 0 };
  if (u >= 1) return { settled: 0, frightened: 1 };
  return { settled: Math.cos((Math.PI / 2) * u), frightened: Math.sin((Math.PI / 2) * u) };
}

/** Adds `clip` into `bus` from `at` seconds, times `gain` (a number, or a function of the bus's time in seconds), up to the bus's end. */
export function addAt(bus, clip, at, rate, gain) {
  const start = Math.round(at * rate);
  const end = Math.min(bus.length, start + clip.length);
  if (typeof gain === 'number') {
    for (let i = Math.max(0, start); i < end; i++) bus[i] += clip[i - start] * gain;
  } else {
    for (let i = Math.max(0, start); i < end; i++) bus[i] += clip[i - start] * gain(i / rate);
  }
}

/** The mix's ceiling: unchanged up to 0.7, then bent toward 0.98 and never past it (as the instruments' own). */
export function softCeiling(ch) {
  const knee = 0.7, room = 0.979 - knee;
  for (let i = 0; i < ch.length; i++) {
    const a = Math.abs(ch[i]);
    if (a > knee) ch[i] = Math.sign(ch[i]) * (knee + room * Math.tanh((a - knee) / room));
  }
}

/** A small seeded generator (mulberry32). */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A stand-in for the engine's rain, which is not rendered here: pink noise (Paul Kellet's filter), a little darkened, independent in each
 * ear, about -14 dB RMS. Only so the mock has a bed to sit the scene's sounds in; it is not the rain the scene plays.
 */
export function rainStandIn(seconds, rate, seed = 0x7a1) {
  const n = Math.round(seconds * rate);
  const out = [];
  for (const side of [0, 1]) {
    const rand = seeded(seed * 2 + side);
    const ch = new Float32Array(n);
    let b0 = 0, b1 = 0, b2 = 0, lp = 0;
    const a = 1 - Math.exp((-2 * Math.PI * Math.min(7000, 0.45 * rate)) / rate);
    for (let i = 0; i < n; i++) {
      const w = 2 * rand() - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      const pink = (b0 + b1 + b2 + w * 0.1848) * 0.17;
      lp += a * (pink - lp);
      ch[i] = lp;
    }
    out.push(ch);
  }
  return { left: out[0], right: out[1] };
}

const escape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * The page that plays the files: plain, dark, no script and nothing off the disk. The first entry is the scene, with the legend of what
 * happens when under it; then each sound with a line or two in a listener's words and its measured facts.
 *
 * @param {{ legend: [string, string][], entries: { file: string, title: string, lines: string[], facts: string }[], note: string }} page
 */
export function auditionPage({ legend, entries, note }) {
  const entry = (e, withLegend) => `
  <section>
    <h2>${escape(e.title)}</h2>
    ${e.lines.map((l) => `<p>${escape(l)}</p>`).join('\n    ')}
    <audio controls preload="none" src="${escape(e.file)}"></audio>
    <p class="facts">${escape(e.file)}${e.facts ? ` · ${escape(e.facts)}` : ''}</p>${
      withLegend
        ? `
    <table>
      ${legend.map(([t, what]) => `<tr><td>${escape(t)}</td><td>${escape(what)}</td></tr>`).join('\n      ')}
    </table>
    <p class="note">${escape(note)}</p>`
        : ''
    }
  </section>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Cold open sounds</title>
<style>
  :root { color-scheme: dark; }
  body { background: #101214; color: #d8dcdf; font: 16px/1.5 system-ui, sans-serif; margin: 0 auto; max-width: 46rem; padding: 1.5rem 1rem 4rem; }
  h1 { font-weight: 600; font-size: 1.4rem; margin: 0 0 1.5rem; }
  h2 { font-weight: 600; font-size: 1.05rem; margin: 0 0 0.4rem; }
  section { border-top: 1px solid #2a2f33; padding: 1.1rem 0; }
  p { margin: 0.2rem 0; }
  audio { width: 100%; margin: 0.6rem 0 0.2rem; }
  .facts, .note { color: #8b949a; font-size: 0.85rem; }
  table { border-collapse: collapse; margin-top: 0.6rem; font-size: 0.92rem; }
  td { padding: 0.15rem 0.9rem 0.15rem 0; vertical-align: top; }
  td:first-child { color: #8b949a; font-variant-numeric: tabular-nums; white-space: nowrap; }
</style>
</head>
<body>
<h1>Cold open sounds</h1>${entries.map((e, k) => entry(e, k === 0)).join('')}
</body>
</html>
`;
}
