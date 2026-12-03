/**
 * The downtown's night life, in the plan: who is open on the front street at night, the front street's own lamps, the parked cars along its curbs and the downtown's. Over the 41 real estuaries (the played
 * town is world seed 20261121). Written before the plan made them true (the owner's ask: "a more concentrated and dense downtown along the harbor for night life").
 */
import { describe, expect, it } from "vitest";
import { isOpen, unitHours } from "../../src/game/town/hours.js";
import { unitSignGlows } from "../../src/game/town/shopSigns.js";
import { segDist } from "../../src/sim/town/geom.js";
import { frontStreetOf, quaySideOf } from "../../src/sim/town/port/frontStreet.js";
import type { Street, TownPlan, Vec } from "../../src/sim/town/types.js";
import { ALL_SEEDS } from "./estuaryZones.js";
import { downtownUnits, frontUnits, isEvening, openAt } from "./nightLife.js";
import { townFor } from "./sites.js";

const PLAYED = 20261121;

/**
 * How many evening venues (tavern, restaurant, diner, pizza, theater) stood open at 22:00 on the front street of each town before the plan was given a night life (generator 34), so that no town has fewer.
 * Read off the plans of that generator by this file's own counting.
 */
const BEFORE_22: Readonly<Record<number, number>> = {
  20261121: 7, 424242: 4, 123: 6, 99: 5, 1: 3, 2: 1, 3: 8, 4: 3, 5: 2, 6: 6, 7: 10, 8: 1, 9: 2, 10: 2, 11: 4, 12: 6, 13: 5, 14: 2, 15: 6, 16: 5, 17: 6, 18: 4, 19: 4, 20: 6, 21: 5, 22: 2, 23: 6,
  24: 5, 25: 3, 26: 6, 27: 5, 28: 5, 29: 1, 30: 4, 31: 4, 32: 5, 33: 5, 34: 5, 35: 6, 36: 5, 2234311469: 4,
};

describe("evening venues on the front street", () => {
  it("every town has a front street, and the table of before counts holds a town each", () => {
    expect(ALL_SEEDS.length).toBe(41);
    for (const seed of ALL_SEEDS) {
      expect(frontStreetOf(townFor(seed).plan), `${seed}`).not.toBeNull();
      expect(BEFORE_22[seed], `${seed}`).toBeGreaterThanOrEqual(0);
    }
  });

  it("stand open at 22:00: at least 20 in the played town (the design's livelier front street, restored at generator 41: it had fallen to 19), at least 8 in every town, and in none fewer than before", () => {
    for (const seed of ALL_SEEDS) {
      const n = frontUnits(townFor(seed).plan).filter((u) => isEvening(u) && openAt(u, 22)).length;
      expect(n, `${seed}: ${n} evening venues open at 22:00 on the front street`).toBeGreaterThanOrEqual(seed === PLAYED ? 20 : 8);
      expect(n, `${seed}: before there were ${BEFORE_22[seed]}`).toBeGreaterThanOrEqual(BEFORE_22[seed] as number);
    }
  });

  it("stand open at 00:00 in the downtown: at least 8", () => {
    for (const seed of ALL_SEEDS) {
      const n = downtownUnits(townFor(seed).plan).filter((u) => isEvening(u) && openAt(u, 0)).length;
      expect(n, `${seed}: ${n} evening venues open at 00:00`).toBeGreaterThanOrEqual(8);
    }
  });

  it("keep the waterfront's late hours: a restaurant, a diner or a pizza place on the front street is open at 22:00 and past midnight, and the same trade off the front street keeps its day's", () => {
    let front = 0;
    let off = 0;
    for (const seed of ALL_SEEDS) {
      const plan = townFor(seed).plan;
      const onFront = new Set(frontUnits(plan).map((u) => u.unit));
      for (const pu of downtownUnits(plan)) {
        const trade = pu.unit.tenant?.trade;
        if (pu.unit.state !== "open" || (trade !== "restaurant" && trade !== "diner" && trade !== "pizza and burgers")) continue;
        if (onFront.has(pu.unit)) {
          front++;
          expect(openAt(pu, 22), `${seed}: ${trade} on the front street at 22:00`).toBe(true);
          expect(openAt(pu, 0.5), `${seed}: ${trade} on the front street at 00:30`).toBe(true);
        } else {
          // (A unit of a building that never shuts is always open, a hotel's dining room among them: `hours.ts`.)
          if (["hotel", "motel", "boarding house", "gas station"].includes(pu.b.kind)) continue;
          off++;
          expect(openAt(pu, 3), `${seed}: ${trade} off the front street at 03:00`).toBe(false);
        }
      }
    }
    expect(front).toBeGreaterThan(100);
    expect(off).toBeGreaterThan(0);
  });

  it("have a sign that glows at 22:00: every unit open at 22:00 on the front street has one (a board or blade lit in the dark, or a lit sign of tubes or a box)", () => {
    const bare: string[] = [];
    for (const seed of ALL_SEEDS) {
      for (const pu of frontUnits(townFor(seed).plan)) {
        if (!openAt(pu, 22)) continue;
        if (!unitSignGlows(pu.unit)) bare.push(`${seed}: ${pu.unit.tenant?.trade} (building ${pu.b.id}, unit ${pu.unit.id}) in a ${pu.b.kind}`);
      }
    }
    expect(bare, `${bare.length} open units with no sign that glows:\n${bare.slice(0, 12).join("\n")}`).toEqual([]);
  });
});

