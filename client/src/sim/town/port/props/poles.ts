/**
 * Utility poles and their wires. A line of wooden poles runs down one side of each street (the side and the spacing vary by the street's
 * era: tighter and more ragged in the old plat, wider on the edges), every 35 to 45 m, behind the curb in the verge (or at the edge of a
 * narrow sidewalk), or at the shoulder's edge where the street has no curb; never in a drive's mouth, an alley's or a junction's corner
 * (the keep-out boxes of `context.ts`). The older streets carry crossarms with insulators, the newer pin brackets; some poles lean,
 * some carry a transformer can, some have the stub of the pole they replaced beside them, a streetlight reaches out from one near some
 * junctions. Every building that is lived in (or kept power to) is dropped a service wire from the nearest pole of its street.
 */
import { bearingU, bearingV } from "../../bearings.js";
import { segDist } from "../../geom.js";
import { chance, range, next } from "../../rng.js";
import type { Drop, Pole, StreetKind } from "../../types.js";
import { boxAt } from "./boxes.js";
import { at, sub, type Context, type StreetFrame } from "./context.js";
import { put, type Out } from "./out.js";
import * as T from "./tuning.js";
import { TAG } from "./vehicles.js";
import { frontStreetOf, quaySideOf } from "../frontStreet.js";

/** The streets whose junctions always have a light. */
const MAJOR: readonly StreetKind[] = ["highway", "avenue", "main"];

type MutablePole = { -readonly [K in keyof Pole]: Pole[K] };

/** Which side of a street the line stands on, and how far from the centre line its poles stand. */
function lineSide(ctx: Context, f: StreetFrame): { side: 0 | 1; t: number } | null {
  const rng = sub(ctx.seed0, TAG.pole, f.street.id * 5);
  const flip = next(rng) < 0.5;
  // The front street's line stands on its land side, where the service is: the quay's side has the apron and the water.
  const frontSt = frontStreetOf(ctx.plan);
  const sides: (0 | 1)[] = frontSt !== null && frontSt.id === f.street.id ? [(1 - quaySideOf(frontSt, ctx.plan.quay.seaward)) as 0 | 1] : flip ? [0, 1] : [1, 0];
  for (const side of sides) {
    const e = f.edge.sides[side];
    // Which side has the lots with buildings (the line goes where the service is).
    const t = e.curb
      ? f.hw + 0.18 + (e.verge >= T.POLE_VERGE_MIN ? e.verge * 0.5 : T.POLE_ON_WALK)
      : f.hw + Math.max(0.5, e.verge - T.POLE_SHOULDER_IN);
    if (e.curb || e.verge >= 0.6) return { side, t: (side === 0 ? 1 : -1) * t };
  }
  return null;
}

