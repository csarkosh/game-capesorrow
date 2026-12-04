/**
 * What of the bridges stands in a camera's way: the highway bridge's four pylons (`pylonBoxes`, the boxes the simulation holds a car out of), as
 * columns from below the ground to their lanterns' tops. The chase and the cinematic view (`chaseCamera.ts`, `cineCamera.ts`) read it with the
 * town's buildings and props, so no shot stands in a pylon and none looks at the car through one.
 *
 * The decks themselves are the drawn ground the cameras already know (`drivenGround.ts`); the parapets, the trusses' members and the lamp poles
 * are thin, as a prop under `PROP_THIN_HALF` is, and are not counted.
 */
import { pylonBoxes, worldSpans } from "../../sim/town/bridgeDeck.js";
import { STRUCT } from "../town/bridgeStructure.js";

/** How far over the paving a pylon's top stands, with its lantern, metres (`bridgeStructure.ts`, `pylons`). */
const PYLON_TOP = (STRUCT.PYLON_TIERS[STRUCT.PYLON_TIERS.length - 1] as readonly [number, number])[1] + 1;

type Column = { readonly x: number; readonly z: number; readonly half: number; readonly top: number };

/** Whether a point of a world stands in a pylon, grown by `margin` on every side. */
export function spanBlocks(seed: number, margin: number): (x: number, y: number, z: number) => boolean {
  const columns: Column[] = [];
  for (const b of worldSpans(seed)) for (const p of pylonBoxes(b)) columns.push({ x: p.x, z: p.z, half: p.half + margin, top: b.gradeAt(p.z) + PYLON_TOP + margin });
  return (x, y, z) => {
    for (const c of columns) if (Math.abs(x - c.x) <= c.half && Math.abs(z - c.z) <= c.half && y <= c.top) return true;
    return false;
  };
}
