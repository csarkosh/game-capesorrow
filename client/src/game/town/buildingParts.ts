/**
 * The parts that stop a building being a box, by its kind, its age, its material and its own history. Every one is caused: by the plan (the
 * kind, the era, the state, the units and the door it already has) or by a roll from the building's id that stands for one named thing, in a
 * comment at the roll. Nothing is built on a wall that stands against its neighbour, and the low tier leaves off the small trim.
 *
 * - Houses and dwellings: a concrete foundation and water table; corner boards; steps to the door and, on a house of 1900 to 1950, a porch with
 *   a roof of its own (an enclosed one in another siding, for one owner in six, who closed it in); a brick chimney; gutters and downspouts; a
 *   meter and its conduit on a side wall; in the present day a heat pump or a propane tank in the yard; and what the years added: a lean-to at
 *   the back in a different siding and roof (1970), a carport at the side (a roll for one owner's 1980s), a patch of newer siding where a
 *   board was replaced, a section of new roof, a blue or brown tarp weighed down on an old roof that has been neglected.
 * - Flat roofs: rooftop units, vents and a roof hatch (the units of a building that was remodelled after 1970; vents and the hatch on all); a fire
 *   escape of the old multi-storey brick blocks, on the back or a side that faces nothing.
 * - By kind: a gas station's canopy on columns with its pumps; a motel's covered walkway and its row of doors and windows; a church's bell cote
 *   (a landmark church has its steeple); a fire hall's hose tower; a portico on a bank, courthouse, lodge hall or school; a warehouse's ridge vent.
 * - What is authored, not researched: every dimension, colour and chance below.
 */
import { houseEntry } from "../../sim/town/steps/entries.js";
import type { Building, BuildingUse, LandmarkRole, Material } from "../../sim/town/types.js";
import { hash01, scaled, type MeshBuilder, type Rgb, type Vec3 } from "./meshBuilder.js";
import { CASING_HEAD_OUT, flightContacts, pane, pickOf, wat, wbox, wquad, type Hole, type WallRef } from "./buildingKit.js";
import { contactOn, contactStrip, contactWall } from "./contactShade.js";
import { IN_GROUND, columnFeet, footOn, footShadeOf, standing } from "./props/propShade.js";
import { nookAt, nookCode } from "./skyShade.js";
import { isClear, noteFace, standOff } from "./faceLedger.js";
import { paintOff } from "./paint.js";
import { agingOf } from "./buildingWear.js";
import { withMat, type MatName, type MatRef } from "./materials.js";
import { attachmentsGeometry, nearFence } from "./buildingAttach.js";
import { insideOther } from "./openingsGeometry.js";
import type { Xf } from "./roomGeometry.js";
import type { Shade, Surface } from "./townSurface.js";
import type { Detail, TownGround } from "./townTypes.js";
import { footprintPoints, footprintTaken, noteHouse, takeSpots, type HouseSeam } from "./houseSeam.js";
import { worksParts } from "./buildingWorks.js";
import { fixtureParts } from "./fixtureGeometry.js";

export type PartsIn = {
  readonly g: TownGround;
  readonly b: Building;
  readonly role: LandmarkRole | null;
  readonly out: MeshBuilder;
  readonly glass: MeshBuilder;
  readonly detail: Detail;
  readonly refs: readonly WallRef[];
  readonly frontAt: number;
  readonly use: BuildingUse | undefined;
  readonly xf: Xf | null;
  readonly floorY: number;
  readonly frontFloorY: number;
  readonly baseY: number;
  readonly wallTop: number;
  readonly H: number;
  readonly roofKind: "flat" | "gable" | "hip" | "shed" | "ruin";
  readonly rise: number;
  /** A point of the roof's frame: along the long axis, across it, height. */
  readonly P: (s1: number, s2: number, y: number) => Vec3;
  readonly L: number;
  readonly S: number;
  readonly e2: readonly [number, number];
  readonly wall: Rgb;
  readonly blocked: readonly boolean[];
  /** The openings cut in each wall, by the walls' order (none for a ruin, whose walls are broken). */
  readonly holes: readonly (readonly Hole[])[];
  readonly vacant: boolean;
  readonly wallSurface: (i: number) => Surface;
  readonly lotOut: number;
};

const CONCRETE: Rgb = [0.4, 0.4, 0.38];
const TRIM: Rgb = [0.66, 0.66, 0.62];
const METAL: Rgb = [0.34, 0.36, 0.38];
const DARK: Rgb = [0.1, 0.1, 0.11];
const BRICK: Rgb = [0.36, 0.15, 0.11];
/** What a building'"'"'s wall is made of, as a material the town lays: brick is brick, stucco and concrete are plaster, boards of wood are painted boards, metal is ribbed sheet. */
export function wallMatOf(material: Material): MatName {
  switch (material) {
    case "brick": return "brick";
    case "stone": return "stone";
    case "wood": return "boards";
    case "metal": return "ribbed";
    case "stucco":
    case "concrete": return "plaster";
  }
}

/** How far a house's corner boards stand out of the siding, in metres (6 cm). */
const CORNER_BOARD_OUT = 0.06;
/** A corner board reaches 10 cm along its own wall from the corner. The one at a wall's far end also wraps round the corner by its own thickness, so its end is flush with the face of the next wall's board; that one (at its wall's start) butts against the wrapped board's back, so the two never share a top. */
const CORNER_BOARD_IN = 0.1;
const CORNER_BOARD_WRAP = CORNER_BOARD_OUT;

const SIDINGS: readonly Rgb[] = [[0.5, 0.49, 0.45], [0.38, 0.17, 0.12], [0.2, 0.28, 0.36], [0.42, 0.37, 0.25], [0.18, 0.27, 0.2], [0.62, 0.6, 0.55]];

export function partsGeometry(i: PartsIn): void {
  const { b, role } = i;
  const full = i.detail === "full";
  const dwelling = b.kind === "house" || b.kind === "apartment" || b.kind === "boarding house";
  if (dwelling) housePart(i, full);
  else if (b.roof === "flat" || i.roofKind === "flat") flatRoofParts(i, full);
  kindParts(i, full, role);
  fixtureParts(i);
  if (full) gutters(i);
  if (full && !dwelling) attachmentsGeometry(i);
}

function eachWall(i: PartsIn, fn: (w: WallRef, k: number) => void): void {
  i.refs.forEach((w, k) => {
    if (!i.blocked[k]) fn(w, k);
  });
}

// ---- Houses
/** The material `mat` on wall `k`, seeing the sky that wall sees (`skyShade.ts`). */
function skyOf(i: PartsIn, k: number, mat: MatName): MatRef {
  const shade = i.wallSurface(k).shade;
  return shade === undefined ? mat : { mat, shade };
}