export function planPoles(ctx: Context, out: Out): void {
  const byStreet: number[][] = ctx.frames.map(() => []);
  for (const f of ctx.frames) {
    if (f === undefined) continue;
    const st = f.street;
    if (st.kind !== "main" && st.kind !== "avenue" && st.kind !== "street") continue;
    const rng = sub(ctx.seed0, TAG.pole, f.street.id * 5 + 1);
    const line = lineSide(ctx, f);
    if (line === null) continue;
    const era = f.edge.era;
    const [lo, hi] = T.POLE_SPACING[era];
    const arm: 0 | 1 | 2 = chance(rng, T.CROSSARM[era]) ? 1 : 2;
    let s = range(rng, 6, lo);
    let prev = -1;
    while (s < f.length - 5) {
      let placed = false;
      for (const nudge of [0, 1.5, -1.5, 3, -3, 4.5, -4.5, 6, -6]) {
        const ss = s + nudge;
        if (ss < 3 || ss > f.length - 3) continue;
        const p = at(f, ss, line.t);
        if (!put(ctx, out, boxAt(p.x, p.z, f.tx, f.tz, 0.42, 0.42), "pole", { margin: 0.5 })) continue;
        const leans = chance(rng, T.POLE_LEAN);
        const la = leans ? range(rng, 0.12, 0.55) : range(rng, 0, 0.04);
        const dir = next(rng) < 0.5 ? 1 : -1;
        const along = next(rng) < 0.5;
        const id = out.poles.length;
        const pole: MutablePole = {
          id, street: st.id, x: p.x, z: p.z, height: range(rng, T.POLE_HEIGHT.min, T.POLE_HEIGHT.max), lx: (along ? f.tx : f.nx) * la * dir, lz: (along ? f.tz : f.nz) * la * dir,
          arm, transformer: chance(rng, T.POLE_TRANSFORMER), light: null, stub: chance(rng, T.POLE_STUB), next: -1, seed: Math.floor(next(rng) * 0x7fffffff),
        };
        if (pole.stub) {
          const sp = at(f, ss + 0.9, line.t);
          const stub = boxAt(sp.x, sp.z, f.tx, f.tz, 0.4, 0.4);
          if (put(ctx, out, stub, "pole", { margin: 0.1 })) pole.stub = true;
          else pole.stub = false;
        }
        out.poles.push(pole);
        (byStreet[st.id] as number[]).push(id);
        if (prev >= 0) (out.poles[prev] as MutablePole).next = id;
        prev = id;
        s = ss;
        placed = true;
        break;
      }
      s += placed ? range(rng, lo, hi) : range(rng, 8, 14);
    }
  }
  // Street lights. A light at every junction that a highway, avenue or main street takes part in, and at about half of the others (alleys, stairs, the rail and a street's
  // bare end have none); then along each avenue and main street a light wherever the next one is more than `LIGHT_GAP` m off. Each lamp is its own random stream, so no pole's
  // other draws move.
  const lit = (p: Pole): boolean => p.light !== null;
  // On the front street a light is never put on a pole beside a lamp of the quay: the two are staggered (`frontStreetLamps`).
  const frontSt = frontStreetOf(ctx.plan);
  const frontFrame = frontSt === null ? undefined : ctx.frames[frontSt.id];
  const quayAt = frontFrame === undefined ? [] : quayLampsAlong(ctx, frontFrame);
  const beside = (sid: number, x: number, z: number): boolean => frontFrame !== undefined && frontSt !== null && sid === frontSt.id && quayAt.some((q) => Math.abs(q - ((x - frontFrame.ax) * frontFrame.tx + (z - frontFrame.az) * frontFrame.tz)) < T.FRONT_LAMP_CLEAR);
  const armOf = (p: MutablePole): void => {
    const f = ctx.frames[p.street] as StreetFrame;
    // The arm reaches toward the roadway's centre line.
    const sc = (p.x - f.ax) * f.tx + (p.z - f.az) * f.tz;
    const c = at(f, sc, 0);
    const ox = c.x - p.x;
    const oz = c.z - p.z;
    const l = Math.sqrt(ox * ox + oz * oz);
    if (l > 0.1) p.light = { ox: ox / l, oz: oz / l };
  };
  for (const j of ctx.plan.junctions) {
    if (j.legs.length < 3 || j.kind === "alley" || j.kind === "rail" || j.kind === "stair" || j.kind === "road end") continue;
    const rng = sub(ctx.seed0, TAG.pole, 100000 + j.id);
    const major = j.kind === "highway" || j.streets.some((sid) => MAJOR.includes(ctx.plan.streets[sid]?.kind as StreetKind));
    if (!chance(rng, T.JUNCTION_LIGHT) && !major) continue;
    let best: MutablePole | null = null;
    let bestD = major ? T.JUNCTION_POLE_REACH_MAJOR : T.JUNCTION_POLE_REACH;
    for (const sid of j.streets) {
      for (const pid of byStreet[sid] ?? []) {
        const p = out.poles[pid] as MutablePole;
        const d = Math.sqrt((p.x - j.x) * (p.x - j.x) + (p.z - j.z) * (p.z - j.z));
        if (d < bestD && p.light === null && !beside(sid, p.x, p.z)) {
          bestD = d;
          best = p;
        }
      }
    }
    if (best !== null) {
      armOf(best);
      continue;
    }
    // No pole of the line is near the junction (a highway's, where the line is the street's; or a street's end, or where a main line's poles stand far off): a pole of its own is set beside it, on the first of its streets and offsets that has room, and carries the light alone (no wires).
    const lr = sub(ctx.seed0, TAG.pole, 300000 + j.id);
    let placed = false;
    for (const sid of j.streets) {
      const f = ctx.frames[sid];
      if (f === undefined || f.street.kind === "highway" || f.street.kind === "rail" || f.street.kind === "wharf" || f.street.kind === "stair" || f.street.kind === "alley") continue;
      // (A street with no verge and no curb, the road inland that meets the highway, has no line of its own: its light stands two metres off the roadway's edge, on either side, and is held clear of everything but the junction's own clearance, which is the whole of that short, wide street.)
      const line = lineSide(ctx, f);
      const lines = line !== null ? [line.t] : [f.hw + 2, -(f.hw + 2)];
      const sj = (j.x - f.ax) * f.tx + (j.z - f.az) * f.tz;
      for (const [off, lt] of lines.flatMap((t) => [9, -9, 12, -12, 15, -15, 19, -19, 24, -24].map((o) => [o, t] as const))) {
        const ss = sj + off;
        if (ss < 3 || ss > f.length - 3) continue;
        const p = at(f, ss, lt);
        if (beside(f.street.id, p.x, p.z)) continue;
        const box = boxAt(p.x, p.z, f.tx, f.tz, 0.42, 0.42);
        if (line !== null) {
          if (!put(ctx, out, box, "pole", { margin: 0.5 })) continue;
        } else {
          if (ctx.occ.hits(box, 0.5, undefined, "keep:junction")) continue;
          ctx.occ.add(box, "pole");
          out.solids.push(box);
        }
        const id = out.poles.length;
        const pole: MutablePole = {
          id, street: f.street.id, x: p.x, z: p.z, height: range(lr, T.POLE_HEIGHT.min, T.POLE_HEIGHT.max), lx: 0, lz: 0, arm: 0, transformer: false, light: null, stub: false, next: -1, seed: Math.floor(next(lr) * 0x7fffffff),
        };
        out.poles.push(pole);
        armOf(pole);
        placed = true;
        break;
      }
      if (placed) break;
    }
  }
  // Along an avenue or main street (the highway's own line is not this plan's): where the next light is far, the pole of the street that best splits the gap carries one.
  for (const f of ctx.frames) {
    if (f === undefined || (f.street.kind !== "main" && f.street.kind !== "avenue")) continue;
    const poles = (byStreet[f.street.id] ?? []).map((pid) => out.poles[pid] as MutablePole);
    if (poles.length === 0) continue;
    const along = (p: Pole): number => (p.x - f.ax) * f.tx + (p.z - f.az) * f.tz;
    // The poles tried (an arm that could not be drawn leaves the pole dark: it is not tried again).
    const tried: number[] = [];
    for (;;) {
      // The lights that serve this street: those of any pole within a verge of its line, and the street's two ends.
      const marks: number[] = [0, f.length];
      for (const p of out.poles) {
        if (!lit(p)) continue;
        const lat = Math.abs((p.x - f.ax) * f.nx + (p.z - f.az) * f.nz);
        const sp = along(p);
        if (lat < T.LIGHT_REACH_ACROSS && sp > -T.LIGHT_REACH_ACROSS && sp < f.length + T.LIGHT_REACH_ACROSS) marks.push(sp);
      }
      marks.sort((x, y) => x - y);
      let lo = 0;
      let hi = 0;
      for (let i = 1; i < marks.length; i++) {
        if ((marks[i] as number) - (marks[i - 1] as number) > hi - lo) {
          lo = marks[i - 1] as number;
          hi = marks[i] as number;
        }
      }
      if (hi - lo <= T.LIGHT_GAP) break;
      const mid = (lo + hi) / 2;
      let pick: MutablePole | null = null;
      let pd = Infinity;
      for (const p of poles) {
        if (lit(p) || tried.includes(p.id)) continue;
        const sp = along(p);
        if (sp <= lo + 10 || sp >= hi - 10) continue;
        const d = Math.abs(sp - mid);
        if (d < pd) {
          pd = d;
          pick = p;
        }
      }
      if (pick === null) break;
      tried.push(pick.id);
      armOf(pick);
    }
  }
  frontStreetLamps(ctx, out, armOf);
  crossStreetLamps(ctx, out, armOf, byStreet, lineSide);
  stripLamps(ctx, out);
  crossingLamps(ctx, out);
  // Service drops: each building that has power, from the nearest pole of the street it fronts.
  for (const info of ctx.lots) {
    const b = info.building;
    if (b === undefined || b.state === "ruin" || b.front === null || info.street < 0) continue;
    const rng = sub(ctx.seed0, TAG.pole, 200000 + b.id);
    if (b.state === "vacant" && !chance(rng, 0.6)) continue;
    const poles = byStreet[info.street] ?? [];
    if (poles.length === 0) continue;
    const f = ctx.frames[info.street] as StreetFrame;
    const sb = (b.centre.x - f.ax) * f.tx + (b.centre.z - f.az) * f.tz;
    let bestP = -1;
    let bd = Infinity;
    for (const pid of poles) {
      const p = out.poles[pid] as Pole;
      const d = Math.abs((p.x - f.ax) * f.tx + (p.z - f.az) * f.tz - sb);
      if (d < bd) {
        bd = d;
        bestP = pid;
      }
    }
    const p = out.poles[bestP] as Pole;
    const u = bearingU(b.bearing);
    const v = bearingV(b.bearing);
    const fr = b.front;
    const reach = Math.abs(fr.x * u.x + fr.z * u.z) * b.halfAlong + Math.abs(fr.x * v.x + fr.z * v.z) * b.halfAcross;
    const wx = -fr.z;
    const wz = fr.x;
    const hw = Math.abs(wx * u.x + wz * u.z) * b.halfAlong + Math.abs(wx * v.x + wz * v.z) * b.halfAcross;
    const lat = (p.x - b.centre.x) * wx + (p.z - b.centre.z) * wz;
    const off = Math.max(-hw + 0.8, Math.min(hw - 0.8, lat));
    const ax = b.centre.x + fr.x * (reach + 0.05) + wx * off;
    const az = b.centre.z + fr.z * (reach + 0.05) + wz * off;
    const d = Math.sqrt((ax - p.x) * (ax - p.x) + (az - p.z) * (az - p.z));
    if (d > T.DROP_REACH) continue;
    const drop: Drop = { pole: bestP, building: b.id, x: ax, z: az, y: Math.max(2.4, Math.min(b.height - 0.5, 6.2)) };
    out.drops.push(drop);
  }
}

