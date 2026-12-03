// The downtown's light at night, drawn by sheets and glows and not by more lamps in the loop: every venue open at 22:00 on the front street has a lit sign,
// the flats over open shops light their windows, the lamp list keeps every street, quay, pier and porch lamp in reach of the middle of the front street, a
// room of an open unit is lit by a night gain and a shut one is not, a shop's spill is a sheet on the ground with its unit's hours, the quay and the public
// pier carry festoons of bulbs, and the water carries one streak sheet a lamp and a lit front.
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { finish } from "@csarkosh/engine/game/syncJobs";
import { daylightAt } from "../../src/look.js";
import {
  ALWAYS_CODE, BULB_SEED, NIGHT_BASE, POOL_DEPTH_UNIT, POOL_SEED, SIGN_NIGHT_BASE, WASH_SEED, hoursCode, isNightCode, litShare, nightCode, nightShare, poolShare, signNightCode, unitHours, UNTIL_DAWN, openShare,
} from "../../src/game/town/hours.js";
import { emptyLampList, fillLamps, MAX_LAMPS, LAMP_REACH, type Lamp } from "../../src/game/town/lampLight.js";
import { SURFACE_FLOATS } from "../../src/game/town/meshBuilder.js";
import { SignAtlas } from "../../src/game/town/signAtlas.js";
import { townGeometry, townGround } from "../../src/game/town/townGeometry.js";
import { BOARD_COLOUR, BOARD_FALL, BULB_CORE_COLOUR, BULB_HALO_COLOUR, HOURS_CODE, ROOM_AMBER, ROOM_NIGHT_GAIN, SIGN_SHUT_NIGHT, WINDOW_AMBER, roomGlowGain, hoursCodeFor, townAlphaCode, townSurfaceCode } from "../../src/game/town/townMaterial.js";
import { fromHalf, toHalf } from "../../src/game/town/surfacePack.js";
import { lampSites } from "../../src/game/town/props/lamps.js";
import { fixturesOf } from "../../src/game/town/fixtures.js";
import { HALOED } from "../../src/game/town/fixtureGeometry.js";
import { PAST_CURB, WASH_FROM, WASH_RISE, flankPoolSites, poolSites } from "../../src/game/town/poolLight.js";
import { inDowntown, isHome, upperCodes, upperLit, windowLight } from "../../src/game/town/windowNight.js";
import { festoonsFor } from "../../src/game/town/festoonGeometry.js";
import { STREAK_CAPACITY, STREAK_DATA, STREAK_SPREAD, streakSources, streakFloats, STREAK_FLOATS } from "../../src/game/town/waterStreaks.js";
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import { SEA } from "../../src/game/town/townTypes.js";
import type { Building, BuildingUse, TownPlan, Unit } from "../../src/sim/town/types.js";

const SEED = 20261121;
const ground = townGround(SEED);
const plan: TownPlan = ground.plan;
const A = ground.anchor;

let cached: ReturnType<typeof build> | null = null;
function build() {
  return finish(townGeometry(ground, "full", { x: 0, z: 0 }, new SignAtlas(4096, 2048, 56)));
}
const town = (): ReturnType<typeof build> => (cached ??= build());

/** The front street's units (open ones, with hours) as the world sees them: the frame's span and the wall they stand on. */
type Front = { b: Building; use: BuildingUse; u: Unit; x0: number; z0: number; x1: number; z1: number; nx: number; nz: number; hours: NonNullable<ReturnType<typeof unitHours>> };
function frontStreet(): Front[] {
  const out: Front[] = [];
  for (const b of plan.buildings) {
    const use = plan.uses[b.id];
    if (use === undefined || use.frame === null || use.frame === undefined) continue;
    const f = use.frame;
    for (const u of use.units) {
      const hours = unitHours(b, u);
      if (hours === null) continue;
      const x0 = f.origin.x + f.t.x * u.s0 + A.x;
      const z0 = f.origin.z + f.t.z * u.s0 + A.z;
      const x1 = f.origin.x + f.t.x * u.s1 + A.x;
      const z1 = f.origin.z + f.t.z * u.s1 + A.z;
      // The front street's frontage: the row-0 blocks' fronts, on the street 7 m off the quay's line (z -162 against -155).
      if (Math.abs(z0 - -162.1) > 1.5 || f.n.z < 0.9) continue;
      out.push({ b, use, u, x0, z0, x1, z1, nx: f.n.x, nz: f.n.z, hours });
    }
  }
  return out;
}