function housePart(i: PartsIn, full: boolean): void {
  const { b, out, refs, frontAt, floorY, baseY } = i;
  const { age, neglect } = agingOf(b);
  const front = refs[frontAt] as WallRef;
  // The foundation: a concrete skirt round the base, from under the ground to a hand over the floor.
  // How far out of each wall's face the foundation stands (0.11, or a step more where a face already stands there: `faceLedger.ts`): the dressing of its face (`seamWall.ts`) stands off from that.
  const foundOff: number[] = refs.map(() => 0.11);
  if (full) {
    // Corner boards: painted boards up each corner, proud of the siding.
    const trim = b.material === "wood" ? scaled(TRIM, 0.95 + 0.1 * hash01(b.id, 500)) : scaled(i.wall, 1.15);
    // One corner board was replaced in another paint, on a house in two (a roll of its id): a tan board among the white ones.
    const odd = hash01(b.id, 530) < 0.5 ? Math.floor(hash01(b.id, 531) * i.refs.length) : -1;
    const oddTrim: Rgb = [trim[0] * 0.78, trim[1] * 0.72, trim[2] * 0.6];
    i.refs.forEach((w, wk) => {
      // A board on a wall sees the sky its wall sees: darker under the eave (`skyShade.ts`).
      const painted = skyOf(i, wk, "painted");
      wbox(out, w, 0, CORNER_BOARD_IN, floorY + 0.15, i.wallTop, 0, CORNER_BOARD_OUT, wk === odd ? oddTrim : trim, wk === odd ? oddTrim : trim, undefined, painted, false, true);
      wbox(out, w, w.length - CORNER_BOARD_IN, w.length + CORNER_BOARD_WRAP, floorY + 0.15, i.wallTop, 0, CORNER_BOARD_OUT, trim, trim, undefined, painted);
    });
  }
  // Steps and a porch at the front door.
  const door = i.use?.door ?? null;
  let seamDoor: { s: number; floorY: number; half: number; out: number; porch: { s0: number; s1: number } | null } | null = null;
  if (i.xf !== null && door !== null) {
    // Where they stand and their sizes are the simulation's, which walks on them (`sim/town/steps/entries.ts`).
    const entry = houseEntry(i.g, b, front, i.xf, door.s, i.frontFloorY);
    const sw = entry.s;
    const porch = entry.porch;
    const footAt = (s: number, off: number): number => i.g.heightAt(front.ax + front.tx * s + front.nx * off, front.az + front.tz * s + front.nz * off);
    if (porch !== null) {
      // A porch: a deck at the floor's height, two posts and a roof of its own sloping to the front, a rail. One in six was closed in, in another siding.
      const { s0, s1, depth: pd, closed, gapAt: gs, gapHalf: gap } = porch;
      seamDoor = { s: (s0 + s1) / 2, floorY: i.frontFloorY + 0.05, half: (s1 - s0) / 2, out: pd, porch: { s0, s1 } };
      const floor = i.frontFloorY;
      // The deck: boards on a skirt of boards, a step lower than the door's sill is high.
      wbox(out, front, s0, s1, Math.max(baseY, floor - 0.9), floor + 0.05, 0, pd, [0.3, 0.27, 0.22], [0.34, 0.26, 0.18], undefined, "wood");
      const top = Math.min(i.wallTop - 0.3, floor + 2.5);
      // The roof of an old porch sags a few centimetres at one end, where the post has settled (a roll of the house's id).
      const sag = (hash01(b.id, 532) < 0.7 ? 0.02 + 0.04 * hash01(b.id, 533) : 0) * (b.era < 1920 ? 1.4 : 1);
      porchShade(i, { s0, s1, depth: pd, deck: floor + 0.05, top });
      const roof = pickOf(SIDINGS, b.id, 503);
      // The way in: a gap before the door, as near the door's station as the porch's posts leave room for. Steps come up to it, and nothing lies across it.
      if (closed) {
        // (Its walls stand clear of the house door's casing behind them: on the full tier, 3 cm out from the casing's deepest board, the head.)
        wbox(out, front, s0, s1, floor + 0.05, top - 0.05, CASING_HEAD_OUT + 0.03, pd, scaled(roof, 0.9), scaled(roof, 0.9), undefined, "boards");
        // Its own door, on its front: a leaf of boards with a panel and a pull, standing out of the wall with its edges.
        const leaf = pickOf([[0.16, 0.09, 0.05], [0.12, 0.2, 0.15], [0.3, 0.1, 0.08], [0.4, 0.36, 0.3]] as readonly Rgb[], b.id, 534);
        const dh = Math.min(2.0, top - 0.2 - floor);
        wbox(out, front, gs - 0.5, gs + 0.5, floor + 0.05, floor + 0.05 + dh + 0.08, pd, pd + 0.03, TRIM, TRIM, false, "painted");
        wbox(out, front, gs - 0.42, gs + 0.42, floor + 0.05, floor + 0.05 + dh, pd + 0.03, pd + 0.06, leaf, leaf, false, "boards");
        wquad(out, front, gs - 0.3, floor + 0.25, gs + 0.3, floor + 0.95, pd + 0.09, scaled(leaf, 0.72), "boards");
        wquad(out, front, gs - 0.3, floor + 1.15, gs + 0.3, floor + dh - 0.12, pd + 0.09, scaled(leaf, 0.72), "boards");
        wquad(out, front, gs + 0.32, floor + 1.0, gs + 0.38, floor + 1.08, pd + 0.09, [0.6, 0.55, 0.3], "steel");
        // Its window, on the wider side of the door.
        const [wa, wb] = gs - s0 >= s1 - gs ? [s0 + 0.3, gs - 0.75] : [gs + 0.75, s1 - 0.3];
        if (wb - wa > 0.5) {
          wquad(out, front, wa, floor + 1.0, wb, floor + 1.9, pd + 0.03, [0.5, 0.55, 0.6], "cloth", { glow: 0.3 });
          pane(i.glass, front, wa, floor + 1.0, wb, floor + 1.9, pd + 0.06);
        }
      } else {
        // A post runs up to the roof's underside over it and no further: the roof falls away to the front.
        const under = top - (0.35 * (pd - 0.06)) / (pd + 0.2) - sag - 0.01;
        for (const s of [s0 + 0.1, s1 - 0.1]) deckPost(i, s, pd - 0.13, 0.07, floor + 0.05, pd, [s0, s1], () => wbox(out, front, s - 0.07, s + 0.07, floor + 0.05, under, pd - 0.2, pd - 0.06, TRIM, TRIM, undefined, "painted"));
        if (full) {
          // The rail, on either side of the gap, and a newel at each side of it.
          for (const [ra, rb] of [[s0, gs - gap], [gs + gap, s1]] as const) {
            if (rb - ra < 0.25) continue;
            wbox(out, front, ra, rb, floor + 0.7, floor + 0.78, pd - 0.08, pd, TRIM, TRIM, undefined, "painted");
          }
          for (const s of [gs - gap, gs + gap]) if (s - s0 > 0.3 && s1 - s > 0.3) deckPost(i, s, pd - 0.05, 0.04, floor + 0.05, pd, [s0, s1], () => wbox(out, front, s - 0.04, s + 0.04, floor + 0.05, floor + 0.84, pd - 0.09, pd - 0.01, TRIM, TRIM, undefined, "painted"));
        }
      }
      // The steps up to the deck, at the gap: as many as the ground before the porch needs (it may fall away from the house), each a slab on the
      // one below, the lowest down into the ground at its lower edge.
      const { s0: f0, s1: f1, under, steps } = entry.flight;
      let below = under;
      for (const { top: stepTop, reach } of steps) {
        wbox(out, front, f0, f1, below, stepTop, pd, reach, [0.34, 0.25, 0.16], [0.4, 0.3, 0.2], false, "wood");
        below = stepTop;
      }
      // The dark where the steps meet each other, the deck's edge and the ground (`contactShade.ts`).
      if (steps.length > 0) flightContacts(front, f0, f1, steps, pd, footAt);
      out.poly([wat(front, s0 - 0.15, top, 0), wat(front, s1 + 0.15, top - sag * 0.4, 0), wat(front, s1 + 0.15, top - 0.35 - sag, pd + 0.2), wat(front, s0 - 0.15, top - 0.35, pd + 0.2)], [front.nx * 0.5, 1, front.nz * 0.5], i.vacant ? [0.12, 0.11, 0.1] : [0.13, 0.12, 0.12], "shingle");
      // Its underside, seen from the porch: boards, the same corners facing down.
      out.poly([wat(front, s0 - 0.15, top, 0), wat(front, s1 + 0.15, top - sag * 0.4, 0), wat(front, s1 + 0.15, top - 0.35 - sag, pd + 0.2), wat(front, s0 - 0.15, top - 0.35, pd + 0.2)], [-front.nx * 0.5, -1, -front.nz * 0.5], i.vacant ? [0.32, 0.3, 0.27] : [0.5, 0.47, 0.42], "boards");
      out.poly([wat(front, s0 - 0.15, top, 0), wat(front, s0 - 0.15, top - 0.35, pd + 0.2), wat(front, s0 - 0.15, top - 0.35, 0)], [-front.tx, 0, -front.tz], scaled(i.wall, 0.8), "painted");
    } else {
      // Steps: as many as the ground needs, in concrete or timber, with a stoop at the top.
      const { s0, s1, under, steps } = entry.flight;
      const timber = hash01(b.id, 504) < 0.4;
      seamDoor = { s: sw, floorY: i.frontFloorY, half: 0.6, out: 0.3 * steps.length + 0.1, porch: null };
      let below = under;
      for (const { top, reach } of steps) {
        wbox(out, front, s0, s1, below, top, 0, reach, timber ? [0.34, 0.25, 0.16] : CONCRETE, timber ? [0.4, 0.3, 0.2] : [0.45, 0.45, 0.43], undefined, timber ? "wood" : "concrete");
        below = top;
      }
      flightContacts(front, s0, s1, steps, 0, footAt);
    }
  }
  // The foundation itself: a course of concrete standing out of the wall's foot, with its top, round every wall. It stops at the front door,
  // where the steps or the porch stand: the door is walked up to, and nothing lies across it.
  const foundTop = i.frontFloorY + 0.15;
  const doorGap: [number, number] | null = seamDoor === null ? null : [seamDoor.s - seamDoor.half, seamDoor.s + seamDoor.half];
  eachWall(i, (w) => {
    const k = refs.indexOf(w);
    const gap = k === frontAt ? doorGap : null;
    // At a corner it runs on by its own depth, so two walls' courses meet; at the door it ends square, with an end.
    const spans: [number, number, boolean, boolean][] = gap === null ? [[-0.11, w.length + 0.11, false, false]] : [[-0.11, gap[0], false, true], [gap[1], w.length + 0.11, true, false]];
    for (const [a, e, endA, endE] of spans) {
      if (e - a < 0.15) continue;
      // The foundation's face is the wall's foot, where it meets the ground: it is as dark there as the wall would be (`skyShade.ts`).
      const o = wquad(out, w, a, baseY, e, foundTop, 0.11, CONCRETE, skyOf(i, k, "concrete"));
      foundOff[k] = Math.max(foundOff[k] as number, o);
      // Its top reaches a little past its face, over what the years have laid on the face (`seamWall.ts`), so nothing there is seen from above as a sheet standing free.
      // It sheds water: higher at the wall than at its lip.
      out.poly([wat(w, a, foundTop + 0.05, 0), wat(w, e, foundTop + 0.05, 0), wat(w, e, foundTop - 0.02, o + 0.13), wat(w, a, foundTop - 0.02, o + 0.13)], [w.nx * 0.3, 1, w.nz * 0.3], scaled(CONCRETE, 0.62), { mat: "concrete", wear: 0.5, wearKind: "algae" });
      if (endA) out.poly([wat(w, a, baseY, 0), wat(w, a, baseY, o + 0.13), wat(w, a, foundTop - 0.02, o + 0.13), wat(w, a, foundTop + 0.05, 0)], [-w.tx, 0, -w.tz], scaled(CONCRETE, 0.85), "concrete");
      if (endE) out.poly([wat(w, e, baseY, 0), wat(w, e, baseY, o + 0.13), wat(w, e, foundTop - 0.02, o + 0.13), wat(w, e, foundTop + 0.05, 0)], [w.tx, 0, w.tz], scaled(CONCRETE, 0.85), "concrete");
    }
  });
  const seam: HouseSeam = { b, roofKind: i.roofKind, occupied: [], spots: [], added: null, foundOff, refs, blocked: i.blocked, frontAt, baseY, foundTop, shade: refs.map((_, k) => i.wallSurface(k).shade), door: seamDoor };
  noteHouse(seam);
  // What the years added or mended, before the machines that stand against the walls: an addition's walls are faces they are then put clear of.
  addition(i);
  const added = additionPlan(i);
  seam.added = added;
  // The lean-to's ground is taken: the machines and things of the seam, this house's or the next's, keep off it.
  if (added !== null) takeSpots(seam, footprintPoints(refs[added.k] as WallRef, added.s0, added.s1, 0, added.depth + 0.1));
  repairs(i, age, neglect);
  // A chimney, on a pitched roof of a house built before 1980 (a flue: a stove, a furnace): brick, off the ridge's middle.
  if (i.roofKind !== "flat" && i.roofKind !== "shed" && b.era < 1980 && hash01(b.id, 505) < 0.7) {
    const at = (hash01(b.id, 506) - 0.5) * i.L * 1.1;
    const p = i.P(at, 0, i.H);
    withMat("brick", () => i.out.box(p[0], p[2], i.H - 0.4, 1, 0, 0.3, 0.3, 1.5 + hash01(b.id, 507) * 0.5, scaled(BRICK, 0.9 + hash01(b.id, 508) * 0.3), [0.25, 0.23, 0.22]));
  }
  if (full) {
    meterAndConduit(i);
    // The yard's machines of the present day: a heat pump on the side, a propane tank for a house with no gas line.
    const side = refs.findIndex((w, k) => k !== frontAt && !i.blocked[k] && w.nx * front.nx + w.nz * front.nz > -0.5 && w.nx * front.nx + w.nz * front.nz < 0.5);
    if (side >= 0) {
      const w = refs[side] as WallRef;
      if (hash01(b.id, 509) < 0.35) {
        let s = w.length * (0.25 + 0.5 * hash01(b.id, 510));
        // Along the wall until its faces are clear of those of an addition or a repair (`faceLedger.ts`).
        const y0 = i.g.heightAt(wat(w, s, 0, 0.5)[0], wat(w, s, 0, 0.5)[2]);
        const clear = (at: number): boolean => {
          const e0 = wat(w, at - 0.4, 0, 0.28);
          const e0b = wat(w, at - 0.4, 0, 0.72);
          const e1 = wat(w, at + 0.4, 0, 0.28);
          const e1b = wat(w, at + 0.4, 0, 0.72);
          // And the fan's grille in front of it, its face and its two ends.
          const g0 = wat(w, at - 0.3, 0, 0.73);
          const g0b = wat(w, at - 0.3, 0, 0.77);
          const g1 = wat(w, at + 0.3, 0, 0.73);
          const g1b = wat(w, at + 0.3, 0, 0.77);
          const grille = isClear(-w.tx, -w.tz, g0[0], g0[2], g0b[0], g0b[2], y0 + 0.3, y0 + 0.7) && isClear(w.tx, w.tz, g1[0], g1[2], g1b[0], g1b[2], y0 + 0.3, y0 + 0.7) && isClear(w.nx, w.nz, g0b[0], g0b[2], g1b[0], g1b[2], y0 + 0.3, y0 + 0.7);
          return grille && isClear(-w.tx, -w.tz, e0[0], e0[2], e0b[0], e0b[2], y0, y0 + 0.75) && isClear(w.tx, w.tz, e1[0], e1[2], e1b[0], e1b[2], y0, y0 + 0.75) && isClear(w.nx, w.nz, e0b[0], e0b[2], e1b[0], e1b[2], y0, y0 + 0.75);
        };
        for (let tries = 0; tries < 12 && !clear(s); tries++) s += 0.1;
        // Where no place along the wall is clear (an addition stands over it), there is no heat pump.
        const pumpAt = footprintPoints(w, s - 0.45, s + 0.45, 0.25, 0.75);
        // Nor where the ground climbs a bank past its foot: the yard's soil would lie over its top.
        const pumpFoot = wat(w, s, 0, 0.5);
        const pumpBase = i.g.heightAt(pumpFoot[0], pumpFoot[2]);
        if (clear(s) && !footprintTaken(seam, i.g, pumpAt) && pumpAt.every((q) => Math.abs(i.g.heightAt(q.x, q.z) - pumpBase) < 0.3)) {
          seam.occupied.push({ k: side, s0: s - 0.7, s1: s + 0.7 });
          takeSpots(seam, pumpAt);
          const p = wat(w, s, 0, 0.5);
          withMat("steel", () => {
            i.out.box(p[0], p[2], i.g.heightAt(p[0], p[2]), -w.nz, w.nx, 0.4, 0.22, 0.75, [0.72, 0.72, 0.7], [0.6, 0.6, 0.58]);
            i.out.box(p[0] + w.nx * 0.25, p[2] + w.nz * 0.25, i.g.heightAt(p[0], p[2]) + 0.3, -w.nz, w.nx, 0.3, 0.02, 0.4, [0.2, 0.2, 0.22], [0.2, 0.2, 0.22]);
          });
        }
      } else if (hash01(b.id, 511) < 0.3) {
        const s = w.length * (0.2 + 0.6 * hash01(b.id, 512));
        seam.occupied.push({ k: side, s0: s - 1.2, s1: s + 1.2 });
        const p = wat(w, s, 0, 1.2);
        const y = i.g.heightAt(p[0], p[2]);
        // A fence's post is not put through the tank: where a fence runs within the tank's reach, there is no tank.
        const tankAt = footprintPoints(w, s - 0.9, s + 0.9, 0, 0.95);
        const tankFree = !nearFence(i, p[0], p[2], 1.2) && !footprintTaken(seam, i.g, tankAt);
        if (tankFree) takeSpots(seam, tankAt);
        if (tankFree) withMat("steel", () => {
          i.out.prism([p[0] - w.tx * 0.9, y + 0.5, p[2] - w.tz * 0.9], [p[0] + w.tx * 0.9, y + 0.5, p[2] + w.tz * 0.9], 0.4, 6, [0.85, 0.85, 0.82], [0.8, 0.8, 0.78]);
          i.out.box(p[0], p[2], y + 0.05, w.tx, w.tz, 0.5, 0.04, 0.2, [0.3, 0.3, 0.3], [0.3, 0.3, 0.3]);
        });
      }
    }
  }
}

