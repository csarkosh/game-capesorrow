/**
 * The town's own track, drawn as real track: the plan's spur (`railSpur.ts`: its polyline in the world with the heights of its bed) with the
 * main line's own cross section (`railGeometry.ts`: its ballast, its ties, its rails at the gauge, the rail's top `RAIL_TOP` over the bed),
 * a turnout where it leaves the main line, and a trestle (the main line's, `trestleOver`) over each stretch that crosses open water.
 *
 * - **The turnout.** The spur's first point is the main line's centre and its bed is the main line's height there, so the two tracks are one at
 *   the start and the spur's curve (an arc of 85 m radius) takes it off: within `TURNOUT_LENGTH` metres the two sets of rails converge, the
 *   ballast of the two is one bed, and a switch stand (a lever on a low post) stands beside the track at the switch's heel. No moving parts.
 * - **The bed.** Its height along the track is the spur's profile (`railSpur.ts`): the main line's height easing to the made ground's. It
 *   sits on the ground the town made level, with a skirt `SPUR_SKIRT` deep so that no daylight shows under it where the ground dips.
 * - **Cells.** The track is cut every `STEP` metres into runs of frames, and a run ends where the town's 128 m cells change, so every
 *   piece of it is in the batch of the place it stands.
 */
import { CELL } from "./townGeometry.js";
import { BALLAST_TOP, BALLAST_TOP_HALF, RAIL_TOP, TIE_PITCH, frameAlong, resample, runLength, type Frame } from "./railConstants.js";
import { CROSSBUCK_POST, crossingOn, railPair, trestleOver } from "./railGeometry.js";
import { SPUR_PAVING_LIFT } from "../../sim/town/spurBed.js";
import { crossingsFor } from "../../sim/town/railCrossings.js";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { dipAt, JOINT, bedGrid, jointBars, spill, tieAt, tieBar, weedsAt, type Look } from "./trackLook.js";
import { MeshBuilder, scaled, type Rgb } from "./meshBuilder.js";
import { withMat } from "./materials.js";
import { withContact } from "./contactShade.js";
import { UNTIL_DAWN, nightCode } from "./hours.js";
import { columnFeet, standing } from "./props/propShade.js";
import { RAIL, TIMBER_WEATHERED } from "./palette.js";
import { spurOf, type SpurTrack } from "../../sim/town/railSpur.js";
import type { Detail, Sink, TownGround } from "./townTypes.js";

/** The cut of the track into frames, metres. */
export const STEP = 4;
/** The turnout's length from the main line, metres, and where the switch stand is along it and beside it. */
export const TURNOUT_LENGTH = 28;
export const SWITCH_AT = 6;
export const SWITCH_BESIDE = 2.4;
/** Within this far of the highway's centre the spur's rails lie in the paving (`railSpur.ts`'s `SPUR_FLUSH_HALF` and the bed's shoulder), metres. */
const HIGHWAY_WINDOW = 7.5;
/** How deep the spur's ballast skirt goes under its bed, metres. */
export const SPUR_SKIRT = 1.6;

/** The full tier draws the track in full within this far of a crossing and for this far from the main line, metres; the stage's budget at the full tier, vertices of the town's batches. */
export const FULL_REACH = 22;
export const FULL_START = 36;
export const SPUR_FULL_BUDGET = 40000;
/** The plain stretches of the full tier carry their ties as flat bars (`tieBar`, four vertices each): at most this many of them in all, so that they add no more than 11,600 vertices; where the plain track is longer the bars are farther apart than a real tie's pitch. */
export const MAX_TIE_BARS = 2900;

/** The cut of the spur's bed grid at the full tier, metres. */
const BED_STEP_SPUR = 1.6;

