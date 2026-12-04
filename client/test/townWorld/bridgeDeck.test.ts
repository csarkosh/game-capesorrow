/**
 * The coast highway's bridge over the river's mouth as ground (`bridgeDeck.ts`): a walker crosses the span with its feet on the grade line and is held inboard of both parapets,
 * a hull below the deck is kept out from under it and never lifted on to it, the deck's ground is the engine's grade line where it meets the approaches, and the piers stand on
 * ground or bed and none in the kept channel, on every seed of the real list. The synthetic cases lay a straight span and a bending one by hand, over a flat sea floor.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { createForest } from "@csarkosh/engine/sim/forest";
import type { GroundField } from "@csarkosh/engine/sim/ground";
import { stepMovement, type MoveState } from "@csarkosh/engine/sim/movement";
import { roadCenterX, roadGradeAt } from "@csarkosh/engine/sim/olympic";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { TICK_DT } from "@csarkosh/engine/sim/constants";
import { WALK_RULES, createWalkWorld, type WalkWorld, type Walker } from "../../src/sim.js";
import {
  BASCULE_HALF, BRIDGE_END, BRIDGE_HALF, BRIDGE_PARAPET, PIER_ACROSS, PIER_ALONG, PIER_MAX, bascule, bridgePiers, bridgeTopAt, constrainPylons, pylonBoxes, constrainBridge, onSpan, withBridges, worldSpans,
  type Bridge, type SpanSource,
} from "../../src/sim/town/bridgeDeck.js";
import { HULL_RADIUS } from "../../src/sim/town/hull.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { CURB_OUT } from "../../src/sim/town/streetField.js";
import { SEEDS } from "../town/sites.js";

const GAME_SEED = 20261121;
const ALL: readonly number[] = [...SEEDS, 2234311469];

const cmd = (seq: number, moveX: number, moveZ: number, yaw: number, buttons = 0): InputCommand => ({ seq, moveX, moveZ, yaw, pitch: 0, buttons });

/** A bridge laid by hand: a span from -120 to 120 over a channel of 75 m either side of z = 0, its centre line `centre` and grade line `grade`. */
function laid(centre: (z: number) => number, grade: (z: number) => number): { spans: SpanSource; bridge: Bridge } {
  const bridge: Bridge = { zA: -120, zB: 120, centreX: centre, gradeAt: grade, axisZ: 0, channelHalf: 75 };
  return { spans: () => [bridge], bridge };
}
const STRAIGHT = laid(() => 500, () => 9);
/** A centre line that bends 50 m over the span, by a smoothstep (slope 0.31 at its steepest, as the engine's), and a grade line that climbs 2 percent: the deck follows both. */
const smooth = (z: number): number => {
  const t = Math.min(1, Math.max(0, (z + 120) / 240));
  return 500 + 50 * t * t * (3 - 2 * t);
};
const BENDING = laid(smooth, (z) => 9 + 0.02 * (z + 120));

/** The sea floor: flat, 7 m under the sea, where the synthetic bridges stand. */
const FLOOR = -7;
const flat: GroundField = {
  heightAt: () => FLOOR,
  normalAt(_x, _z, out) {
    out.x = 0;
    out.y = 1;
    out.z = 0;
  },
};

/** A walker stepped by the engine's movement over a synthetic field, then held by the bridge's rails as the game's `constrain` does. */
function walker(field: GroundField, spans: SpanSource, x: number, z: number, onDeck = true) {
  const state: MoveState = { pos: { x, y: field.heightAt(x, z) + PLAYER_HALF.y + 0.01, z }, vel: { x: 0, y: 0, z: 0 }, grounded: false };
  void onDeck;
  let s = state;
  let seq = 0;
  return {
    get pos() {
      return s.pos;
    },
    walk(moveX: number, moveZ: number, yaw: number, ticks: number, watch?: (p: { x: number; y: number; z: number }, t: number) => void, sprint = 0): void {
      for (let t = 0; t < ticks; t++) {
        const c = cmd(++seq, moveX, moveZ, yaw, sprint);
        const after = stepMovement(s, c, TICK_DT, [], PLAYER_HALF, null, field, false);
        constrainBridge(500, after.pos, after.vel, spans);
        s = after;
        watch?.(s.pos, t);
      }
    },
  };
}