/** The station on a wall (from its start) of the front's station `s`. */
function stationOf(w: WallRef, xf: Xf, s: number): number {
  const x = xf.ox + xf.tx * s;
  const z = xf.oz + xf.tz * s;
  return (x - w.ax) * w.tx + (z - w.az) * w.tz;
}

/** A meter on a side wall and its conduit up to the eave: a grey box at hand height and a pipe, with a service mast. */
function meterAndConduit(i: PartsIn): void {
  const { b, refs, frontAt, out, floorY } = i;
  const k = refs.findIndex((w, j) => j !== frontAt && !i.blocked[j] && w.nx * (refs[frontAt] as WallRef).nx + w.nz * (refs[frontAt] as WallRef).nz > -0.5);
  if (k < 0) return;
  const w = refs[k] as WallRef;
  const s = w.length * (0.55 + 0.35 * hash01(b.id, 513));
  // Not where the owner's addition stands against this wall (its posts and its roof).
  const add = additionPlan(i);
  if (add !== null && add.k === k && s + 0.5 > add.s0 && s - 0.5 < add.s1) return;
  wbox(out, w, s - 0.15, s + 0.15, floorY + 1.3, floorY + 1.8, 0, 0.14, [0.7, 0.7, 0.68], [0.7, 0.7, 0.68], undefined, "steel");
  withMat("steel", () => {
    out.prism(wat(w, s, floorY + 1.8, 0.07), wat(w, s, i.wallTop, 0.07), 0.018, 4, [0.45, 0.45, 0.47], null);
    out.prism(wat(w, s, floorY + 1.3, 0.07), wat(w, s, floorY + 0.3, 0.07), 0.018, 4, [0.45, 0.45, 0.47], null);
  });
}