/**
 * A lamp at about the middle of each downtown cross street's block (its stretch between two of its junctions) of `CROSS_LAMP_LEAST` m or more: the plan's pole rule lights the avenues, the main streets and the front street,
 * and a cross street between two lit corners is dark along its 60 to 100 m. A lit pole already within `CROSS_LAMP_NEAR` of the middle serves it; else the nearest unlit pole of the street's line within `CROSS_LAMP_POLE` of the middle
 * takes the lamp; else a pole of its own is set there, on the line's side, where it has room. (A cross street is a street of the old plat, a downtown block beside it, that runs across the front street's line.)
 */
function crossStreetLamps(ctx: Context, out: Out, armOf: (p: MutablePole) => void, byStreet: number[][], line: (ctx: Context, f: StreetFrame) => { side: 0 | 1; t: number } | null): void {
  const plan = ctx.plan;
  const front = frontStreetOf(plan);
  if (front === null || plan.downtown.length === 0) return;
  const fl = Math.sqrt((front.b.x - front.a.x) * (front.b.x - front.a.x) + (front.b.z - front.a.z) * (front.b.z - front.a.z));
  const fx = (front.b.x - front.a.x) / fl;
  const fz = (front.b.z - front.a.z) / fl;
  for (const f of ctx.frames) {
    if (f === undefined) continue;
    const st = f.street;
    if (st.kind !== "street" || st.plat !== "old" || st.id === front.id) continue;
    // Across the front street's line, with a block of the downtown beside it.
    if (Math.abs(f.tx * fx + f.tz * fz) > 0.4) continue;
    // Whether a block of the downtown stands beside the stretch of the street from `lo` to `hi` along it.
    const besideStretch = (lo: number, hi: number): boolean =>
      plan.downtown.some((id) => (plan.blocks[id] as { polygon: readonly { x: number; z: number }[] }).polygon.some((q) => {
        const lat = Math.abs((q.x - f.ax) * f.nx + (q.z - f.az) * f.nz);
        const sp = (q.x - f.ax) * f.tx + (q.z - f.az) * f.tz;
        return lat <= st.width / 2 + 2 && sp >= lo - 2 && sp <= hi + 2;
      }));
    // Its blocks: from end to end, cut at each junction that it is in.
    const marks: number[] = [0, f.length];
    for (const j of plan.junctions) {
      if (j.legs.length < 3 || !j.streets.includes(st.id)) continue;
      const sj = (j.x - f.ax) * f.tx + (j.z - f.az) * f.tz;
      if (sj > 0 && sj < f.length) marks.push(sj);
    }
    marks.sort((p, q) => p - q);
    const along = (p: Pole): number => (p.x - f.ax) * f.tx + (p.z - f.az) * f.tz;
    const lat = (p: Pole): number => Math.abs((p.x - f.ax) * f.nx + (p.z - f.az) * f.nz);
    for (let i = 1; i < marks.length; i++) {
      const lo = marks[i - 1] as number;
      const hi = marks[i] as number;
      if (hi - lo < T.CROSS_LAMP_LEAST || !besideStretch(lo, hi)) continue;
      const mid = (lo + hi) / 2;
      if (out.poles.some((p) => p.light !== null && lat(p) < T.LIGHT_REACH_ACROSS && Math.abs(along(p) - mid) < T.CROSS_LAMP_NEAR)) continue;
      let pick: MutablePole | null = null;
      let pd = Infinity;
      for (const pid of byStreet[st.id] ?? []) {
        const p = out.poles[pid] as MutablePole;
        if (p.light !== null) continue;
        const d = Math.abs(along(p) - mid);
        if (d <= T.CROSS_LAMP_POLE && d < pd) {
          pd = d;
          pick = p;
        }
      }
      if (pick !== null) {
        armOf(pick);
        continue;
      }
      // A pole of its own: on the line's side where the street has one, at the middle or a little off it.
      const ln = line(ctx, f);
      if (ln === null) continue;
      const rng = sub(ctx.seed0, TAG.pole, 400000 + st.id * 64 + i);
      for (const off of [0, 3, -3, 6, -6, 9, -9]) {
        const ss = mid + off;
        if (ss < 3 || ss > f.length - 3) continue;
        const p = at(f, ss, ln.t);
        if (!put(ctx, out, boxAt(p.x, p.z, f.tx, f.tz, 0.42, 0.42), "pole", { margin: 0.5 })) continue;
        const id = out.poles.length;
        const pole: MutablePole = {
          id, street: st.id, x: p.x, z: p.z, height: range(rng, T.POLE_HEIGHT.min, T.POLE_HEIGHT.max), lx: 0, lz: 0, arm: 0, transformer: false, light: null, stub: false, next: -1, seed: Math.floor(next(rng) * 0x7fffffff),
        };
        out.poles.push(pole);
        (byStreet[st.id] as number[]).push(id);
        armOf(pole);
        break;
      }
    }
  }
}

