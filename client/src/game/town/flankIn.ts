/**
 * What a building's flanks are worked out from (`flankGeometry.ts`), made from the building alone: its walls as the drawing makes them, its front, its floor at the door and the lowest top of its walls.
 * For the passes that have no building drawn at hand (the pools of light, `poolLight.ts`) and the test that pins the flanks; the drawing itself hands the same numbers over from what it has made.
 */
import { buildingLevels, roofOver, type BuildingLevels } from "./buildingGeometry.js";
import { wallRef } from "./buildingKit.js";
import type { FlankIn } from "./flankGeometry.js";
import type { TownGround } from "./townTypes.js";
import type { Building } from "../../sim/town/types.js";

/** The walls of a building and the numbers a flank is made from. */
export function flankInOf(g: TownGround, b: Building, lv: BuildingLevels = buildingLevels(g, b)): FlankIn {
  const walls = lv.sides.map((s) => {
    const [ax, az] = lv.corner(s[0], s[1]);
    const [bx, bz] = lv.corner(s[2], s[3]);
    return wallRef(ax, az, bx, bz, s[4], s[5]);
  });
  const roof = roofOver(b, lv);
  return { g, b, use: g.plan.uses[b.id], walls, frontAt: lv.frontAt, frontFloorY: lv.frontFloorY, top: roof.roofKind === "flat" ? roof.H + 0.5 : roof.roofKind === "shed" ? roof.H - roof.shedDrop : roof.wallTop };
}