describe("the deck laid by hand", () => {
  it("is the grade line over the span's width and the bed's width for 8 m beyond each end, and nothing elsewhere", () => {
    for (const { spans, bridge } of [STRAIGHT, BENDING]) {
      const mid = 30;
      const c = bridge.centreX(mid);
      expect(bridgeTopAt(500, c, mid, spans)).toBe(bridge.gradeAt(mid));
      expect(bridgeTopAt(500, c + BRIDGE_HALF - 0.01, mid, spans)).not.toBeNull();
      expect(bridgeTopAt(500, c + BRIDGE_HALF + 0.01, mid, spans)).toBeNull();
      expect(bridgeTopAt(500, c - BRIDGE_HALF + 0.01, mid, spans)).not.toBeNull();
      const before = bridge.zA - BRIDGE_END / 2;
      expect(bridgeTopAt(500, bridge.centreX(before), before, spans)).not.toBeNull();
      // Beyond the span the bed's width alone: the sidewalks begin at the abutment.
      expect(bridgeTopAt(500, bridge.centreX(before) + 6, before, spans)).toBeNull();
      expect(bridgeTopAt(500, bridge.centreX(bridge.zA - BRIDGE_END - 0.5), bridge.zA - BRIDGE_END - 0.5, spans)).toBeNull();
      expect(bridgeTopAt(500, bridge.centreX(bridge.zB + BRIDGE_END + 0.5), bridge.zB + BRIDGE_END + 0.5, spans)).toBeNull();
      expect(onSpan(500, c, mid, spans)).toBe(true);
      expect(onSpan(500, c, bridge.zB + 3, spans)).toBe(false);
    }
  });

  it("stands the field at the deck's top, straight up, and leaves the base's own answers off the deck", () => {
    const field = withBridges(flat, 500, BENDING.spans);
    const z = 17;
    const c = BENDING.bridge.centreX(z);
    expect(field.heightAt(c, z)).toBe(BENDING.bridge.gradeAt(z));
    const n = { x: 0, y: 0, z: 0 };
    field.normalAt(c, z, n);
    expect(n).toEqual({ x: 0, y: 1, z: 0 });
    expect(field.heightAt(c + 20, z)).toBe(FLOOR);
    const top = BENDING.bridge.gradeAt(z);
    for (const y of [top - 1, top - 1e-9, top, top + 1e-9, top + 1]) expect(field.above?.(c, y, z)).toBe(y - top > 0);
    expect(field.above?.(c + 20, 0, z)).toBe(true);
  });

  for (const [name, { spans, bridge }] of [["straight", STRAIGHT], ["bending", BENDING]] as const) {
    it(`carries a walker from end to end on the grade line, ${name}`, () => {
      const field = withBridges(flat, 500, spans);
      // Along the centre line: out of the bed ahead of the span, over it, and past its far end. The yaw follows the line's direction at each step.
      const w = walker(field, spans, bridge.centreX(bridge.zA - 6), bridge.zA - 6);
      let worst = 0;
      let onDeck = 0;
      let reached = false;
      for (let k = 0; k < 4000 && !reached; k++) {
        const z = w.pos.z;
        const ahead = z + 4;
        const yaw = Math.atan2(bridge.centreX(ahead) - w.pos.x, 4);
        w.walk(0, 1, yaw, 1, (p) => {
          if (p.z >= bridge.zA + 0.5 && p.z <= bridge.zB - 0.5) {
            worst = Math.max(worst, Math.abs(p.y - PLAYER_HALF.y - bridge.gradeAt(p.z)));
            onDeck++;
          }
        });
        if (w.pos.z > bridge.zB + 6) reached = true;
      }
      expect(reached).toBe(true);
      expect(onDeck).toBeGreaterThan(1000);
      expect(worst).toBeLessThan(0.05);
    });

    it(`holds a walker inboard of the parapet on each side, from any angle, ${name}`, () => {
      const field = withBridges(flat, 500, spans);
      for (const side of [-1, 1]) {
        for (const angle of [0, 0.3, 0.6]) {
          const z0 = 20;
          const w = walker(field, spans, bridge.centreX(z0), z0);
          // Toward the side, at an angle off the across direction (and back toward the span's middle); and a sprint.
          const yaw = side * (Math.PI / 2 + angle);
          let seen = 0;
          w.walk(0, 1, yaw, 400, (p) => {
            if (p.z < bridge.zA || p.z > bridge.zB) return;
            const off = Math.abs(p.x - bridge.centreX(p.z));
            seen = Math.max(seen, off);
            expect(p.y - PLAYER_HALF.y).toBeGreaterThan(bridge.gradeAt(p.z) - 0.05);
          }, angle > 0.5 ? 8 : 0);
          // The hull's centre never stands past the parapet's line less its radius (the rail is measured across, a hull's radius from its line along the road's normal).
          expect(seen).toBeLessThan(BRIDGE_PARAPET - HULL_RADIUS + 1e-6 + 0.001);
          expect(seen).toBeGreaterThan(BRIDGE_PARAPET - HULL_RADIUS / 0.9 - 0.2);
        }
      }
    });

    it(`keeps a hull below the deck out from under it, and never lifts it on to the deck, ${name}`, () => {
      const field = withBridges(flat, 500, spans);
      for (const side of [-1, 1]) {
        const z0 = 60;
        // Standing on the sea floor beside the deck, walking in under it from the side at several angles.
        for (const angle of [0, 0.5, 1.0]) {
          const start = bridge.centreX(z0) + side * (BRIDGE_HALF + 3);
          const w = walker(field, spans, start, z0);
          w.pos.y = FLOOR + PLAYER_HALF.y;
          const yaw = -side * (Math.PI / 2 - angle);
          let lifted = 0;
          let nearest = Infinity;
          w.walk(0, 1, yaw, 400, (p) => {
            lifted = Math.max(lifted, p.y - PLAYER_HALF.y - FLOOR);
            if (p.z >= bridge.zA && p.z <= bridge.zB) nearest = Math.min(nearest, Math.abs(p.x - bridge.centreX(p.z)));
          });
          expect(lifted, `side ${side} angle ${angle}`).toBeLessThan(0.02);
          expect(nearest, `side ${side} angle ${angle}`).toBeGreaterThanOrEqual(BRIDGE_HALF + HULL_RADIUS * 0.9 - 1e-6);
        }
      }
    });
  }

  it("holds a circle of a car's radius inboard of the rail by its own radius, and below the deck outside", () => {
    const { spans, bridge } = BENDING;
    const z = 0;
    const c = bridge.centreX(z);
    const m = bridge.centreX(z + 0.5) - bridge.centreX(z - 0.5);
    const cosine = 1 / Math.sqrt(1 + m * m);
    for (const radius of [0.4, 0.92]) {
      const p = { x: c + 6.8, y: bridge.gradeAt(z) + PLAYER_HALF.y, z };
      const v = { x: 3, y: 0, z: 2 };
      expect(constrainBridge(500, p, v, spans, radius)).toBe(true);
      expect(p.x - c).toBeCloseTo(BRIDGE_PARAPET - radius / cosine, 9);
      // The velocity lost what ran outward across the rail's normal, and kept what ran along it.
      const nx = cosine;
      const nz = -m * cosine;
      expect(v.x * nx + v.z * nz).toBeLessThan(1e-12);
      expect(constrainBridge(500, { x: c, y: bridge.gradeAt(z) + PLAYER_HALF.y, z }, { x: 0, y: 0, z: 0 }, spans, radius)).toBe(false);
      // Below: out of the footprint.
      const q = { x: c - 2, y: -3 + PLAYER_HALF.y, z };
      expect(constrainBridge(500, q, { x: 0, y: 0, z: 0 }, spans, radius)).toBe(true);
      expect(c - q.x).toBeCloseTo(BRIDGE_HALF + radius / cosine, 9);
      // Outside the deck's side on the ground beside it: free.
      expect(constrainBridge(500, { x: c + 12, y: -3 + PLAYER_HALF.y, z }, { x: 0, y: 0, z: 0 }, spans, radius)).toBe(false);
    }
  });

  it("puts the bascule's two piers a fixed distance each side of the channel's axis and the plain spans' piers at equal distances of at most 36 m from each toward its abutment, and no pier inside the bascule's opening", () => {
    for (const { bridge } of [STRAIGHT, BENDING]) {
      const piers = bridgePiers(bridge);
      const bs = bascule(bridge);
      expect(bs).not.toBeNull();
      expect(piers.length).toBeGreaterThanOrEqual(2);
      for (const p of piers) {
        // (Restated for the landmark: the old rule kept every pier out of the kept channel, 75 m each side; the bascule's piers stand in the water, 22 m each side, with its opening between them.)
        expect(Math.abs(p.z - bridge.axisZ), `pier at ${p.z}`).toBeGreaterThanOrEqual(BASCULE_HALF - 1e-9);
        expect(p.z).toBeGreaterThan(bridge.zA);
        expect(p.z).toBeLessThan(bridge.zB);
        expect(p.x).toBe(bridge.centreX(p.z));
        expect(p.bascule).toBe(Math.abs(Math.abs(p.z - bridge.axisZ) - BASCULE_HALF) < 1e-9);
      }
      expect(piers.filter((p) => p.bascule).map((p) => p.z)).toEqual([bs!.lo, bs!.hi]);
      // The same distance between the piers on each side of the bascule, and at most PIER_MAX from the abutment's end on.
      for (const [from, to] of [[bs!.lo, bridge.zA], [bs!.hi, bridge.zB]] as const) {
        const side = piers.filter((p) => p.z >= Math.min(from, to) - 1e-9 && p.z <= Math.max(from, to) + 1e-9).map((p) => p.z).sort((p, q) => Math.abs(p - from) - Math.abs(q - from));
        const gaps = [...side.map((z, i) => Math.abs(z - (i === 0 ? from : side[i - 1] as number))).slice(1), Math.abs(to - (side[side.length - 1] as number))];
        for (const g of gaps) expect(g).toBeLessThanOrEqual(PIER_MAX + 1e-9);
        expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(1e-6);
      }
    }
  });

  it("holds the four pylons outside the deck's sides as boxes: a walker and a car are pushed out, the deck and its parapets are as they were", () => {
    for (const { spans, bridge } of [STRAIGHT, BENDING]) {
      const boxes = pylonBoxes(bridge);
      expect(boxes.length).toBe(4);
      for (const p of boxes) {
        // Outside the deck's edge and its parapet's footing (BRIDGE_HALF + 0.25).
        expect(Math.abs(p.x - bridge.centreX(p.z)) - p.half).toBeGreaterThan(BRIDGE_HALF + 0.25);
        const pos = { x: p.x + 0.4, y: 0, z: p.z + 0.2 };
        const v = { x: -1, y: 0, z: 0 };
        expect(constrainPylons(500, pos, v, spans, HULL_RADIUS)).toBe(true);
        expect(Math.max(Math.abs(pos.x - p.x), Math.abs(pos.z - p.z))).toBeGreaterThanOrEqual(p.half + HULL_RADIUS - 1e-9);
        // A car's circle: further out.
        const car = { x: p.x, y: 0, z: p.z };
        expect(constrainPylons(500, car, { x: 0, y: 0, z: 0 }, spans, 1.2)).toBe(true);
        expect(Math.max(Math.abs(car.x - p.x), Math.abs(car.z - p.z))).toBeGreaterThanOrEqual(p.half + 1.2 - 1e-9);
        // On the deck: free.
        expect(constrainPylons(500, { x: bridge.centreX(p.z), y: 0, z: p.z }, { x: 0, y: 0, z: 0 }, spans, 1.2)).toBe(false);
      }
    }
  });
});

