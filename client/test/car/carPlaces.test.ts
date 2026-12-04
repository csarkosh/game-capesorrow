/**
 * The console's `carat` (`game/car/carPlaces.ts`) and what is drawn of a car on a span: the places it names are on the highway's bridge,
 * the town bridge and the trestle, the car is drawn on the deck at each, and a car on a span (a jetty's cap too, where a walker may be) leaves
 * no marks on the land under it. The townspeople's own ground knows the harbour's decks alone, which holds only while none of them is ever
 * on a span: that is pinned here too.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { caratPlace, caratProblem, putCar, trestleRuns, type CarPlace } from "../../src/game/car/carPlaces.js";
import { drivenGround, spanOver } from "../../src/game/car/drivenGround.js";
import { spanBlocks } from "../../src/game/car/spanSolids.js";
import { newWheelTrail, stampWheels, type MarkCar } from "../../src/game/car/wheelMarks.js";
import { bridgeSpanFor } from "@csarkosh/engine/sim/olympic";
import { pylonBoxes, worldSpans, type Bridge } from "../../src/sim/town/bridgeDeck.js";
import { worldJetties, type JettyBox } from "../../src/sim/town/jettyDeck.js";
import { outdoorPeopleFor } from "../../src/game/town/outdoorPeople.js";
import { townGround } from "../../src/game/town/townGeometry.js";
import { walkersFor } from "../../src/game/town/walkers.js";
import { carStart, newCar, walkGround } from "../../src/sim/car/start.js";
import { FOOT, SEATED } from "../../src/sim/car/types.js";
import { planFor } from "../../src/sim/town/planFor.js";
import type { WalkWorld } from "../../src/sim.js";

const SEED = 20261121;
/** How far the drawn car's ground may stand from the simulation's, metres (as `drivenGround.test.ts`). */
const NEAR = 0.1;
/** How far over the land under it a span's deck stands at least, where `carat` puts the car, metres. */
const OVER_LAND = 1;
const FROM: CarPlace = { x: 0, z: 0, hx: 0, hz: 1 };

const g = townGround(SEED);
const sim = walkGround(SEED);
const drawn = drivenGround(g);
const over = spanOver(g);

function place(args: string[]): CarPlace {
  const p = caratPlace(SEED, args, FROM);
  if (typeof p === "string") throw new Error(p);
  return p;
}

describe("carat", () => {
  it("takes a span's name with a number and a fraction, a world place, or a heading", () => {
    for (const ok of [["bridge"], ["bridge", "0.25"], ["townbridge", "1"], ["trestle"], ["trestle", "1", "0.5"], ["trestle", "0"], ["-296.9", "16.7"], ["10", "-4", "1.57"], ["north"]]) {
      expect(caratProblem(ok), ok.join(" ")).toBeNull();
    }
    for (const bad of [[], ["moon"], ["jetty"], ["bridge", "far"], ["bridge", "1", "2", "3"], ["10"], ["north", "1"]]) {
      expect(caratProblem(bad), bad.join(" ")).not.toBeNull();
    }
  });

  it("says so when the world has no such span", () => {
    expect(caratPlace(SEED, ["trestle", "9"], FROM)).toMatch(/trestles/);
  });

  for (const args of [["bridge", "0"], ["bridge"], ["bridge", "1"], ["townbridge", "0"], ["townbridge"], ["townbridge", "1"], ["trestle", "0", "0.5"]]) {
    it(`draws the car on the deck where it puts it (${args.join(" ")})`, () => {
      const p = place(args);
      expect(Math.abs(drawn(p.x, p.z) - sim.heightAt(p.x, p.z))).toBeLessThan(NEAR);
      expect(Math.hypot(p.hx, p.hz)).toBeCloseTo(1, 9);
    });
  }

  for (const args of [["bridge"], ["townbridge"], ["trestle", "0", "0.5"]]) {
    it(`puts the car on a span over the land, not on the land (${args.join(" ")})`, () => {
      const p = place(args);
      expect(sim.heightAt(p.x, p.z) - g.heightAt(p.x, p.z)).toBeGreaterThan(OVER_LAND);
      expect(over(p.x, p.z)).toBe(true);
    });
  }

  it("seats the host's player at the wheel of the car it puts, and puts it at rest on the simulation's ground", () => {
    const car = newCar(SEED, 1);
    car.speed = 12;
    const player = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 1, y: 0, z: 0 }, grounded: false, ride: { car: 0, seat: 0, phase: FOOT, ticks: 0 } };
    const world = { carGround: sim, state: { cars: [car], players: new Map([[7, player]]) } } as unknown as WalkWorld;
    const p = place(["bridge"]);
    putCar(world, car, p, 7);
    expect(car.x).toBe(p.x);
    expect(car.speed).toBe(0);
    expect(Math.abs(car.y - sim.heightAt(p.x, p.z))).toBeLessThan(NEAR);
    expect(car.seats[0]).toBe(7);
    expect(player.ride).toEqual({ car: 1, seat: 0, phase: SEATED, ticks: 0 });
    expect(player.pos.y).toBeGreaterThan(car.y);
  });
});

