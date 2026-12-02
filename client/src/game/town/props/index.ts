/**
 * The props, drawn: everything `plan.props` holds, as geometry in the town's cells. Each builder takes the ground and the sinks it draws into (the
 * standing layer and, for glass, the blended one) and the tier. A generator, so the engine's scheduler can slice it between props.
 */
import { withContact } from "../contactShade.js";
import type { Detail, TownGround } from "../townTypes.js";
import { withKnock, type MeshBuilder } from "../meshBuilder.js";
import { binKnock, furnitureKnock, mailboxKnock } from "../../../sim/town/knockables.js";
import { bearingU, bearingV } from "../../../sim/town/bearings.js";
import { standingVehicles } from "../../../sim/town/parked.js";
import { fenceGeometry, type PostBook } from "./fenceGeometry.js";
import { dropGeometry, poleGeometry, wireGeometry } from "./poleGeometry.js";
import { trailerGeometry } from "./trailerGeometry.js";
import { vehicleGeometry } from "./vehicleGeometry.js";
import { furnitureGeometry, litterGeometry } from "./streetGeometry.js";
import { binFeet, contactGround, feetPlace, feetShade, furnitureFeet, gearFeet, litterFeet, mailboxFeet, withFoot, type Feet } from "./propShade.js";
import { binGeometry, gearGeometry, mailboxGeometry } from "./yardPropGeometry.js";

type Sink = (x: number, z: number) => MeshBuilder;
export type PropSinks = { readonly solid: Sink; readonly glass: Sink; readonly flat: Sink; /** The see-through layer of the dark under a vehicle: not on the low tier. */ readonly shade?: Sink };

/** Runs `fn`, tagged as a thing a car knocks down when `knocks`. */
function tagged(knocks: boolean, fn: () => void): void {
  if (knocks) withKnock(fn);
  else fn();
}

export function* propsGeometry(g: TownGround, sinks: PropSinks, detail: Detail, slice: () => boolean): Generator<void, void, void> {
  const p = g.plan.props;
  // The builders name a place in the plan's frame (a prop's own); the cells are the world's.
  const ax = g.anchor.x;
  const az = g.anchor.z;
  const world: PropSinks = { solid: (x, z) => sinks.solid(x + ax, z + az), glass: (x, z) => sinks.glass(x + ax, z + az), flat: (x, z) => sinks.flat(x + ax, z + az), ...(sinks.shade === undefined ? {} : { shade: (x, z) => sinks.shade!(x + ax, z + az) }) };
  // Only the vehicles the ground holds (`parked.ts`): the fleet, the stains and the solids read the same list.
  for (const v of standingVehicles(g.seed, g.plan, g.anchor)) {
    vehicleGeometry(g, world, v, detail);
    if (slice()) yield;
  }
  for (const t of p.trailers) {
    trailerGeometry(g, world, t, detail);
    if (slice()) yield;
  }
  for (const pole of p.poles) {
    const next = pole.next >= 0 ? (p.poles[pole.next] ?? null) : null;
    withContact(world.shade?.(pole.x, pole.z), () => poleGeometry(g, world.solid, pole, next, detail));
    if (next !== null) wireGeometry(g, world.solid, pole, next, detail);
    if (slice()) yield;
  }
  for (const d of p.drops) dropGeometry(g, world.solid, d, p.poles[d.pole]!, detail);
  yield;
  // Where a building's walls and floor are (its oriented rectangle, a hand wider): a fence along a wall lies in the wall's plane.
  const rects = g.plan.buildings.filter((b) => b.kind !== "pier").map((b) => {
    const u = bearingU(b.bearing);
    const v = bearingV(b.bearing);
    return { x: ax + b.centre.x, z: az + b.centre.z, ux: u.x, uz: u.z, vx: v.x, vz: v.z, hu: b.halfAlong + 0.15, hv: b.halfAcross + 0.15, r: Math.max(b.halfAlong, b.halfAcross) * 1.5 + 1 };
  });
  const atWall = (x: number, z: number): boolean => rects.some((r) => {
    const dx = x - r.x;
    const dz = z - r.z;
    if (dx * dx + dz * dz > r.r * r.r) return false;
    return Math.abs(dx * r.ux + dz * r.uz) <= r.hu && Math.abs(dx * r.vx + dz * r.vz) <= r.hv;
  });
  const posts: PostBook = new Map();
  for (const f of p.fences) {
    fenceGeometry(g, sinks, f, detail, posts, atWall);
    if (slice()) yield;
  }
  const ground = contactGround(g, atWall);
  // A thing on the ground: its sides darker at their foot, and the soft dark under and round it (`propShade.ts`).
  // What a car knocks down (`sim/town/knockables.ts`) is laid tagged, so the vertex stage can lay it over, and its dark goes with it.
  // A dumpster is tagged too: it is not knocked down, but a car that strikes it shoves it (`struck.ts`), by the same stage.
  const stand = (o: { readonly x: number; readonly z: number; readonly hx: number; readonly hz: number }, feet: Feet, knocks: boolean, draw: () => void): void => tagged(knocks, () => {
    const place = feetPlace(g, o, feet);
    withFoot(world.solid(o.x, o.z), place, feet, draw);
    withContact(world.shade?.(o.x, o.z), () => feetShade(ground, place, feet));
  });
  for (const b of p.bins) stand(b, binFeet(b), binKnock(b) !== null || b.kind === "dumpster", () => binGeometry(g, world.solid, b, detail));
  for (const mb of p.mailboxes) stand(mb, mailboxFeet(mb), mailboxKnock(mb) !== null, () => mailboxGeometry(g, world.solid, mb, detail));
  for (const o of p.gear) stand(o, gearFeet(o), false, () => gearGeometry(g, world.solid, o, detail));
  for (const o of p.furniture) stand(o, furnitureFeet(o), furnitureKnock(o) !== null, () => furnitureGeometry(g, world.solid, o, detail));
  yield;
  if (detail !== "low") {
    for (const o of p.litter) {
      litterGeometry(g, world.solid, o);
      const feet = litterFeet(o);
      if (feet !== null) withContact(world.shade?.(o.x, o.z), () => feetShade(ground, feetPlace(g, o, feet), feet));
    }
  }
}
