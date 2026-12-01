// Renders the cold open's synthesized sounds to 16-bit WAV files, with a two-minute mock of the scene's sound and a plain page to play
// them from:
//
//   node tools/audio/coldSounds.mjs [--out <dir>] [--rate <Hz>]
//
// The files go to `sound/cold-open` on the lab disk (`ENGINE_LAB`) unless `--out` says otherwise (the names are `COLD_FILES` and
// `PAGE_FILE` in `lib/coldSoundsTool.mjs`). The samples are the game's own (`client/src/game/coldOpen/sound/` and the motif's
// `motifVoice.ts`), read straight from their TypeScript by Node's type stripping: a resolve hook maps the client's `./x.js` imports to the
// `./x.ts` beside them. It prints each file's length, peak, loudness and spectral centre, the mock's levels, and what each instrument costs
// to render at 48 kHz (its first render, as a page would pay it, and the best of three after).
import { mkdirSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import {
  COLD_FILES,
  COLD_USAGE,
  MOCK,
  MOCK_LEVELS,
  PAGE_FILE,
  addAt,
  auditionPage,
  breathAt,
  mixPeak,
  parseColdArgs,
  rainStandIn,
  stepTimes,
} from './lib/coldSoundsTool.mjs';
import { centroidHz, peakDb, rmsDbOf } from './lib/measure.mjs';
import { encodeWav16 } from './lib/wav.mjs';

registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (err) {
      if (/^\.\.?\//.test(specifier) && specifier.endsWith('.js')) return next(`${specifier.slice(0, -3)}.ts`, context);
      throw err;
    }
  },
});

const args = parseColdArgs(process.argv.slice(2), process.env);
if ('error' in args) {
  console.error(`${args.error}\n${COLD_USAGE}`);
  process.exit(2);
}

const here = new URL('../../client/src/game/coldOpen/', import.meta.url);
const load = (path) => import(new URL(path, here).href);
const { STEP_VARIANTS, SPRINT_SPEED, WALK_SPEED, renderStep, stepOrder, stepWeight, stepsPerSecond } = await load('sound/steps.ts');
const { streetEcho, streetEchoIR } = await load('sound/echo.ts');
const { renderBreath } = await load('sound/breath.ts');
const { CREAK_VARIANTS, creakNearness, renderCreak } = await load('sound/creak.ts');
const { renderGutter } = await load('sound/gutter.ts');
const { HIT_LENGTH, renderHit, renderRiser } = await load('sound/sting.ts');
const { motifScore } = await load('motif.ts');
const { renderMotif } = await load('motifVoice.ts');
const { MOTIF_CUT } = await load('motifSound.ts');

const R = args.rate;
const FEET = ['left', 'right'];
/** The five creaks, far to near: the omen's and the ladder of appearances (110, 80, 60 and 45 m). */
const CREAK_DISTANCES = [MOCK.omenDistance, ...MOCK.distances, 45];

// ---- What each instrument costs at 48 kHz: the first render (as a page pays it while the scene loads) and the best of three after.
const timings = [];
function time(name, what, fn) {
  const t0 = performance.now();
  fn();
  const first = performance.now() - t0;
  let best = Infinity;
  for (let k = 0; k < 3; k++) {
    const t = performance.now();
    fn();
    best = Math.min(best, performance.now() - t);
  }
  timings.push({ name, what, first, best });
}
time('steps', `${STEP_VARIANTS} variants x 2 feet x the walk's and the sprint's weight`, () => {
  for (let v = 0; v < STEP_VARIANTS; v++) for (const foot of FEET) for (const weight of [0, 1]) renderStep({ variant: v, foot, weight }, 48000);
});
time('echo', 'the impulse response', () => streetEchoIR(48000));
time('breath settled', 'one loop', () => renderBreath('settled', 48000));
time('breath frightened', 'one loop', () => renderBreath('frightened', 48000));
time('creak', `${CREAK_VARIANTS} variants at their distances`, () => {
  for (let v = 0; v < CREAK_VARIANTS; v++) renderCreak({ variant: v, nearness: creakNearness(CREAK_DISTANCES[v]) }, 48000);
});
time('gutter', 'the 10 s loop', () => renderGutter(48000));
time('sting', 'the riser and the hit', () => {
  renderRiser(48000);
  renderHit(48000);
});

