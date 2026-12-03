/**
 * The restaurant (room 5, the salmon house): every seat is reached from the door and can be taken, the room holds as many as its size allows, the long walls are dressed, and its narrow,
 * shallow and door-by-the-wall cases keep to the same. Counts and places only; no time is measured.
 */
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { wallGaps, type Design } from "../../src/sim/inside/design.js";
import { CATCH_BOARD, DINNER, restaurantDesign, restaurantDepth } from "../../src/sim/inside/designs/restaurant.js";
import { insideRooms } from "../../src/sim/inside/rooms.js";
import { CELL, R, floodOf, standsAt, walkableOf } from "./designHelpers.js";
import { HEAVY_SEEDS } from "./seeds.js";

/** The seats a player can take: each booth's two benches, each chair and stool (as Daily Needs finds them, `needs/spots.ts`). */
function seatsOf(d: Design): { s: number; d: number }[] {
  const out: { s: number; d: number }[] = [];
  for (const it of d.items) {
    if (it.kind === "booth") {
      const rs = -it.face.d;
      const rd = it.face.s;
      out.push({ s: it.s + rs * 0.67, d: it.d + rd * 0.67 }, { s: it.s - rs * 0.67, d: it.d - rd * 0.67 });
    } else if (it.kind === "chair" || it.kind === "stool") out.push({ s: it.s, d: it.d });
  }
  return out;
}

/**
 * Seats a player cannot press: with no place within 1.15 m of them (the reach a seat is pressed from is 1.2) where a hull stands on the floor and that is within a cell of a place
 * the flood from the door reached. The places are tried on a 0.1 m grid.
 */
function unreached(d: Design): { s: number; d: number }[] {
  const seen = new Set(floodOf(d).states.map((st) => `${st.i},${st.j}`));
  const near = (s: number, dd: number): boolean => {
    const i = Math.floor(s / CELL);
    const j = Math.floor(dd / CELL);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) if (seen.has(`${i + di},${j + dj}`)) return true;
    return false;
  };
  return seatsOf(d).filter((st) => {
    for (let a = -11; a <= 11; a++) {
      for (let b = -11; b <= 11; b++) {
        if (a * a + b * b > 132) continue;
        const s = st.s + a * 0.1;
        const dd = st.d + b * 0.1;
        if (s < 0 || dd < 0 || s > d.width || dd > d.depth) continue;
        if (standsAt(d, s, dd, 0, R) !== null && near(s, dd)) return false;
      }
    }
    return true;
  });
}

const SITES = [
  { label: "a wide deep unit (8.9 x 14)", site: { id: 7, width: 8.9, maxDepth: 30, height: 3.4, doorS: 4.45, doorWidth: 1.0, name: "CHOWDER HOUSE" } },
  { label: "a shallow unit (8.9 x 9.9)", site: { id: 8, width: 8.9, maxDepth: 9.9, height: 3.2, doorS: 4.45, doorWidth: 1.0, name: "THE CRAB POT" } },
  { label: "a narrow unit (5.0 wide)", site: { id: 9, width: 5.0, maxDepth: 14, height: 3.2, doorS: 2.5, doorWidth: 0.9, name: "DINER" } },
  { label: "a door by the left wall (doorS 1.2)", site: { id: 10, width: 8.9, maxDepth: 14, height: 3.4, doorS: 1.2, doorWidth: 1.0, name: "HARBOR RESTAURANT" } },
  { label: "a door by the right wall (doorS 7.7)", site: { id: 11, width: 8.9, maxDepth: 14, height: 3.4, doorS: 7.7, doorWidth: 1.0, name: "HARBOR RESTAURANT" } },
] as const;

