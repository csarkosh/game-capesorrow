/**
 * A synthetic town site, for looking at plans and testing them without a world behind them: a wavy
 * shoreline with a cove at z = 0 and a gently bending highway, from plain arithmetic and a seed.
 * Not simulation code and not part of the game; it only has to be deterministic, and it uses no
 * trigonometry so that a site is the same on every machine too.
 *
 * The coast's trend (the angle of its general line off north) is drawn from the seed, so that towns
 * on different seeds face different shores, as the coast's towns do.
 */
import { hashSeed, next, seededRng } from "../sim/town/rng.js";
import type { EstuarySite, GroundGrid, Run, TownSite } from "../sim/town/site.js";

/** Smooth 1-D value noise in [-1, 1] on a lattice of the given wavelength, from a seed. */
function smoothNoise(seed: number, z: number, wavelength: number): number {
  const f = z / wavelength;
  const i = Math.floor(f);
  const t = f - i;
  const s = t * t * (3 - 2 * t);
  const a = hashSeed(seed, i) >>> 0;
  const b = hashSeed(seed, i + 1) >>> 0;
  return ((a + (b - a) * s) / 4294967296) * 2 - 1;
}

/** z, straight through the harbour and levelling off beyond 300 m, so that a steep coast does not run into the highway. */
function tilt(z: number): number {
  const a = Math.abs(z);
  if (a <= 300) return z;
  const w = a - 300;
  const t = 300 + (100 * w) / (w + 100);
  return z < 0 ? -t : t;
}

/**
 * The numbers of a synthetic estuary of the engine's harbour form, defaulting to the medians of the 41 measured worlds. Distances are metres;
 * `d` is the distance inland of the narrows (the highway's crossing of the axis).
 */
export type EstuaryParams = {
  /** The narrows to the head of tide. */
  readonly headDistance: number;
  /** The highway bridge's span, the water's half width under it, and the channel kept clear's half width. */
  readonly span: number;
  readonly waterHalf: number;
  readonly channelHalf: number;
  /** Where the funnel from the bridge opens out to the straight run, and the water's edge's distance from the axis on the run. */
  readonly funnelLength: number;
  readonly edge: number;
  /** The harbour's taper, from the end of the straight run to the head, and the river's half width at the head and beyond. */
  readonly taperLength: number;
  readonly riverHalf: number;
  /** The straight run's length on the road's bank and on the other; undefined runs it to the taper. */
  readonly runLengthRoad?: number;
  readonly runLengthOther?: number;
  /** The flats: their height at the bank top (10 m back from the waterline), the climb of their own, and the floor's foot's distance from the axis. */
  readonly flatsHeight: number;
  readonly flatsGrade: number;
  readonly footDistance: number;
  /** The road inland: its bank, its centre's distance behind the water's edge on the straight run, and how far its bench lies under the flats. */
  readonly roadSide: 1 | -1;
  readonly roadOffset: number;
  readonly benchDrop: number;
  /** The bridge's deck height. */
  readonly deck: number;
};

export const ESTUARY_DEFAULTS: EstuaryParams = {
  headDistance: 1580,
  span: 223,
  waterHalf: 45,
  channelHalf: 75,
  funnelLength: 485,
  edge: 147,
  taperLength: 480,
  riverHalf: 20,
  flatsHeight: 3.5,
  flatsGrade: 0.013,
  footDistance: 640,
  roadSide: 1,
  roadOffset: 155,
  benchDrop: 1.4,
  deck: 9,
};

/** The stress cases of the plan's fallbacks, by name. */
export const ESTUARY_VARIANTS = {
  /** The road's bank's straight run is under 380 m. */
  roadShort: { runLengthRoad: 300 },
  /** Both banks' runs are under 380 m. */
  bothShort: { runLengthRoad: 300, runLengthOther: 330 },
  /** The road is within 90 m of the water's edge. */
  roadNear: { roadOffset: 75 },
} as const;
export type EstuaryVariant = keyof typeof ESTUARY_VARIANTS;

export type EstuaryOptions = Partial<EstuaryParams> & { readonly variant?: EstuaryVariant };

export type SyntheticOptions = {
  /** Force the coast's trend, dx/dz (about -0.8 to 0.8). */
  readonly trend?: number;
  /** Give the coast an estuary: `true` for the defaults, or numbers and a named stress variant. */
  readonly estuary?: boolean | EstuaryOptions;
};

/** The parameters an option asks for: the defaults, then the named variant, then the numbers. */
export function estuaryParamsOf(option: true | EstuaryOptions): EstuaryParams {
  if (option === true) return ESTUARY_DEFAULTS;
  const { variant, ...own } = option;
  return { ...ESTUARY_DEFAULTS, ...(variant === undefined ? {} : ESTUARY_VARIANTS[variant]), ...own };
}

const STATION_STEP = 16;
const BANK_WIDTH = 10; // the bank rises from the waterline to the flats' height over this much
const BANK_TOP_HEIGHT = 2.5;
const SIDE_GRADE = 0.25;
const GRID_STEP = 8;
const GRID_Z = 900;
const BLEND = 80; // the beach and the valley's ground are blended over this much either side of the narrows