/** Where the owner's addition stands, if there is one: the wall it is built against, its extent along it and its depth (from a roll of the building's id). */
function additionPlan(i: PartsIn): { k: number; s0: number; s1: number; depth: number } | null {
  const { b, refs, frontAt } = i;
  const { age } = agingOf(b);
  // The owner of one house in three of before 1990 added to it, in 1970 or after (a roll from its id).
  if (b.kind !== "house" || b.era >= 1990 || hash01(b.id, 520) > 0.34 + 0.2 * age) return null;
  const front = refs[frontAt] as WallRef;
  let k = refs.findIndex((w) => w.nx * front.nx + w.nz * front.nz < -0.9);
  if (hash01(b.id, 521) < 0.35) k = refs.findIndex((w, j) => j !== frontAt && Math.abs(w.nx * front.nx + w.nz * front.nz) < 0.1 && !i.blocked[j]);
  if (k < 0 || i.blocked[k]) return null;
  const w = refs[k] as WallRef;
  // Clear of the corner boards at the wall's ends (and the posts of a carport stand in the wall's span).
  if (w.length < 2) return null;
  const along = Math.min(w.length * (0.4 + 0.4 * hash01(b.id, 522)), 6, w.length - 0.8);
  const s0 = 0.4 + (w.length - along - 0.8) * hash01(b.id, 523);
  const depth = 2.3 + hash01(b.id, 524) * 1.2;
  // No addition where a fence of the yard runs into its place (the fence's wire, rails and posts would pass through its walls): the house has none.
  // Nor where it would stand in, or within a hand of, another building (a lot's neighbour built to the line): its walls would lie in the neighbour's.
  for (let s = s0 - 0.1; s <= s0 + along + 0.1 + 1e-6; s += 0.4) {
    for (let o = -0.1; o <= depth + 0.25 + 1e-6; o += 0.25) {
      const p = wat(w, s, 0, o);
      if (o <= depth + 0.1 && nearFence(i, p[0], p[2], 0.3)) return null;
      if (o > 0.2 && insideOther(i.g.plan, b.id, p[0] - i.g.anchor.x, p[2] - i.g.anchor.z)) return null;
    }
  }
  return { k, s0, s1: s0 + along, depth };
}

/** Whether a place is behind wall `w`, in its building: a sheet of dark stops at the wall. */
function behindWall(w: WallRef): (x: number, z: number) => boolean {
  return (x, z) => (x - w.ax) * w.nx + (z - w.az) * w.nz < 0.02;
}

/** A post or column on the ground before wall `w`, at its station `s` and `off` metres out, `half` thick each way, drawn by `fn`: darker at its foot and in its own dark. */
function wallPost(i: PartsIn, w: WallRef, s: number, off: number, half: number, base: number, height: number, fn: () => void): void {
  const p = wat(w, s, 0, off);
  standing(i.g, i.out, p[0], p[2], w.tx, w.tz, base, columnFeet(half, height), fn, behindWall(w));
}

/** The same on a porch's deck, whose top is at `deck` and which runs along the front from `span`'s one end to the other and `depth` out. */
function deckPost(i: PartsIn, s: number, off: number, half: number, deck: number, depth: number, span: readonly [number, number], fn: () => void): void {
  const w = i.refs[i.frontAt] as WallRef;
  const p = wat(w, s, 0, off);
  i.out.withShade(footShadeOf((q) => q[1] - deck, 0.5), fn);
  footOn(deck, p[0], p[2], w.tx, w.tz, columnFeet(half, 2), (x, z) => {
    const o = (x - w.ax) * w.nx + (z - w.az) * w.nz;
    const t = (x - w.ax) * w.tx + (z - w.az) * w.tz;
    return o < 0 || o > depth || t < span[0] || t > span[1];
  });
}

/** How deep the dark of a porch is round its foot, on its deck at the house, on the wall over the deck and under its roof; and how far the last two reach, metres. */
const PORCH_FOOT_DARK = 0.92;
const PORCH_DECK_DARK = 0.88;
const PORCH_WALL_DARK = 0.85;
const PORCH_ROOF_DARK = 0.88;
const PORCH_WALL_REACH = 0.5;
const PORCH_ROOF_REACH = 0.8;

/**
 * The soft dark of a porch (`contactShade.ts`): on the ground round its deck, on the deck along the house's wall, on the wall over the deck and under the
 * porch's roof. None on a door or a window.
 */
function porchShade(i: PartsIn, p: { readonly s0: number; readonly s1: number; readonly depth: number; readonly deck: number; readonly top: number }): void {
  if (!contactOn()) return;
  const w = i.refs[i.frontAt] as WallRef;
  const n: Vec3 = [w.nx, 0, w.nz];
  const c = wat(w, (p.s0 + p.s1) / 2, 0, p.depth / 2);
  standing(i.g, i.out, c[0], c[2], w.tx, w.tz, IN_GROUND, { half: [(p.s1 - p.s0) / 2, p.depth / 2], round: 0.05, height: 1, reach: 0.75, dark: PORCH_FOOT_DARK }, () => undefined, behindWall(w));
  contactStrip(wat(w, p.s0, p.deck, 0), wat(w, p.s1, p.deck, 0), n, [0, 1, 0], Math.min(0.6, p.depth * 0.6), PORCH_DECK_DARK, 0.1);
  const holes = i.holes[i.frontAt] ?? [];
  const at = (s: number, y: number): Vec3 => wat(w, s, y, 0);
  contactWall({ s0: p.s0, s1: p.s1, y0: p.deck - 0.02, y1: p.deck }, at, n, holes, 0.01, PORCH_WALL_REACH, PORCH_WALL_DARK);
  contactWall({ s0: p.s0, s1: p.s1, y0: p.top - 0.2, y1: p.top }, at, n, holes, 0.05, PORCH_ROOF_REACH, PORCH_ROOF_DARK);
}