describe("a car on a trestle", () => {
  it("is drawn on the trestle's deck along it", () => {
    const runs = trestleRuns(SEED);
    expect(runs.length).toBeGreaterThan(0);
    for (const r of runs) {
      for (let f = 0.05; f <= 0.95; f += 0.05) {
        const x = r.x0 + (r.x1 - r.x0) * f;
        const z = r.z0 + (r.z1 - r.z0) * f;
        expect(Math.abs(drawn(x, z) - sim.heightAt(x, z)), `trestle at x ${x.toFixed(1)} z ${z.toFixed(1)}`).toBeLessThan(NEAR);
      }
    }
  });
});

describe("the marks a car on a span leaves", () => {
  const sink = () => {
    const stamps: number[][] = [];
    return { stamps, sink: { stamp: (...a: number[]) => void stamps.push(a) } };
  };
  const sliding = (p: CarPlace): MarkCar => ({ x: p.x, z: p.z, hx: p.hx, hz: p.hz, speed: 8, slip: 4, gear: 1, controls: { throttle: 1, handbrake: true, boost: false } });

  const jetty = worldJetties(SEED)[0] as JettyBox;
  // The third entry: whether the same slide marks the ground where no span is known. A trestle's deck reads TRACKS under a wheel, which takes marks; a jetty's cap reads PAVED (`sim/car/surface.ts`), which takes none
  // with or without the span.
  const places: [string, CarPlace, boolean][] = [["a jetty's cap", { x: (jetty.x0 + jetty.x1) / 2, z: jetty.z, hx: 1, hz: 0 }, false], ["the trestle", place(["trestle", "0", "0.5"]), true]];
  for (const [name, p, marked] of places) {
    it(`are none on the land under it (${name})`, () => {
      const { stamps, sink: s } = sink();
      const trail = newWheelTrail();
      stampWheels(s, SEED, sliding(p), trail, over);
      stampWheels(s, SEED, sliding({ ...p, x: p.x + p.hx * 0.5, z: p.z + p.hz * 0.5 }), trail, over);
      expect(stamps).toEqual([]);
      // The same slide with no span known marks the ground where its surface takes marks: there the span alone is what holds them back.
      const { stamps: without, sink: s2 } = sink();
      const trail2 = newWheelTrail();
      stampWheels(s2, SEED, sliding(p), trail2);
      stampWheels(s2, SEED, sliding({ ...p, x: p.x + p.hx * 0.5, z: p.z + p.hz * 0.5 }), trail2);
      expect(without.length > 0).toBe(marked);
    });
  }

  it("are not held back at the car's start, on the town's own ground", () => {
    const at = carStart(SEED);
    expect(over(at.x, at.z)).toBe(false);
  });
});

describe("the townspeople", () => {
  // `townParts.ts` stands them on the town's ground and the harbour's decks (`standAt`), which knows no bridge, jetty or trestle: right only while none is on one.
  it("never stand or walk on a span of the played world", () => {
    const plan = planFor(SEED);
    for (const p of outdoorPeopleFor(plan, g.anchor)) expect(over(p.x, p.z), `standing at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).toBe(false);
    for (const w of walkersFor(plan, g.anchor)) {
      for (let i = 0; i + 1 < w.pts.length; i += 2) {
        const x = (w.pts[i] as number) + g.anchor.x;
        const z = (w.pts[i + 1] as number) + g.anchor.z;
        if (over(x, z)) throw new Error(`walker ${w.id} crosses a span at ${x.toFixed(0)}, ${z.toFixed(0)}`);
      }
    }
  });
});

describe("the bridges in a camera's way", () => {
  const blocks = spanBlocks(SEED, 0.3);
  const bridges = (): Bridge[] => {
    const out: Bridge[] = [...worldSpans(SEED)];
    // The highway's bridges at the valleys either side of the town's (`roadsideSpans.test.ts`).
    for (const k of [-2, 2]) {
      const s = bridgeSpanFor(SEED, k);
      const b = s === null ? null : (worldSpans.at?.(SEED, (s.zA + s.zB) / 2) ?? null);
      if (b !== null) out.push(b);
    }
    return out;
  };
  it("have a bridge at the town and at the valleys either side", () => {
    expect(bridges().length).toBe(3);
  });
  for (const [i, name] of ["the town's", "a valley's south of it", "a valley's north of it"].entries()) it(`are ${name} highway bridge's four pylons, to their tops, and not the deck between them`, () => {
    const b = bridges()[i];
    if (b === undefined) throw new Error("no bridge");
    const pylons = pylonBoxes(b);
    expect(pylons.length).toBe(4);
    for (const p of pylons) {
      const g = b.gradeAt(p.z);
      expect(blocks(p.x, g + 1.5, p.z)).toBe(true);
      expect(blocks(p.x, g + 11, p.z)).toBe(true);
      expect(blocks(p.x, g + 14, p.z)).toBe(false);
    }
    for (const f of [0.2, 0.5, 0.8]) {
      const z = b.zA + (b.zB - b.zA) * f;
      expect(blocks(b.centreX(z), b.gradeAt(z) + 1.5, z)).toBe(false);
    }
  });
});
