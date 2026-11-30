/**
 * The working waterfront of the estuary's two banks, as plain data read off the zones: the docks (a pier from the bank with the sheds of its trade on piles in line along it) and the stretches of bank where the boat basin's
 * and the marina's floats lie. Made once, by the layout (which lays the streets to the docks' landings) and read by the buildings (each dock becomes a pier and its sheds, on piles) and the harbour (its boats, floats and lights).
 *
 * On the downtown's bank, in the mouth funnel between the highway bridge and the downtown's quay and never past `END_X` from the highway: from the downtown's end seaward the HARBOUR MASTER's dock (the office, and the fuel
 * float off its head), the FISH DOCK (the ice house and the fish plant or cannery), the NET DOCK (two net sheds) where the stretch is long enough, then the BOAT BASIN's floats, then the BOATYARD's pier at the seaward end
 * (a boat shed and a travel lift at its head). On the other bank, by the highway junction: a small MARINA (an office on a short pier, and floats). Every dock's head stands at least `HEAD_KEEP` m from the axis, so that no deck, float or
 * boat is within 40 m of it, and in water at least `HEAD_DEPTH` deep by the site's ground.
 *
 * Nothing here draws a random number but the history's: the docks stand where the water allows, in an order fixed by the zones. Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import type { Vec } from "../../geom.js";
import { DECK_TOP } from "../../levels.js";
import { shoreAt } from "../../shore.js";
import { groundAt, type TownSite } from "../../site.js";
import type { BuildingKind, BuildingState, History, Material, Roof } from "../../types.js";
import { waterD, zOf } from "./bank.js";
import type { EstuaryZones, Zone } from "./zones.js";

/** Every authored number of the docks, metres. */
export const DOCKS = {
  /** The highway to the last x a float, a fish dock or a fuel float may stand at (the plan's 520 m). */
  END_X: 516,
  /** A dock's head stands at least this far from the axis (nothing is within 40 m of it), in water at least this deep. */
  HEAD_KEEP: 62,
  HEAD_DEPTH: 1.2,
  MIN_LENGTH: 14,
  MAX_LENGTH: 62,
  /** The landing: where the bank's ground first stands up to the deck's top, no nearer the waterline than this, no further than this. */
  LAND_NEAR: 1.5,
  LAND_FAR: 12,
  /** The room between two docks' platforms, and from the zone's seaward end. */
  GAP: 10,
  END_GAP: 8,
  FILL_CLEAR: 24,
  /** The Coast Guard's pier: the longest it runs out from the beach. */
  CG_LENGTH: 44,
  /** The net dock is built where the stretch between the zone's ends is at least this long. */
  NET_DOCK_MIN: 226,
  /** The boat basin's floats need at least this much bank after the docks, and the optional docks leave them at least `BASIN_ROOM`. */
  BASIN_MIN: 36,
  BASIN_ROOM: 64,
} as const;

export type DockUse = "harbour dock" | "fish dock" | "net dock" | "boatyard" | "marina" | "coast guard";

/** A building on piles along a pier, from `s0` to `s1` metres from its landing, `width` across: in line with the pier (`side` 0) or beside it, on the side of x -1 or +1. */
export type DockShed = {
  readonly side: 0 | -1 | 1;
  readonly kind: BuildingKind;
  readonly s0: number;
  readonly s1: number;
  readonly width: number;
  readonly height: number;
  readonly roof: Roof;
  readonly material: Material;
  readonly state: BuildingState;
};

/** A pier from a bank into the water, with its sheds. It runs along `dir` (a unit vector along a compass axis) from its landing. */
export type Dock = {
  readonly id: number;
  readonly use: DockUse;
  readonly bank: 1 | -1;
  /** The x of the pier's line (a pier runs along z). */
  readonly x: number;
  readonly landing: Vec;
  readonly dir: Vec;
  readonly length: number;
  readonly width: number;
  /** The platform's width over the sheds (the widest shed and the pier). */
  readonly platform: number;
  readonly sheds: readonly DockShed[];
};

/** A stretch of a bank where floats lie along the shore: the x range, and what for. */
export type FloatReach = { readonly bank: 1 | -1; readonly x0: number; readonly x1: number; readonly use: "basin" | "marina" };

export type Working = {
  readonly docks: readonly Dock[];
  readonly reaches: readonly FloatReach[];
};

/** The sea floor's depth under a point of the site's frame (0 where it is dry), read from the site's grid of the valley's own ground. */
export function waterDepthAt(site: TownSite, x: number, z: number): number {
  if (site.ground === undefined) return 3;
  const h = groundAt(site.ground, x, z);
  return h < 0 ? -h : 0;
}