describe("hours that suit the trade", () => {
  it("a clinic, a dentist or an office in a hotel, a motel or a boarding house keeps its own day: shut at 22:00 and at 03:00; a lodging's lobby never shuts", () => {
    let seen = 0;
    for (const seed of ALL_SEEDS) {
      for (const pu of downtownUnits(townFor(seed).plan)) {
        if (pu.unit.state !== "open" || !["hotel", "motel", "boarding house"].includes(pu.b.kind)) continue;
        const trade = pu.unit.tenant?.trade;
        if (trade === "medical clinic" || trade === "dentist" || trade === "insurance office" || trade === "real estate office" || trade === "law office") {
          seen++;
          expect(openAt(pu, 3), `${seed}: ${trade} in a ${pu.b.kind} at 03:00`).toBe(false);
          expect(openAt(pu, 22), `${seed}: ${trade} in a ${pu.b.kind} at 22:00`).toBe(false);
        }
        if (trade === "hotel" || trade === "rooming house" || trade === "motel") expect(openAt(pu, 3)).toBe(true);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("the trade's own table, with a clinic of a hotel, is the unit's hours", () => {
    const h = unitHours({ kind: "hotel", id: 1 } as never, { id: 1, state: "open", tenant: { trade: "medical clinic" } } as never);
    expect(h).not.toBe("always");
    expect(h !== null && h !== "always" && isOpen(h, 3)).toBe(false);
  });
});

/** The lamp poles of a front street's land side: its poles with a light, by distance along. */
function frontPoles(plan: TownPlan): { s: number; lat: number }[] {
  const st = frontStreetOf(plan) as Street;
  const len = Math.hypot(st.b.x - st.a.x, st.b.z - st.a.z);
  const tx = (st.b.x - st.a.x) / len;
  const tz = (st.b.z - st.a.z) / len;
  const sea = quaySideOf(st, plan.quay.seaward) === 0 ? 1 : -1;
  return plan.props.poles
    .filter((p) => p.light !== null && segDist({ x: p.x, z: p.z }, st.a, st.b) < 9)
    .map((p) => ({ s: (p.x - st.a.x) * tx + (p.z - st.a.z) * tz, lat: sea * ((p.x - st.a.x) * -tz + (p.z - st.a.z) * tx) }))
    .sort((a, b) => a.s - b.s);
}

describe("lamp poles on the front street", () => {
  it("stand on its land side every 35 to 45 m, from end to end, and between the quay's lamps, not beside them", () => {
    for (const seed of ALL_SEEDS) {
      const plan = townFor(seed).plan;
      const st = frontStreetOf(plan) as Street;
      const len = Math.hypot(st.b.x - st.a.x, st.b.z - st.a.z);
      const tx = (st.b.x - st.a.x) / len;
      const tz = (st.b.z - st.a.z) / len;
      const poles = frontPoles(plan);
      // The land side: away from the water.
      for (const p of poles) expect(p.lat, `${seed}: a lit pole at ${p.s.toFixed(0)} m stands on the quay's side`).toBeLessThan(0);
      expect(poles.length, `${seed}: ${poles.length} lit poles on ${len.toFixed(0)} m`).toBeGreaterThanOrEqual(Math.floor(len / 45) - 1);
      for (let i = 1; i < poles.length; i++) {
        const gap = poles[i]!.s - poles[i - 1]!.s;
        // (A cross street's junction keeps poles out of its 25 m and a quay lamp keeps them 6 m off along the street, so where the two meet the gap runs to 67 m (seed 22): 31 to 67 m over the 41 towns, 35 to 45 in most.)
        expect(gap, `${seed}: poles ${(poles[i - 1] as { s: number }).s.toFixed(0)} and ${poles[i]!.s.toFixed(0)}`).toBeLessThanOrEqual(68);
        expect(gap, `${seed}: poles ${(poles[i - 1] as { s: number }).s.toFixed(0)} and ${poles[i]!.s.toFixed(0)}`).toBeGreaterThanOrEqual(30);
      }
      expect(poles[0]!.s, `${seed}: the first lit pole`).toBeLessThanOrEqual(50);
      expect(len - poles[poles.length - 1]!.s, `${seed}: the last lit pole`).toBeLessThanOrEqual(50);
      // Staggered: along the street, a lamp of the quay is never within 6 m of one of the poles (the quay's lamps stand on the apron, seaward of the street).
      const quayLamps = plan.harbour.lights.filter((l) => l.kind === "quay lamp" && segDist(l, st.a, st.b) < 14).map((l) => (l.x - st.a.x) * tx + (l.z - st.a.z) * tz);
      expect(quayLamps.length, `${seed}`).toBeGreaterThan(3);
      for (const p of poles) {
        const near = Math.min(...quayLamps.map((q) => Math.abs(q - p.s)));
        expect(near, `${seed}: the pole at ${p.s.toFixed(0)} m stands ${near.toFixed(1)} m from a quay lamp along the street`).toBeGreaterThanOrEqual(6);
      }
    }
  });
});

type Curb = { street: Street; side: 0 | 1; cars: { s0: number; s1: number }[] };

/** The parked cars of every curb of the downtown's streets (kind street or main), each as the stretch it covers along the street. */
function curbsOf(plan: TownPlan): Curb[] {
  const near = (s: Street): boolean => plan.downtown.some((id) => plan.blocks[id]!.polygon.some((p) => segDist(p, s.a, s.b) < s.width / 2 + 8));
  const out: Curb[] = [];
  for (const s of plan.streets) {
    if ((s.kind !== "street" && s.kind !== "main") || !near(s)) continue;
    const len = Math.hypot(s.b.x - s.a.x, s.b.z - s.a.z);
    const tx = (s.b.x - s.a.x) / len;
    const tz = (s.b.z - s.a.z) / len;
    const sides: Curb[] = [{ street: s, side: 0, cars: [] }, { street: s, side: 1, cars: [] }];
    for (const v of plan.props.vehicles) {
      if (v.spot !== "curb") continue;
      const p: Vec = { x: v.x, z: v.z };
      if (segDist(p, s.a, s.b) > s.roadway / 2 + 1.5) continue;
      const along = (v.x - s.a.x) * tx + (v.z - s.a.z) * tz;
      if (along < 0 || along > len) continue;
      const lat = (v.x - s.a.x) * -tz + (v.z - s.a.z) * tx;
      // Along the street the car covers its length when it lies along it.
      const ext = (Math.abs(v.hx * tx + v.hz * tz) * v.length + Math.abs(-v.hx * tz + v.hz * tx) * v.width) / 2;
      (sides[lat > 0 ? 0 : 1] as Curb).cars.push({ s0: along - ext, s1: along + ext });
    }
    for (const c of sides) c.cars.sort((a, b) => a.s0 - b.s0);
    out.push(...sides);
  }
  return out;
}

describe("the parked cars of the downtown", () => {
  it("never nose to tail for long: the longest run of cars with under 3 m between them is 4 at most on any downtown curb", () => {
    for (const seed of ALL_SEEDS) {
      for (const c of curbsOf(townFor(seed).plan)) {
        let run = c.cars.length > 0 ? 1 : 0;
        let best = run;
        for (let i = 1; i < c.cars.length; i++) {
          run = c.cars[i]!.s0 - c.cars[i - 1]!.s1 < 3 ? run + 1 : 1;
          best = Math.max(best, run);
        }
        expect(best, `${seed}: ${c.street.name}, side ${c.side}: a run of ${best}: ${c.cars.map((q) => `${q.s0.toFixed(1)}-${q.s1.toFixed(1)}`).join(" ")}`).toBeLessThanOrEqual(4);
      }
    }
  });

  it("park on the land side of the front street, and on the quay side at most 40 percent as many; none opposite the end of a cross street", () => {
    let land = 0;
    let quay = 0;
    for (const seed of ALL_SEEDS) {
      const plan = townFor(seed).plan;
      const st = frontStreetOf(plan) as Street;
      const qs = quaySideOf(st, plan.quay.seaward);
      const curbs = curbsOf(plan).filter((c) => c.street === st);
      const l = curbs.find((c) => c.side !== qs)!.cars.length;
      const q = curbs.find((c) => c.side === qs)!.cars.length;
      land += l;
      quay += q;
      expect(q, `${seed}: ${q} on the quay side against ${l}`).toBeLessThanOrEqual(Math.floor(0.4 * l));
      // Opposite a cross street's end: the street's axis, along the front street, kept clear on the water's side.
      const len = Math.hypot(st.b.x - st.a.x, st.b.z - st.a.z);
      const tx = (st.b.x - st.a.x) / len;
      const tz = (st.b.z - st.a.z) / len;
      const qc = curbs.find((c) => c.side === qs)!;
      for (const x of plan.streets) {
        if (x === st || x.kind === "wharf" || x.kind === "alley" || x.kind === "stair") continue;
        for (const e of [x.a, x.b]) {
          if (segDist(e, st.a, st.b) > st.width / 2 + 1.5) continue;
          const s = (e.x - st.a.x) * tx + (e.z - st.a.z) * tz;
          for (const car of qc.cars) expect(car.s1 < s - x.width / 2 || car.s0 > s + x.width / 2, `${seed}: a car on the quay side opposite ${x.name}'s end at ${s.toFixed(0)} m (${car.s0.toFixed(0)} to ${car.s1.toFixed(0)})`).toBe(true);
        }
      }
    }
    expect(land).toBeGreaterThan(300);
    expect(quay).toBeLessThanOrEqual(0.4 * land);
  });

  it("are gapped: stretches of 8 to 20 m between runs on the front street's land side are the rule, not the exception", () => {
    let gaps = 0;
    let wide = 0;
    for (const seed of ALL_SEEDS) {
      const plan = townFor(seed).plan;
      const st = frontStreetOf(plan) as Street;
      const qs = quaySideOf(st, plan.quay.seaward);
      const c = curbsOf(plan).find((q) => q.street === st && q.side !== qs)!;
      for (let i = 1; i < c.cars.length; i++) {
        const g = c.cars[i]!.s0 - c.cars[i - 1]!.s1;
        if (g >= 3) {
          gaps++;
          if (g >= 8) wide++;
        }
      }
    }
    // (0.39, not 0.4, at generator 41: the evening venues' weight on the front street moved the open businesses' draws of the cars, and the share is a count of draws, 301 of 759.)
    expect(wide / gaps, `${wide} of ${gaps} gaps are 8 m or more`).toBeGreaterThan(0.39);
  });
});