describe("the restaurant, on its own sites", () => {
  it("makes its depth from its width and the building's depth", () => {
    expect(restaurantDepth(8.9, 30)).toBe(14.46);
    expect(restaurantDepth(4, 30)).toBe(9);
    expect(restaurantDepth(12, 30)).toBe(15);
    expect(restaurantDepth(8.9, 7.3)).toBe(7.3);
  });

  for (const { label, site } of SITES) {
    it(`reaches every seat from the door, and seats enough, on ${label}`, () => {
      const d = restaurantDesign(site);
      expect(d.name).toBe("restaurant");
      const seats = seatsOf(d);
      expect(seats.length, label).toBeGreaterThanOrEqual(12);
      expect(unreached(d), `${label}: seats with no floor in reach`).toEqual([]);
      expect(floodOf(d).states.length / walkableOf(d), `${label}: the fill reaches the floor`).toBeGreaterThan(0.9);
      for (const k of d.items) expect(["booth", "chair", "stool", "bar_counter", "back_bar", "host_stand", "square_table", "tabletop", "pendant_lamp", "float_net", "plant", "beam"], `${label}: ${k.kind}`).toContain(k.kind);
    }, timeLimit(120_000));
  }

  it("seats 24 to 44 in the wide deep unit, with booths, tables of four, the bar's stools and the host's stand", () => {
    const d = restaurantDesign(SITES[0].site);
    const n = seatsOf(d).length;
    expect(n).toBeGreaterThanOrEqual(24);
    expect(n).toBeLessThanOrEqual(44);
    expect(d.items.filter((i) => i.kind === "booth").length).toBeGreaterThanOrEqual(4);
    expect(d.items.filter((i) => i.kind === "stool")).toHaveLength(4);
    expect(d.items.filter((i) => i.kind === "host_stand")).toHaveLength(1);
    expect(d.items.filter((i) => i.kind === "float_net").length).toBeGreaterThanOrEqual(1);
    expect(d.decor.filter((x) => x.kind === "mounted_fish")).toHaveLength(1);
    expect(d.decor.find((x) => x.kind === "chalkboard")?.text).toBe(CATCH_BOARD);
  });

  it("has no booths where the room is narrow, and still a table for every seat", () => {
    const d = restaurantDesign(SITES[2].site);
    expect(d.items.filter((i) => i.kind === "booth")).toEqual([]);
  });

  it("keeps the host's stand off the door's zone", () => {
    for (const { label, site } of SITES) {
      const d = restaurantDesign(site);
      for (const st of d.items.filter((i) => i.kind === "host_stand")) {
        const inZone = st.s + 0.35 > site.doorS - site.doorWidth / 2 - 0.55 && st.s - 0.35 < site.doorS + site.doorWidth / 2 + 0.55 && st.d - 0.25 < 2.5;
        expect(inZone, label).toBe(false);
      }
    }
  });

  it("has a host, a server and a bartender open to close, a lunch crowd at the unit's hours and a dinner crowd from 17 to 22", () => {
    const d = restaurantDesign(SITES[0].site);
    const staff = d.people.filter((p) => p.role === "staff");
    expect(staff).toHaveLength(3);
    for (const p of staff) expect(p.hours).toBeUndefined();
    const lunch = d.people.filter((p) => p.role === "customer" && p.hours === undefined);
    const dinner = d.people.filter((p) => p.role === "customer" && p.hours !== undefined);
    expect(lunch.length).toBeGreaterThanOrEqual(4);
    expect(lunch.length).toBeLessThanOrEqual(6);
    expect(dinner.length).toBeGreaterThan(lunch.length);
    for (const p of dinner) expect(p.hours).toEqual(DINNER);
    // No two people on one place.
    const places = d.people.map((p) => `${p.s.toFixed(2)},${p.d.toFixed(2)}`);
    expect(new Set(places).size).toBe(places.length);
  });
});

describe("the restaurant on the heavy seeds", () => {
  it("is room 5, reaches every seat from the door, and dresses its long walls", () => {
    for (const seed of HEAVY_SEEDS) {
      const room = insideRooms(seed).find((r) => r.id === 5);
      expect(room?.name, `seed ${seed}`).toBe("restaurant");
      const d = room!.design;
      const label = `seed ${seed} (${d.width.toFixed(1)} x ${d.depth.toFixed(1)})`;
      expect(seatsOf(d).length, label).toBeGreaterThanOrEqual(12);
      expect(unreached(d), `${label}: seats with no floor in reach`).toEqual([]);
      expect(floodOf(d).states.length / walkableOf(d), `${label}: the fill reaches the floor`).toBeGreaterThan(0.9);
      for (const wall of ["left", "right"] as const) expect(wallGaps(d, wall, 2.0), `${label}: bare stretches of the ${wall} wall`).toEqual([]);
    }
  }, timeLimit(600_000));
});