describe("the bridge in the world", () => {
  const seed = GAME_SEED;
  const world = createWalkWorld(createForest(seed), true);
  const field = world.ground as GroundField;
  const bridge = (worldSpans(seed)[0]) as Bridge;
  const routeJunction = planFor(seed).junctions.filter((j) => j.kind === "highway" && Math.abs(j.z - bridge.zA) < 30).map((j) => ({ z: j.z, mouth: Math.max(...j.legs.map((l) => l.mouth)) + 1 }))[0] ?? { z: 0, mouth: 0 };

  it("has the engine's grade line for its top and the engine's centre line for its middle", () => {
    expect(bridge.zB - bridge.zA).toBeGreaterThan(200);
    for (let z = bridge.zA; z <= bridge.zB; z += 3.7) {
      expect(bridge.centreX(z)).toBe(roadCenterX(seed, z));
      expect(bridgeTopAt(seed, roadCenterX(seed, z), z)).toBe(roadGradeAt(seed, z).h);
    }
  });

  it("meets the approaches with no step: the ground along the centre line and either edge of the bed is the grade line within a centimetre, from 10 m before the span to 10 m after", () => {
    for (const u of [-5.4, 0, 5.4]) {
      let prev: number | null = null;
      for (let z = bridge.zA - 10; z <= bridge.zB + 10; z += 0.1) {
        const x = roadCenterX(seed, z) + u;
        const h = field.heightAt(x, z);
        const g = roadGradeAt(seed, z).h;
        // The road inland leaves the highway at the span's end (the estuary layout's route street): within the mouth of that junction the
        // street field lays the curb's return (up to a curb, CURB_OUT, over the grade line) on the bed's edge, as it does at every junction
        // on the highway. The centre line and the far edge stay on the grade line within a centimetre, and the bed's edge within a curb.
        const mouth = Math.abs(z - routeJunction.z) < routeJunction.mouth && u === 5.4;
        if (mouth) {
          expect(Math.abs(h - g), `z ${z.toFixed(1)} u ${u}`).toBeLessThan(CURB_OUT);
          prev = null;
          continue;
        }
        expect(Math.abs(h - g), `z ${z.toFixed(1)} u ${u}`).toBeLessThan(0.01);
        if (prev !== null) expect(Math.abs(h - prev), `step at z ${z.toFixed(1)}`).toBeLessThan(0.01);
        prev = h;
      }
    }
    // The two ends exactly.
    for (const z of [bridge.zA, bridge.zB]) {
      const c = roadCenterX(seed, z);
      expect(Math.abs(field.heightAt(c, z) - roadGradeAt(seed, z).h)).toBeLessThan(0.01);
      expect(Math.abs(field.heightAt(c, z - 1e-4) - field.heightAt(c, z + 1e-4))).toBeLessThan(0.01);
    }
  });

  it("is the same in a host's world and a client's predicted world", () => {
    const client = createWalkWorld(createForest(seed), false);
    for (let z = bridge.zA; z <= bridge.zB; z += 11) {
      const x = roadCenterX(seed, z) + 3.3;
      expect((client.ground as GroundField).heightAt(x, z)).toBe(field.heightAt(x, z));
    }
  });

  /** A walker put on the ground at (x, z), on the world's own rules. */
  function place(w: WalkWorld, x: number, z: number): Walker {
    const p = addPlayer(w, WALK_RULES) as Walker;
    p.pos = { x, y: (w.ground as GroundField).heightAt(x, z) + PLAYER_HALF.y + 0.01, z };
    p.vel = { x: 0, y: 0, z: 0 };
    p.grounded = false;
    return p;
  }

  it("lets a walker walk the span end to end, from the approach to past the far abutment, with its feet within 5 cm of the grade line", () => {
    const w = createWalkWorld(createForest(seed), true);
    const p = place(w, roadCenterX(seed, bridge.zA - 30) + 1.5, bridge.zA - 30);
    let onDeck = 0;
    let worst = 0;
    let t = 0;
    for (; t < 6000 && p.pos.z < bridge.zB + 30; t++) {
      const yaw = Math.atan2(roadCenterX(seed, p.pos.z + 5) + 1.5 - p.pos.x, 5);
      tickPlayers(w, new Map([[p.id, cmd(t + 1, 0, 1, yaw)]]), WALK_RULES);
      if (p.pos.z >= bridge.zA && p.pos.z <= bridge.zB) {
        onDeck++;
        worst = Math.max(worst, Math.abs(p.pos.y - PLAYER_HALF.y - roadGradeAt(seed, p.pos.z).h));
      }
    }
    expect(p.pos.z).toBeGreaterThan(bridge.zB + 25);
    expect(onDeck).toBeGreaterThan(1200);
    expect(worst).toBeLessThan(0.05);
  });

  it("holds a walker by both parapets, and the span is never left", () => {
    for (const side of [-1, 1]) {
      const w = createWalkWorld(createForest(seed), true);
      const z0 = bridge.zA + 40;
      const p = place(w, roadCenterX(seed, z0), z0);
      let widest = 0;
      for (let t = 0; t < 400; t++) {
        // Toward the side and a little along the road.
        tickPlayers(w, new Map([[p.id, cmd(t + 1, 0, 1, side * 1.3)]]), WALK_RULES);
        if (p.pos.z >= bridge.zA && p.pos.z <= bridge.zB) {
          widest = Math.max(widest, Math.abs(p.pos.x - roadCenterX(seed, p.pos.z)));
          expect(p.pos.y - PLAYER_HALF.y).toBeGreaterThan(roadGradeAt(seed, p.pos.z).h - 0.05);
        }
      }
      expect(widest).toBeLessThan(BRIDGE_PARAPET - HULL_RADIUS + 0.01);
      expect(widest).toBeGreaterThan(BRIDGE_PARAPET - HULL_RADIUS - 0.5);
    }
  });

  it("does not lift a walker standing under the span on to it", () => {
    // On the bank under the first part of the span, beside the deck (the channel's bank, 4 m under the deck there), walking in under it.
    const z0 = bridge.axisZ - 60;
    for (const side of [-1, 1]) {
      const w = createWalkWorld(createForest(seed), true);
      const x0 = roadCenterX(seed, z0) + side * (BRIDGE_HALF + 3);
      const p = place(w, x0, z0);
      const startFeet = p.pos.y - PLAYER_HALF.y;
      expect(startFeet).toBeLessThan(bridge.gradeAt(z0) - 2);
      let highest = startFeet;
      let nearest = Infinity;
      for (let t = 0; t < 300; t++) {
        tickPlayers(w, new Map([[p.id, cmd(t + 1, 0, 1, -side * 1.3)]]), WALK_RULES);
        highest = Math.max(highest, p.pos.y - PLAYER_HALF.y);
        if (p.pos.z >= bridge.zA && p.pos.z <= bridge.zB) nearest = Math.min(nearest, Math.abs(p.pos.x - roadCenterX(seed, p.pos.z)));
      }
      expect(highest).toBeLessThan(startFeet + 3);
      expect(highest).toBeLessThan(bridge.gradeAt(z0) - 1);
      expect(nearest).toBeGreaterThanOrEqual(BRIDGE_HALF + HULL_RADIUS * 0.9 - 1e-6);
    }
  });
});

