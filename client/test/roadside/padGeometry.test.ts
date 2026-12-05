/**
 * A pull-off drawn (`game/town/padGeometry.ts`) and the highway cut at its drive (`highwayCells.ts`): the vertices of a stop near and far are held between a floor and a cap, a stop built twice is the same arrays in any order, no
 * two faces that look the same way lie within 2 cm, the highway's cells leave the drive's apron out with no gap and nothing laid twice, the level change is where the far form differs from the near by under two pixels
 * (a 1,080-pixel frame at the game's field of view), and a build releases its working records once its meshes are made.
 */
import "../../src/terrain.js";
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { padX } from "../../src/sim/roadside/pad.js";
import { SURFACE_FLOATS, RETRO_BASE, RETRO_SPAN } from "../../src/game/town/meshBuilder.js";
import { SHEETING } from "../../src/game/town/roadsideGeometry.js";
import { CAMERA_SHEETING, PLATE_SHEETING } from "../../src/game/town/padGeometry.js";
import { apronQuad, mouthsIn, padArrays, signArrays, type MeshArrays } from "../../src/game/town/padGeometry.js";
import { PAD_FULL, PAD_LOW } from "../../src/game/town/padParts.js";
import { HIGHWAY_CELL, highwayCell, highwayWorld } from "../../src/game/town/highwayCells.js";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { padsOf } from "../../src/sim/roadside/pad.js";
import { GAS, PULLOFF } from "../../src/sim/roadside/tunables.js";
import { RULE, unsafePatches } from "../townWorld/townFaces.js";
import { trianglesOf as nearTriangles, type Tri } from "../townWorld/nearPlanes.js";
import { walked } from "./worlds.js";

const SEED = 20261121;
const OTHER = [1, 7];

/** Vertices a stop near and far, and a sign near and far, are held between: the floor says what a stop is made of, the cap what it may grow to (measured over 41 worlds: a stop near 636 to 796, far 141 to 201). */
const NEAR = { floor: 600, cap: 920 };
const FAR = { floor: 90, cap: 150 };
const SIGN_NEAR = { floor: 70, cap: 100 };
const SIGN_FAR = { floor: 24, cap: 34 };

/** The cell of the highway before the table is held: the paving as it was. Built first, before any thread holds a table. */
const mouthZ = ((): number => {
  const t = walked(SEED).table;
  let first = -1;
  for (let i = 0; i < t.n; i++) if (t.kind[i] === PULLOFF && (t.z[i] as number) > 0) { first = i; break; }
  return t.z[first] as number;
})();
const CELL = Math.floor(mouthZ / HIGHWAY_CELL);
const without = highwayCell(highwayWorld(SEED), CELL, 0);

installStops(SEED, walked(SEED).table);
for (const s of OTHER) installStops(s, walked(s).table);

const verts = (a: MeshArrays | null): number => (a === null ? 0 : a.positions.length / 3);
/** The pull-offs' stops (a beach access's geometry is `beachGeometry.test.ts`'s). */
const stopsOf = (seed: number): number[] => padsOf(seed).layouts.filter((l) => l.kind === PULLOFF).map((l) => l.stop);