/** A lean-to at the back, or a carport at the side: the one thing an owner added, in a different siding and roof. */
function addition(i: PartsIn): void {
  const { b, refs, out } = i;
  const plan = additionPlan(i);
  if (plan === null) return;
  const { k } = plan;
  let { depth } = plan;
  const w = refs[k] as WallRef;
  const { age } = agingOf(b);
  const top = i.floorY + 2.7;
  const low = i.floorY + 2.3;
  const base = i.baseY;
  let { s0, s1 } = plan;
  // A lean-to's ends and its face are put clear of the faces already laid (a neighbour's pane in a wall of the same plane): they stand a step further out (`faceLedger.ts`).
  if (!(hash01(b.id, 527) < 0.4 && k !== i.frontAt)) {
    const a0 = wat(w, s0, base, 0);
    const a1 = wat(w, s0, base, depth);
    const c0 = wat(w, s1, base, 0);
    const c1 = wat(w, s1, base, depth);
    s0 -= standOff(-w.tx, -w.tz, a0[0], a0[2], a1[0], a1[2], base, top);
    s1 += standOff(w.tx, w.tz, c0[0], c0[2], c1[0], c1[2], base, top);
    // And its face stands clear of a pane or a wall of a neighbour in its plane.
    const f0 = wat(w, s0, base, depth);
    const f1 = wat(w, s1, base, depth);
    depth += standOff(w.nx, w.nz, f0[0], f0[2], f1[0], f1[2], base, low);
  }
  const siding = pickOf(SIDINGS, b.id, 525);
  const sf = i.wallSurface(k);
  const layer = hash01(b.id, 526) < 0.5 ? "planks_weathered" : "siding_painted";
  const surf: Surface = { layer, frame: sf.frame, ...(layer === "siding_painted" ? {} : { tint: [0.9, 0.9, 0.9] as Rgb }), wear: 0.12 + 0.3 * age, wearKind: "algae", wear2: 0.1, wearKind2: "grime", streaks2: true };
  const carport = hash01(b.id, 527) < 0.4 && k !== i.frontAt;
  const rc: Rgb = hash01(b.id, 528) < 0.6 ? [0.3, 0.34, 0.38] : [0.2, 0.2, 0.2];
  const roofSurf: Surface = { layer: "roof_metal", frame: sf.frame, tint: [1, 1, 1], wear: 0.25 * age + 0.1, wearKind: "rust", streaks: true };
  // Each wall of the addition is a face on the ledger (`faceLedger.ts`), so what is put against the house afterwards is put clear of it.
  const quad = (p: Vec3[], hint: Vec3, col: Rgb, s?: Surface, back = false): void => {
    out.poly(p, hint, col, s, back ? { back: true } : undefined);
    noteFace(hint[0], hint[2], (p[0] as Vec3)[0], (p[0] as Vec3)[2], (p[1] as Vec3)[0], (p[1] as Vec3)[2], Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[1])));
    // Its back, inside the lean-to, is a face on the ledger too.
    if (back) noteFace(-hint[0], -hint[2], (p[0] as Vec3)[0], (p[0] as Vec3)[2], (p[1] as Vec3)[0], (p[1] as Vec3)[2], Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[1])));
  };
  const g = (s: number, off: number): number => i.g.heightAt(w.ax + w.tx * s + w.nx * off, w.az + w.tz * s + w.nz * off) - 0.3;
  if (carport) {
    // Posts and a roof: open on three sides, at the side of the house.
    // The post by the wall stands with its back 2 cm off the wall's face, never into the wall (where a window's reveal is).
    for (const [s0p, off0] of [[s0, depth], [s1, depth], [s1, 0.1]] as const) {
      // Moved out from the wall (and along it) until the post's faces are clear of the wall's own and the house's (`faceLedger.ts`).
      let off = off0;
      let s = s0p;
      const sides = (o: number, at: number): boolean => {
        const y = g(at, o);
        const f0 = wat(w, at - 0.08, 0, o + 0.08);
        const f1 = wat(w, at + 0.08, 0, o + 0.08);
        const b0 = wat(w, at - 0.08, 0, o - 0.08);
        const b1 = wat(w, at + 0.08, 0, o - 0.08);
        return isClear(w.nx, w.nz, f0[0], f0[2], f1[0], f1[2], y, low + 0.2) && isClear(-w.nx, -w.nz, b0[0], b0[2], b1[0], b1[2], y, low + 0.2);
      };
      const ends = (o: number, at: number): boolean => {
        const y = g(at, o);
        const l0 = wat(w, at - 0.08, 0, o - 0.08);
        const l1 = wat(w, at - 0.08, 0, o + 0.08);
        const r0 = wat(w, at + 0.08, 0, o - 0.08);
        const r1 = wat(w, at + 0.08, 0, o + 0.08);
        return isClear(-w.tx, -w.tz, l0[0], l0[2], l1[0], l1[2], y, low + 0.2) && isClear(w.tx, w.tz, r0[0], r0[2], r1[0], r1[2], y, low + 0.2);
      };
      for (let tries = 0; tries < 6 && !sides(off, s); tries++) off += 0.03;
      for (let tries = 0; tries < 6 && !ends(off, s); tries++) s += 0.03;
      {
        // The post's faces are on the ledger for what is laid after it.
        const y = g(s, off);
        const f0 = wat(w, s - 0.08, 0, off + 0.08);
        const f1 = wat(w, s + 0.08, 0, off + 0.08);
        const b0 = wat(w, s - 0.08, 0, off - 0.08);
        const b1 = wat(w, s + 0.08, 0, off - 0.08);
        noteFace(w.nx, w.nz, f0[0], f0[2], f1[0], f1[2], y, low + 0.2);
        noteFace(-w.nx, -w.nz, b0[0], b0[2], b1[0], b1[2], y, low + 0.2);
        noteFace(-w.tx, -w.tz, b0[0], b0[2], f0[0], f0[2], y, low + 0.2);
        noteFace(w.tx, w.tz, b1[0], b1[2], f1[0], f1[2], y, low + 0.2);
      }
      const p = wat(w, s, 0, off);
      standing(i.g, out, p[0], p[2], w.tx, w.tz, g(s, off), columnFeet(0.08, low - g(s, off)), () => withMat("steel", () => i.out.box(p[0], p[2], g(s, off), w.tx, w.tz, 0.08, 0.08, low - g(s, off) + 0.2, [0.3, 0.3, 0.3], [0.3, 0.3, 0.3])), behindWall(w));
    }
  } else {
    // Its walls are darker at their foot and it stands in its own dark, as the house does.
    const c = wat(w, (s0 + s1) / 2, 0, depth / 2);
    standing(i.g, out, c[0], c[2], w.tx, w.tz, IN_GROUND, { half: [(s1 - s0) / 2, depth / 2], round: 0.05, height: 2.3, reach: 0.9, dark: 0.88 }, () => {
    quad([wat(w, s0, base, depth), wat(w, s1, base, depth), wat(w, s1, low, depth), wat(w, s0, low, depth)], [w.nx, 0, w.nz], siding, surf);
    // Its back, inside the lean-to, a hand's width in from the face (a fence run along the wall stands clear of it).
    out.poly([wat(w, s0, base, depth - 0.03), wat(w, s1, base, depth - 0.03), wat(w, s1, low, depth - 0.03), wat(w, s0, low, depth - 0.03)], [-w.nx, 0, -w.nz], scaled(siding, 0.6), "boards");
    quad([wat(w, s0, base, 0), wat(w, s0, base, depth), wat(w, s0, low, depth), wat(w, s0, top, 0)], [-w.tx, 0, -w.tz], siding, surf);
    quad([wat(w, s1, base, 0), wat(w, s1, base, depth), wat(w, s1, low, depth), wat(w, s1, top, 0)], [w.tx, 0, w.tz], siding, surf);
    }, behindWall(w));
    // A window in the end, and a door in the face: they are lit and glassed, never dark.
    const ws = (s0 + s1) / 2;
    wquad(out, w, ws - 0.5, i.floorY + 1.0, ws + 0.5, i.floorY + 1.9, depth + 0.03, [0.55, 0.5, 0.4], "cloth", { glow: 0.4 });
    pane(i.glass, w, ws - 0.5, i.floorY + 1.0, ws + 0.5, i.floorY + 1.9, depth + 0.06);
  }
  out.poly([wat(w, s0 - 0.1, top + 0.1, 0), wat(w, s1 + 0.1, top + 0.1, 0), wat(w, s1 + 0.1, low, depth + 0.2), wat(w, s0 - 0.1, low, depth + 0.2)], [w.nx * 0.4, 1, w.nz * 0.4], rc, roofSurf, { back: { colour: [0.42, 0.4, 0.36] } });
}