/** How far along a run's frames the frame `i` is, metres. */
function runAt(frames: readonly Frame[], i: number): number {
  return runLength(frames.slice(0, i + 1));
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** The highest the flat ground lies over the ground at a place (a sidewalk's heave: `walkGeometry.ts`), and how far over it a ballast's top stands, metres. */
const FLAT_TOP = 0.03;
/** The middle of the heights flat ground lies at over the ground. */
const FLAT_MID = 0.02;
const BALLAST_OVER = 0.05;
/** How far over the ballast's top the ties and plates stand (flat ground within this is a face against them), and how far the bed's lumps and crown reach over its nominal top, metres. */
const TIE_REACH = 0.26;
const BED_RELIEF = 0.022;

function onTrestleAt(track: SpurTrack, d: number): boolean {
  for (const r of track.trestles) {
    const a = (track.points[r.from] as { s: number }).s;
    const b = (track.points[r.to] as { s: number }).s;
    if (d >= a && d <= b) return true;
  }
  return false;
}

/** The frames along a track every `STEP` metres, the ends exact; `g` the bed's height there. */
export function spurFrames(track: SpurTrack): { frames: Frame[]; at: number[] } {
  const pts = track.points;
  const total = (pts[pts.length - 1] as { s: number }).s;
  const n = Math.max(1, Math.round(total / STEP));
  const frames: Frame[] = [];
  const at: number[] = [];
  let seg = 1;
  for (let i = 0; i <= n; i++) {
    const d = (total * i) / n;
    while (seg < pts.length - 1 && (pts[seg] as { s: number }).s < d) seg++;
    const a = pts[seg - 1] as { x: number; z: number; s: number; h: number };
    const b = pts[seg] as { x: number; z: number; s: number; h: number };
    const len = b.s - a.s;
    const t = len > 1e-9 ? Math.max(0, Math.min(1, (d - a.s) / len)) : 0;
    const tx = len > 1e-9 ? (b.x - a.x) / len : 0;
    const tz = len > 1e-9 ? (b.z - a.z) / len : 1;
    frames.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, g: a.h + (b.h - a.h) * t, nx: tz, nz: -tx });
    at.push(d);
  }
  return { frames, at };
}

/** Frames of one run, split where the cell changes (each group shares its end frame with the next). */
function byCell(frames: readonly Frame[]): Frame[][] {
  const out: Frame[][] = [];
  let run: Frame[] = [];
  let key = "";
  for (const f of frames) {
    const k = `${Math.floor(f.x / CELL)},${Math.floor(f.z / CELL)}`;
    if (run.length > 0 && k !== key) {
      run.push(f);
      out.push(run);
      run = [];
    }
    key = k;
    run.push(f);
  }
  if (run.length > 1) out.push(run);
  return out;
}