/**
 * Lamp poles on the front street's land side, every `FRONT_LAMP_SPACING` metres from end to end, each between two of the quay's lamps and not beside one (`FRONT_LAMP_CLEAR` along the street): the street
 * the town walks at night is lit by its own poles as the quay is by its own, staggered against it. A pole carries its light alone (no wires), on the walk's edge by the curb, kept out of a drive's mouth, an alley's
 * and a junction's corner like any other (`put`); where the keep-outs leave no place in the spacing's band, the band is let out a little.
 */
/** The quay's lamps beside a street, metres from its start. */
function quayLampsAlong(ctx: Context, f: StreetFrame): number[] {
  const out: number[] = [];
  for (const l of ctx.plan.harbour.lights) {
    if (l.kind !== "quay lamp") continue;
    const d = Math.abs((l.x - f.ax) * f.nx + (l.z - f.az) * f.nz);
    if (d > f.hw + 8) continue;
    out.push((l.x - f.ax) * f.tx + (l.z - f.az) * f.tz);
  }
  return out;
}

function frontStreetLamps(ctx: Context, out: Out, armOf: (p: MutablePole) => void): void {
  const front = frontStreetOf(ctx.plan);
  if (front === null) return;
  const f = ctx.frames[front.id];
  if (f === undefined) return;
  const land = (1 - quaySideOf(front, ctx.plan.quay.seaward)) as 0 | 1;
  const e = f.edge.sides[land];
  const lat = (land === 0 ? 1 : -1) * (e.curb ? f.hw + 0.18 + (e.verge >= T.POLE_VERGE_MIN ? e.verge * 0.5 : T.POLE_ON_WALK) : f.hw + Math.max(0.5, e.verge - T.POLE_SHOULDER_IN));
  const quayLamps = quayLampsAlong(ctx, f);
  const apart = (s: number): number => quayLamps.reduce((m, q) => Math.min(m, Math.abs(q - s)), Infinity);
  // The lights the street has already (a junction's light on a pole beside it): they are part of the line, and a new pole keeps `FRONT_LAMP_LEAST` from each.
  const have = out.poles
    .filter((p) => p.light !== null && Math.abs((p.x - f.ax) * f.nx + (p.z - f.az) * f.nz) <= f.hw + 7)
    .map((p) => (p.x - f.ax) * f.tx + (p.z - f.az) * f.tz)
    .filter((x) => x > -5 && x < f.length + 5)
    .sort((x, y) => x - y);
  const rng = sub(ctx.seed0, TAG.pole, 400000 + front.id);
  let prev = -1;
  let first = true;
  for (let guard = 0; guard < 40; guard++) {
    const [s0, s1] = first ? T.FRONT_LAMP_FIRST : [prev + T.FRONT_LAMP_SPACING[0], prev + T.FRONT_LAMP_SPACING[1]];
    // A light the street has already, within the band or a little past it, is the next one in the line.
    const kept = have.find((x) => x >= (first ? 0 : prev + T.FRONT_LAMP_LEAST) && x <= s1 + 7);
    if (kept !== undefined) {
      prev = kept;
      first = false;
      continue;
    }
    // Where a light the street has is just past the band, the new pole stands about midway to it, so that the two gaps are both within the band's reach.
    const ahead = have.find((x) => x > s1 + 7 && x <= (first ? 0 : prev) + 2 * (s1 - (first ? 0 : prev)) + 10);
    const target = ahead !== undefined ? ((first ? 0 : prev) + ahead) / 2 : s0 + (s1 - s0) * next(rng);
    if (target > f.length - 3) break;
    let placed = false;
    {
      // Places in and a little out of the band (the further out, the worse), those farthest from a lamp of the quay first (the stagger), the ones near the target before the rest.
      const lo = Math.max(3, first ? s0 - 10 : s0 - 3);
      const hi = s1 + 22;
      const cands: { s: number; k: number }[] = [];
      for (let s = lo; s <= Math.min(hi, f.length - 3); s += 0.5) {
        if (have.some((x) => Math.abs(x - s) < T.FRONT_LAMP_LEAST) || apart(s) < T.FRONT_LAMP_CLEAR) continue;
        const out0 = s < s0 ? s0 - s : s > s1 ? s - s1 : 0;
        cands.push({ s, k: Math.min(apart(s), T.FRONT_LAMP_CLEAR * 1.6) - Math.abs(s - target) * (ahead !== undefined ? 1.2 : 0.02) - out0 * 2 });
      }
      cands.sort((a, b) => b.k - a.k || a.s - b.s);
      for (const c of cands) {
        const p = at(f, c.s, lat);
        if (!put(ctx, out, boxAt(p.x, p.z, f.tx, f.tz, 0.42, 0.42), "pole", { margin: 0.5 })) continue;
        const id = out.poles.length;
        const pole: MutablePole = {
          id, street: front.id, x: p.x, z: p.z, height: range(rng, T.POLE_HEIGHT.min, T.POLE_HEIGHT.max), lx: 0, lz: 0, arm: 0, transformer: false, light: null, stub: false, next: -1, seed: Math.floor(next(rng) * 0x7fffffff),
        };
        out.poles.push(pole);
        armOf(pole);
        prev = c.s;
        placed = true;
        break;
      }
    }
    first = false;
    if (!placed) prev = target;
  }
}

