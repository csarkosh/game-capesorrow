/**
 * The restaurant: a salmon house, the town's seafood restaurant, written against the width and depth it is given.
 *
 * A dark wood floor and cedar-toned walls, a navy wainscot down the left wall behind a row of booths (a ship's lamp and a framed picture over each). The host's stand just inside the
 * door, on the side away from the booths, and two-seat tables in the front window. Tables of four with their chairs in rows down the middle, a float net of green and amber glass and a
 * pendant over each. At the back on the right a short oyster and wine bar, its back bar of bottles against the back wall, four stools; on the back wall to its left a king salmon mounted
 * on a cedar plaque, and the day's catch chalked on a board (salmon first: king, coho, sockeye; then crab, razor clams and oysters).
 *
 * Where the room is narrow (under 5.5 m) the booths give way to two-seat tables along the left wall, and the tables of four to two-seat ones. Where it is shallow the rows and then the bar give way.
 * The street door's zone and the way in are reserved.
 *
 * The people: a host at the stand, a server among the tables and a bartender, open to close; two or three pairs in the booths at the unit's own hours (the lunch crowd); and at dinner,
 * 17 to 22, most of the tables and two of the stools.
 *
 * Simulation code: the arithmetic of AGENTS.md applies.
 */
import { DesignBuilder, FRONT_WALL, cm, onWall, type Design, type DesignPerson, type Spot } from "../design.js";
import { arrivalOf } from "../convert.js";
import { footOf } from "../kinds.js";

const { floor, max, min } = Math;

export type RestaurantSite = { readonly id: number; readonly width: number; readonly maxDepth: number; readonly height: number; readonly doorS: number; readonly doorWidth: number; readonly name: string };

/** The day's catch on the board: names, not words, so the same in every language. */
export const CATCH_BOARD = "TODAY'S CATCH|KING SALMON  COHO  SOCKEYE|DUNGENESS CRAB  RAZOR CLAMS  OYSTERS";
/** The dinner crowd's hours, inside the unit's own. */
export const DINNER = { open: 17, close: 22 } as const;

/** The bar's sections out from the back wall: the back bar, the bartender's aisle, the counter's top, and where the stools stand. */
const BACK_D = 0.6;
const AISLE = 0.95;
const TOP_D = 0.7;
const COUNTER_D = BACK_D + AISLE + TOP_D / 2;
const STOOL_D = BACK_D + AISLE + TOP_D + 0.3;
/** A booth is 1.15 m from the wall and 2.0 m along it, 2.05 m to the next. */
const BOOTH_DEEP = 1.15;
const BOOTH_LONG = 2.0;
const BOOTH_PITCH = 2.05;
const BOOTH_START = 1.6;
/** A table of four (0.9 m square) and its chairs 0.65 m out from its middle; a table of two (0.7 m) and its chairs 0.6 m out. */
const FOUR = 0.45;
const FOUR_OUT = 0.68;
const TWO = 0.35;
const TWO_OUT = 0.6;

const TOWARD_RIGHT: Spot = { s: 1, d: 0 };
const TOWARD_LEFT: Spot = { s: -1, d: 0 };
const TOWARD_BACK: Spot = { s: 0, d: 1 };
const TOWARD_FRONT: Spot = { s: 0, d: -1 };

/** The depth the restaurant is made: 1.4 times the width and 2 m (9 to 15), and no more than the building has less a metre. */
export function restaurantDepth(width: number, maxDepth: number): number {
  return cm(min(maxDepth, max(9, min(15, width * 1.4 + 2))));
}

type Seat = { s: number; d: number; face: Spot; top: number; family: "chair" | "stool" };