export function spurGeometry(g: TownGround, solid: Sink, detail: Detail, flat?: Sink, shade?: Sink): void {
  const track = spurOf(g.seed);
  if (track === null) return;
  const { frames: bed, at } = spurFrames(track);
  // Where the bed lies under the flat ground (a street or a sidewalk crossing it, laid a centimetre or two over the ground), the ballast's top would be
  // a face a few millimetres from theirs: the bed is lifted so that its top stands `BALLAST_OVER` over the highest flat ground there.
  const frames = bed.map((f, i): Frame => {
    if (onTrestleAt(track, at[i] as number)) return f;
    // In the highway's bed the rails are flush with the paving: the bed is not lifted over it (`railSpur.ts` pins its height there).
    if (Math.abs(f.x - roadCenterX(g.seed, f.z)) <= HIGHWAY_WINDOW) return f;
    let need = f.g;
    for (const side of [-BALLAST_TOP_HALF, 0, BALLAST_TOP_HALF]) {
      const ground = g.heightAt(f.x + f.nx * side, f.z + f.nz * side);
      // Flat ground that lies within a few centimetres of the ballast's top is a face against it, and so is flat ground that lies where the ties and their plates stand (up to `TIE_REACH` over the ballast's top): the track is lifted clear of it. Ground that is far under it is not a pair.
      const rel = ground + FLAT_MID - (f.g + BALLAST_TOP);
      if (rel > -BALLAST_OVER && rel < TIE_REACH) need = Math.max(need, ground + FLAT_TOP + BALLAST_OVER + BED_RELIEF - BALLAST_TOP);
    }
    return need > f.g ? { ...f, g: need } : f;
  });
  // Which frames are on a trestle (the stretch and a little beyond each end, as the main line's trestle is drawn).
  const onTrestle = (d: number): boolean => {
    for (const r of track.trestles) {
      const a = (track.points[r.from] as { s: number }).s;
      const b = (track.points[r.to] as { s: number }).s;
      if (d >= a && d <= b) return true;
    }
    return false;
  };
  // The full tier draws the track in full (every tie an individual, the rails' heads and webs, plates, weeds) only where it is looked at close: within `FULL_REACH` metres of a crossing and for the first `FULL_START` metres from the main line.
  // The rest of it is the low tier's textured, crowned bed with plain rails, so that a spur of a kilometre and a half is no more than the stage's budget of the town's batches (`SPUR_FULL_BUDGET`).
  const crossAt: number[] = [];
  const roadSpan: number[] = [];
  for (const c of crossingsFor(g.plan, g.seed, g.anchor)) {
    if (c.line !== "spur") continue;
    let k = 0;
    let best = Infinity;
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i] as Frame;
      const d = (f.x - c.x) * (f.x - c.x) + (f.z - c.z) * (f.z - c.z);
      if (d < best) {
        best = d;
        k = i;
      }
    }
    crossAt.push(at[k] as number);
    // The stretch of track under the way (its right of way across the track), where no bed is laid: the way's paving is there, and the panel; the rails alone run over it.
    const f = frames[k] as Frame;
    const tx = -f.nz;
    const tz = f.nx;
    const sin = Math.max(0.3, Math.abs(c.dx * tz - c.dz * tx));
    const hw = !c.road && g.plan.streets[c.way]?.kind === "highway" ? 5.6 : c.width / 2;
    roadSpan.push(hw / sin + 2.5);
  }
  const near = (d: number): boolean => detail === "full" && (d < FULL_START || crossAt.some((q) => Math.abs(q - d) < FULL_REACH));
  const onRoad = (d: number): boolean => crossAt.some((q, i) => Math.abs(q - d) < (roadSpan[i] as number));
  type Run = { frames: Frame[]; near: boolean; road: boolean };
  const land: Run[] = [];
  const wet: Frame[][] = [];
  let run: Frame[] = [];
  let isWet = false;
  let isNear = false;
  let isRoad = false;
  for (let i = 0; i < frames.length; i++) {
    const d = at[i] as number;
    const w = onTrestle(d);
    const n = near(d);
    const rd = !w && onRoad(d);
    if (i > 0 && (w !== isWet || (!w && (n !== isNear || rd !== isRoad)))) {
      // The change's frame ends one run and begins the next.
      run.push(frames[i] as Frame);
      if (isWet) wet.push(run);
      else land.push({ frames: run, near: isNear, road: isRoad });
      run = [];
    }
    isWet = w;
    isNear = n;
    isRoad = rd;
    run.push(frames[i] as Frame);
  }
  if (run.length > 1) {
    if (isWet) wet.push(run);
    else land.push({ frames: run, near: isNear, road: isRoad });
  }

  const look: Look = { seed: g.seed, spur: true };
  const low = detail === "low";
  // How far along the track each frame is (the bed's texture runs along it by this), and the pitch of the plain stretches' tie bars.
  const alongOf = new Map<Frame, number>();
  frames.forEach((f, i) => alongOf.set(f, at[i] as number));
  let plainLength = 0;
  if (!low) for (const rr of land) if (!rr.near && !rr.road) plainLength += runLength(rr.frames);
  const barPitch = Math.max(TIE_PITCH, plainLength / MAX_TIE_BARS);
  for (const rr of land) {
    const r = rr.frames;
    // (The plain rails and the bed alone where the track is not looked at close; the whole of it at the low tier.)
    const plain = low || !rr.near;
    for (const part of byCell(r)) {
      if (part.length < 2) continue;
      const mid = frameAlong(part, runLength(part) / 2);
      const b = solid(mid.x, mid.z);
      // The bed, one crowned grid: displaced at the full tier, coarse (the same outline and tone) at the low.
      // (None under a way that crosses: its paving and the crossing's panel are there, and the rails run over them.)
      if (!rr.road) {
        const dense = resample(part, plain ? STEP : BED_STEP_SPUR);
        bedGrid(b, dense, look, plain ? 1 : 0, SPUR_SKIRT, alongOf.get(part[0] as Frame));
        // The ties of a plain stretch, as flat bars on the bed (the real ones are within reach of a crossing and of the main line).
        if (!low && !rr.near) {
          // (Laid along the bed's own rows: the bed is straight between them, so a bar's height is the bed's there to the millimetre; the part's own frames lie between them and differ by a centimetre where the track is lifted.)
          const n = Math.floor(runLength(dense) / barPitch);
          for (let j = 0; j < n; j++) {
            const f = frameAlong(dense, (j + 0.5) * barPitch);
            if (Math.abs(f.x - roadCenterX(g.seed, f.z)) <= HIGHWAY_WINDOW) continue;
            tieBar(b, look, f);
          }
        }
      }
      // The rails: jointed every `JOINT` m, a few millimetres low at some joints, with fish plates at the full tier.
      const railFrames = part;
      const start = Math.round((mid.x + mid.z) * 3);
      const marks = railFrames.map((_, i) => runAt(railFrames, i));
      const dips = marks.map((s) => dipAt(look, s, start));
      railPair(b, railFrames, look, plain ? 1 : 0, (i) => dips[i] as number);
      if (plain || rr.road) continue;
      const len = runLength(part);
      // Fish plates at each joint, at the height the rail has there (its dips are laid at the frames, the rail between them straight).
      for (let k = 1; k * JOINT < len - 0.4; k++) {
        const d = k * JOINT;
        let i = 1;
        while (i < marks.length - 1 && (marks[i] as number) < d) i++;
        const t = clamp01((d - (marks[i - 1] as number)) / Math.max(1e-9, (marks[i] as number) - (marks[i - 1] as number)));
        const dip = (dips[i - 1] as number) + ((dips[i] as number) - (dips[i - 1] as number)) * t;
        const f = frameAlong(part, d);
        const g = frameAlong(part, Math.min(len, d + 0.5));
        const h = frameAlong(part, Math.max(0, d - 0.5));
        jointBars(b, f, [g.x - h.x, 0, g.z - h.z], dip);
      }
      const n = Math.floor(len / TIE_PITCH);
      for (let j = 0; j < n; j++) {
        const f = frameAlong(part, (j + 0.5) * TIE_PITCH);
        if (Math.abs(f.x - roadCenterX(g.seed, f.z)) <= HIGHWAY_WINDOW) continue;
        tieAt(b, look, f, true);
        weedsAt(b, look, f, j, true);
        if (j % 8 === 0) spill(b, look, f, j, g.heightAt);
      }
    }
  }
  for (const r of wet) {
    byCell(r).forEach((part, at) => {
      if (part.length < 2) return;
      const mid = frameAlong(part, runLength(part) / 2);
      const b = solid(mid.x, mid.z);
      railPair(b, part, look, low ? 1 : 0);
      // A part's first frame is the last of the one before: its bent is drawn once.
      trestleOver(g.heightAt, b, part, low ? 1 : 0, at === 0 ? 0 : 1, look);
    });
  }
  turnout(frames, solid);
  if (flat !== undefined) crossings(g, frames, at, solid, flat, low, shade);
}