function zoneOf(zones: EstuaryZones, bank: 1 | -1, use: Zone["use"]): Zone | undefined {
  return zones.zones.find((z) => z.bank === bank && z.use === use);
}

/** Where a pier from a bank lands at x: the distance from the axis at which the bank's ground first stands as high as a deck. */
export function landingD(site: TownSite, bank: 1 | -1, x: number): number {
  const wl = waterD(site, bank, x);
  if (site.ground === undefined) return wl + 5.5;
  for (let d = DOCKS.LAND_NEAR; d <= DOCKS.LAND_FAR; d += 0.5) if (groundAt(site.ground, x, zOf(site, bank, wl + d)) >= DECK_TOP - 0.1) return wl + d;
  return wl + 5.5;
}

/** The longest pier from a bank's landing at x whose head keeps clear of the axis and stands in water deep enough; 0 where none is long enough. */
export function pierLengthAt(site: TownSite, bank: 1 | -1, x: number, halfWidth: number): number {
  const landing = landingD(site, bank, x);
  let length = Math.min(DOCKS.MAX_LENGTH, landing - DOCKS.HEAD_KEEP);
  while (length >= DOCKS.MIN_LENGTH) {
    const head = landing - length;
    let deep = true;
    for (const dx of [-halfWidth, 0, halfWidth]) for (const dd of [0, 4]) if (waterDepthAt(site, x + dx, zOf(site, bank, head + dd)) < DOCKS.HEAD_DEPTH) deep = false;
    if (deep) return Math.floor(length);
    length -= 2;
  }
  return 0;
}