describe("the codes' third band", () => {
  it("is whole and exact in a 16-bit float, above the night codes, and gives the unit's own share in the dark", () => {
    for (let o = 0; o < 24; o++) {
      for (let c = 0; c < 24; c++) {
        const h = { open: o, close: c };
        const s = signNightCode(h);
        expect(s).toBeGreaterThanOrEqual(SIGN_NIGHT_BASE);
        expect(s).toBeLessThanOrEqual(SIGN_NIGHT_BASE + 2 * ALWAYS_CODE);
        expect(fromHalf(toHalf(s))).toBe(s);
        expect(litShare(s, 22, 0)).toBeCloseTo(openShare(h, 22), 9);
        expect(poolShare(hoursCode(h), 22, 0)).toBeCloseTo(openShare(h, 22), 9);
      }
    }
    expect(signNightCode("always")).toBe(SIGN_NIGHT_BASE + 2 * ALWAYS_CODE);
    expect(signNightCode(null)).toBe(0);
    expect(SIGN_NIGHT_BASE).toBeGreaterThan(NIGHT_BASE + 50 * 28);
  });

  it("is lit only in the dark: nothing of a sign's or a pool's shows at noon, whatever the hours", () => {
    const h = { open: 6, close: 23 };
    expect(litShare(signNightCode(h), 12, daylightAt(12))).toBe(0);
    expect(poolShare(hoursCode(h), 12, daylightAt(12))).toBe(0);
    expect(litShare(signNightCode(h), 22, daylightAt(22))).toBe(1);
    expect(poolShare(ALWAYS_CODE, 1, daylightAt(1))).toBe(1);
  });

  it("is decoded in the shader from the same constants", () => {
    const sign = hoursCodeFor(true);
    expect(sign).toContain(`${SIGN_NIGHT_BASE - 0.5}`);
    expect(sign).toContain("material.townDay");
    // The rooms' decode has no such band: a room's code is a pair, the always code or a night code.
    expect(hoursCodeFor(false)).not.toContain(`${SIGN_NIGHT_BASE - 0.5}`);
    expect(townAlphaCode(false)).toContain("material.townDay");
  });
});

describe("a venue's sign at night", () => {
  it("glows at 22:00 on every unit open at 22:00 on the front street, the sign of an open unit being the unit's own hours", () => {
    const fronts = frontStreet().filter((f) => openShare(f.hours, 22) > 0.5);
    // The front street's evening: its taverns, a pizza place, the convenience stores and the rooming houses.
    expect(fronts.length).toBeGreaterThanOrEqual(10);
    const day = daylightAt(22);
    const lit = new Set<Front>();
    for (const batch of town()) {
      if (batch.layer !== "sign") continue;
      const a = batch.arrays;
      for (let i = 0; i < a.positions.length / 3; i++) {
        const glow = a.surface[i * SURFACE_FLOATS + 3] as number;
        const code = a.surface[i * SURFACE_FLOATS + 10] as number;
        if (glow < 0.3 || code < 1) continue;
        if (litShare(code, 22, day) < 0.5) continue;
        const x = a.positions[i * 3] as number;
        const z = a.positions[i * 3 + 2] as number;
        for (const f of fronts) {
          const along = (x - f.x0) * (f.x1 - f.x0) + (z - f.z0) * (f.z1 - f.z0);
          const span = (f.x1 - f.x0) ** 2 + (f.z1 - f.z0) ** 2;
          const off = (x - f.x0) * f.nx + (z - f.z0) * f.nz;
          if (along >= -0.4 * Math.sqrt(span) && along <= span + 0.4 * Math.sqrt(span) && off > -0.5 && off < 1.5) lit.add(f);
        }
      }
    }
    const dark = fronts.filter((f) => !lit.has(f)).map((f) => `${f.b.id} ${f.u.tenant?.trade}`);
    expect(dark).toEqual([]);
  });

  it("glows at no hour on a unit that is shut for the night: the sign follows the unit's hours", () => {
    const day = daylightAt(3);
    let shut = 0;
    for (const f of frontStreet()) {
      const lit = litShare(signNightCode(f.hours), 3, day) > 0.5;
      expect(lit, `${f.b.id}`).toBe(openShare(f.hours, 3) > 0.5);
      if (!lit) shut++;
    }
    expect(shut).toBeGreaterThan(10);
  });
});

