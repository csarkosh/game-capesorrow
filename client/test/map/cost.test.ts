import "../../src/terrain.js";
import { appendFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { MapCtx, PathLike } from "../../src/game/map/mapCtx.js";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { MapDrawer, type Scene } from "../../src/game/map/mapDraw.js";
import { graphFor, planRoute } from "../../src/game/map/mapRoute.js";
import { minimapView, newViewState, snapView } from "../../src/game/map/mapView.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { siteFor } from "../../src/sim/town/siteFor.js";

/** A path that counts the segments put in it (a move, a line, an arc or a rectangle each). */
class CountPath implements PathLike {
  n = 0;
  moveTo(): void { this.n++; }
  lineTo(): void { this.n++; }
  closePath(): void { /* a close is no segment of its own */ }
  arc(): void { this.n++; }
  rect(): void { this.n++; }
}

/**
 * A context that counts what a frame costs without timing it: the drawing operations (a fill, a stroke, a rectangle or a word each), and
 * the path segments those operations draw (the segments of every path filled or stroked: what the canvas rasterises each frame, whether
 * the path was made this frame or kept from an earlier one).
 */
class CountingCtx implements MapCtx {
  ops = 0;
  segments = 0;
  made = 0;
  newPath(): PathLike {
    this.made++;
    return new CountPath();
  }
  setTransform(): void { /* the transform costs nothing to count */ }
  fillRect(): void { this.ops++; }
  fill(path: PathLike): void { this.ops++; this.segments += (path as CountPath).n; }
  stroke(path: PathLike): void { this.ops++; this.segments += (path as CountPath).n; }
  text(): void { this.ops++; }
  measure(s: string, size: number): number { return s.length * size * 0.55; }
}

const SEED = 20261121;
/** Where the player stands, as the plan's frame (the anchor is added): the places the corner map is judged at. */
function spots(): { name: string; x: number; z: number }[] {
  const plan = planFor(SEED);
  const a = siteFor(SEED).anchor;
  const data = mapDataFor(SEED);
  const office = data.places.find((p) => p.kind === "office")!;
  const q = plan.quay;
  const gate = plan.harbour.terminal!.gate!;
  const br = siteFor(SEED).estuary!.bridge;
  return [
    { name: "office", x: office.x, z: office.z },
    { name: "quay", x: a.x + (q.a.x + q.b.x) / 2, z: a.z + q.a.z + 6 },
    { name: "bridge", x: a.x + (br.xA + br.xB) / 2, z: a.z + (br.zA + br.zB) / 2 },
    { name: "terminal gate", x: a.x + gate.x, z: a.z + gate.z },
  ];
}

/** One frame of the corner map (driving, 420 m across) or the watch's (on foot, 180 m across) at a place, drawn twice: the second frame's counts are what a frame costs once the paths are made. */
function frame(at: { x: number; z: number }, driving: boolean, route: boolean): { ops: number; segments: number; firstOps: number } {
  const data = mapDataFor(SEED);
  const vs = newViewState();
  snapView(vs, driving, false);
  const view = minimapView(vs, 220, 220, at.x, at.z, 0);
  const goal = data.places.find((p) => p.kind === "office")!;
  const r = route ? planRoute(graphFor(data), driving ? "drive" : "foot", at.x, at.z, goal.x, goal.z) : null;
  const scene: Scene = { data, view, e: driving ? 1 : 0, night: 0, dpr: 2, large: false, soft: true, player: { x: at.x, z: at.z, heading: 0, driving }, route: r, waypoints: [], destination: null, slim: null };
  const ctx = new CountingCtx();
  const drawer = new MapDrawer(ctx);
  drawer.draw(scene);
  const firstOps = ctx.ops;
  ctx.ops = 0;
  ctx.segments = 0;
  drawer.draw(scene);
  return { ops: ctx.ops, segments: ctx.segments, firstOps };
}

/**
 * What the corner view costs, counted and not timed: for the played town, at the office, on the quay, on the bridge and at the terminal's
 * gate, the corner map driving (420 m across) and the watch's on foot (180 m across). The figures are pinned: `BEFORE` is the same count on the
 * branch before the map learnt the estuary (head a28cc93); the view is held to 1.5 times it, and to the pin (a change to what the map draws
 * moves the pin on purpose, in the commit that changes it).
 */
const BEFORE: Record<string, { ops: number; segments: number }> = {
  "corner at the office": { ops: 104, segments: 3408 },
  "corner at the quay": { ops: 78, segments: 2838 },
  "corner at the bridge": { ops: 56, segments: 1134 },
  "corner at the terminal gate": { ops: 53, segments: 927 },
  "watch at the office": { ops: 56, segments: 2119 },
  "watch at the quay": { ops: 48, segments: 1726 },
  "watch at the bridge": { ops: 45, segments: 708 },
  "watch at the terminal gate": { ops: 57, segments: 999 },
  "corner at the terminal gate with a route": { ops: 55, segments: 1067 },
};
const PIN: Record<string, { ops: number; segments: number }> = {
  // (Restated at generator 42: a fifth place, the restaurant, has its pin on the map: 3 or 4 ops and 17 to 21 segments more in each view.)
  "corner at the office": { ops: 113, segments: 3655 },
  "corner at the quay": { ops: 85, segments: 3077 },
  // (Restated at generator 39: the jetties at the river's mouth are made ground in the map's data and the Coast Guard's station a building: 5 ops and 20 segments more at the bridge's corner, 4 and 16 in the watch.)
  "corner at the bridge": { ops: 79, segments: 1469 },
  "corner at the terminal gate": { ops: 59, segments: 1046 },
  "watch at the office": { ops: 61, segments: 2192 },
  "watch at the quay": { ops: 54, segments: 1853 },
  "watch at the bridge": { ops: 65, segments: 1003 },
  "watch at the terminal gate": { ops: 63, segments: 1118 },
};

describe("what the corner view draws for the played town", () => {
  for (const driving of [true, false]) {
    for (const s of spots()) {
      const key = `${driving ? "corner" : "watch"} at the ${s.name}`;
      it(`${key}: counted, within 1.5 times the count before, and as pinned`, () => {
        const got = frame(s, driving, false);
        if (process.env.G8_LOG !== undefined) appendFileSync(process.env.G8_LOG, `${key}\t${got.ops}\t${got.segments}\t${got.firstOps}\n`);
        const before = BEFORE[key];
        if (before !== undefined) {
          expect(got.ops, `${key} ops`).toBeLessThanOrEqual(Math.ceil(before.ops * 1.5));
          expect(got.segments, `${key} segments`).toBeLessThanOrEqual(Math.ceil(before.segments * 1.5));
        }
        const pin = PIN[key];
        if (pin !== undefined) expect({ ops: got.ops, segments: got.segments }).toEqual(pin);
      });
    }
  }

  it("with a route to the office drawn, a corner frame is at most 1.5 times as costly as before", () => {
    const s = spots()[3]!;
    const got = frame(s, true, true);
    if (process.env.G8_LOG !== undefined) appendFileSync(process.env.G8_LOG, `corner at the terminal gate with a route\t${got.ops}\t${got.segments}\t${got.firstOps}\n`);
    const before = BEFORE["corner at the terminal gate with a route"];
    if (before !== undefined) {
      expect(got.ops).toBeLessThanOrEqual(Math.ceil(before.ops * 1.5));
      expect(got.segments).toBeLessThanOrEqual(Math.ceil(before.segments * 1.5));
    }
  });
});