// ---- Helpers.
const silence = (seconds) => new Float32Array(Math.round(seconds * R));
const stereoBus = (seconds) => ({ left: silence(seconds), right: silence(seconds), sampleRate: R });
const place = (bus, clip, at, gain) => {
  addAt(bus.left, clip.left, at, R, gain);
  addAt(bus.right, clip.right, at, R, gain);
};
/** A clip placed in the field (-1 left to 1 right) by balance, keeping its own width. */
const placePanned = (bus, clip, at, gain, pan) => {
  const angle = ((pan + 1) * Math.PI) / 4;
  addAt(bus.left, clip.left, at, R, typeof gain === 'number' ? gain * Math.cos(angle) * Math.SQRT2 : (t) => gain(t) * Math.cos(angle) * Math.SQRT2);
  addAt(bus.right, clip.right, at, R, typeof gain === 'number' ? gain * Math.sin(angle) * Math.SQRT2 : (t) => gain(t) * Math.sin(angle) * Math.SQRT2);
};
const facts = (s) => {
  const seconds = s.left.length / R;
  return { seconds, peak: peakDb([s.left, s.right]), rms: rmsDbOf([s.left, s.right]), centroid: centroidHz([s.left, s.right], R) };
};
const describe = (f) => `${f.seconds.toFixed(2)} s, peak ${f.peak.toFixed(1)} dBFS, RMS ${f.rms.toFixed(1)} dBFS, centre ${Math.round(f.centroid)} Hz`;
const written = new Map();
function write(key, s) {
  const file = join(args.out, COLD_FILES[key]);
  writeFileSync(file, encodeWav16([s.left, s.right], R));
  const f = facts(s);
  written.set(key, f);
  console.log(`${file}: ${describe(f)}`);
}
/** A loop played `times` through. */
const twice = (s, times = 2) => {
  const n = s.left.length;
  const out = { left: new Float32Array(n * times), right: new Float32Array(n * times), sampleRate: R };
  for (let k = 0; k < times; k++) {
    out.left.set(s.left, k * n);
    out.right.set(s.right, k * n);
  }
  return out;
};

mkdirSync(args.out, { recursive: true });

// ---- The steps: a run of sixteen at a weight, each foot in turn, the variants never twice running; dry and with the street's echo.
function stepRun(weight, speed, count = 16) {
  const cadence = stepsPerSecond(speed);
  const order = stepOrder(count);
  const bus = stereoBus(0.2 + count / cadence + 0.4);
  stepTimes(0.2, 0.2 + count / cadence - 1e-9, cadence).forEach((t, k) => place(bus, renderStep({ variant: order[k], foot: FEET[k % 2], weight }, R), t, 1));
  return bus;
}
const walkRun = stepRun(stepWeight(WALK_SPEED), WALK_SPEED);
const sprintRun = stepRun(stepWeight(SPRINT_SPEED), SPRINT_SPEED);
write('walkDry', walkRun);
write('walkEcho', streetEcho(walkRun));
write('sprintDry', sprintRun);
write('sprintEcho', streetEcho(sprintRun));

// ---- The breaths, each loop twice through, so the seam is heard.
const settled = renderBreath('settled', R), frightened = renderBreath('frightened', R);
write('breathSettled', twice(settled));
write('breathFrightened', twice(frightened));

// ---- The five creaks far to near, at their own level (the scene's distance gain is not applied), 1.5 s apart.
const creaks = CREAK_DISTANCES.map((d, v) => renderCreak({ variant: v, nearness: creakNearness(d) }, R));
{
  const gap = 1.5;
  const total = creaks.reduce((s, c) => s + c.left.length / R + gap, 0.3);
  const bus = stereoBus(total);
  let at = 0.3;
  for (const c of creaks) {
    place(bus, c, at, 1);
    at += c.left.length / R + gap;
  }
  write('creaks', bus);
}