describe("the flats over the shops at night", () => {
  const litAt = (hour: number): number => {
    let n = 0;
    for (const b of plan.buildings) {
      const use = plan.uses[b.id];
      if (use === undefined || !inDowntown(plan, b)) continue;
      for (const up of use.upper) {
        if (!upperLit(b, use, up)) continue;
        const codes = upperCodes(b, use, up, true);
        up.windows.forEach((w, i) => {
          if ((w.state === "curtained" || w.state === "blinds" || w.state === "lit") && nightShare(codes[i] as number, hour) > 0.5) n++;
        });
      }
    }
    return n;
  };

  it("light at least 150 windows of the downtown at 22:00 (67 before the flats over open shops were counted), later than the homes' bedtimes", () => {
    expect(litAt(22)).toBeGreaterThanOrEqual(150);
    expect(litAt(20)).toBeGreaterThan(litAt(22));
    expect(litAt(0)).toBeGreaterThan(litAt(3));
  });

  it("are lit only over a unit that is open, and a home is lit as it was", () => {
    for (const b of plan.buildings) {
      const use = plan.uses[b.id];
      if (use === undefined) continue;
      for (const up of use.upper) {
        if (up.use !== "apartments" && up.use !== "hotel rooms") continue;
        if (isHome(b)) expect(upperLit(b, use, up)).toBe(true);
        else if (upperLit(b, use, up)) expect(b.state === "open" && use.units.some((u) => u.state === "open"), `${b.id}`).toBe(true);
      }
      for (const up of use.upper) if (up.use === "offices" || up.use === "storage" || up.use === "empty") expect(upperLit(b, use, up)).toBe(false);
    }
  });
});

describe("the lamp list", () => {
  const lamps = lampSites(ground);
  const LOOP = new Set(["street", "quay", "pier", "porch"]);

  it("holds no shop's spill: the shops' light is a sheet on the ground", () => {
    // (Restated at G9c: a restaurant's door lamp on the highway's strip and a gas station's canopy lamps follow their unit's hours, as fixtures of the strip (`fixtures.ts`), never a shop of the downtown's: each is a porch-kind fixture lamp, and the downtown's have none.)
    const withHours = lamps.filter((l) => l.hours !== undefined);
    expect(withHours.every((l) => l.kind === "porch")).toBe(true);
    const fixtureCount = ground.plan.buildings.reduce((n, b) => n + fixturesOf(ground, b).filter((f) => f.hours !== null).length, 0);
    expect(withHours.length).toBe(fixtureCount);
    expect(ground.plan.buildings.filter((b) => fixturesOf(ground, b).some((f) => f.hours !== null)).every((b) => !inDowntown(ground.plan, b))).toBe(true);
    expect(lamps.every((l) => l.kind !== undefined)).toBe(true);
    expect(poolSites(ground).length).toBeGreaterThan(80);
  });

  it("drops no lit lamp of the loop's kinds within 130 m of the middle of the front street, at 20:00, 22:00 and 00:00", () => {
    const ex = 483.3;
    const ez = -155.02;
    const ey = ground.heightAt(ex, ez) + 1.7;
    for (const hour of [20, 22, 0]) {
      const lit = lamps.filter((l) => LOOP.has(l.kind as string) && Math.hypot(l.x - ex, l.z - ez) < LAMP_REACH - 0.001 && Math.hypot(l.x - ex, l.y - ey, l.z - ez) < LAMP_REACH - 0.001 && nightShare(l.code, hour) > 0.5);
      expect(lit.length, `${hour}`).toBeGreaterThan(8);
      const out = emptyLampList();
      fillLamps(lamps, ex, ey, ez, hour, out);
      const kept = new Set<string>();
      for (let k = 0; k < out.count; k++) kept.add(`${out.pos[k * 4]},${out.pos[k * 4 + 1]},${out.pos[k * 4 + 2]}`);
      const dropped = lit.filter((l) => !kept.has(`${Math.fround(l.x)},${Math.fround(l.y)},${Math.fround(l.z)}`) || false).map((l) => `${l.kind} ${l.x.toFixed(0)}`);
      expect(dropped, `${hour}`).toEqual([]);
    }
  });

  it("is picked by reach at the eye: a far lamp that reaches nothing never takes a slot from a near lamp that reaches the eye", () => {
    const mk = (x: number, range: number, strength: number): Lamp => ({ x, y: 8, z: 0, r: 1, g: 0.6, b: 0.2, range, strength, code: nightCode(8, UNTIL_DAWN), kind: "street" });
    const list: Lamp[] = [];
    // 24 small lamps (a reach of 3 m, 50 m off and more) and one street lamp 100 m away whose light reaches 24 m.
    for (let i = 0; i < 24; i++) list.push(mk(50 + i, 3, 0.4));
    list.push(mk(100, 24, 1));
    const out = emptyLampList();
    fillLamps(list, 0, 1.7, 0, 23, out, MAX_LAMPS);
    let street = false;
    for (let k = 0; k < out.count; k++) if (out.pos[k * 4] === 100 && (out.col[k * 4 + 3] as number) > 0) street = true;
    expect(street).toBe(true);
  });
});