/** The rank of paint of a patch of siding: over a sill's streak (rank 2, `windowGeometry.ts`) and the wall's tone (rank 1). */
const SIDING_PATCH_RANK = 3;

/** A patch of newer siding where boards were replaced, a section of new roof, and a tarp weighed down on a neglected roof. */
function repairs(i: PartsIn, age: number, neglect: number): void {
  const { b, refs, out } = i;
  if (i.detail !== "full") return;
  // One wall has a patch of siding of another batch: a rectangle where the owner replaced boards, flush with the rest (paint, a different shade of the wall's own surface; a roll: one wall of one house in four).
  if (b.material === "wood" && hash01(b.id, 530) < 0.28 + 0.2 * age) {
    // Not the front, and low on the wall, under the sills: it is a patch of siding, never over a window or the door.
    const k0 = Math.floor(hash01(b.id, 531) * refs.length);
    const k = k0 === i.frontAt ? (k0 + 1) % refs.length : k0;
    const w = refs[k] as WallRef;
    if (!i.blocked[k] && w.length > 3) {
      const s = 0.8 + hash01(b.id, 532) * (w.length - 2.6);
      const sf = i.wallSurface(k);
      const tint: Rgb = hash01(b.id, 533) < 0.5 ? [1.2, 1.18, 1.1] : [0.8, 0.82, 0.85];
      wquad(out, w, s, i.floorY + 0.2 + hash01(b.id, 534) * 0.1, Math.min(s + 1.1 + hash01(b.id, 535) * 0.9, w.length - 0.15), i.floorY + 0.55 + hash01(b.id, 534) * 0.3, paintOff(SIDING_PATCH_RANK), scaled(i.wall, 1.15), { ...sf, tint: sf.layer === "siding_painted" ? undefined : tint, wear: 0.02, wear2: 0 }, { paint: SIDING_PATCH_RANK });
    }
  }
  // The roof: a patch of newer shingle, or a tarp. A tarp is on a roof that is neglected or that a storm has taken a part of (a roll for one in eight of the old).
  if ((i.roofKind === "gable" || i.roofKind === "hip") && b.kind !== "church") {
    const tarp = hash01(b.id, 536) < 0.06 + 0.1 * neglect + 0.05 * age;
    const patch = !tarp && hash01(b.id, 537) < 0.25 + 0.2 * age;
    if (tarp || patch) {
      const side = hash01(b.id, 538) < 0.5 ? -1 : 1;
      const Se = i.S + 0.35;
      const a = (hash01(b.id, 539) - 0.5) * i.L * 1.2;
      const wd = tarp ? 1.8 + hash01(b.id, 540) * 1.6 : 1.4 + hash01(b.id, 541);
      const s1 = Math.max(-i.L + 0.3, a - wd / 2);
      const s2 = Math.min(i.L - 0.3, a + wd / 2);
      const he = i.wallTop - 0.15;
      const yAt = (t: number): number => he + (i.H - he) * (1 - Math.abs(t) / Se) + 0.03;
      const t0 = side * Se * 0.9;
      const t1 = side * Se * (tarp ? 0.28 : 0.45);
      const col: Rgb = tarp ? pickOf([[0.1, 0.22, 0.5], [0.3, 0.22, 0.12], [0.45, 0.46, 0.48], [0.1, 0.22, 0.5]] as readonly Rgb[], b.id, 542) : scaled([0.13, 0.12, 0.12], 1.5 + hash01(b.id, 543) * 0.4);
      const hint: Vec3 = [i.e2[0] * side * 0.6, 1, i.e2[1] * side * 0.6];
      out.poly([i.P(s1, t0, yAt(t0)), i.P(s2, t0, yAt(t0)), i.P(s2, t1, yAt(t1)), i.P(s1, t1, yAt(t1))], hint, col, tarp ? "cloth" : { layer: "roof_shingle", frame: { origin: i.P(s1, t0, yAt(t0)), u: [i.P(s2, t0, 0)[0] - i.P(s1, t0, 0)[0], 0, i.P(s2, t0, 0)[2] - i.P(s1, t0, 0)[2]], v: [0, 1, 0] }, tint: [1.5, 1.5, 1.5], wear: 0.02 });
      if (tarp) {
        // Weighed down: a row of old tires and boards along its lower edge.
        for (let k = 0; k < 4; k++) {
          const s = s1 + ((s2 - s1) * (k + 0.5)) / 4;
          const p = i.P(s, t0 + side * -0.1, yAt(t0) + 0.04);
          withMat("rubber", () => out.cylinder(p[0], p[2], p[1], 0.22, 0.14, 6, [0.07, 0.07, 0.07], [0.09, 0.09, 0.09]));
        }
      }
    }
  }
}

/** Gutters along the eaves of a pitched roof and a downspout at its corners. */
function gutters(i: PartsIn): void {
  if (i.roofKind !== "gable" && i.roofKind !== "hip" && i.roofKind !== "shed") return;
  const long = i.refs.reduce((m, w, k) => (w.length > (i.refs[m] as WallRef).length ? k : m), 0);
  const gutter: Rgb = hash01(i.b.id, 550) < 0.5 ? [0.62, 0.62, 0.6] : [0.18, 0.12, 0.08];
  i.refs.forEach((w, k) => {
    if (i.blocked[k] || Math.abs(w.length - (i.refs[long] as WallRef).length) > 0.1 && i.roofKind !== "shed") return;
    // The gutter hangs across the roof's edge board (`EAVE`, 0.35 m out): it starts just short of where a box is given a back, since a back
    // there would lie in the board's own plane, and behind a gutter there is nothing to see.
    wbox(i.out, w, -0.3, w.length + 0.3, i.wallTop - 0.2, i.wallTop - 0.08, 0.3, 0.44, gutter, gutter, undefined, "sheet");
    // The downspout: at the end the water runs to, down to the ground.
    const s = hash01(i.b.id * 3 + k, 551) < 0.5 ? 0.15 : w.length - 0.15;
    const p = wat(w, s, 0, 0.06);
    withMat("sheet", () => i.out.prism([p[0], i.wallTop - 0.2, p[2]], [p[0], i.g.heightAt(p[0], p[2]) + 0.1, p[2]], 0.03, 4, gutter, null));
  });
}

// ---- Flat roofs
function flatRoofParts(i: PartsIn, full: boolean): void {
  const { b, out } = i;
  const H = i.H + 0.02;
  const hv = (n: number): number => hash01(b.id, n);
  const at = (a: number, c: number): Vec3 => i.P(a * (i.L - 1.2), c * (i.S - 1), H);
  // What stands on the roof stands apart: a place that meets another is tried again (another draw), and given up after a few.
  const stood: { x: number; z: number; r: number }[] = [];
  const place = (r: number, sa: number, sb: number, x0: number, x1: number, z0: number, z1: number): Vec3 | null => {
    for (let t = 0; t < 6; t++) {
      const p = at(hv(sa + 100 * t) * (x1 - x0) + x0, hv(sb + 100 * t) * (z1 - z0) + z0);
      if (stood.every((q) => (q.x - p[0]) * (q.x - p[0]) + (q.z - p[2]) * (q.z - p[2]) > (q.r + r + 0.2) * (q.r + r + 0.2))) {
        stood.push({ x: p[0], z: p[2], r });
        return p;
      }
    }
    return null;
  };
  // A hatch to the roof from the stair, and vents of the old plumbing: on every old block.
  const hp = place(0.71, 560, 561, -0.8, 0.8, -0.6, 0.6) ?? at(hv(560) * 1.6 - 0.8, hv(561) * 1.2 - 0.6);
  withMat("steel", () => out.box(hp[0], hp[2], H, 1, 0, 0.5, 0.5, 0.55, [0.3, 0.3, 0.3], [0.36, 0.36, 0.36]));
  if (!full) return;
  const nVents = 1 + Math.floor(hv(562) * 3);
  for (let k = 0; k < nVents; k++) {
    const p = place(0.16, 570 + k, 580 + k, -1, 1, -1, 1);
    if (p === null) continue;
    withMat("steel", () => {
      out.cylinder(p[0], p[2], H, 0.07, 0.8 + hv(590 + k) * 0.6, 6, METAL, [0.2, 0.2, 0.22]);
      out.cylinder(p[0], p[2], H + 0.9 + hv(590 + k) * 0.6, 0.14, 0.06, 6, DARK, DARK);
    });
  }
  // The air handlers of a building remodelled after 1970 (its tenant's heating and cooling): boxes with a fan.
  if (b.era >= 1900 && hv(563) < 0.55) {
    const n = 1 + Math.floor(hv(564) * 2);
    for (let k = 0; k < n; k++) {
      const p = place(1.0, 600 + k, 610 + k, -1, 1, -1, 1);
      if (p === null) continue;
      withMat("steel", () => {
        out.box(p[0], p[2], H, 1, 0, 0.8, 0.55, 0.75, [0.6, 0.62, 0.62], [0.5, 0.52, 0.52]);
        out.cylinder(p[0], p[2], H + 0.75, 0.3, 0.04, 8, DARK, [0.15, 0.15, 0.16]);
      });
    }
  }
  withMat("steel", () => fireEscape(i));
}