/** The ways that cross the spur, drawn on its frames: each street's panel and crossbucks, and the coast highway's flush crossing with its flashers. */
function crossings(g: TownGround, frames: readonly Frame[], at: readonly number[], solid: Sink, flat: Sink, low: boolean, shade?: Sink): void {
  const env = { gradeAt: (x: number, z: number): number => g.heightAt(x, z), heightAt: (x: number, z: number): number => g.heightAt(x, z) };
  // On the highway the rails lie in the paving at the pinned heights, which differ from the ground mesh's by a few millimetres that wander: the flush panels follow the rails (the grade line the rails imply, from the nearest frame of the track), not the mesh.
  const railGrade = (x: number, z: number): number => {
    let best = Infinity;
    let h = 0;
    for (const f of frames) {
      const d = (f.x - x) * (f.x - x) + (f.z - z) * (f.z - z);
      if (d < best) {
        best = d;
        h = f.g;
      }
    }
    return h + RAIL_TOP - SPUR_PAVING_LIFT;
  };
  const flushEnv = { gradeAt: railGrade, heightAt: (x: number, z: number): number => g.heightAt(x, z) };
  for (const c of crossingsFor(g.plan, g.seed, g.anchor)) {
    if (c.line !== "spur") continue;
    let k = 0;
    let best = Infinity;
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i] as Frame;
      const d = (f.x - c.x) * (f.x - c.x) + (f.z - c.z) * (f.z - c.z);
      if (d < best) {
        best = d;
        k = i;
      }
    }
    const f = frameAlong(frames, at[k] as number);
    const onHighway = !c.road && g.plan.streets[c.way]?.kind === "highway";
    // The track about the crossing, every metre along the way's right of way (and 2.5 m beyond), for the panel to follow.
    const span = (onHighway ? 5.6 : c.width / 2) / Math.max(0.3, Math.abs(c.dx * f.nx + c.dz * f.nz)) + 2.5;
    const track: Frame[] = [];
    const dc = at[k] as number;
    for (let d = dc - span + 0.3; d <= dc + span - 0.3 + 1e-6; d += 1) track.push(frameAlong(frames, Math.max(0, Math.min(at[at.length - 1] as number, d))));
    const b = solid(c.x, c.z);
    // A crossbuck's post stands in the soft dark at its foot, as the town's poles and lamp posts do.
    // Every crossing of the spur is a public one: flashers on its crossbucks, lit all night by a code of the crossing's own.
    const code = nightCode(6 + (Math.abs(Math.floor(c.x * 7 + c.z * 3)) % 8), UNTIL_DAWN);
    const foot = (x: number, z: number, base: number, fn: () => void): void => withContact(shade?.(x, z), () => standing(g, b, x, z, 1, 0, base, columnFeet(0.05, CROSSBUCK_POST), fn));
    crossingOn(onHighway ? flushEnv : env, { ...f, x: c.x, z: c.z }, b, flat(c.x, c.z), c, low ? 1 : 0, onHighway ? { flush: true, flashers: true, foot, code } : { lower: 0.012, track, foot, flashers: true, code });
  }
}

/** The switch stand at the turnout's heel: a low post with a lever and a target, beside the track on the side away from the spur's curve. */
function turnout(frames: readonly Frame[], solid: Sink): void {
  const f = frameAlong(frames, SWITCH_AT);
  const aim = frameAlong(frames, TURNOUT_LENGTH);
  // The side the spur curves toward: the stand is on the other.
  const toward = (aim.x - f.x) * f.nx + (aim.z - f.z) * f.nz;
  const side = toward > 0 ? -1 : 1;
  const x = f.x + f.nx * side * SWITCH_BESIDE;
  const z = f.z + f.nz * side * SWITCH_BESIDE;
  const b: MeshBuilder = solid(x, z);
  const post: Rgb = TIMBER_WEATHERED;
  withMat("wood", () => b.box(x, z, f.g, 1, 0, 0.1, 0.1, 0.9, post, post));
  withMat("painted", () => b.box(x, z, f.g + 0.9, f.nx, f.nz, 0.28, 0.02, 0.28, scaled(post, 1.6), scaled(post, 1.6)));
  withMat("steel", () => b.box(x, z, f.g + 0.2, f.nx, f.nz, 0.34, 0.03, 0.05, RAIL, RAIL));
}