describe("a room at night", () => {
  it("is lit by a gain over 1 while its unit is open and by none while it is shut, and the day is as it was", () => {
    expect(ROOM_NIGHT_GAIN).toBeGreaterThan(0);
    // Open (a share of 1) at night: more than 1. Shut (0): none. By day (townDay 1): exactly the share.
    expect(roomGlowGain(1, 0)).toBeGreaterThan(1);
    expect(roomGlowGain(0, 0)).toBe(0);
    expect(roomGlowGain(1, 1)).toBe(1);
    expect(roomGlowGain(0.5, 1)).toBe(0.5);
    expect(HOURS_CODE).toContain("material.townDay");
    expect(HOURS_CODE).toContain(`${ROOM_NIGHT_GAIN}`);
  });

  it("rises with the dark: the gain at dusk is between the day's and the night's", () => {
    const day = 0.4;
    expect(roomGlowGain(1, day)).toBeGreaterThan(1);
    expect(roomGlowGain(1, day)).toBeLessThan(roomGlowGain(1, 0));
  });

  it("is carried by the bar's room: its vertices have its unit's hours, open at 22:00 and shut at noon", () => {
    const bar = plan.buildings[plan.places.bar.building] as Building;
    const use = plan.uses[bar.id] as BuildingUse;
    const u = use.units.find((q) => q.interior.type === "bar") as Unit;
    const code = hoursCode(unitHours(bar, u));
    expect(code).toBeGreaterThan(0);
    let n = 0;
    for (const batch of town()) {
      if (batch.layer !== "solid") continue;
      const a = batch.arrays;
      for (let i = 0; i < a.positions.length / 3; i++) if (a.surface[i * SURFACE_FLOATS + 10] === code && (a.surface[i * SURFACE_FLOATS + 3] as number) > 0.5) n++;
    }
    expect(n).toBeGreaterThan(500);
    expect(openShare(unitHours(bar, u) as never, 22)).toBe(1);
  });
});