/** An iron fire escape of an old brick block of three storeys or more: landings at each upper floor, a rail, and stairs between. Only where no wall faces it. */
function fireEscape(i: PartsIn): void {
  const { b } = i;
  if (b.material !== "brick" || b.era >= 1940 || b.storeys < 2 || hash01(b.id, 565) < 0.4) return;
  const front = i.refs[i.frontAt] as WallRef;
  const k = i.refs.findIndex((w, j) => !i.blocked[j] && (hash01(b.id, 566) < 0.5 ? w.nx * front.nx + w.nz * front.nz < -0.9 : Math.abs(w.nx * front.nx + w.nz * front.nz) < 0.1));
  if (k < 0) return;
  const w = i.refs[k] as WallRef;
  if (w.length < 6) return;
  const s0 = 1.5 + hash01(b.id, 567) * (w.length - 4.5);
  const fh = (i.wallTop - i.floorY) / b.storeys;
  const iron: Rgb = [0.1, 0.1, 0.1];
  i.out.withShade(escapeNook(w), () => fireEscapeIron(i, w, s0, fh, iron));
  fireEscapeShade(w, i.holes[k] ?? [], s0, fh, i.floorY, b.storeys);
}

/** How much of the light a fire escape's iron takes: less against the wall, all of it at the rail. */
const ESCAPE_NOOK = 0.65;
function escapeNook(w: WallRef): Shade {
  return { at: (p) => [0, nookCode(nookAt((1 - ((p[0] - w.ax) * w.nx + (p[2] - w.az) * w.nz)), 1.2, ESCAPE_NOOK))], cuts: [] };
}

/** How deep the dark of a landing is on the wall under it and on its own top at the wall, and behind a stringer; how far each is soft round it, metres. */
const LANDING_DARK = 0.88;
const LANDING_REACH = 0.9;
const LANDING_TOP_DARK = 0.85;
const STRINGER_DARK = 0.65;
const STRINGER_REACH = 0.28;
/** How far down the wall a landing's dark is full, metres: the sky is over it, so its dark hangs under it. */
const LANDING_DROP = 0.45;

/** The soft dark where a fire escape meets its wall: under each landing, on it along the wall, and behind the stringer that runs a hand from the bricks. None over a window. */
function fireEscapeShade(w: WallRef, holes: readonly Hole[], s0: number, fh: number, floorY: number, storeys: number): void {
  if (!contactOn()) return;
  const n: Vec3 = [w.nx, 0, w.nz];
  const at = (s: number, y: number): Vec3 => wat(w, s, y, 0);
  for (let st = 1; st < storeys; st++) {
    const y = floorY + st * fh + 0.2;
    contactWall({ s0: s0 + 0.05, s1: s0 + 2.15, y0: y - LANDING_DROP, y1: y }, at, n, holes, 0.2, LANDING_REACH, LANDING_DARK);
    contactStrip(wat(w, s0, y, 0), wat(w, s0 + 2.2, y, 0), n, [0, 1, 0], 0.6, LANDING_TOP_DARK, 0.2);
    // The stringer at 15 cm from the wall: a strip each way from its line, left out where a window is behind it.
    const a: readonly [number, number] = [s0 + 0.2, y];
    const b: readonly [number, number] = [s0 + 1.8, Math.max(y - fh, floorY + 2.5)];
    const r = { s0: a[0] - STRINGER_REACH, s1: b[0] + STRINGER_REACH, y0: b[1] - STRINGER_REACH, y1: a[1] + STRINGER_REACH };
    if (holes.some((h) => h.s0 < r.s1 && h.s1 > r.s0 && h.y0 < r.y1 && h.y1 > r.y0)) continue;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const side: readonly [number, number] = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    for (const sg of [1, -1]) contactStrip(at(...a), at(...b), [w.tx * side[0] * sg, side[1] * sg, w.tz * side[0] * sg], n, STRINGER_REACH, STRINGER_DARK, 0.4);
  }
}

function fireEscapeIron(i: PartsIn, w: WallRef, s0: number, fh: number, iron: Rgb): void {
  const { b } = i;
  for (let st = 1; st < b.storeys; st++) {
    const y = i.floorY + st * fh + 0.2;
    wbox(i.out, w, s0, s0 + 2.2, y - 0.05, y, 0, 1.0, iron, [0.12, 0.12, 0.12]);
    i.out.prism(wat(w, s0, y + 1.0, 1.0), wat(w, s0 + 2.2, y + 1.0, 1.0), 0.02, 4, iron, null);
    i.out.prism(wat(w, s0, y, 1.0), wat(w, s0, y + 1.0, 1.0), 0.02, 4, iron, null);
    i.out.prism(wat(w, s0 + 2.2, y, 1.0), wat(w, s0 + 2.2, y + 1.0, 1.0), 0.02, 4, iron, null);
    // The stair to the landing below: a pair of stringers on a slant.
    const yl = y - fh;
    for (const off of [0.15, 0.95]) i.out.prism(wat(w, s0 + 0.2, y, off), wat(w, s0 + 1.8, Math.max(yl, i.floorY + 2.5), off), 0.025, 4, iron, null);
  }
  // The drop ladder at the bottom.
  i.out.prism(wat(w, s0 + 1.8, i.floorY + 2.7, 0.5), wat(w, s0 + 1.8, i.g.heightAt(w.ax + w.tx * (s0 + 1.8), w.az + w.tz * (s0 + 1.8)) + 0.3, 0.5), 0.025, 4, iron, null);
}

// ---- By kind
/**
 * Where along the front a building's portico stands (stations of the front wall), or null where it has none: a bank, a courthouse, a lodge
 * hall, a school or a hotel that is not the municipal building has one at the middle of its front. The front's awnings and canopies keep off it.
 */
export function porticoAt(b: Building, role: LandmarkRole | null, hasXf: boolean, front: WallRef): readonly [number, number] | null {
  if (role === "municipal building" || !hasXf) return null;
  if (b.kind !== "bank" && b.kind !== "courthouse" && b.kind !== "lodge hall" && b.kind !== "school" && b.kind !== "hotel") return null;
  return [front.length / 2 - 2.0, front.length / 2 + 2.0];
}