/** The buildings of the highway's strip, whose lots keep a lamp on a pole where a lot is big. */
const STRIP_KINDS: readonly string[] = ["gas station", "motel", "restaurant", "garage", "big-box store"];

/** The street whose line passes nearest (x, z): the street a lamp pole of no street's line is counted with. */
function nearestStreet(ctx: Context, x: number, z: number): number {
  let best = -1;
  let bd = Infinity;
  for (const f of ctx.frames) {
    if (f === undefined) continue;
    const d = segDist({ x, z }, f.street.a, f.street.b);
    if (d < bd) {
      bd = d;
      best = f.street.id;
    }
  }
  return best < 0 ? 0 : best;
}

/**
 * A lot lamp on a pole, in each lot of the highway's strip that is `LOT_LAMP_LEAST` m or more across at its shorter side (two where it is `LOT_LAMP_TWO` or more): 3.5 to 9 m in from the frontage, the lamp's arm reaching into the lot
 * toward the building, as the strip's lots are lit by their owners. Only a lot whose building is open has one; a pole carries its light alone (no wires).
 */
function stripLamps(ctx: Context, out: Out): void {
  for (const info of ctx.lots) {
    const b = info.building;
    if (b === undefined || b.state !== "open" || !STRIP_KINDS.includes(b.kind)) continue;
    const least = Math.min(info.frontLen, info.depth);
    if (least < T.LOT_LAMP_LEAST) continue;
    const n = least >= T.LOT_LAMP_TWO ? 2 : 1;
    const rng = sub(ctx.seed0, TAG.pole, 500000 + b.id);
    for (let k = 0; k < n; k++) {
      const s = info.frontLen * (n === 1 ? 0.5 : k === 0 ? 0.27 : 0.73);
      let done = false;
      for (const d of [3.5, 5, 7, 2.5, 9, 11, 14]) {
        for (const nudge of [0, 2, -2, 4, -4, 6, -6, 8, -8]) {
          const x = info.ox + info.tx * (s + nudge) + info.dx * d;
          const z = info.oz + info.tz * (s + nudge) + info.dz * d;
          if (!put(ctx, out, boxAt(x, z, info.tx, info.tz, 0.42, 0.42), "pole", { lot: info, margin: 0.5 })) continue;
          out.poles.push({
            id: out.poles.length, street: info.street >= 0 ? info.street : nearestStreet(ctx, x, z), x, z, height: range(rng, T.POLE_HEIGHT.min, T.POLE_HEIGHT.max), lx: 0, lz: 0, arm: 0, transformer: false,
            light: { ox: info.dx, oz: info.dz }, stub: false, next: -1, seed: Math.floor(next(rng) * 0x7fffffff),
          });
          done = true;
          break;
        }
        if (done) break;
      }
    }
  }
}

