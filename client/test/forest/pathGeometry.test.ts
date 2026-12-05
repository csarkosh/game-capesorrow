/** The foot path's strip: well formed, on the ground, narrow and ragged, tapering at a piece's ends, chunks that meet to the bit, built the same twice. */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { LINK_EAST, LINK_NORTH, linkIn } from "../../src/sim/forest/path.js";
import { HALF_MIN, HALF_SPAN, PATH_CHUNK, PATH_LIFT, PATH_TAIL, TAPER, pathArrays, pathChunks } from "../../src/game/forest/pathGeometry.js";
import { routeLink, type PathPiece } from "../../src/game/forest/pathRoute.js";

const SEED = 20261121;

/** The first pieces of the first links found, long ones first needed: some over 100 m. */
const PIECES: PathPiece[] = [];
for (let i = 0; i < 12 && PIECES.length < 24; i++) for (let j = -12; j < 12 && PIECES.length < 24; j++) for (const kind of [LINK_EAST, LINK_NORTH]) {
  if (!linkIn(SEED, i, j, kind)) continue;
  for (const p of routeLink(SEED, i, j, kind).pieces) if (PIECES.length < 24) PIECES.push(p);
}
const LONG = PIECES.filter((p) => pathChunks(p).length > 3);

describe("the strip", () => {
  it("has pieces to look at, some long enough for three chunks", () => {
    expect(PIECES.length).toBe(24);
    expect(LONG.length).toBeGreaterThan(0);
  });

  it("is well formed: index in range, normals unit and facing up, counts agree", () => {
    for (const p of PIECES) {
      const at = pathChunks(p);
      for (let c = 0; c + 1 < at.length; c++) {
        const a = pathArrays(SEED, p, at[c] as number, at[c + 1] as number).flat;
        expect(a).not.toBeNull();
        if (a === null) continue;
        const v = a.positions.length / 3;
        expect(v).toBeGreaterThan(3);
        expect(a.normals.length).toBe(v * 3);
        expect(a.colors.length).toBe(v * 4);
        expect(a.uvs.length).toBe(v * 2);
        expect(a.indices.length % 3).toBe(0);
        for (const i of a.indices) expect(i).toBeLessThan(v);
        for (let q = 0; q < v; q++) {
          expect(Math.hypot(a.normals[q * 3] as number, a.normals[q * 3 + 1] as number, a.normals[q * 3 + 2] as number)).toBeCloseTo(1, 4);
          // The ground's own tilt: the strip lies on it, so its normals lean with it, and face up.
          expect(a.normals[q * 3 + 1] as number).toBeGreaterThan(0.2);
          for (let t = 0; t < 3; t++) expect(Number.isFinite(a.positions[q * 3 + t] as number)).toBe(true);
        }
      }
    }
  });

  it("lies on the ground: each vertex within 5 cm above and 1 cm below the ground plus the lift", () => {
    let worst = -1;
    let low = 1;
    for (const p of PIECES) {
      const at = pathChunks(p);
      for (let c = 0; c + 1 < at.length; c++) {
        const a = pathArrays(SEED, p, at[c] as number, at[c + 1] as number).flat;
        if (a === null) continue;
        for (let q = 0; q < a.positions.length / 3; q++) {
          const x = a.positions[q * 3] as number;
          const z = a.positions[q * 3 + 2] as number;
          const over = (a.positions[q * 3 + 1] as number) - (elevationSampleAt(SEED, x, z).h + PATH_LIFT);
          worst = Math.max(worst, over);
          low = Math.min(low, over);
          expect(over).toBeLessThanOrEqual(0.05);
          expect(over).toBeGreaterThanOrEqual(-0.01);
        }
      }
    }
    process.stderr.write(`strip over the ground plus lift: from ${(low * 100).toFixed(2)} cm to ${(worst * 100).toFixed(2)} cm\n`);
  });

  it("is narrow and ragged: widths in range, tapering to nothing at a piece's ends and full between", () => {
    let widest = 0;
    let narrowest = 9;
    for (const p of PIECES) {
      const at = pathChunks(p);
      const first = pathArrays(SEED, p, at[0] as number, at[1] as number).flat;
      const lastA = pathArrays(SEED, p, at[at.length - 2] as number, at[at.length - 1] as number).flat;
      expect(first).not.toBeNull();
      const wide = (a: NonNullable<typeof first>, row: number): number => Math.hypot((a.positions[row * 6] as number) - (a.positions[row * 6 + 3] as number), (a.positions[row * 6 + 2] as number) - (a.positions[row * 6 + 5] as number));
      // The first and the last cross-section: nothing.
      expect(wide(first as NonNullable<typeof first>, 0)).toBeLessThan(1e-4);
      const lastRows = ((lastA as NonNullable<typeof lastA>).positions.length / 6) - 1;
      expect(wide(lastA as NonNullable<typeof lastA>, lastRows)).toBeLessThan(1e-4);
      // Past the taper: in range.
      let along = 0;
      let total = 0;
      for (let k = 1; k < p.xs.length; k++) total += Math.hypot((p.xs[k] as number) - (p.xs[k - 1] as number), (p.zs[k] as number) - (p.zs[k - 1] as number));
      const a = first as NonNullable<typeof first>;
      const rows = a.positions.length / 6;
      let px = (p.xs[0] as number);
      let pz = (p.zs[0] as number);
      for (let r = 1; r < rows; r++) {
        const k = (at[0] as number) + r;
        along += Math.hypot((p.xs[k] as number) - px, (p.zs[k] as number) - pz);
        px = p.xs[k] as number;
        pz = p.zs[k] as number;
        const w = wide(a, r);
        if (along >= TAPER && total - along >= TAPER) {
          widest = Math.max(widest, w);
          narrowest = Math.min(narrowest, w);
          expect(w).toBeGreaterThanOrEqual(2 * HALF_MIN - 0.02);
          expect(w).toBeLessThanOrEqual(2 * (HALF_MIN + HALF_SPAN) + 0.02);
        }
      }
    }
    process.stderr.write(`strip full width: ${narrowest.toFixed(3)} to ${widest.toFixed(3)} m\n`);
    expect(widest).toBeLessThan(0.9);
    expect(widest - narrowest).toBeGreaterThan(0.05);
  });

  it("makes chunks that share their end station to the bit, and none that taper between", () => {
    for (const p of LONG) {
      const at = pathChunks(p);
      for (let c = 0; c + 2 < at.length; c++) {
        const a = pathArrays(SEED, p, at[c] as number, at[c + 1] as number).flat as NonNullable<ReturnType<typeof pathArrays>["flat"]>;
        const b = pathArrays(SEED, p, at[c + 1] as number, at[c + 2] as number).flat as NonNullable<ReturnType<typeof pathArrays>["flat"]>;
        const endA = Array.from(a.positions.slice(a.positions.length - 6));
        const startB = Array.from(b.positions.slice(0, 6));
        expect(endA).toEqual(startB);
        expect(Array.from(a.colors.slice(a.colors.length - 8))).toEqual(Array.from(b.colors.slice(0, 8)));
        // Not tapered at the join.
        expect(Math.hypot(startB[0]! - startB[3]!, startB[2]! - startB[5]!)).toBeGreaterThan(2 * HALF_MIN - 0.02);
      }
    }
  });

  it("keeps a chunk of about 48 m under 120 vertices", () => {
    let most = 0;
    for (const p of PIECES) {
      const at = pathChunks(p);
      for (let c = 0; c + 1 < at.length; c++) {
        let len = 0;
        for (let k = (at[c] as number) + 1; k <= (at[c + 1] as number); k++) len += Math.hypot((p.xs[k] as number) - (p.xs[k - 1] as number), (p.zs[k] as number) - (p.zs[k - 1] as number));
        expect(len).toBeLessThan(PATH_CHUNK + PATH_TAIL + 4);
        const a = pathArrays(SEED, p, at[c] as number, at[c + 1] as number).flat;
        most = Math.max(most, (a?.positions.length ?? 0) / 3);
        expect((a?.positions.length ?? 0) / 3).toBeLessThan(120);
      }
    }
    process.stderr.write(`most vertices in a chunk: ${most}\n`);
  });

  it("is the same bytes built twice", () => {
    for (const p of PIECES.slice(0, 8)) {
      const at = pathChunks(p);
      const a = pathArrays(SEED, p, at[0] as number, at[1] as number).flat;
      const b = pathArrays(SEED, p, at[0] as number, at[1] as number).flat;
      expect(a).not.toBeNull();
      if (a === null || b === null) continue;
      for (const key of ["positions", "normals", "colors", "uvs", "surface", "indices"] as const) expect(Buffer.from(a[key].buffer).equals(Buffer.from(b[key].buffer))).toBe(true);
    }
  });
});