describe("a pull-off's vertices", () => {
  it("stay between a floor and a cap, near and far, and a sign ahead's too, in three worlds", () => {
    let pads = 0;
    for (const seed of [SEED, ...OTHER]) {
      for (const stop of stopsOf(seed)) {
        const near = padArrays(seed, stop, 0);
        const far = padArrays(seed, stop, 1);
        const n = verts(near.flat) + verts(near.solid);
        const f = verts(far.flat) + verts(far.solid);
        expect(n, `stop ${stop} of ${seed} near`).toBeGreaterThanOrEqual(NEAR.floor);
        expect(n, `stop ${stop} of ${seed} near`).toBeLessThanOrEqual(NEAR.cap);
        expect(f, `stop ${stop} of ${seed} far`).toBeGreaterThanOrEqual(FAR.floor);
        expect(f, `stop ${stop} of ${seed} far`).toBeLessThanOrEqual(FAR.cap);
        expect(n).toBeGreaterThan(f);
        const l = padsOf(seed).layouts.find((q) => q.stop === stop);
        for (let k = 0; k < (l?.signs.length ?? 0); k++) {
          const sn = verts(signArrays(seed, stop, k, 0).solid);
          const sf = verts(signArrays(seed, stop, k, 1).solid);
          expect(sn, "a sign near").toBeGreaterThanOrEqual(SIGN_NEAR.floor);
          expect(sn).toBeLessThanOrEqual(SIGN_NEAR.cap);
          expect(sf, "a sign far").toBeGreaterThanOrEqual(SIGN_FAR.floor);
          expect(sf).toBeLessThanOrEqual(SIGN_FAR.cap);
        }
        pads++;
      }
    }
    expect(pads).toBeGreaterThan(40);
  }, 120_000);

  it("are nothing at a gas station", () => {
    const t = walked(SEED).table;
    let others = 0;
    for (let i = 0; i < t.n; i++) {
      if (t.kind[i] !== GAS) continue;
      const a = padArrays(SEED, i, 0);
      expect(a.flat).toBeNull();
      expect(a.solid).toBeNull();
      others++;
    }
    expect(others).toBeGreaterThan(0);
  });
});

describe("a stop built twice", () => {
  it("is the same arrays, in any order, as a stop built once", () => {
    const stops = stopsOf(SEED);
    const key = (a: MeshArrays | null): string => (a === null ? "none" : `${Array.from(a.positions.slice(0, 600)).join(",")}|${Array.from(a.indices.slice(0, 600)).join(",")}|${a.positions.length}|${a.indices.length}`);
    const forward = stops.map((s) => `${key(padArrays(SEED, s, 0).flat)}#${key(padArrays(SEED, s, 0).solid)}`);
    const reverse = stops.slice().reverse().map((s) => `${key(padArrays(SEED, s, 0).flat)}#${key(padArrays(SEED, s, 0).solid)}`).reverse();
    expect(reverse).toEqual(forward);
    const sign = (s: number): string => key(signArrays(SEED, s, 0, 0).solid);
    expect(sign(stops[3] as number)).toBe(sign(stops[3] as number));
    // Two stops are not one another.
    expect(new Set(forward).size).toBeGreaterThan(5);
  }, 120_000);
});

describe("the faces of a stop", () => {
  it("are 2 cm apart or more where they look the same way and overlap, in the near and the far level, on the pads of two worlds", () => {
    for (const lod of [0, 1] as const) {
      for (const seed of [SEED, 1]) {
        const tris: Tri[] = [];
        for (const stop of stopsOf(seed)) {
          const a = padArrays(seed, stop, lod);
          if (a.flat !== null) nearTriangles(a.flat, "flat", tris);
          if (a.solid !== null) nearTriangles(a.solid, "solid", tris);
          const l = padsOf(seed).layouts.find((q) => q.stop === stop);
          for (let k = 0; k < (l?.signs.length ?? 0); k++) {
            const s = signArrays(seed, stop, k, lod).solid;
            if (s !== null) nearTriangles(s, "solid", tris);
          }
        }
        expect(tris.length).toBeGreaterThan(1000);
        const found = unsafePatches({ tris, seed, detail: "full", vertices: 0, triangles: 0 } as never, (x, z) => elevationSampleAt(seed, x, z).h, -100);
        expect(found.found.map((f) => `${(f.patch.area * 1e4).toFixed(0)} cm2 at ${f.patch.at.map((x) => x.toFixed(1)).join(",")} ${f.patch.a.layer}`), `lod ${lod} world ${seed}`).toEqual([]);
        expect(found.flat).toBe(0);
        void RULE;
      }
    }
  }, 300_000);
});

// ---- The highway at the drive.