// ---- The gutter, twice through.
const gutter = renderGutter(R);
write('gutter', twice(gutter));

// ---- The sting: the riser into the hit.
const riser = renderRiser(R), hit = renderHit(R);
{
  const bus = stereoBus(0.3 + riser.left.length / R + hit.left.length / R + 0.5);
  place(bus, riser, 0.3, 1);
  place(bus, hit, 0.3 + riser.left.length / R, 1);
  write('sting', bus);
}

// ---- The scene's mock.
const motif = (variant) => {
  const score = motifScore(variant);
  return { s: renderMotif(score, R), score };
};
const fallAt = MOCK.cut + HIT_LENGTH + MOCK.afterHit;
const fall = motif('fall');
const total = fallAt + fall.s.left.length / R;
const mix = stereoBus(total);
const levels = [];
const level = (what, clip, gain, from = 0, to = clip.left.length) => {
  levels.push({ what, rms: rmsDbOf([clip.left, clip.right], from, to) + 20 * Math.log10(gain), peak: peakDb([clip.left, clip.right]) + 20 * Math.log10(gain) });
};
/** Gone over `MOTIF_CUT` from `at`: the cut to black. */
const cutAt = (at) => (t) => (t < at ? 1 : t < at + MOTIF_CUT ? 1 - (t - at) / MOTIF_CUT : 0);

