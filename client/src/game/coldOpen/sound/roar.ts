/**
 * The roar: the creature's mass on the sting, as plain arithmetic. Not a voice (no vowel, no scream): a growling, inharmonic low body
 * with a gritty edge, `ROAR_LENGTH` long.
 *
 * - **The body**: partials at inharmonic ratios (`RATIOS`) of `ROOT_HZ`, each falling with its ratio (r^-`ROLL`), the whole pitch lifting
 *   a little to its middle and sagging after (`CONTOUR`), wandering slowly (`WANDER`) and each partial shaken on its own (`JITTER`).
 * - **The growl**: the body and the grit pulsed `GROWL_HZ` times a second, the rate itself unsteady (`GROWL_SWAY`), so it is rough and
 *   never settles into a pitch.
 * - **The grit**: noise between `GRIT_FROM` and `GRIT_TO` Hz, gated by the same pulse: the rasp at its edge.
 * - The sum driven into tanh (`DRIVE`) so it is heavy and saturated, and low-passed at `TOP_HZ`.
 * - **Its shape**: its own level levelled out (followed at `LEVEL_HZ`, under the growl's rate), then up within `ATTACK` (a jump, not a
 *   swell), held flat the whole length (a sustained body: the hit is the strike, and the finish's last run is as loud as its first), and
 *   gone to exact silence over its last `END` seconds, so it is dead at its own end even where the frame that cuts it lands late.
 *
 * Each ear its own grit, the body shared, so it is wide but centred. The same samples every time for a seed.
 */
import { GRAIN, clamp, fadeTail, finishWork, gridNoise, highPass, lowPass, mixSeed, onePole, seeded, smoothNoise, tick, whole, type Stereo, type Work } from "./dsp.js";

/** Its length (s). */
export const ROAR_LENGTH = 1;

/** The body's lowest partial (Hz), its partials' ratios, and how they fall. */
const ROOT_HZ = 38;
const RATIOS: readonly number[] = [1, 1.41, 1.87, 2.46, 3.13, 3.94, 5.02, 6.37];
const ROLL = 1.1;
/** The pitch's lift to the middle, its slow wander (share, Hz) and each partial's own shake (share, Hz). */
const CONTOUR = 0.07, WANDER = 0.04, WANDER_HZ = 3, JITTER = 0.025, JITTER_HZ = 11;
/**
 * The growl: its rate (Hz), how much that rate sways (share, Hz), and how deep it pulses (the floor between pulses: deep enough that the
 * body moves, its peaks standing some 6 dB over its level, shallow enough that a trough is one 10 ms dip and never a thin stretch).
 */
const GROWL_HZ = 31, GROWL_SWAY = 0.25, SWAY_HZ = 6, GROWL_FLOOR = 0.4;
/** The grit: its band (Hz), its noise's grid (Hz) and its level against the body: the edge a small speaker, which loses the body, still gives. */
const GRIT_FROM = 300, GRIT_TO = 2200, GRIT_GRID_HZ = 24_000, GRIT_LEVEL = 0.65;
/** The drive (saturated, but not so hard that the growl's peaks are flattened), the low-pass over it all (Hz), the attack (s), the end's fade (s), and the whole. */
const DRIVE = 3, TOP_HZ = 3500, ATTACK = 0.006, END = 0.005, GAIN = 0.2;
/**
 * How quickly the levelling follows the sound's own level (Hz): well under the growl, so the growl stays and the partials' beating, the
 * slow and the quicker, goes: no thin stretch longer than a growl's beat.
 */
const LEVEL_HZ = 15;
const ROAR_SEED = 0x70a2_c0de;
/** A grain of the voice, samples. */
const VOICE_GRAIN = GRAIN / 16;

/** The roar at a rate: `ROAR_LENGTH` long, held flat after its jump, ending in exact silence. */
export function renderRoar(rate: number, seed = 0): Stereo {
  return whole(roarWork(rate, seed));
}

