import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { ALL_SEEDS } from "../town/estuaryZones.js";
import { WHARF, mapDataFor, onWater, type MapData, type Poly } from "../../src/game/map/mapData.js";
import { graphFor, planRoute, type Profile, type Route } from "../../src/game/map/mapRoute.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { railSpansIn } from "../../src/sim/town/railSpans.js";
import { siteFor } from "../../src/sim/town/siteFor.js";

/** The 41 worlds the estuary's tests run over: the played one, forty test seeds and the one more the map's contact sheet shows. */
const WORLDS = ALL_SEEDS;

function inPoly(p: Poly, x: number, z: number): boolean {
  let c = false;
  const n = p.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = p[i * 2] as number, zi = p[i * 2 + 1] as number, xj = p[j * 2] as number, zj = p[j * 2 + 1] as number;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

/** What a world's map stands on: its decks (a person walks them over the water) and its bridge's pieces. */
function groundOf(data: MapData): { onDeck: (x: number, z: number) => boolean; onBridge: (x: number, z: number) => boolean; nearTrestle: (x: number, z: number) => number } {
  const decks = new Set<Poly>();
  for (const c of data.cells.values()) {
    for (const p of c.deck) decks.add(p);
    for (const p of c.deckDetail) decks.add(p);
  }
  const list = [...decks];
  const bridges = data.segments.filter((s) => s.bridge === true);
  const trestles = data.rails.filter((s) => s.trestle === true);
  const dist = (s: { x0: number; z0: number; x1: number; z1: number }, x: number, z: number): number => {
    const dx = s.x1 - s.x0, dz = s.z1 - s.z0;
    const t = Math.max(0, Math.min(1, ((x - s.x0) * dx + (z - s.z0) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(s.x0 + dx * t - x, s.z0 + dz * t - z);
  };
  return {
    onDeck: (x, z) => list.some((p) => inPoly(p, x, z)),
    // On the bridge: within the width of its roadway and its sidewalks of the centre line of one of its pieces.
    onBridge: (x, z) => bridges.some((s) => dist(s, x, z) < 9),
    nearTrestle: (x, z) => trestles.reduce((m, s) => Math.min(m, dist(s, x, z)), Infinity),
  };
}

/** The samples of a route 5 m apart, between where it meets the streets and the street's end: the player's first step to the street and the last to the door are left out. */
function samples(r: Route): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  const n = r.pts.length / 2;
  for (let i = 1; i + 2 < n; i++) {
    const x0 = r.pts[i * 2] as number, z0 = r.pts[i * 2 + 1] as number, x1 = r.pts[i * 2 + 2] as number, z1 = r.pts[i * 2 + 3] as number;
    const m = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 5));
    for (let k = 0; k <= m; k++) out.push({ x: x0 + ((x1 - x0) * k) / m, z: z0 + ((z1 - z0) * k) / m });
  }
  return out;
}

describe("the map on the estuary: its data, over the 41 worlds", () => {
  for (const seed of WORLDS) {
    it(`world ${seed}: water, a bridge, a trestle with its swing span, the quays and the crossings, and nothing of the town's drawn over water but a bridge or a deck`, () => {
      const plan = planFor(seed);
      const site = siteFor(seed);
      const a = site.anchor;
      const est = site.estuary!;
      const data = mapDataFor(seed);
      const ground = groundOf(data);
      expect(data.channel).not.toBeNull();
      // The water: the axis is wet in the narrows and in the harbour, and the made ground's top is not.
      expect(onWater(data.channel, a.x + est.x0 + 40, a.z + est.axisZ)).toBe(true);
      expect(onWater(data.channel, a.x + est.taperX, a.z + est.axisZ)).toBe(true);
      expect(onWater(data.channel, a.x + est.x0 + 40, a.z + est.topN[2]! + 5)).toBe(false);
      // The highway's bridge: the pieces of the highway marked as a bridge add up to the span, and every one of them stands over the channel.
      // (The town bridge's span is the one other piece marked a bridge: Bridge Street from landing to landing, held below.)
      const bridge = data.segments.filter((s) => s.bridge === true && s.name !== "Bridge Street");
      const town = data.segments.filter((s) => s.bridge === true && s.name === "Bridge Street");
      expect(town).toHaveLength(plan.townBridge === null ? 0 : 1);
      if (plan.townBridge !== null) {
        const tb = plan.townBridge;
        expect(Math.hypot(town[0]!.x0 - (a.x + tb.a.x), town[0]!.z0 - (a.z + tb.a.z))).toBeLessThan(1e-6);
        expect(Math.hypot(town[0]!.x1 - (a.x + tb.b.x), town[0]!.z1 - (a.z + tb.b.z))).toBeLessThan(1e-6);
        let over = 0;
        for (let k = 0; k < 40; k++) if (onWater(data.channel, town[0]!.x0 + ((town[0]!.x1 - town[0]!.x0) * (k + 0.5)) / 40, town[0]!.z0 + ((town[0]!.z1 - town[0]!.z0) * (k + 0.5)) / 40)) over += tb.length / 40;
        expect(over, `the town bridge crosses the water`).toBeGreaterThan(tb.waterHalf * 2 * 0.8);
      }
      expect(bridge.length).toBeGreaterThan(2);
      expect(bridge.reduce((n, s) => n + Math.abs(s.z1 - s.z0), 0)).toBeCloseTo(Math.abs(est.bridge.zB - est.bridge.zA), 5);
      // (The span is longer than the water it crosses: its ends are the approaches on either bank. The part of it over water is at least the narrows' width, less 20 percent.)
      let wet = 0;
      for (const s of bridge) for (let k = 0; k < 20; k++) if (onWater(data.channel, s.x0 + ((s.x1 - s.x0) * (k + 0.5)) / 20, s.z0 + ((s.z1 - s.z0) * (k + 0.5)) / 20)) wet += Math.abs(s.z1 - s.z0) / 20;
      expect(wet).toBeGreaterThan(est.bridge.waterHalf * 2 * 0.8);
      // No street is over water but the bridge, and a pier's street (the wharf) is on its deck; no building and no block is.
      for (const s of data.segments) {
        if (s.bridge === true) continue;
        if (s.cls === WHARF) {
          expect(ground.onDeck((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2), `${s.name} is on its deck`).toBe(true);
          continue;
        }
        const n = Math.ceil(Math.hypot(s.x1 - s.x0, s.z1 - s.z0) / 5);
        for (let i = 0; i <= n; i++) {
          const x = s.x0 + ((s.x1 - s.x0) * i) / n, z = s.z0 + ((s.z1 - s.z0) * i) / n;
          expect(onWater(data.channel, x, z) && !ground.onDeck(x, z), `${s.name} at ${x.toFixed(0)},${z.toFixed(0)}`).toBe(false);
        }
      }
      for (const b of plan.buildings) expect(onWater(data.channel, a.x + b.centre.x, a.z + b.centre.z) && !ground.onDeck(a.x + b.centre.x, a.z + b.centre.z), `building ${b.id}`).toBe(false);
      for (const bl of plan.blocks) {
        const cx = bl.polygon.reduce((m, p) => m + p.x, 0) / bl.polygon.length, cz = bl.polygon.reduce((m, p) => m + p.z, 0) / bl.polygon.length;
        expect(onWater(data.channel, a.x + cx, a.z + cz), "a block's middle").toBe(false);
      }
      // No street-name label over water.
      for (const c of data.cells.values()) for (const l of c.labels) expect(onWater(data.channel, l.x, l.z), l.text).toBe(false);
      // The quays are the plan's (the downtown's and the terminal's berth), the crossings are the plan's.
      expect(data.quays).toHaveLength(plan.quays.length);
      expect(data.quays.length).toBeGreaterThan(1);
      expect(data.crossings).toHaveLength(plan.rail.crossings.length);
      // The trestle: where the main line is over the channel, within 18 m at either end of the span the world's own spans find; and the swing span is on it, at the channel's axis.
      const spans = railSpansIn(seed, a.z + est.axisZ - 400, a.z + est.axisZ + 400).filter((s) => s.kind === "trestle");
      const tr = data.rails.filter((s) => s.trestle === true);
      expect(tr.length).toBeGreaterThan(0);
      const lo = Math.min(...tr.map((s) => Math.min(s.z0, s.z1))), hi = Math.max(...tr.map((s) => Math.max(s.z0, s.z1)));
      expect(spans.length).toBeGreaterThan(0);
      expect(Math.abs(lo - spans[0]!.a)).toBeLessThan(18);
      expect(Math.abs(hi - spans[0]!.b)).toBeLessThan(18);
      expect(data.swing).not.toBeNull();
      expect(data.swing!.z).toBeGreaterThan(lo);
      expect(data.swing!.z).toBeLessThan(hi);
      expect(Math.abs(data.swing!.z - (a.z + est.axisZ))).toBeLessThan(30);
      // The road inland runs on up the valley past the plan's last point, in one piece with it.
      const route = data.segments.filter((s) => s.name === plan.streets.find((st) => st.kind === "route")!.name);
      const planEast = Math.max(...plan.streets.filter((st) => st.kind === "route").map((st) => a.x + st.b.x));
      expect(Math.max(...route.map((s) => s.x1))).toBeGreaterThanOrEqual(planEast);
    }, timeLimit(60_000));
  }
});

describe("routes on the estuary, over the 41 worlds", () => {
  for (const seed of WORLDS) {
    it(`world ${seed}: every place is reachable from every other on foot and driving, and the office reaches the terminal's gate and the highway strip over the bridge and never over the water or along the trestle`, () => {
      const plan = planFor(seed);
      const a = siteFor(seed).anchor;
      const est = siteFor(seed).estuary!;
      const data = mapDataFor(seed);
      const g = graphFor(data);
      const ground = groundOf(data);
      const profiles: Profile[] = ["foot", "drive"];
      for (const p of data.places) for (const q of data.places) {
        if (p === q) continue;
        for (const profile of profiles) expect(planRoute(g, profile, p.x, p.z, q.x, q.z).straight, `${p.kind} to ${q.kind} ${profile}`).toBe(false);
      }
      const office = data.places.find((p) => p.kind === "office")!;
      const gate = plan.harbour.terminal?.gate;
      const strip = plan.blocks.find((b) => b.district === "highway strip");
      const goals: { name: string; x: number; z: number }[] = [];
      if (gate !== null && gate !== undefined) goals.push({ name: "the terminal's gate", x: a.x + gate.x, z: a.z + gate.z });
      if (strip !== undefined) goals.push({ name: "the strip", x: a.x + strip.polygon[0]!.x, z: a.z + strip.polygon[0]!.z });
      // (Every world has a terminal on the estuary; three of the 64 worlds have no strip: none of these 41 lacks one but world 36.)
      expect(goals.length).toBeGreaterThan(0);
      for (const goal of goals) {
        for (const profile of profiles) {
          const r = planRoute(g, profile, office.x, office.z, goal.x, goal.z);
          expect(r.straight, `${goal.name} ${profile}`).toBe(false);
          let onBridge = 0;
          for (const s of samples(r)) {
            expect(onWater(data.channel, s.x, s.z) && !ground.onDeck(s.x, s.z) && !ground.onBridge(s.x, s.z), `${goal.name} ${profile} at ${s.x.toFixed(0)},${s.z.toFixed(0)}`).toBe(false);
            if (ground.onBridge(s.x, s.z)) onBridge++;
            // No route runs along the trestle (the railroad is not in the street graph; this holds it there).
            expect(ground.nearTrestle(s.x, s.z), `${goal.name} ${profile} near the trestle`).toBeGreaterThan(2.5);
          }
          // The office is on the downtown's bank and the terminal on the other: the way between them is the bridge.
          if (goal.name === "the terminal's gate" && Math.sign(office.z - (a.z + est.axisZ)) !== Math.sign(goal.z - (a.z + est.axisZ))) expect(onBridge, `${profile} crosses by the bridge`).toBeGreaterThan(0);
        }
      }
    }, timeLimit(60_000));
  }
});