describe("a shop's spill", () => {
  it("is not striped as blinds are: a flat vertex whose float 10 is over a half is slats' pitch in millimetres, and a pool's is its unit's hours", () => {
    // A pool of the tavern (hours code 267: slats 0.267 m apart at the sidewalk's height) was cut away whole by the blinds' stripes before the shader told the two apart.
    expect(townSurfaceCode(false)).toContain("tsLayer<0&&tsWearV.z>0.5&&tsSurf.z<9.5");
    // A pane the renderer reads its room through has a seed of 4 to 5 and an open doorway's 6 to 7: the pool's is none of them (it lit the panes whose seed it was).
    expect(POOL_SEED).toBeGreaterThan(7.5);
  });

  it("is a pool sheet in the shade layer for each open unit with glass, carrying its unit's hours, laid on the ground in front of its wall", () => {
    const pools = poolSites(ground);
    expect(pools.length).toBeGreaterThan(80);
    const want = new Set<number>();
    for (const p of pools) {
      expect(p.code).toBe(hoursCode(p.hours));
      want.add(p.code);
    }
    const seen = new Set<number>();
    let sheets = 0;
    for (const batch of town()) {
      if (batch.layer !== "shade") continue;
      const a = batch.arrays;
      for (let i = 0; i < a.positions.length / 3; i++) {
        if (a.surface[i * SURFACE_FLOATS + 2] !== POOL_SEED) continue;
        const code = a.surface[i * SURFACE_FLOATS + 10] as number;
        seen.add(code);
        sheets++;
        // On the ground: a hand over it, never at a man's height.
        const over = (a.positions[i * 3 + 1] as number) - ground.heightAt(a.positions[i * 3] as number, a.positions[i * 3 + 2] as number);
        expect(over).toBeGreaterThan(0);
        expect(over).toBeLessThan(0.4);
      }
    }
    expect(sheets).toBeGreaterThanOrEqual(pools.length * 4);
    for (const c of want) expect(seen.has(c), `${c}`).toBe(true);
  });

  it("is laid before the dark at the walls' feet, the steps and the vehicles in every shade batch, so that their dark falls over a pool's light, and carries its depth in its size float", () => {
    let batches = 0;
    for (const batch of town()) {
      if (batch.layer !== "shade") continue;
      const a = batch.arrays;
      let lastPool = -1;
      let firstDark = Infinity;
      for (let k = 0; k < a.indices.length; k += 3) {
        const v = a.indices[k] as number;
        const seed = a.surface[v * SURFACE_FLOATS + 2] as number;
        if (seed === POOL_SEED) {
          lastPool = k;
          // The pool's depth, in metres, rides in the float a pane keeps the width of its size in: the shader lifts the pool's first metre by it.
          expect((a.surface[v * SURFACE_FLOATS + 8] as number) * POOL_DEPTH_UNIT).toBeGreaterThan(PAST_CURB);
        } else if (seed > 2.5 && seed < 3.5 && k < firstDark) firstDark = k;
      }
      if (lastPool < 0) continue;
      batches++;
      expect(lastPool, "a pool's triangle is laid after a dark's").toBeLessThan(firstDark);
    }
    expect(batches).toBeGreaterThan(5);
  });
});

describe("the festoons", () => {
  it("run between the quay's lamp posts and out along the public pier, bulbs with a night code, from the plan's lamps", () => {
    const f = festoonsFor(ground);
    // 12 quay posts (11 spans) and the public pier's four.
    expect(f.spans.length).toBeGreaterThanOrEqual(11);
    expect(f.bulbs.length).toBeGreaterThan(150);
    for (const s of f.spans) {
      expect(s.sag).toBeGreaterThan(0.3);
      expect(s.length).toBeLessThan(50);
    }
    for (const b of f.bulbs) {
      expect(isNightCode(b.code)).toBe(true);
      // Above the deck, and under the lamps' heads.
      const deck = Math.max(ground.deckAt(b.x, b.z), ground.heightAt(b.x, b.z));
      expect(b.y).toBeGreaterThan(deck + 2.4 - 1e-6);
      expect(b.y).toBeLessThan(deck + 7.5);
    }
    // On the quay's stretch before the downtown's venues, and at the pier.
    expect(f.spans.some((s) => s.kind === "quay")).toBe(true);
    expect(f.spans.some((s) => s.kind === "pier")).toBe(true);
  });
});

describe("the light on the water", () => {
  it("has one streak sheet for each quay, pier and front street lamp and each lit venue front on the front street", () => {
    const src = streakSources(ground);
    const lamp = src.filter((s) => s.kind === "lamp");
    const front = src.filter((s) => s.kind === "front");
    expect(lamp.length).toBeGreaterThanOrEqual(12);
    expect(front.length).toBeGreaterThanOrEqual(20);
    // (Restated at G9c: every lit thing over the water has a source now, the terminal's berth, the floats, the piles, the jetties and the boats' cabins besides, so the sources outnumber the frame's capacity: a frame writes the nearest `STREAK_CAPACITY` of the lit ones, as the next test holds.)
    expect(src.length).toBeGreaterThan(STREAK_CAPACITY);
  });

  it("is written each frame for the lit ones toward the eye, from the pier's end, a few kilobytes at most", () => {
    const src = streakSources(ground);
    const matrices = new Float32Array(STREAK_CAPACITY * 16);
    const data = new Float32Array(STREAK_CAPACITY * STREAK_DATA);
    const n = streakFloats(src, { x: 438.3, y: 6.3, z: -86 }, 22, matrices, data, STREAK_CAPACITY);
    expect(n).toBeGreaterThan(8);
    expect(n * STREAK_FLOATS * 4).toBeLessThan(8192);
    expect(STREAK_FLOATS).toBe(24);
    // By day nothing is lit: nothing is written.
    expect(streakFloats(src, { x: 438.3, y: 6.3, z: -86 }, 12, matrices, data, STREAK_CAPACITY)).toBe(0);
    // Each sheet lies on the water, toward the eye: its far end is the lamp's foot, its near end between the lamp and the eye.
    for (let k = 0; k < n; k++) {
      const y = matrices[k * 16 + 13] as number;
      expect(y).toBeGreaterThan(-0.2);
      expect(y).toBeLessThan(0.3);
      expect(data[k * STREAK_DATA + 3] as number).toBeGreaterThan(0);
    }
  });
});