function trianglesOf(a: MeshArrays): { p: [number, number, number][] }[] {
  const out: { p: [number, number, number][] }[] = [];
  const pos = (i: number): [number, number, number] => [a.positions[i * 3] as number, a.positions[i * 3 + 1] as number, a.positions[i * 3 + 2] as number];
  for (let t = 0; t < a.indices.length; t += 3) {
    const i0 = a.indices[t] as number;
    if ((a.normals[i0 * 3 + 1] as number) < 0.9) continue;
    out.push({ p: [pos(i0), pos(a.indices[t + 1] as number), pos(a.indices[t + 2] as number)] });
  }
  return out;
}

function covers(t: { p: [number, number, number][] }, x: number, z: number): boolean {
  const [a, b, c] = t.p as unknown as [number[], number[], number[]];
  const d = (b[2]! - c[2]!) * (a[0]! - c[0]!) + (c[0]! - b[0]!) * (a[2]! - c[2]!);
  if (Math.abs(d) < 1e-12) return false;
  const u = ((b[2]! - c[2]!) * (x - c[0]!) + (c[0]! - b[0]!) * (z - c[2]!)) / d;
  const v = ((c[2]! - a[2]!) * (x - c[0]!) + (a[0]! - c[0]!) * (z - c[2]!)) / d;
  return u >= -1e-9 && v >= -1e-9 && 1 - u - v >= -1e-9;
}

describe("the highway at a pull-off's drive", () => {
  const t = walked(SEED).table;
  const layout = padsOf(SEED).layouts.find((l) => (t.z[l.stop] as number) === mouthZ);
  const quad = layout === undefined ? [] : apronQuad(t, layout);
  const withCut = highwayCell(highwayWorld(SEED), CELL, 0);
  const apron = padArrays(SEED, layout?.stop ?? 0, 0).flat;

  it("leaves the apron's trapezoid out of its paving: no face of the cell lies in it, and the cell's paving is cut where it was whole", () => {
    expect(layout).toBeDefined();
    expect(mouthsIn(SEED, mouthZ - 20, mouthZ + 20).length).toBe(1);
    expect(without).not.toBeNull();
    expect(withCut).not.toBeNull();
    const centre = (z: number): number => roadCenterX(SEED, z);
    const before = trianglesOf(without as MeshArrays);
    const after = trianglesOf(withCut as MeshArrays);
    // Inside the apron (a point 5 cm in from each edge of its middle row) the cell drew paving before and draws none now.
    const m = layout?.mouth ?? 0;
    let inside = 0;
    let drawnBefore = 0;
    for (let z = m - 3.5; z <= m + 3.5; z += 0.5) {
      for (let u = 3.2; u <= 5.4; u += 0.4) {
        const x = centre(z) + u;
        inside++;
        if (before.some((q) => covers(q, x, z))) drawnBefore++;
        expect(after.some((q) => covers(q, x, z)), `the cell draws at u ${u} z ${z - m}`).toBe(false);
      }
    }
    expect(drawnBefore, "the paving was there before the cut").toBeGreaterThan(inside * 0.8);
    expect(after.length, "the cut changed the cell").not.toBe(before.length);
  });

  it("leaves no gap and lays nothing twice: every point of the mouth's neighbourhood is the road's or the apron's, not both", () => {
    const apronTris = trianglesOf(apron as MeshArrays);
    const after = trianglesOf(withCut as MeshArrays);
    const m = layout?.mouth ?? 0;
    const inQuad = (x: number, z: number, margin: number): boolean => {
      // The point is in the convex quad by at least `margin` from every edge (counter-clockwise or clockwise, whichever the corners are).
      let sign = 0;
      for (let i = 0; i < quad.length; i++) {
        const a = quad[i] as readonly [number, number];
        const b = quad[(i + 1) % quad.length] as readonly [number, number];
        const cross = ((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])) / Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (sign === 0) sign = cross < 0 ? -1 : 1;
        if (cross * sign < margin) return false;
      }
      return true;
    };
    const outQuad = (x: number, z: number, margin: number): boolean => {
      for (let i = 0; i < quad.length; i++) {
        const a = quad[i] as readonly [number, number];
        const b = quad[(i + 1) % quad.length] as readonly [number, number];
        const cross = ((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])) / Math.hypot(b[0] - a[0], b[1] - a[1]);
        const sign = ((quad[1] as readonly [number, number])[0] - (quad[0] as readonly [number, number])[0]) * ((quad[2] as readonly [number, number])[1] - (quad[1] as readonly [number, number])[1]) - ((quad[1] as readonly [number, number])[1] - (quad[0] as readonly [number, number])[1]) * ((quad[2] as readonly [number, number])[0] - (quad[1] as readonly [number, number])[0]) < 0 ? -1 : 1;
        if (cross * sign < -margin) return true;
      }
      return false;
    };
    let inApron = 0;
    let onRoad = 0;
    for (let z = m - 9; z <= m + 9; z += 0.37) {
      for (let u = -3.3; u <= 10.3; u += 0.31) {
        const x = roadCenterX(SEED, z) + u;
        const road = after.some((q) => covers(q, x, z));
        const gravel = apronTris.some((q) => covers(q, x, z));
        if (inQuad(x, z, 0.03)) {
          inApron++;
          expect(gravel, `the apron is missing at u ${u.toFixed(2)} z ${(z - m).toFixed(2)}`).toBe(true);
          expect(road, `the road is drawn over the apron at u ${u.toFixed(2)} z ${(z - m).toFixed(2)}`).toBe(false);
        } else if (outQuad(x, z, 0.03) && u <= 3.3) {
          onRoad++;
          expect(road, `a gap in the paving at u ${u.toFixed(2)} z ${(z - m).toFixed(2)}`).toBe(true);
          expect(gravel).toBe(false);
        }
      }
    }
    expect(inApron).toBeGreaterThan(200);
    expect(onRoad).toBeGreaterThan(200);
  });

  it("says what moved in the cell: the vertices it has with the cut and without", () => {
    const a = (without as MeshArrays).positions.length / 3;
    const b = (withCut as MeshArrays).positions.length / 3;
    expect(b).not.toBe(a);
    // A cell of 128 m is about 5,000 vertices; a drive's cut takes some away and splits some: the change is a few percent.
    expect(Math.abs(b - a) / a).toBeLessThan(0.15);
  });
});