const round2 = (v: number): number => Math.round(v * 100) / 100;
const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** The half width of a bank's water at distance d inland of the narrows (seaward, the channel through the beach), before the seed's wobble. */
function waterHalfAt(p: EstuaryParams, runEnd: number, d: number): number {
  if (d < 0) {
    const t = smooth(-d / 60);
    return p.waterHalf + (p.channelHalf - p.waterHalf) * t;
  }
  if (d < p.funnelLength) {
    const t = d / p.funnelLength;
    return p.waterHalf + (p.edge - p.waterHalf) * t * t;
  }
  if (d <= runEnd) return p.edge;
  if (d < p.headDistance) return p.edge - ((p.edge - p.riverHalf) * (d - runEnd)) / (p.headDistance - runEnd);
  return p.riverHalf;
}

/** The longest stretch of stations whose values stay within 2 m of a line: its ends' x and the line's z. */
function longestRun(v: readonly number[], x0: number, step: number): Run {
  let best = { i: 0, j: 0 };
  for (let i = 0; i < v.length; i++) {
    let lo = v[i]!;
    let hi = lo;
    let j = i;
    while (j + 1 < v.length) {
      const a = Math.min(lo, v[j + 1]!);
      const b = Math.max(hi, v[j + 1]!);
      if (b - a > 4) break;
      lo = a;
      hi = b;
      j++;
    }
    if (j - i > best.j - best.i) best = { i, j };
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (let k = best.i; k <= best.j; k++) {
    lo = Math.min(lo, v[k]!);
    hi = Math.max(hi, v[k]!);
  }
  return { x0: x0 + best.i * step, x1: x0 + best.j * step, z: round2((lo + hi) / 2) };
}

type EstuaryBuild = { readonly estuary: EstuarySite; readonly ground: GroundGrid; readonly inland: number };

/** The estuary record and the ground grid that agrees with it, over the coast's shore and highway samples. */
function buildEstuary(seed: number, p: EstuaryParams, site: { z0: number; step: number; shoreX: readonly number[]; roadX: readonly number[] }): EstuaryBuild {
  const wobbleSeed = [hashSeed(seed, 0x65737431), hashSeed(seed, 0x65737432)] as const;
  const sample = (arr: readonly number[], z: number): number => {
    const f = Math.max(0, Math.min(arr.length - 1.000001, (z - site.z0) / site.step));
    const i = Math.floor(f);
    return arr[i]! + (arr[i + 1]! - arr[i]!) * (f - i);
  };
  const roadAtZ = (z: number): number => sample(site.roadX, z);
  const narrowsX = roadAtZ(0) + 0;
  const roadBank = p.roadSide;
  const taperD = p.headDistance - p.taperLength;
  const runEnd = (bank: 1 | -1): number => {
    const len = bank === roadBank ? p.runLengthRoad : p.runLengthOther;
    return len === undefined ? taperD : p.funnelLength + len;
  };
  // The water's half width at d on a bank: the form, and a small wobble that keeps every straight run within 2 m.
  const half = (bank: 1 | -1, d: number): number => {
    const w = waterHalfAt(p, runEnd(bank), d);
    const wob = 0.8 * smoothNoise(wobbleSeed[bank === 1 ? 0 : 1], d, 90);
    return Math.max(10, w + wob * (d >= 0 ? 1 : 0));
  };
  const n = Math.floor((p.headDistance + 200) / STATION_STEP) + 1;
  const waterN: number[] = [];
  const waterS: number[] = [];
  const topN: number[] = [];
  const topS: number[] = [];
  const footN: number[] = [];
  const footS: number[] = [];
  const roadZ: number[] = [];
  const grade: number[] = [];
  const topU = (BANK_TOP_HEIGHT / p.flatsHeight) * BANK_WIDTH;
  for (let i = 0; i < n; i++) {
    const d = i * STATION_STEP;
    const hn = half(1, d);
    const hs = half(-1, d);
    waterN.push(round2(hn));
    waterS.push(round2(-hs));
    topN.push(round2(hn + topU));
    topS.push(round2(-hs - topU));
    footN.push(p.footDistance);
    footS.push(-p.footDistance);
  }
  const straight = { N: longestRun(waterN, narrowsX, STATION_STEP), S: longestRun(waterS, narrowsX, STATION_STEP) };
  // The road inland: from the bridge's end on its bank to its offset behind the water's edge on the run, blended over the funnel.
  const runZ = roadBank === 1 ? straight.N.z : -straight.S.z;
  const target = runZ + p.roadOffset;
  const halfSpan = p.span / 2;
  const flats = (u: number): number => p.flatsHeight + p.flatsGrade * (u - BANK_WIDTH);
  for (let i = 0; i < n; i++) {
    const d = i * STATION_STEP;
    const abs = d >= p.funnelLength ? target : halfSpan + (target - halfSpan) * smooth(d / p.funnelLength);
    roadZ.push(round2(roadBank * abs));
    const edgeAbs = roadBank === 1 ? waterN[i]! : -waterS[i]!;
    const bench = flats(abs - edgeAbs) - p.benchDrop;
    grade.push(round2(p.deck + (bench - p.deck) * smooth(d / 200)));
  }
  const zA = -halfSpan;
  const zB = halfSpan;
  const estuary: EstuarySite = {
    axisZ: 0,
    x0: narrowsX,
    step: STATION_STEP,
    waterN,
    waterS,
    topN,
    topS,
    footN,
    footS,
    narrowsX,
    headX: narrowsX + p.headDistance,
    taperX: narrowsX + taperD,
    straight,
    bridge: { zA, zB, xA: roadAtZ(zA), xB: roadAtZ(zB), deck: p.deck, waterHalf: p.waterHalf, channelHalf: p.channelHalf },
    road: { side: roadBank, startX: roadAtZ(roadBank * halfSpan), startZ: roadBank * halfSpan, z: roadZ, grade },
    channel: { half: p.channelHalf },
  };

  // The ground: the beach (the coast's own shore, rising inland) blended into the valley's flats across the narrows; water under the waterlines.
  const lastX = narrowsX + (n - 1) * STATION_STEP;
  let minShore = Infinity;
  for (const x of site.shoreX) minShore = Math.min(minShore, x);
  const gx0 = Math.floor((minShore - 40) / GRID_STEP) * GRID_STEP;
  const nx = Math.floor((lastX - gx0) / GRID_STEP) + 1;
  const gz0 = -GRID_Z;
  const nz = (2 * GRID_Z) / GRID_STEP + 1;
  const h: number[] = [];
  for (let ix = 0; ix < nx; ix++) {
    const x = gx0 + ix * GRID_STEP;
    const d = x - narrowsX;
    const t = smooth((d + BLEND) / (2 * BLEND));
    const hn = half(1, d);
    const hs = half(-1, d);
    for (let iz = 0; iz < nz; iz++) {
      const z = gz0 + iz * GRID_STEP;
      const az = z < 0 ? -z : z;
      const u = az - (z >= 0 ? hn : hs);
      if (u < 0) {
        h.push(round2(-Math.min(8, 0.4 * -u)));
        continue;
      }
      const ramp = (p.flatsHeight / BANK_WIDTH) * u;
      const shore = sample(site.shoreX, z);
      const beach = Math.min(x < shore ? -2 : Math.min(8, 1 + 0.02 * (x - shore)), ramp);
      const valley = Math.min(ramp, flats(u)) + SIDE_GRADE * Math.max(0, az - p.footDistance);
      h.push(round2(beach * (1 - t) + valley * t));
    }
  }
  const ground: GroundGrid = { x0: gx0, z0: gz0, step: GRID_STEP, nx, nz, h };
  return { estuary, ground, inland: lastX };
}

/** The site for a seed. */
export function syntheticSite(seed: number, options: SyntheticOptions = {}): TownSite {
  const r = seededRng(seed);
  const step = 25;
  // An estuary's valley floor is wide: the samples reach further either way of the anchor.
  const n = options.estuary ? 73 : 49;
  const z0 = options.estuary ? -900 : -600;
  const distance = 420 + next(r) * 220; // shoreline's distance from the highway away from the cove
  const trend = options.trend ?? (next(r) * 2 - 1) * 0.8;
  const coveDepth = 50 + next(r) * 40;
  const coveWidth = 150 + next(r) * 80;
  const waveAmp = 8 + next(r) * 14;
  const bendAmp = 12 + next(r) * 24;
  const roadTrend = (next(r) * 2 - 1) * 0.06;
  const inland = 600 + Math.floor(next(r) * 200);
  const waveSeed = hashSeed(seed, 1);
  const bendSeed = hashSeed(seed, 2);

  const shoreX: number[] = [];
  const roadX: number[] = [];
  const road0 = bendAmp * smoothNoise(bendSeed, 0, 700);
  for (let i = 0; i < n; i++) {
    const z = z0 + i * step;
    const t = Math.abs(z) / coveWidth;
    const bump = t < 1 ? (1 - t * t) * (1 - t * t) : 0;
    const x = -distance + trend * tilt(z) + coveDepth * bump + waveAmp * (smoothNoise(waveSeed, z, 260) * 0.7 + smoothNoise(waveSeed + 1, z, 110) * 0.3);
    shoreX.push(Math.min(-60, Math.round(x * 10) / 10));
    const rx = bendAmp * smoothNoise(bendSeed, z, 700) - road0 + roadTrend * z;
    roadX.push(Math.round(rx * 10) / 10);
  }
  const base = { seed: hashSeed(seed, 0x7369746), anchor: { x: 0, z: 0 }, step, z0, shoreX, roadX, inland };
  if (!options.estuary) return base;
  const params = estuaryParamsOf(options.estuary);
  const built = buildEstuary(seed, params, base);
  // The channel through the beach: the shore stands at the highway where the ground under the bridge is water, as it does on the engine's.
  const notched = shoreX.map((x, i) => (Math.abs(z0 + i * step) <= 50 ? roadX[i]! : x));
  return { ...base, shoreX: notched, inland: built.inland, ground: built.ground, estuary: built.estuary };
}