describe("the piers over the real list of worlds", () => {
  it("has a deck and piers on ground or bed, none in the bascule's opening, on every seed", () => {
    for (const seed of ALL) {
      const b = (worldSpans(seed)[0]) as Bridge;
      expect(b, `seed ${seed}`).toBeDefined();
      expect(b.zB - b.zA, `seed ${seed}`).toBeGreaterThan(190);
      // The deck is built: its top is the grade line all along the span.
      for (let z = b.zA; z <= b.zB; z += 8) expect(bridgeTopAt(seed, b.centreX(z), z), `seed ${seed} z ${z}`).toBe(roadGradeAt(seed, z).h);
      const piers = bridgePiers(b);
      expect(piers.length, `seed ${seed}`).toBeGreaterThanOrEqual(2);
      for (const p of piers) {
        // Not in the bascule's opening (restated for the landmark: the plain piers stood outside the kept channel's 75 m each side, with one span of 150 m over the water; now the bascule's two piers stand in the water 22 m each side of the axis).
        expect(Math.abs(p.z - b.axisZ), `seed ${seed} pier ${p.z}`).toBeGreaterThanOrEqual(BASCULE_HALF - 1e-9);
        // On ground or bed: the ground under its footprint's corners and middle is finite, under the deck's underside (a pier has a height), and is the bed's or the bank's own.
        const m = b.centreX(p.z + 0.5) - b.centreX(p.z - 0.5);
        const len = Math.sqrt(1 + m * m);
        const top = b.gradeAt(p.z);
        let lowest = Infinity;
        for (const [across, along] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
          const x = p.x + (across * PIER_ACROSS) / len + (along * PIER_ALONG * m) / len;
          const z = p.z - (across * PIER_ACROSS * m) / len + (along * PIER_ALONG) / len;
          const h = elevationSampleAt(seed, x, z).h;
          expect(Number.isFinite(h), `seed ${seed} pier ${p.z}`).toBe(true);
          expect(h, `seed ${seed} pier ${p.z}`).toBeLessThan(top + 0.5);
          lowest = Math.min(lowest, h);
        }
        expect(lowest, `seed ${seed} pier ${p.z}`).toBeGreaterThan(-12);
      }
    }
  });
});