export function planWorking(site: TownSite, zones: EstuaryZones, history: Pick<History, "founding" | "port" | "present">): Working {
  const docks: Dock[] = [];
  const reaches: FloatReach[] = [];
  const D = zones.downtownBank;
  const I = zones.industrialBank;
  const fishing = history.founding.purpose === "cannery" || history.port.handles === "seafood";
  const vacant = history.present.vacantShare;
  const shedState = (n: number): BuildingState => (n / 7 < vacant * 0.6 ? "vacant" : "open");
  const mk = (use: DockUse, bank: 1 | -1, x: number, width: number, sheds: readonly DockShed[], platform: number, length: number): void => {
    const d = landingD(site, bank, x);
    docks.push({ id: docks.length, use, bank, x, landing: { x, z: zOf(site, bank, d) }, dir: { x: 0, z: -bank }, length, width, platform, sheds });
  };

  // ---- The downtown's bank: the funnel's basin water, from its seaward end to the downtown or `END_X`.
  const basin = zoneOf(zones, D, "basin");
  if (basin !== undefined) {
    const xa = basin.x0 + DOCKS.END_GAP;
    // (The downtown's made ground begins `FILL_END` before its quay and its bank is a skirt 6 m wide: the docks keep clear of that too.)
    const xb = Math.min(basin.x1 - DOCKS.FILL_CLEAR, DOCKS.END_X) - DOCKS.END_GAP;
    // `hiOff` is how far the pier's line stands from the platform's inland (+x) edge. The harbour master's has room on its seaward side for the fuel float's gangway and the float (11.6 + 0.5 + 3 m).
    const wanted: { use: DockUse; platform: number; hiOff: number }[] = [
      { use: "harbour dock", platform: 36, hiOff: 8 },
      { use: "fish dock", platform: 22, hiOff: 11 },
    ];
    if (xb - xa >= DOCKS.NET_DOCK_MIN) wanted.push({ use: "net dock", platform: 14, hiOff: 7 });
    // The boatyard's extent: the pier (14 m) and its boat shed beside it (18 m on the side of +x, flush with the pier's edge) and 2 m more.
    wanted.push({ use: "boatyard", platform: 34, hiOff: 27 });
    let cursor = xb;
    const placed: { use: DockUse; x: number; platform: number; lo: number; hi: number }[] = [];
    for (const w of wanted) {
      // (The boatyard's pier line stands 8 m in from its seaward edge, so the boat shed beside it fits the platform.)
      const x = cursor - w.hiOff;
      const lo = cursor - w.platform;
      // The net dock and the boatyard are built only where the floats keep at least `BASIN_ROOM` m of the stretch after them.
      if (lo < xa || ((w.use === "net dock" || w.use === "boatyard") && lo - DOCKS.GAP - xa < DOCKS.BASIN_ROOM)) continue;
      const length = pierLengthAt(site, D, x, w.platform / 2);
      if (length < DOCKS.MIN_LENGTH) {
        cursor -= w.platform + DOCKS.GAP;
        continue;
      }
      placed.push({ use: w.use, x, platform: w.platform, lo, hi: cursor });
      cursor = lo - DOCKS.GAP;
      const L = length;
      const wood: Material = "wood";
      let sheds: DockShed[] = [];
      let pierWidth = 8;
      if (w.use === "harbour dock") {
        pierWidth = 6;
        sheds = [{ side: 0, kind: "harbour office", s0: Math.max(4, L - 12), s1: L, width: 10, height: 4.6, roof: "gable", material: wood, state: "open" }];
      } else if (w.use === "fish dock") {
        pierWidth = 10;
        if (L >= 44) sheds = [
          { side: 0, kind: "ice house", s0: L - 40, s1: L - 28, width: 12, height: 11, roof: "shed", material: wood, state: shedState(1) },
          { side: 0, kind: "cannery", s0: L - 28, s1: L, width: 18, height: 9, roof: "gable", material: wood, state: fishing ? "open" : shedState(2) },
        ];
        else if (L >= 30) sheds = [{ side: 0, kind: "cannery", s0: L - 26, s1: L, width: 16, height: 8.5, roof: "gable", material: wood, state: fishing ? "open" : shedState(2) }];
        else sheds = [{ side: 0, kind: "ice house", s0: L - 12, s1: L, width: 11, height: 10, roof: "shed", material: wood, state: "open" }];
      } else if (w.use === "net dock") {
        pierWidth = 5;
        if (L >= 36) sheds = [
          { side: 0, kind: "net shed", s0: L - 36, s1: L - 18, width: 10, height: 6, roof: "gable", material: wood, state: shedState(3) },
          { side: 0, kind: "net shed", s0: L - 18, s1: L, width: 10, height: 6, roof: "gable", material: wood, state: shedState(4) },
        ];
        else sheds = [{ side: 0, kind: "net shed", s0: Math.max(4, L - 18), s1: L, width: 10, height: 6, roof: "gable", material: wood, state: shedState(3) }];
      } else {
        // The boatyard: a broad work pier, the boat shed on its landward half and the travel lift at its head.
        pierWidth = 14;
        sheds = L >= 36 ? [{ side: 1, kind: "boat shed", s0: 4, s1: Math.min(L - 18, 30), width: 18, height: 9.5, roof: "gable", material: "metal", state: shedState(5) }] : [];
      }
      mk(w.use, D, x, pierWidth, sheds, Math.max(pierWidth, ...sheds.map((s) => s.width)) + 2, L);
    }
    // The floats lie between the last dock and the boatyard (the first and last placed), where there is the room.
    // (The docks stand from the downtown's end toward the sea, so the floats lie between the highway end of the stretch and the last dock.)
    const x0 = xa;
    const x1 = Math.min(...placed.map((p) => p.lo), xb) - DOCKS.GAP;
    if (x1 - x0 >= DOCKS.BASIN_MIN) reaches.push({ bank: D, x0, x1, use: "basin" });
  }

  // ---- The other bank, by the highway junction: a small marina, its office on a short pier and its floats beside.
  const marina = zoneOf(zones, I, "marina");
  const shore = zoneOf(zones, I, "marina shore");
  if (marina !== undefined && shore !== undefined) {
    const xa = marina.x0 + DOCKS.END_GAP;
    const xb = marina.x1 - DOCKS.END_GAP;
    const xo = xb - 8;
    const length = pierLengthAt(site, I, xo, 6);
    if (length >= DOCKS.MIN_LENGTH) mk("marina", I, xo, 5, [{ side: 0, kind: "harbour office", s0: Math.max(4, length - 11), s1: length, width: 9, height: 4.4, roof: "gable", material: "wood", state: "open" }], 11, length);
    const x1 = xo - 6 - DOCKS.GAP;
    if (x1 - xa >= DOCKS.BASIN_MIN) reaches.push({ bank: I, x0: xa, x1, use: "marina" });
  }

  // ---- Seaward of the highway, on the cove strip of the bank away from the downtown: the Coast Guard's boathouse on a short pier running out from the beach (a gravel track from the highway serves it).
  const cove = zones.coves.find((c) => c.bank === I);
  if (cove !== undefined) {
    const z = zOf(site, I, cove.d0 + 70);
    const x = shoreAt(site, z) + 6;
    let length = DOCKS.CG_LENGTH;
    while (length >= 24 && waterDepthAt(site, x - length, z) < DOCKS.HEAD_DEPTH + 0.8) length -= 4;
    if (length >= 24) {
      docks.push({
        id: docks.length,
        use: "coast guard",
        bank: I,
        x,
        landing: { x, z },
        dir: { x: -1, z: 0 },
        length,
        width: 5,
        platform: 16,
        sheds: [{ side: 0, kind: "boat shed", s0: length - 22, s1: length, width: 14, height: 8, roof: "gable", material: "wood", state: "open" }],
      });
    }
  }
  return { docks, reaches };
}