/**
 * A lamp on a pole at each public grade crossing (a street's or the highway's across the main line or the spur; a private crossing has none): where a lit pole already stands within `CROSSING_LAMP_NEAR` of the crossing's
 * middle it serves, else a pole of its own is set 7 to 14 m along the way from the crossing and 2.4 to 6.5 m off the roadway's edge, where it has room, its arm reaching toward the crossing.
 */
function crossingLamps(ctx: Context, out: Out): void {
  const plan = ctx.plan;
  for (let i = 0; i < plan.rail.crossings.length; i++) {
    const c = plan.rail.crossings[i] as (typeof plan.rail.crossings)[number];
    if (c.kind === "private") continue;
    if (out.poles.some((p) => p.light !== null && (p.x - c.x) * (p.x - c.x) + (p.z - c.z) * (p.z - c.z) < T.CROSSING_LAMP_NEAR * T.CROSSING_LAMP_NEAR)) continue;
    const rng = sub(ctx.seed0, TAG.pole, 600000 + i);
    const half = c.roadway / 2;
    let done = false;
    for (const along of [9, -9, 11, -11, 7, -7, 14, -14]) {
      for (const lat of [half + 2.4, -(half + 2.4), half + 4, -(half + 4), half + 6.5, -(half + 6.5)]) {
        const x = c.x + c.dx * along - c.dz * lat;
        const z = c.z + c.dz * along + c.dx * lat;
        if (!put(ctx, out, boxAt(x, z, c.dx, c.dz, 0.42, 0.42), "pole", { margin: 0.5 })) continue;
        const ox = c.x - x;
        const oz = c.z - z;
        const l = Math.sqrt(ox * ox + oz * oz);
        out.poles.push({
          id: out.poles.length, street: nearestStreet(ctx, x, z), x, z, height: range(rng, T.POLE_HEIGHT.min, T.POLE_HEIGHT.max), lx: 0, lz: 0, arm: 0, transformer: false,
          light: { ox: ox / l, oz: oz / l }, stub: false, next: -1, seed: Math.floor(next(rng) * 0x7fffffff),
        });
        done = true;
        break;
      }
      if (done) break;
    }
  }
}
