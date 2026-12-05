/** The route of a link over the real ground, seed 20261121, the first 30 links found: clear of trunks and boulders, no wall, no kink, no short piece, the same twice. */
import "../../src/terrain.js";
import { CLUTTER_BOULDER, CLUTTER_BOULDER_CELL, clutterInCell } from "@csarkosh/engine/sim/clutter";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { TREE_CELL, treeInCell } from "@csarkosh/engine/sim/vegetation";
import { describe, expect, it } from "vitest";
import { LINK_EAST, LINK_NORTH, linkIn, linkStations } from "../../src/sim/forest/path.js";
import { BOULDER_CLEAR, CLIMB_MAX, PIECE_MIN, TRUNK_CLEAR, routeLink, type PathPiece } from "../../src/game/forest/pathRoute.js";

const SEED = 20261121;

type Link = { i: number; j: number; kind: number };
const LINKS: Link[] = [];
for (let i = 0; i < 12 && LINKS.length < 30; i++) for (let j = -12; j < 12 && LINKS.length < 30; j++) for (const kind of [LINK_EAST, LINK_NORTH]) if (LINKS.length < 30 && linkIn(SEED, i, j, kind)) LINKS.push({ i, j, kind });

/** The nearest trunk and boulder to (x, z), by this test's own scan of the cells round it. */
function nearest(x: number, z: number): { tree: number; boulder: number } {
  let tree = Infinity;
  let boulder = Infinity;
  for (let cx = Math.floor((x - 3) / TREE_CELL); cx <= Math.floor((x + 3) / TREE_CELL); cx++) {
    for (let cz = Math.floor((z - 3) / TREE_CELL); cz <= Math.floor((z + 3) / TREE_CELL); cz++) {
      const t = treeInCell(SEED, cx, cz);
      if (t !== null) tree = Math.min(tree, Math.hypot(t.x - x, t.z - z));
    }
  }
  for (let cx = Math.floor((x - 4) / CLUTTER_BOULDER_CELL); cx <= Math.floor((x + 4) / CLUTTER_BOULDER_CELL); cx++) {
    for (let cz = Math.floor((z - 4) / CLUTTER_BOULDER_CELL); cz <= Math.floor((z + 4) / CLUTTER_BOULDER_CELL); cz++) {
      const b = clutterInCell(SEED, CLUTTER_BOULDER, cx, cz);
      if (b !== null) boulder = Math.min(boulder, Math.hypot(b.x - x, b.z - z));
    }
  }
  return { tree, boulder };
}

const length = (p: PathPiece): number => {
  let s = 0;
  for (let k = 1; k < p.xs.length; k++) s += Math.hypot((p.xs[k] as number) - (p.xs[k - 1] as number), (p.zs[k] as number) - (p.zs[k - 1] as number));
  return s;
};

describe("the route of a link", () => {
  const routes = LINKS.map((l) => routeLink(SEED, l.i, l.j, l.kind));

  it("has 30 links to look at", () => {
    expect(LINKS).toHaveLength(30);
  });

  it("keeps every station clear of every trunk and boulder", () => {
    let stations = 0;
    for (const r of routes) for (const p of r.pieces) for (let k = 0; k < p.xs.length; k++) {
      const n = nearest(p.xs[k] as number, p.zs[k] as number);
      expect(n.tree).toBeGreaterThanOrEqual(TRUNK_CLEAR - 0.05);
      expect(n.boulder).toBeGreaterThanOrEqual(BOULDER_CLEAR - 0.05);
      stations++;
    }
    expect(stations).toBeGreaterThan(500);
  });

  it("has stations 1 to 3.5 m apart, no climb over the limit, no turn sharper than 60 degrees, and the ground's own height", () => {
    for (const r of routes) for (const p of r.pieces) {
      for (let k = 0; k < p.xs.length; k++) expect(p.hs[k]).toBe(elevationSampleAt(SEED, p.xs[k] as number, p.zs[k] as number).h);
      for (let k = 1; k < p.xs.length; k++) {
        const dx = (p.xs[k] as number) - (p.xs[k - 1] as number);
        const dz = (p.zs[k] as number) - (p.zs[k - 1] as number);
        const d = Math.hypot(dx, dz);
        expect(d).toBeGreaterThanOrEqual(1);
        expect(d).toBeLessThanOrEqual(3.5);
        expect(Math.abs((p.hs[k] as number) - (p.hs[k - 1] as number)) / d).toBeLessThanOrEqual(CLIMB_MAX + 1e-9);
        if (k < p.xs.length - 1) {
          const ex = (p.xs[k + 1] as number) - (p.xs[k] as number);
          const ez = (p.zs[k + 1] as number) - (p.zs[k] as number);
          expect((dx * ex + dz * ez) / (d * Math.hypot(ex, ez))).toBeGreaterThanOrEqual(0.5);
        }
      }
    }
  });

  it("has every piece at least PIECE_MIN long, and is the same twice", () => {
    for (const r of routes) for (const p of r.pieces) expect(length(p)).toBeGreaterThanOrEqual(PIECE_MIN);
    for (let q = 0; q < 6; q++) {
      const l = LINKS[q] as Link;
      expect(routeLink(SEED, l.i, l.j, l.kind)).toEqual(routes[q]);
    }
  });

  it("keeps at least 60 percent of the stations", () => {
    let all = 0;
    let kept = 0;
    LINKS.forEach((l, q) => {
      all += linkStations(SEED, l.i, l.j, l.kind);
      for (const p of (routes[q] as { pieces: readonly PathPiece[] }).pieces) kept += p.xs.length;
    });
    process.stderr.write(`30 links: ${kept} of ${all} stations kept (${((100 * kept) / all).toFixed(1)} percent)\n`);
    expect(kept / all).toBeGreaterThanOrEqual(0.6);
  });
});