// The rain's stand-in: throughout, 6 dB down into the lull, gone on the cut.
{
  const rain = rainStandIn(MOCK.cut + MOTIF_CUT, R);
  const cut = cutAt(MOCK.cut);
  const gain = (t) => {
    const u = Math.min(1, Math.max(0, (t - MOCK.lull) / MOCK.lullFade));
    return (MOCK_LEVELS.rain + (MOCK_LEVELS.rainLull - MOCK_LEVELS.rain) * u) * cut(t);
  };
  place(mix, rain, 0, gain);
  level('rain stand-in (walk)', rain, MOCK_LEVELS.rain, 0, Math.round(MOCK.lull * R));
  level('rain stand-in (lull)', rain, MOCK_LEVELS.rainLull, Math.round((MOCK.lull + MOCK.lullFade) * R), Math.round(MOCK.cut * R));
}
// The gutter near the start, left behind.
{
  const gain = (t) => {
    if (t <= MOCK.gutterHeld) return MOCK_LEVELS.gutter;
    const u = Math.min(1, (t - MOCK.gutterHeld) / (MOCK.gutterGone - MOCK.gutterHeld));
    return MOCK_LEVELS.gutter * (1 - u) ** 2;
  };
  for (let at = 0; at < MOCK.gutterGone; at += gutter.left.length / R) place(mix, gutter, at, gain);
  level('gutter (at the start)', gutter, MOCK_LEVELS.gutter);
}
// The steps with the street's echo: the walk's run until the first appearance, a sprint from it, stopping at the lull.
{
  const first = MOCK.appearances[0];
  const times = [
    ...stepTimes(MOCK.stepsFrom, first, stepsPerSecond(WALK_SPEED)).map((t) => ({ t, w: stepWeight(WALK_SPEED) })),
    ...stepTimes(first, MOCK.lull, stepsPerSecond(SPRINT_SPEED)).map((t) => ({ t, w: stepWeight(SPRINT_SPEED) })),
  ];
  const order = stepOrder(times.length);
  const dry = stereoBus(MOCK.lull + 0.5);
  times.forEach(({ t, w }, k) => place(dry, renderStep({ variant: order[k], foot: FEET[k % 2], weight: w }, R), t, 1));
  const wet = streetEcho(dry);
  place(mix, wet, 0, MOCK_LEVELS.steps);
  level('steps with echo (walk)', wet, MOCK_LEVELS.steps, 0, Math.round(first * R));
  level('steps with echo (sprint)', wet, MOCK_LEVELS.steps, Math.round(first * R), Math.round(MOCK.lull * R));
}
// The breath: settled, frightened from the first appearance, until the cut.
{
  const cut = cutAt(MOCK.cut);
  for (const [loop, key, until] of [[settled, 'settled', MOCK.appearances[0] + MOCK.breathFade], [frightened, 'frightened', MOCK.cut + MOTIF_CUT]]) {
    const from = key === 'settled' ? 0 : MOCK.appearances[0];
    for (let at = from; at < until; at += loop.left.length / R) place(mix, loop, at, (t) => MOCK_LEVELS.breath * breathAt(t)[key] * cut(t));
    level(`breath ${key}`, loop, MOCK_LEVELS.breath);
  }
}
// The motif: the omen, each appearance's phrase, the catch's chord cut on the hit, and the fall under the title card.
{
  const omen = motif('omen');
  place(mix, omen.s, MOCK.omen, MOCK_LEVELS.motif);
  level('motif omen (its phrase)', omen.s, MOCK_LEVELS.motif, 0, Math.round(omen.score.end * R));
  ['a0', 'a1', 'a2'].forEach((v, k) => {
    const m = motif(v);
    place(mix, m.s, MOCK.appearances[k], MOCK_LEVELS.motif);
    level(`motif ${v} (its phrase)`, m.s, MOCK_LEVELS.motif, 0, Math.round(m.score.end * R));
  });
  const c = motif('catch');
  place(mix, c.s, MOCK.catch, (t) => MOCK_LEVELS.motif * cutAt(MOCK.cut)(t));
  level('motif catch (struck, to the cut)', c.s, MOCK_LEVELS.motif, 0, Math.round((MOCK.cut - MOCK.catch) * R));
  place(mix, fall.s, fallAt, MOCK_LEVELS.motif);
  level('motif fall (its phrase)', fall.s, MOCK_LEVELS.motif, 0, Math.round(fall.score.end * R));
}
// The creak: the omen's, far, just after the omen begins; then one at each appearance, nearer.
{
  const beats = [MOCK.firstCreak, ...MOCK.appearances];
  beats.forEach((at, k) => {
    placePanned(mix, creaks[k], at, MOCK_LEVELS.creak[k], MOCK.creakPans[k]);
    level(`creak ${k === 0 ? 'omen' : `a${k - 1}`} (${CREAK_DISTANCES[k]} m)`, creaks[k], MOCK_LEVELS.creak[k]);
  });
}
// The sting: the riser under the catch's chord, the hit on the cut.
place(mix, riser, MOCK.cut - riser.left.length / R, MOCK_LEVELS.riser);
place(mix, hit, MOCK.cut, MOCK_LEVELS.hit);
level('riser', riser, MOCK_LEVELS.riser);
level('hit', hit, MOCK_LEVELS.hit);

// No ceiling on the mix: every layer is under its own, and the sum must stay under 0.98 by its levels alone.
const peak = mixPeak([mix.left, mix.right]);
if (peak >= 0.98) {
  console.error(`the mock's sum peaks at ${peak.toFixed(3)}: lower its levels (MOCK_LEVELS) rather than clip it`);
  process.exit(1);
}
mix.left[mix.left.length - 1] = 0;
mix.right[mix.right.length - 1] = 0;
write('scene', mix);
console.log(`  the mock has no ceiling of its own: its sum peaks at ${peak.toFixed(3)} (${(20 * Math.log10(peak)).toFixed(1)} dBFS)`);
console.log('\nThe mock\'s levels (each over its own sounding stretch, at its gain in the mix):');
for (const l of levels) console.log(`  ${l.what.padEnd(34)} RMS ${l.rms.toFixed(1).padStart(6)} dBFS, peak ${l.peak.toFixed(1).padStart(6)} dBFS`);