// ---- The level change.

/** The distance from a point to a triangle (the closest point of it: Ericson's, Real-Time Collision Detection). */
function pointTri(p: readonly number[], t: readonly number[]): number {
  const a = [t[0] as number, t[1] as number, t[2] as number];
  const b = [t[3] as number, t[4] as number, t[5] as number];
  const c = [t[6] as number, t[7] as number, t[8] as number];
  const sub = (u: number[], v: readonly number[]): number[] => [u[0]! - v[0]!, u[1]! - v[1]!, u[2]! - v[2]!];
  const dot = (u: number[], v: number[]): number => u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!;
  const ab = sub(b, a);
  const ac = sub(c, a);
  const ap = sub([p[0]!, p[1]!, p[2]!], a);
  const d1 = dot(ab, ap);
  const d2 = dot(ac, ap);
  const hit = (q: number[]): number => Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!);
  if (d1 <= 0 && d2 <= 0) return hit(a);
  const bp = sub([p[0]!, p[1]!, p[2]!], b);
  const d3 = dot(ab, bp);
  const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return hit(b);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return hit([a[0]! + v * ab[0]!, a[1]! + v * ab[1]!, a[2]! + v * ab[2]!]);
  }
  const cp = sub([p[0]!, p[1]!, p[2]!], c);
  const d5 = dot(ab, cp);
  const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return hit(c);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return hit([a[0]! + w * ac[0]!, a[1]! + w * ac[1]!, a[2]! + w * ac[2]!]);
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return hit([b[0]! + w * (c[0]! - b[0]!), b[1]! + w * (c[1]! - b[1]!), b[2]! + w * (c[2]! - b[2]!)]);
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  return hit([a[0]! + ab[0]! * v + ac[0]! * w, a[1]! + ab[1]! * v + ac[1]! * w, a[2]! + ab[2]! * v + ac[2]! * w]);
}