function kindParts(i: PartsIn, full: boolean, role: LandmarkRole | null): void {
  const { b, out, refs, frontAt } = i;
  // The working port's own (an ice house's tower and chute, a net shed's racks, a transit shed's doors): what a trade puts on its building.
  worksParts(i, full);
  const front = refs[frontAt] as WallRef;
  switch (b.kind) {
    case "gas station": gasStation(i); break;
    case "motel": motelWalk(i); break;
    case "church":
      if (role === null && i.roofKind === "gable") {
        // A bell cote over the front gable: a small tower of the wall's own colour with a pointed roof.
        const q = i.P(-i.L * 0.8, 0, i.H);
        withMat(wallMatOf(b.material), () => out.box(q[0], q[2], i.H - 0.2, 1, 0, 0.45, 0.45, 1.4, scaled(i.wall, 1.1), TRIM));
        const apex: Vec3 = [q[0], i.H + 2.6, q[2]];
        for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
          const a: Vec3 = [q[0] + dx * 0.55, i.H + 1.2, q[2] + dz * 0.55];
          const c: Vec3 = [q[0] - dz * 0.55, i.H + 1.2, q[2] + dx * 0.55];
          out.poly([a, c, apex], [dx - dz, 0.6, dz + dx], [0.13, 0.12, 0.12], "shingle", { back: true });
        }
      }
      break;
    case "fire hall": {
      // The hose tower: a square tower at one end of the front, higher than the roof, with a flat cap.
      const w = front;
      const s = w.length * 0.85;
      const p = wat(w, s, 0, 1.0);
      withMat(wallMatOf(b.material), () => out.box(p[0], p[2], i.baseY, w.tx, w.tz, 1.1, 1.1, i.H + 3.4 - i.baseY, scaled(i.wall, 0.95), [0.2, 0.2, 0.2]));
      break;
    }
    case "bank":
    case "courthouse":
    case "lodge hall":
    case "school":
    case "hotel":
      if (porticoAt(b, role, i.xf !== null, front) !== null) {
        // A portico at the door: a slab on two columns, the way a building that means to be taken seriously does it.
        const w = front;
        const s = w.length / 2;
        const top = i.frontFloorY + Math.min(3.4, i.wallTop - i.frontFloorY - 0.4);
        wbox(out, w, s - 2.0, s + 2.0, top, top + 0.3, 0, 1.6, [0.5, 0.48, 0.44], [0.55, 0.53, 0.5], true, "concrete", true);
        // Each column stands on the ground at its own foot, which on a slope is below the door's sill and lower at one column than the other.
        for (const sg of [-1.7, 1.7]) {
          const foot = Math.min(i.frontFloorY, ...[s + sg - 0.15, s + sg + 0.15].flatMap((t) => [1.3, 1.6].map((off) => i.g.heightAt(w.ax + w.tx * t + w.nx * off, w.az + w.tz * t + w.nz * off)))) - 0.1;
          wallPost(i, w, s + sg, 1.45, 0.15, foot, top - foot, () => wbox(out, w, s + sg - 0.15, s + sg + 0.15, foot, top, 1.3, 1.6, [0.52, 0.5, 0.46], [0.52, 0.5, 0.46], undefined, "concrete"));
        }
      }
      break;
    case "warehouse":
    case "mill shed":
    case "cannery":
      if (full && i.roofKind === "gable") {
        // A ridge vent: a low cap along the ridge's middle.
        const a = i.P(-i.L * 0.4, 0, i.H);
        const c = i.P(i.L * 0.4, 0, i.H);
        withMat("sheet", () => out.prism([a[0], i.H + 0.15, a[2]], [c[0], i.H + 0.15, c[2]], 0.22, 4, [0.3, 0.3, 0.3], [0.3, 0.3, 0.3]));
      }
      break;
    default:
      break;
  }
}

/** The lot's depth in front of a building's face, metres (0 where there is none): how far a canopy may reach toward the street. */
export function lotDepthOut(g: TownGround, b: Building, xf: Xf): number {
  if (b.lot < 0) return 0;
  const lot = g.plan.lots[b.lot];
  if (lot === undefined) return 0;
  let best = 0;
  for (const v of lot.polygon) best = Math.max(best, (g.anchor.x + v.x - xf.ox) * xf.nx + (g.anchor.z + v.z - xf.oz) * xf.nz);
  return best;
}

/** A gas station: a flat canopy on columns in front of the building, two pump islands under it, each pump with its lit display. */
function gasStation(i: PartsIn): void {
  const { b, xf, out } = i;
  if (xf === null || b.state === "ruin") return;
  const depth = Math.min(6.5, i.lotOut - 1.2);
  if (depth < 3.2) return;
  const W = xf.width;
  const s0 = W * 0.1 - 1;
  const s1 = W * 0.9 + 1;
  const front = i.refs[i.frontAt] as WallRef;
  const ground = i.frontFloorY;
  const top = ground + 4.4;
  const col: Rgb = pickOf([[0.75, 0.75, 0.72], [0.5, 0.1, 0.1], [0.15, 0.3, 0.2]] as readonly Rgb[], b.id, 570);
  wbox(out, front, s0, s1, top, top + 0.55, 0, depth, scaled(col, 0.9), [0.4, 0.4, 0.4], true, "painted", true);
  wbox(out, front, s0, s1, top + 0.25, top + 0.3, depth, depth + 0.04, [0.95, 0.9, 0.8], [0.95, 0.9, 0.8], undefined, "painted");
  const cols = [s0 + 0.6, s1 - 0.6];
  for (const s of cols) for (const d of [depth - 0.4]) wallPost(i, front, s, d, 0.2, ground - 0.1, 4.4, () => wbox(out, front, s - 0.2, s + 0.2, ground - 0.1, top, d - 0.2, d + 0.2, [0.7, 0.7, 0.68], [0.7, 0.7, 0.68], undefined, "steel"));
  const lit = b.state === "open";
  for (const s of [W * 0.3, W * 0.7]) {
    const d = depth * 0.5;
    const isle = wat(front, s, 0, d);
    standing(i.g, out, isle[0], isle[2], front.tx, front.tz, ground - 0.1, { half: [0.9, 0.5], round: 0.05, height: 1.5, dark: 0.9, reach: 0.7 }, () => wbox(out, front, s - 0.9, s + 0.9, ground - 0.1, ground + 0.2, d - 0.5, d + 0.5, [0.55, 0.55, 0.53], [0.6, 0.6, 0.58], undefined, "concrete"));
    for (const sg of [-0.5, 0.5]) {
      wbox(out, front, s + sg - 0.25, s + sg + 0.25, ground + 0.2, ground + 1.5, d - 0.2, d + 0.2, col, scaled(col, 1.1), undefined, "painted");
      wquad(out, front, s + sg - 0.2, ground + 1.0, s + sg + 0.2, ground + 1.3, d + 0.225, [0.1, 0.1, 0.12], "painted", { glow: lit ? 1.6 : 0.2 });
    }
  }
}

/** A motel: a covered walkway along the front on posts, and the row of doors with a window beside each. */
function motelWalk(i: PartsIn): void {
  const { b, out, glass } = i;
  const front = i.refs[i.frontAt] as WallRef;
  const top = i.frontFloorY + 2.7;
  wbox(out, front, 0, front.length, top, top + 0.25, 0, 1.8, [0.45, 0.4, 0.34], [0.2, 0.2, 0.2], true, "concrete", true);
  for (let s = 0.4; s < front.length; s += 3.4) {
    // Each post runs down into the ground at its own foot: a lot may fall away before the walk.
    const p = wat(front, s, 0, 1.66);
    const foot = Math.min(i.frontFloorY, i.g.heightAt(p[0], p[2])) - 0.1;
    wallPost(i, front, s, 1.66, 0.06, foot, top - foot, () => wbox(out, front, s - 0.06, s + 0.06, foot, top, 1.6, 1.72, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5], undefined, "steel"));
  }
  // The units' doors: numbered, a lit window beside each, every 3.4 m, none where the lobby is.
  const lobby = i.use?.units[0];
  const door: Rgb = pickOf([[0.4, 0.1, 0.08], [0.1, 0.25, 0.3], [0.15, 0.15, 0.17]] as readonly Rgb[], b.id, 571);
  for (let s = 2.2, n = 101; s + 2.4 < front.length; s += 3.4, n++) {
    if (lobby !== undefined && stationOf(front, i.xf as Xf, lobby.s0) - 0.5 < s && s < stationOf(front, i.xf as Xf, lobby.s1) + 0.5) continue;
    wquad(out, front, s, i.frontFloorY, s + 0.95, i.frontFloorY + 2.05, 0.07, door, "painted");
    wquad(out, front, s + 0.2, i.frontFloorY + 1.75, s + 0.45, i.frontFloorY + 1.9, 0.1, [0.9, 0.85, 0.7], "painted");
    // The window: a curtained pane lit from inside, in a frame.
    const lit = b.state === "open" && hash01(b.id * 7 + n, 572) < 0.35;
    wquad(out, front, s + 1.3, i.frontFloorY + 0.95, s + 2.2, i.frontFloorY + 1.95, 0.06, lit ? [0.9, 0.75, 0.45] : [0.38, 0.34, 0.3], "cloth", { glow: lit ? 1 : 0.2 });
    pane(glass, front, s + 1.3, i.frontFloorY + 0.95, s + 2.2, i.frontFloorY + 1.95, 0.09);
    wquad(out, front, s + 1.25, i.frontFloorY + 0.9, s + 2.25, i.frontFloorY + 0.95, 0.12, [0.7, 0.7, 0.66], "painted");
  }
}