// ---- The page.
const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const fact = (key) => {
  const f = written.get(key);
  return `${f.seconds.toFixed(1)} s · peak ${f.peak.toFixed(1)} dBFS · RMS ${f.rms.toFixed(1)} dBFS · centre ${Math.round(f.centroid)} Hz`;
};
const page = auditionPage({
  legend: [
    [clock(0), 'Rain (stand-in), a gutter running close by, running steps echoing off the street, steady breath.'],
    [clock(MOCK.gutterHeld), 'The gutter falls behind as you run on.'],
    [clock(MOCK.omen), 'The motif, very soft: the omen. Half a second later the first creak, far off, ahead and to the right.'],
    [clock(MOCK.appearances[0]), 'First appearance (110 m): its creak and the motif. You sprint; the breath turns frightened.'],
    [clock(MOCK.appearances[1]), 'Second appearance (80 m): nearer, louder.'],
    [clock(MOCK.appearances[2]), 'Third appearance (60 m): nearer still.'],
    [clock(MOCK.lull), 'The lull: the steps stop and their echo with them, the rain drops 6 dB, the motif is silent. Only breath.'],
    [clock(MOCK.catch), 'The catch: the motif\'s chord struck, the riser under it for 0.35 s.'],
    [`${clock(MOCK.cut)}.35`, 'The cut: the hit, then black.'],
    [clock(fallAt), 'Under the title card: the motif\'s fall, very soft.'],
  ],
  note: 'The rain here is plain pink noise standing in for the engine\'s rain, which is not rendered by this tool. Levels are a first guess by measurement, not by ear.',
  entries: [
    { file: COLD_FILES.scene, title: 'The scene, start to title card', lines: ['The whole two minutes as the player would hear them, with a stand-in for the rain.'], facts: fact('scene') },
    { file: COLD_FILES.walkEcho, title: 'Running steps, with the street\'s echo', lines: ['Sixteen steps at the jogging pace on wet pavement, each foot in turn.', 'The slap comes back off the buildings either side.'], facts: fact('walkEcho') },
    { file: COLD_FILES.walkDry, title: 'Running steps, dry', lines: ['The same run with no echo: what the lull takes away.'], facts: fact('walkDry') },
    { file: COLD_FILES.sprintEcho, title: 'Sprinting steps, with the echo', lines: ['Faster, harder and brighter: the sprint.'], facts: fact('sprintEcho') },
    { file: COLD_FILES.sprintDry, title: 'Sprinting steps, dry', lines: ['The sprint with no echo.'], facts: fact('sprintDry') },
    { file: COLD_FILES.breathSettled, title: 'Breath, settled', lines: ['An easy runner\'s breath, in and out through the mouth. The loop plays twice: listen for the join.'], facts: fact('breathSettled') },
    { file: COLD_FILES.breathFrightened, title: 'Breath, frightened', lines: ['Faster, rougher, with a catch in some breaths in. Twice through.'], facts: fact('breathFrightened') },
    { file: COLD_FILES.creaks, title: 'The creature\'s creak, far to near', lines: ['Five creaks of the same thing: a mast-like groan under load with something breathing inside it.', 'Far ones are dark and muffled; near ones bring the cracking edges and the breath forward. All at the same gain here.'], facts: fact('creaks') },
    { file: COLD_FILES.gutter, title: 'A gutter running', lines: ['Water bubbling down a downpipe and along a gutter. The loop plays twice: listen for the join.'], facts: fact('gutter') },
    { file: COLD_FILES.sting, title: 'The sting', lines: ['A short rising whoosh into a slammed hit with a metal edge, and nothing after it.'], facts: fact('sting') },
  ],
});
writeFileSync(join(args.out, PAGE_FILE), page);
console.log(`${join(args.out, PAGE_FILE)}: the page`);

console.log('\nRender time at 48 kHz (first render, best of three after):');
let firstTotal = 0, bestTotal = 0;
for (const t of timings) {
  firstTotal += t.first;
  bestTotal += t.best;
  console.log(`  ${t.name.padEnd(18)} ${t.first.toFixed(1).padStart(6)} ms, ${t.best.toFixed(1).padStart(6)} ms   (${t.what})`);
}
console.log(`  ${'all of them'.padEnd(18)} ${firstTotal.toFixed(1).padStart(6)} ms, ${bestTotal.toFixed(1).padStart(6)} ms`);