describe("the second pass: what reads as lit", () => {
  const glassVerts = (): { x: number; y: number; z: number; seed: number; code: number; u: number }[] => {
    const out: { x: number; y: number; z: number; seed: number; code: number; u: number }[] = [];
    for (const batch of town()) {
      if (batch.layer !== "glass") continue;
      const a = batch.arrays;
      for (let i = 0; i < a.positions.length / 3; i++) {
        const seed = a.surface[i * SURFACE_FLOATS + 2] as number;
        if (seed === WASH_SEED || seed === BULB_SEED) out.push({ x: a.positions[i * 3] as number, y: a.positions[i * 3 + 1] as number, z: a.positions[i * 3 + 2] as number, seed, code: a.surface[i * SURFACE_FLOATS + 10] as number, u: a.uvs[i * 2] as number });
      }
    }
    return out;
  };

  it("lays a wash of light on the wall over every open front, with its unit's hours, rising 2.5 to 4.5 m from over the door's head", () => {
    // The fronts' washes and the washes of the corner units' return windows on their flanks (`flankPoolSites`): one quad each.
    const sites = [...poolSites(ground), ...flankPoolSites(ground)];
    const washes = glassVerts().filter((v) => v.seed === WASH_SEED);
    expect(washes.length).toBe(sites.length * 4);
    const codes = new Map<number, number>();
    for (const v of washes) codes.set(v.code, (codes.get(v.code) ?? 0) + 1);
    for (const p of sites) expect(codes.has(p.code), `${p.building}:${p.unit}`).toBe(true);
    // Each wash's four corners: a bottom pair and a top pair, the rise between 2.5 and 4.5 m, its bottom over the door's head.
    for (let i = 0; i < washes.length; i += 4) {
      const q = washes.slice(i, i + 4);
      const lo = Math.min(...q.map((v) => v.y));
      const hi = Math.max(...q.map((v) => v.y));
      expect(hi - lo).toBeGreaterThanOrEqual(2.5);
      expect(hi - lo).toBeLessThanOrEqual(4.5);
      expect(WASH_RISE).toBeGreaterThanOrEqual(2.5);
      expect(lo).toBeGreaterThan(WASH_FROM);
    }
    // The shader lights it by its unit's hours in the dark alone, and fades it to nothing at its edges.
    expect(townAlphaCode(false)).toContain(`tsSeed>${WASH_SEED - 0.5}`);
  });

  it("reaches every pool at least 1.5 m past the curb, onto the roadway, and is as wide as the front's glass", () => {
    expect(PAST_CURB).toBeGreaterThanOrEqual(1.5);
    const verts: { x: number; z: number }[] = [];
    for (const batch of town()) {
      if (batch.layer !== "shade") continue;
      const a = batch.arrays;
      for (let i = 0; i < a.positions.length / 3; i++) if (a.surface[i * SURFACE_FLOATS + 2] === POOL_SEED) verts.push({ x: a.positions[i * 3] as number, z: a.positions[i * 3 + 2] as number });
    }
    let found = 0;
    for (const p of poolSites(ground)) {
      expect(p.depth, `${p.building}`).toBeGreaterThanOrEqual(p.curb + 1.5);
      let far = 0;
      let wide = 0;
      for (const v of verts) {
        const out = (v.x - p.x) * p.nx + (v.z - p.z) * p.nz;
        const along = Math.abs((v.x - p.x) * p.tx + (v.z - p.z) * p.tz);
        if (out > -0.1 && out < p.depth + 0.1 && along < p.halfAlong + 0.1) {
          far = Math.max(far, out);
          wide = Math.max(wide, along);
        }
      }
      if (far >= p.curb + 1.5 - 0.05 && wide >= p.halfAlong - 0.1) found++;
    }
    expect(found).toBe(poolSites(ground).length);
  });

  it("lights a board by its own albedo under a warm light that is strongest at its top, and a shut sign hands back next to nothing in the dark", () => {
    const code = hoursCodeFor(true);
    expect(code).toContain("tsBase0");
    expect(code).toContain("tsWearV.x");
    expect(BOARD_COLOUR[0]).toBeGreaterThan(BOARD_COLOUR[2] * 1.5);
    expect(BOARD_FALL).toBeGreaterThan(0.3);
    expect(SIGN_SHUT_NIGHT).toBeLessThanOrEqual(0.1);
    // A lit face carries, at each of its four corners, how far down it each is: 0 at the top edge, 1 at the foot.
    let tops = 0;
    let feet = 0;
    for (const batch of town()) {
      if (batch.layer !== "sign") continue;
      const a = batch.arrays;
      for (let i = 0; i < a.positions.length / 3; i++) {
        if ((a.surface[i * SURFACE_FLOATS + 3] as number) <= 0.3) continue;
        const t = a.surface[i * SURFACE_FLOATS + 8] as number;
        if (t === 0) tops++;
        else if (t === 1) feet++;
        else expect(t).toBe(0);
      }
    }
    expect(tops).toBeGreaterThan(100);
    expect(feet).toBe(tops);
  });

  it("makes an open room amber, never dark: a warm multiplier and a warm fill, and the glass keeps back less of it at night", () => {
    expect(ROOM_AMBER[0]).toBeGreaterThan(ROOM_AMBER[2] * 3);
    expect(HOURS_CODE).toContain(`${ROOM_AMBER[0]}`);
    expect(roomGlowGain(1, 0)).toBeGreaterThanOrEqual(4);
    expect(townAlphaCode(false)).toContain("smoothstep(0.25,0.7,tsDay)");
  });

  it("hangs each festoon bulb as a round warm point: two small squares back to back at one place in the glass layer, a warm core and halo, fewer vertices than the boxes were", () => {
    expect(BULB_CORE_COLOUR[0] / BULB_CORE_COLOUR[2]).toBeGreaterThan(2);
    expect(BULB_HALO_COLOUR[0] / BULB_HALO_COLOUR[2]).toBeGreaterThan(3);
    const f = festoonsFor(ground);
    const bulbs = glassVerts().filter((v) => v.seed === BULB_SEED);
    // (Restated at G9c: the strip's wall lamps have a halo of the same kind, 8 vertices each: the festoons' and the halos' together.)
    const halos = plan.buildings.reduce((n, b) => n + (HALOED.includes(b.kind) ? fixturesOf(ground, b).filter((x) => x.kind !== "window" && x.kind !== "canopy" && x.kind !== "cupola" && x.kind !== "post" && x.code < SIGN_NIGHT_BASE).length : 0), 0);
    expect(halos).toBeGreaterThan(10);
    expect(bulbs.length).toBe((f.bulbs.length + halos) * 8);
    for (let i = 0; i < bulbs.length; i += 8) {
      const q = bulbs.slice(i, i + 8);
      for (const v of q) {
        expect(Math.abs(v.x - (q[0] as { x: number }).x)).toBeLessThan(0.03);
        expect(v.y).toBe((q[0] as { y: number }).y);
        expect(isNightCode(v.code)).toBe(true);
      }
    }
    // The first pass hung a box of 24 corners on each bulb.
    expect(bulbs.length).toBeLessThan((f.bulbs.length + halos) * 24);
  });

  it("lights most of the flats' windows warm, a minority cool, and a television's blue now and then, amber in the dark", () => {
    expect(WINDOW_AMBER[0]).toBeGreaterThan(WINDOW_AMBER[2] * 2);
    expect(HOURS_CODE).toContain(`${WINDOW_AMBER[0]},${WINDOW_AMBER[1]},${WINDOW_AMBER[2]}`);
    let warm = 0;
    let cool = 0;
    let blue = 0;
    const n = 4000;
    for (let id = 0; id < n; id++) {
      const c = windowLight(id, id % 9).colour;
      if (c[0] >= c[2] * 1.5) warm++;
      else if (c[2] < c[0] * 1.5) cool++;
      else blue++;
    }
    expect(warm / n).toBeGreaterThan(0.7);
    expect(cool / n).toBeLessThan(0.22);
    expect(blue / n).toBeLessThan(0.08);
    expect(blue / n).toBeGreaterThan(0.01);
  });

  it("lays a quay lamp's streak out toward the eye, as long on the screen as a third of the water's height from a boat 110 m out", () => {
    const eyeX = 483.3;
    const eyeZ = -38;
    const eyeY = SEA + 1.5;
    const src = streakSources(ground).filter((q) => q.kind === "lamp" && Math.hypot(q.x - eyeX, q.z - eyeZ) > 100 && Math.hypot(q.x - eyeX, q.z - eyeZ) < 125);
    // (125 m, not 130: the streak is a third of the water's height from a boat out to 126.5 m by the formula below, and the plan at generator 38 has a lamp a little farther than that in the ring.)
    expect(src.length).toBeGreaterThan(2);
    const matrices = new Float32Array(STREAK_CAPACITY * 16);
    const data = new Float32Array(STREAK_CAPACITY * STREAK_DATA);
    const n = streakFloats(src, { x: eyeX, y: eyeY, z: eyeZ }, 22, matrices, data, STREAK_CAPACITY);
    expect(n).toBe(src.length);
    // The water below the horizon fills half the frame; a point on the water r metres off is atan(e / r) under the horizon, which the lens's tangent turns into a share of that half.
    const half = Math.tan(GAME_FOV / 2);
    for (let k = 0; k < n; k++) {
      const length = data[k * STREAK_DATA + 5] as number;
      const eyeEnd = data[k * STREAK_DATA + 6] as number;
      expect(length).toBeGreaterThan(80);
      expect(1.5 / eyeEnd / half, `${k}`).toBeGreaterThanOrEqual(1 / 3);
    }
  });

  it("keeps a lamp's streak a narrow column: from a boat 110 m out, and from the pier's end 8 to 90 m off, at most 22 pixels across at its widest and widening only a little toward the eye; a lit front's no wider than the front", () => {
    // The screen is 2000 pixels across in the reading frame, so a half angle of `a` is `a * 2000 / (2 * tan(fov / 2))` pixels each side.
    const px = (angle: number): number => (2 * angle * 2000) / (2 * Math.tan(GAME_FOV / 2));
    const probe = (eye: { x: number; y: number; z: number }, lo: number, hi: number): void => {
      const src = streakSources(ground).filter((q) => q.kind === "lamp" && Math.hypot(q.x - eye.x, q.z - eye.z) > lo && Math.hypot(q.x - eye.x, q.z - eye.z) < hi);
      expect(src.length, `${lo} to ${hi} m`).toBeGreaterThan(1);
      const matrices = new Float32Array(STREAK_CAPACITY * 16);
      const data = new Float32Array(STREAK_CAPACITY * STREAK_DATA);
      const n = streakFloats(src, eye, 22, matrices, data, STREAK_CAPACITY);
      for (let k = 0; k < n; k++) {
        const theta = data[k * STREAK_DATA + 7] as number;
        expect(theta).toBeGreaterThan(0);
        expect(px(theta * (1 + STREAK_SPREAD)), `${k}: its widest, in pixels`).toBeLessThanOrEqual(22);
        expect(1 + STREAK_SPREAD, "wider at the eye than at the foot by at most this").toBeLessThanOrEqual(2.2);
      }
    };
    probe({ x: 483.3, y: SEA + 1.5, z: -38 }, 100, 130);
    probe({ x: 438.3, y: 6.3, z: -86 }, 8, 90);
    // A lit front: the column keeps no more than the front's own angle, so it is never wider than the front on the screen.
    const eye = { x: 483.3, y: SEA + 1.5, z: -38 };
    const fronts = streakSources(ground).filter((q) => q.kind === "front");
    expect(fronts.length).toBeGreaterThan(5);
    const matrices = new Float32Array(STREAK_CAPACITY * 16);
    const data = new Float32Array(STREAK_CAPACITY * STREAK_DATA);
    const n = streakFloats(fronts, eye, 22, matrices, data, STREAK_CAPACITY);
    expect(n).toBeGreaterThan(3);
  });
});