/** The roar as work, a grain at a time (a sample of its partials and its two ears' grit counts as sixteen). */
export function* roarWork(rate: number, seed = 0): Work<Stereo> {
  const n = Math.round(ROAR_LENGTH * rate);
  const shared = seeded(mixSeed(ROAR_SEED ^ 0x5a, seed));
  const wander = smoothNoise(shared, WANDER_HZ, rate);
  const sway = smoothNoise(shared, SWAY_HZ, rate);
  const partials = RATIOS.map((r) => ({ r, level: r ** -ROLL, phase: 2 * Math.PI * shared() }));
  const norm = partials.reduce((s, p) => s + p.level, 0);
  const out: Float64Array[] = [new Float64Array(n), new Float64Array(n)];
  const jitter = partials.map(() => smoothNoise(shared, JITTER_HZ, rate));
  const phases = partials.map((p) => p.phase);
  const ears = [0x1e, 0x41].map((ear) => {
    const rand = seeded(mixSeed(ROAR_SEED ^ ear, seed));
    return {
      noise: gridNoise(rand, GRIT_GRID_HZ, rate),
      grit: [highPass(GRIT_FROM, 0.7, rate), lowPass(GRIT_TO, 0.7, rate), lowPass(GRIT_TO, 0.7, rate)],
      top: lowPass(TOP_HZ, 0.7, rate),
    };
  });
  let growl = 0;
  for (let g0 = 0; g0 < n; g0 += VOICE_GRAIN) {
    const g1 = Math.min(n, g0 + VOICE_GRAIN);
    for (let i = g0; i < g1; i++) {
      const t = i / rate;
      const pitch = ROOT_HZ * (1 + CONTOUR * Math.sin((Math.PI * t) / ROAR_LENGTH)) * (1 + WANDER * 0.5 * wander());
      growl += (2 * Math.PI * GROWL_HZ * (1 + GROWL_SWAY * 0.5 * sway())) / rate;
      const s = Math.sin(growl);
      const pulse = GROWL_FLOOR + (1 - GROWL_FLOOR) * (s > 0 ? s * Math.sqrt(s) : 0);
      let body = 0;
      for (let p = 0; p < partials.length; p++) {
        const part = partials[p] as (typeof partials)[number];
        const f = Math.min(pitch * part.r * (1 + JITTER * 0.5 * (jitter[p] as () => number)()), 0.45 * rate);
        const ph = (phases[p] as number) + (2 * Math.PI * f) / rate;
        phases[p] = ph;
        body += part.level * Math.sin(ph);
      }
      for (let e = 0; e < 2; e++) {
        const ear = ears[e] as (typeof ears)[number];
        let g = ear.noise();
        for (const f of ear.grit) g = tick(f, g);
        const x = (body / norm + GRIT_LEVEL * g) * pulse;
        (out[e] as Float64Array)[i] = tick(ear.top, Math.tanh(DRIVE * x) / Math.tanh(DRIVE));
      }
    }
    yield ((g1 - g0) * GRAIN) / VOICE_GRAIN;
  }
  // Levelled to its shape: its own level (the power of both ears, followed forward and back at `LEVEL_HZ`) taken out, and the shape put
  // in, so the partials' beating does not sink it anywhere in the second; the growl, quicker, is left.
  const [left, right] = out as [Float64Array, Float64Array];
  const level = new Float64Array(n);
  const a = onePole(LEVEL_HZ, rate);
  let z = 0;
  for (let g0 = 0; g0 < n; g0 += GRAIN) {
    const g1 = Math.min(n, g0 + GRAIN);
    for (let i = g0; i < g1; i++) {
      level[i] = z += a * (((left[i] as number) ** 2 + (right[i] as number) ** 2) / 2 - z);
    }
    yield g1 - g0;
  }
  z = level[n - 1] as number;
  for (let g1 = n; g1 > 0; g1 -= GRAIN) {
    const g0 = Math.max(0, g1 - GRAIN);
    for (let i = g1 - 1; i >= g0; i--) level[i] = z += a * ((level[i] as number) - z);
    yield g1 - g0;
  }
  for (let g0 = 0; g0 < n; g0 += GRAIN) {
    const g1 = Math.min(n, g0 + GRAIN);
    for (let i = g0; i < g1; i++) {
      const t = i / rate;
      const shape = clamp(t / ATTACK, 0, 1);
      const g = shape / Math.sqrt(Math.max(level[i] as number, 1e-6));
      left[i] = (left[i] as number) * g;
      right[i] = (right[i] as number) * g;
    }
    yield g1 - g0;
  }
  for (const ch of out) fadeTail(ch, Math.round(END * rate));
  return yield* finishWork(out[0] as Float64Array, out[1] as Float64Array, GAIN, rate);
}