/** How far the near level's furthest vertex stands from the far level's surface, metres. */
function deviation(near: MeshArrays | null, far: MeshArrays | null): number {
  if (near === null) return 0;
  const tris: number[][] = [];
  if (far !== null) {
    for (let t = 0; t < far.indices.length; t += 3) {
      const row: number[] = [];
      for (let k = 0; k < 3; k++) {
        const i = far.indices[t + k] as number;
        row.push(far.positions[i * 3] as number, far.positions[i * 3 + 1] as number, far.positions[i * 3 + 2] as number);
      }
      tris.push(row);
    }
  }
  let worst = 0;
  for (let i = 0; i < near.positions.length; i += 3) {
    const p = [near.positions[i] as number, near.positions[i + 1] as number, near.positions[i + 2] as number];
    let least = Infinity;
    for (const tri of tris) least = Math.min(least, pointTri(p, tri));
    worst = Math.max(worst, least);
  }
  return worst;
}

describe("the level change", () => {
  /** A metre at distance d is `PX` pixels on a 1,080-pixel frame whose vertical field of view is the game's. */
  const pixels = (metres: number, distance: number): number => (metres * 1080) / (2 * distance * Math.tan(GAME_FOV / 2));

  it("is placed where the far form differs from the near by under two pixels: what the near level adds stands that far from the far one", () => {
    let worstPad = 0;
    let worstSign = 0;
    for (const stop of stopsOf(SEED)) {
      const near = padArrays(SEED, stop, 0);
      const far = padArrays(SEED, stop, 1);
      worstPad = Math.max(worstPad, deviation(near.solid, far.solid), deviation(near.flat, far.flat));
      const l = padsOf(SEED).layouts.find((q) => q.stop === stop);
      for (let k = 0; k < (l?.signs.length ?? 0); k++) worstSign = Math.max(worstSign, deviation(signArrays(SEED, stop, k, 0).solid, signArrays(SEED, stop, k, 1).solid));
    }
    // The near level is used within PAD_FULL.near (the switch outward is 40 m later: more room): at that distance the deviation is under two pixels.
    expect(pixels(worstPad, PAD_FULL.near), `a pad deviates ${worstPad.toFixed(2)} m: ${pixels(worstPad, PAD_FULL.near).toFixed(2)} px at ${PAD_FULL.near} m`).toBeLessThan(2);
    expect(pixels(worstSign, PAD_FULL.near), `a sign deviates ${worstSign.toFixed(2)} m`).toBeLessThan(2);
    // The low tier's frame is smaller (720 pixels) and its reach shorter: the same rule.
    expect((pixels(worstPad, PAD_LOW.near) * 720) / 1080, "the low tier's").toBeLessThan(2);
    // And the reach holds the pad's, then the near level's, in order.
    expect(PAD_FULL.near).toBeLessThan(PAD_FULL.build);
    expect(PAD_FULL.build).toBeLessThan(PAD_FULL.release);
  }, 120_000);
});

