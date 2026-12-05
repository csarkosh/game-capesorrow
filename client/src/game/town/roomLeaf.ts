/**
 * The player's hotel room's door leaf, drawn per screen as a mesh of its own: shut in the doorway until the local player has the room key, open against
 * the closet wall once they have it. It is not part of the room's own mesh (the lodging's design bakes neither pose, `sim/inside/designs/lodging.ts`), because
 * whether it stands shut depends on the one player looking, which the room's mesh, built once for everyone, cannot say. It is drawn by the furniture's own
 * `doorLeaf` on the pose's decor, in the room's world frame, lit by the room's bake as the room's furniture is (`designGeometry.ts` `decorMesh`).
 */
import type { InsideRoom } from "../../sim/inside/rooms.js";
import { decorMesh } from "./designGeometry.js";
import { unitDrawIn } from "./insideGeometry.js";
import type { MeshArrays } from "./meshBuilder.js";
import type { TownGround } from "./townTypes.js";

/** The leaf of the room's lock, shut or open, as arrays of a mesh; null for a room with no lock. */
export function leafArrays(ground: TownGround, room: InsideRoom, shut: boolean): MeshArrays | null {
  const lock = room.design.lock;
  if (lock === undefined) return null;
  return decorMesh(unitDrawIn(ground, room, "full"), shut ? lock.leaf.shut : lock.leaf.open);
}