export function restaurantDesign(site: RestaurantSite): Design {
  const W = site.width;
  const D = restaurantDepth(W, site.maxDepth);
  const H = site.height;
  const b = new DesignBuilder(W, D, H, site.id, footOf);
  const roll = (salt: number): number => b.roll(salt);
  const wide = W >= 5.5;

  // ---- what is kept clear: the door's zone and the way in.
  const zoneL = site.doorS - site.doorWidth / 2 - 0.55;
  const zoneR = site.doorS + site.doorWidth / 2 + 0.55;
  const way = max(2.5, min(3.2, D * 0.4));
  b.reserve({ s0: zoneL, s1: zoneR, d0: 0, d1: 2.5 });
  b.reserve({ s0: site.doorS - 0.7, s1: site.doorS + 0.7, d0: 0, d1: way });

  b.slab({ kind: "floor", s0: 0, s1: W, d0: FRONT_WALL, d1: D, y: 0, thick: 0, mat: "dark_wood", tint: [1.15, 1.05, 0.95] });
  // A dark timber ceiling crossed by beams, so a tall unit's room sits low over its tables.
  b.slab({ kind: "ceiling", s0: 0, s1: W, d0: FRONT_WALL, d1: D, y: H, thick: 0, mat: "painted", tint: [0.42, 0.3, 0.22] });
  for (let d = 1.4; d < D - 0.5; d += 1.8) b.item("beam", cm(W / 2), cm(d), TOWARD_BACK, [cm(W - 0.1)], { anywhere: true });
  b.surface({ kind: "floor", s0: 0, s1: W, d0: 0, d1: D, y: 0 });

  const seatsLunch: Seat[][] = [];
  const seatsDinner: Seat[][] = [];

  // ---- the bar at the back on the right: the back bar against the back wall, the counter before it, the stools facing it.
  const barLen = cm(min(3.2, W - 4.2));
  const stools: Seat[] = [];
  let barS0 = W;
  if (barLen >= 1.8 && D >= 7.5) {
    const sMid = cm(W - 0.05 - barLen / 2);
    const ok = b.fits("back_bar", sMid, cm(D - BACK_D / 2), TOWARD_FRONT, [barLen], { gap: 0, margin: -0.01 }) && b.fits("bar_counter", sMid, cm(D - COUNTER_D), TOWARD_FRONT, [barLen], { gap: 0 });
    if (ok) {
      barS0 = cm(W - 0.05 - barLen);
      b.item("back_bar", sMid, cm(D - BACK_D / 2), TOWARD_FRONT, [barLen], { gap: 0, margin: -0.01 });
      b.item("bar_counter", sMid, cm(D - COUNTER_D), TOWARD_FRONT, [barLen], { gap: 0 });
      // The aisle behind the counter is closed by the right wall; the bartender comes in from the left.
      const n = max(2, min(4, floor(barLen / 0.7)));
      for (let i = 0; i < n; i++) {
        const s = cm(barS0 + ((i + 0.5) * barLen) / n);
        const d = cm(D - STOOL_D - roll(10 + i) * 0.08);
        if (b.item("stool", s, d, TOWARD_BACK, [], { gap: 0.03 })) stools.push({ s, d, face: TOWARD_BACK, top: 0.76, family: "stool" });
      }
      for (let i = 0; i < 2; i++) b.light({ s: cm(barS0 + ((i + 0.5) * barLen) / 2), d: cm(D - 0.4), y: 1.95, kind: "strip", power: 0.5, reach: 1.5, tone: [1, 0.85, 0.6] });
    }
  }

  // The named place `counter` (below) is kept clear of tables, so that it is reached on any site: a table set down beside it would close it off.
  if (barS0 < W) b.reserve({ s0: cm(barS0 + barLen / 2 - 0.7), s1: cm(barS0 + barLen / 2 + 0.7), d0: cm(D - STOOL_D - 1.7), d1: cm(D - STOOL_D - 0.5) });

  // ---- the host's stand inside the door, on the side away from the booths (the right), or the left where the right has no room.
  const standD = 1.15;
  const standS = [cm(zoneR + 0.4), cm(zoneL - 0.4)].find((s) => s > (wide ? BOOTH_DEEP + 0.5 : 0.4) && s < W - 0.4 && b.fits("host_stand", s, standD, TOWARD_FRONT, [], { gap: 0.1 }));
  if (standS !== undefined) b.item("host_stand", standS, standD, TOWARD_FRONT, [], { gap: 0.1 });

  // ---- the booths down the left wall, or two-seat tables where the room is narrow.
  const booths: Seat[][] = [];
  if (wide) {
    const slots = max(1, min(6, floor((D - BOOTH_START - 1.2) / BOOTH_PITCH)));
    for (let i = 0; i < slots; i++) {
      const dc = cm(BOOTH_START + BOOTH_LONG / 2 + i * BOOTH_PITCH);
      if (!b.item("booth", cm(BOOTH_DEEP / 2), dc, TOWARD_RIGHT, [], { gap: 0.02, margin: -0.01 })) continue;
      b.item("tabletop", cm(BOOTH_DEEP / 2), dc, TOWARD_RIGHT, [i % 5], { anywhere: true, y: 0.74 });
      const pw = onWall("left", dc, W, D);
      b.decorate({ kind: "wall_lamp", s: pw.s, d: pw.d, y: min(1.6, H - 0.9), face: pw.face, w: 0.12, h: 0.2 });
      if (H >= 2.9) b.decorate({ kind: "frame_art", s: pw.s, d: cm(dc + 0.05), y: min(2.25, H - 0.55), face: pw.face, w: 0.7, h: 0.5 });
      b.light({ s: 0.2, d: dc, y: min(1.6, H - 0.9), kind: "lamp", power: 0.7, reach: 1.9, tone: [1, 0.78, 0.48] });
      booths.push([
        { s: 0.55, d: cm(dc - 0.67), face: TOWARD_BACK, top: 0.48, family: "chair" },
        { s: 0.55, d: cm(dc + 0.67), face: TOWARD_FRONT, top: 0.48, family: "chair" },
      ]);
    }
  }

  // A table with its chairs, put down only if it fits with at least `least` of them: answers the chairs' seats.
  const table = (s: number, d: number, half: number, out: number, sides: readonly Spot[], least: number): Seat[] | null => {
    if (!b.fits("square_table", s, d, TOWARD_BACK, [half], { gap: 0.05 })) return null;
    const can = sides.filter((f) => b.fits("chair", cm(s - f.s * out), cm(d - f.d * out), f, [], { gap: 0 }));
    if (can.length < least) return null;
    b.item("square_table", s, d, TOWARD_BACK, [half], { gap: 0.05, mat: "dark_wood" });
    b.item("tabletop", s, d, TOWARD_BACK, [floor(roll(s * 7 + d) * 5)], { anywhere: true, y: 0.74 });
    const seats: Seat[] = [];
    // A chair faces its table: one on the table's left side faces right, and so on.
    for (const f of can) {
      const cs = cm(s - f.s * out);
      const cd = cm(d - f.d * out);
      if (b.item("chair", cs, cd, f, [], { gap: 0, mat: "dark_wood" })) seats.push({ s: cs, d: cd, face: f, top: 0.46, family: "chair" });
    }
    return seats;
  };

  // ---- two-seat tables in the front window, chairs facing across them along the wall.
  const windowTables: Seat[][] = [];
  for (let s = cm(W - 1.0); s > 1.6; s = cm(s - 2.1)) {
    const t = table(s, 0.75, TWO, TWO_OUT, [TOWARD_RIGHT, TOWARD_LEFT], 2);
    if (t !== null) windowTables.push(t);
  }

  // ---- the tables in the middle: tables of four where the room is wide, of two where it is narrow, in rows back from the way in to the bar's stools.
  const left = wide ? BOOTH_DEEP + 0.95 : 0.3;
  const right = W - 0.3;
  const half = wide ? FOUR : TWO;
  const out = wide ? FOUR_OUT : TWO_OUT;
  const span = 2 * (out + 0.25);
  // A way of 0.8 m between one table's chairs and the next's, so every chair is reached.
  const cols = max(1, floor((right - left) / (span + 0.8)));
  const lastD = D - (barS0 < W ? STOOL_D + 0.5 : 0.3) - out - 0.25;
  const middle: Seat[][] = [];
  const hung: { s: number; d: number }[] = [];
  // Narrow rooms: a column of two-seat tables down each long wall, chairs front and back, and the way up the middle.
  if (!wide) {
    for (const s of W >= 3.8 ? [cm(TWO + 0.3), cm(W - TWO - 0.3)] : [cm(TWO + 0.3)]) {
      for (let d = 2.4; d <= D - 1.0; d = cm(d + 2.05)) {
        const t = table(s, cm(d), TWO, TWO_OUT, [TOWARD_BACK, TOWARD_FRONT], 2);
        if (t === null) continue;
        middle.push(t);
        hung.push({ s, d: cm(d) });
      }
    }
  }
  for (let d = cm(max(2.9, way + 0.2) + out); wide && d <= lastD; d = cm(d + span + 0.8)) {
    for (let k = 0; k < cols; k++) {
      const s = cm(left + ((k + 0.5) * (right - left)) / cols);
      const sides: readonly Spot[] = wide ? [TOWARD_RIGHT, TOWARD_LEFT, TOWARD_BACK, TOWARD_FRONT] : [TOWARD_BACK, TOWARD_FRONT];
      const t = table(s, d, half, out, sides, 2);
      if (t === null) continue;
      middle.push(t);
      hung.push({ s, d });
    }
  }
  // ---- over the tables: a pendant and a net of glass floats, and the room's light.
  // The lamps hang low over the tables, 2.3 m up whatever the ceiling's height, and the floats no higher than 3.3 m.
  const lampY = cm(min(H - 0.5, 2.3));
  const drop = cm(max(0, H - 3.3));
  for (let i = 0; i < hung.length; i++) {
    const h = hung[i] as { s: number; d: number };
    b.item("pendant_lamp", h.s, h.d, TOWARD_RIGHT, [lampY], { anywhere: true });
    b.light({ s: h.s, d: h.d, y: lampY, kind: "pendant", beam: 10, power: 5.0, reach: 3.4, tone: [1, 0.86, 0.62] });
    if (H >= 2.9 && i % 2 === 0) b.item("float_net", cm(h.s + (i % 4 === 0 ? 0.9 : -0.9)), h.d, TOWARD_BACK, [1.6, drop], { anywhere: true });
  }
  const nLights = max(2, floor((D - 1.6) / 2.6) + 1);
  for (let i = 0; i < nLights; i++) {
    const d = cm(1.0 + (i * (D - 1.8)) / (nLights - 1));
    b.light({ s: cm(W * 0.55), d, y: cm(min(H - 0.1, 3.2)), kind: "pendant", beam: 30, power: 2.4, reach: 3.4, tone: [1, 0.85, 0.65] });
  }
  if (H >= 2.9 && hung.length === 0) b.item("float_net", cm(W * 0.5), cm(D * 0.5), TOWARD_RIGHT, [min(2, W - 1), drop], { anywhere: true });

  // ---- the back wall: the king salmon on its plaque left of the bar, the chalked catch over the back bar (or beside the fish where there is no bar or no height).
  const backLeft = wide ? BOOTH_DEEP + 0.2 : 0.2;
  const fishSpan = barS0 - backLeft - 0.2;
  // The king salmon is the first thing seen from the door: up to 1.9 m long, high on the wall, a lamp on it.
  const fishY = min(2.15, H - 0.9);
  if (fishSpan >= 1.3) {
    const w = cm(min(1.9, fishSpan - 0.2));
    const at = onWall("back", cm((backLeft + barS0) / 2), W, D);
    b.decorate({ kind: "mounted_fish", s: at.s, d: at.d, y: fishY, face: at.face, w, h: cm(w * 0.4) });
    b.light({ s: at.s, d: cm(D - 0.6), y: cm(fishY + 0.7), kind: "lamp", power: 0.9, reach: 1.8, tone: [1, 0.86, 0.62] });
  }
  if (barS0 < W && H >= 3.0) {
    const at = onWall("back", cm(barS0 + barLen / 2), W, D);
    b.decorate({ kind: "chalkboard", s: at.s, d: at.d, y: cm(min(H - 0.45, 2.6)), face: at.face, w: cm(min(2.4, barLen - 0.2)), h: 0.55, text: CATCH_BOARD });
  } else {
    const menu = onWall("right", cm(D * 0.5), W, D);
    b.decorate({ kind: "chalkboard", s: menu.s, d: menu.d, y: min(H - 0.6, 1.9), face: menu.face, w: 1.6, h: 0.8, text: CATCH_BOARD });
  }

  // ---- the rest of the walls: pictures of the river and the boats, mirrors, a shelf.
  const wallSpecs = [
    { kind: "frame_art", w: 0.8, h: 0.6, y: 1.6 },
    { kind: "mirror", w: 0.7, h: 0.9, y: 1.55 },
    { kind: "wall_shelf", w: 1.0, h: 0.4, y: 1.5 },
    { kind: "frame_art", w: 0.55, h: 0.7, y: 1.55 },
  ];
  b.fillWall("left", 1.4, wallSpecs);
  b.fillWall("right", 1.4, wallSpecs);
  if (D >= 8 && W >= 4) {
    for (const [ps, pd] of [[W - 0.45, D * 0.45], [wide ? BOOTH_DEEP + 0.4 : 0.45, D - 0.5]] as const) b.item("plant", cm(ps), cm(pd), TOWARD_BACK, [], { gap: 0.1 });
  }

  // ---- the people.
  // The staff: the host behind the stand, a server in the way between the tables, the bartender behind the counter.
  if (standS !== undefined) b.person({ s: standS, d: cm(standD + 0.55), face: TOWARD_FRONT, activity: "wait", role: "staff", sits: null, family: "chair" });
  const serverD = cm(min(D - 2, way + 0.6));
  const serverS = cm(wide ? left - 0.45 : W * 0.5);
  if (serverS > 0.4 && serverS < W - 0.4) b.person({ s: serverS, d: serverD, face: TOWARD_BACK, activity: "talk", role: "staff", sits: null, family: "chair" });
  if (barS0 < W) b.person({ s: cm(barS0 + barLen * 0.5), d: cm(D - BACK_D - AISLE / 2), face: TOWARD_FRONT, activity: "wipe", role: "staff", sits: null, family: "chair" });

  // A pair (or a party) at a table: everyone at it, at the hours given.
  const sitAll = (seats: readonly Seat[], hours: DesignPerson["hours"]): void => {
    for (const st of seats) {
      b.person({
        s: st.s, d: st.d, face: st.face, activity: st.family === "stool" ? "sit_stool" : roll(st.s * 13 + st.d) < 0.5 ? "sit_eat" : "sit_table", role: "customer", sits: st.top, family: st.family,
        ...(hours === undefined ? {} : { hours }),
      });
    }
  };
  // Lunch, at the unit's own hours: two or three of the booths (a window table where there are none).
  const lunchAt = booths.length > 0 ? booths : windowTables;
  const lunch = min(lunchAt.length, 2 + (roll(60) < 0.5 ? 1 : 0));
  for (let i = 0, taken = 0; i < lunchAt.length && taken < lunch; i++) {
    if (roll(61 + i) < 0.35 && lunchAt.length - i > lunch - taken) continue;
    taken++;
    seatsLunch.push(lunchAt[i] as Seat[]);
  }
  // Dinner: most of what is left. Each table full or two at it (a couple), the bar's two middle stools.
  const rest = [...booths, ...windowTables, ...middle].filter((t) => !seatsLunch.includes(t));
  for (let i = 0; i < rest.length; i++) {
    if (roll(70 + i) < 0.25) continue;
    const t = rest[i] as Seat[];
    seatsDinner.push(t.length > 2 && roll(90 + i) < 0.5 ? t.slice(0, 2) : t);
  }
  if (stools.length >= 2) seatsDinner.push(stools.slice(floor((stools.length - 2) / 2), floor((stools.length - 2) / 2) + 2));
  for (const t of seatsLunch) sitAll(t, undefined);
  for (const t of seatsDinner) sitAll(t, DINNER);

  const cedar: [number, number, number] = [0.92, 0.74, 0.72];
  const navy: [number, number, number] = [0.06, 0.09, 0.2];
  const design = b.build({
    name: "restaurant",
    legacy: false,
    doorS: site.doorS,
    doorWidth: site.doorWidth,
    doorHead: min(2.05, H - 0.2),
    arrive: arrivalOf(W, site.doorS),
    shell: {
      front: { mat: "oak", tint: cedar, skirt: "dark_wood" },
      left: wide ? { mat: "oak", tint: cedar, wainscot: { h: min(1.3, H - 1.2), mat: "painted", tint: navy }, skirt: "dark_wood" } : { mat: "oak", tint: cedar, skirt: "dark_wood" },
      right: { mat: "oak", tint: cedar, skirt: "dark_wood" },
      back: { mat: "oak", tint: cedar, skirt: "dark_wood" },
      floor: "dark_wood",
      ceiling: "painted",
    },
    mood: { exposure: 1.4, ambient: [1, 0.86, 0.7], ambientK: 0.14, day: 0.28, bounce: 1.6 },
  });
  // A named place for the console's `goin restaurant counter`: behind the bar's stools, looking at the bar (`goin restaurant counter back`); where there is no bar, in the way in
  // from the door, a little past the host's stand.
  const counter = barS0 < W ? { s: cm(barS0 + barLen / 2), d: cm(D - STOOL_D - 1.0) } : { s: site.doorS, d: cm(min(D - 0.6, way + 0.3)) };
  return { ...design, marks: [...(design.marks ?? []), { name: "counter", s: counter.s, d: counter.d, y: 0 }] };
}