describe("the sign's sheeting", () => {
  /** The share each vertex carries (float 9, read back), 0 for a vertex that is not retroreflective. */
  function shares(a: MeshArrays | null): number[] {
    const out: number[] = [];
    if (a === null) return out;
    for (let i = 0; i < a.surface.length; i += SURFACE_FLOATS) {
      const k = a.surface[i + 9] as number;
      out.push(k > RETRO_BASE - 0.1 ? (k - RETRO_BASE) / RETRO_SPAN : 0);
    }
    return out;
  };

  it("tags the plate's face at a third of the sheeting and the camera on it at the sheeting, at both levels, and nothing else of the sign", () => {
    expect(PLATE_SHEETING).toBeCloseTo(SHEETING / 3, 12);
    expect(CAMERA_SHEETING).toBe(SHEETING);
    for (const stop of stopsOf(SEED)) {
      const l = padsOf(SEED).layouts.find((q) => q.stop === stop);
      for (let k = 0; k < (l?.signs.length ?? 0); k++) {
        for (const lod of [0, 1] as const) {
          const s = shares(signArrays(SEED, stop, k, lod).solid);
          const plate = s.filter((v) => v > 0 && Math.abs(v - PLATE_SHEETING) < 0.002);
          const camera = s.filter((v) => v > 0 && Math.abs(v - CAMERA_SHEETING) < 0.002);
          // The face is four corners; at the near level the camera's quads (border, body, viewfinder, lens, ring, flash) carry the camera's share; the back and the post nothing.
          expect(plate.length).toBe(4);
          if (lod === 1) expect(camera.length).toBe(0);
          else expect(camera.length).toBeGreaterThan(20);
          expect(plate.length + camera.length).toBe(s.filter((v) => v > 0).length);
          expect(s.length - plate.length - camera.length, "the back and the post are not tagged").toBeGreaterThanOrEqual(24);
        }
      }
    }
  });

  it("is a plate 0.75 m square with its lower edge 1.5 m over the ground, on a post, inside the knocked sign post's reach", () => {
    const stop = stopsOf(SEED)[0] as number;
    const l = padsOf(SEED).layouts.find((q) => q.stop === stop);
    const sg = l?.signs[0];
    expect(sg).toBeDefined();
    if (l === undefined || sg === undefined) return;
    const a = signArrays(SEED, stop, 0, 0).solid as MeshArrays;
    const t = walked(SEED).table;
    const px = padX(t, sg.u, sg.z);
    const y0 = elevationSampleAt(SEED, px, sg.z).h;
    let lowEdge = Infinity;
    let top = -Infinity;
    let reach = 0;
    let wide = 0;
    for (let i = 0; i < a.positions.length; i += 3) {
      const dx = (a.positions[i] as number) - px;
      const dz = (a.positions[i + 2] as number) - sg.z;
      const h = Math.hypot(dx, dz);
      const y = (a.positions[i + 1] as number) - y0;
      top = Math.max(top, y);
      reach = Math.max(reach, h);
      if (h > 0.2) {
        lowEdge = Math.min(lowEdge, y);
        wide = Math.max(wide, h);
      }
    }
    expect(lowEdge).toBeCloseTo(1.5, 1);
    expect(top).toBeCloseTo(2.25, 1);
    expect(reach, "inside the sign post's reach (0.5 m)").toBeLessThan(0.5);
    expect(wide).toBeGreaterThan(0.37);
  });

  it("tags nothing of the pad: not its gravel, its rail, bench, bin or table", () => {
    for (const stop of stopsOf(SEED)) {
      for (const lod of [0, 1] as const) {
        const a = padArrays(SEED, stop, lod);
        expect(shares(a.flat).some((v) => v > 0)).toBe(false);
        expect(shares(a.solid).some((v) => v > 0)).toBe(false);
      }
    }
  });
});

describe("a build's working", () => {
  it("is let go once the meshes are made: the builder's own storage is taken (`take`), nothing of it is in the arrays it returns", () => {
    const a = padArrays(SEED, stopsOf(SEED)[0] as number, 0);
    for (const layer of [a.flat, a.solid]) {
      if (layer === null) continue;
      // Typed arrays and numbers only: no record of the builder (its per-surface objects) rides on the arrays.
      for (const [key, v] of Object.entries(layer)) expect(ArrayBuffer.isView(v) || typeof v === "number" || v === undefined, key).toBe(true);
    }
  });
});
