// The player's room's door leaf: the arrays drawn for each pose, against the lock's block and the open leaf's place.
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { unitDrawIn } from "../../src/game/town/insideGeometry.js";
import { leafArrays } from "../../src/game/town/roomLeaf.js";
import { townGround } from "../../src/game/town/townGeometry.js";
import { insideRooms, type InsideRoom } from "../../src/sim/inside/rooms.js";

const SEED = 20261121;
const ground = townGround(SEED);
const rooms = insideRooms(SEED);
const lodging = rooms.find((r) => r.design.lock !== undefined) as InsideRoom;
const plain = rooms.find((r) => r.design.lock === undefined && !r.design.legacy) as InsideRoom;
const lock = lodging.design.lock as NonNullable<InsideRoom["design"]["lock"]>;
const frame = unitDrawIn(ground, lodging, "full");

/** A world point back in the room's frame: `s` along, `d` in, `y` over the floor. */
function toRoom(x: number, y: number, z: number): [number, number, number] {
  const { xf } = frame;
  const dx = x - xf.ox;
  const dz = z - xf.oz;
  return [dx * xf.tx + dz * xf.tz, -(dx * xf.nx + dz * xf.nz), y - lodging.floorY];
}

function points(shut: boolean): [number, number, number][] {
  const a = leafArrays(ground, lodging, shut);
  expect(a).not.toBeNull();
  const p = (a as NonNullable<typeof a>).positions;
  const out: [number, number, number][] = [];
  for (let i = 0; i < p.length; i += 3) out.push(toRoom(p[i] as number, p[i + 1] as number, p[i + 2] as number));
  return out;
}

describe("the room's door leaf", () => {
  it("is nothing for a room with no lock", () => {
    expect(plain).toBeDefined();
    expect(leafArrays(ground, plain, true)).toBeNull();
    expect(leafArrays(ground, plain, false)).toBeNull();
  });

  it("stands shut in the doorway: every vertex within the lock's block grown by 3 cm", () => {
    const b = lock.block;
    const pts = points(true);
    expect(pts.length).toBeGreaterThan(0);
    for (const [s, d, y] of pts) {
      const px = (s - b.s) * b.ax + (d - b.d) * b.ad;
      const py = -(s - b.s) * b.ad + (d - b.d) * b.ax;
      expect(Math.abs(px)).toBeLessThanOrEqual(b.ha + 0.03);
      expect(Math.abs(py)).toBeLessThanOrEqual(b.hb + 0.03);
      expect(y).toBeGreaterThanOrEqual(b.y0 - 0.03);
      expect(y).toBeLessThanOrEqual(b.y1 + 0.03);
    }
  });

  it("stands shut within the lock's block grown by 3 cm in a lodging laid mirrored, in the right half of the design", () => {
    let found: { seed: number; room: InsideRoom } | undefined;
    for (let seed = 1; seed <= 80 && found === undefined; seed++) {
      const r = insideRooms(seed).find((x) => x.design.lock !== undefined);
      if (r !== undefined && (r.design.lock as { block: { s: number } }).block.s > r.design.width / 2) found = { seed, room: r };
    }
    expect(found, "a mirrored lodging among the seeds").toBeDefined();
    const { seed, room } = found as { seed: number; room: InsideRoom };
    const g = townGround(seed);
    const b = (room.design.lock as NonNullable<InsideRoom["design"]["lock"]>).block;
    const { xf } = unitDrawIn(g, room, "full");
    const a = leafArrays(g, room, true);
    expect(a).not.toBeNull();
    const p = (a as NonNullable<typeof a>).positions;
    expect(p.length).toBeGreaterThan(0);
    for (let i = 0; i < p.length; i += 3) {
      const dx = (p[i] as number) - xf.ox;
      const dz = (p[i + 2] as number) - xf.oz;
      const s = dx * xf.tx + dz * xf.tz;
      const d = -(dx * xf.nx + dz * xf.nz);
      const y = (p[i + 1] as number) - room.floorY;
      const px = (s - b.s) * b.ax + (d - b.d) * b.ad;
      const py = -(s - b.s) * b.ad + (d - b.d) * b.ax;
      expect(Math.abs(px)).toBeLessThanOrEqual(b.ha + 0.03);
      expect(Math.abs(py)).toBeLessThanOrEqual(b.hb + 0.03);
      expect(y).toBeGreaterThanOrEqual(b.y0 - 0.03);
      expect(y).toBeLessThanOrEqual(b.y1 + 0.03);
    }
  });

  it("stands open where the room's open leaf stood, clear of the doorway", () => {
    const o = lock.leaf.open;
    const b = lock.block;
    for (const [s, d, y] of points(false)) {
      // The leaf is 1.0 m wide and 2.0 m high about its place: within 1.1 m across the floor and up.
      expect(Math.hypot(s - o.s, d - o.d)).toBeLessThanOrEqual(1.1);
      expect(Math.abs(y - o.y)).toBeLessThanOrEqual(1.1);
      const px = (s - b.s) * b.ax + (d - b.d) * b.ad;
      const py = -(s - b.s) * b.ad + (d - b.d) * b.ax;
      // Touching the block's edge is clear of it; 3 cm into it is not.
      expect(Math.abs(px) < b.ha - 0.03 && Math.abs(py) < b.hb - 0.03 && y > b.y0 + 0.03 && y < b.y1 - 0.03).toBe(false);
    }
  });

  it("is no part of the room's own mesh any more", () => {
    const o = lock.leaf.open;
    const near = lodging.design.decor.filter((d) => d.kind === "door_leaf" && Math.hypot(d.s - o.s, d.d - o.d, d.y - o.y) < 0.3);
    expect(near).toEqual([]);
  });
});
