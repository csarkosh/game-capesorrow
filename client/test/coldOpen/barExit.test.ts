import { describe, expect, it } from "vitest";
import {
  DOOR_CLEAR, DOOR_OPEN, DOOR_PAIR_FROM, DOOR_SHUT, LINE_AT, OUT, SKY, START_OUT, STEPS, barExitAt, barExitEnd, barExitScript, barExitStop, doorClear, doorLeaves,
  doorOpenAt, type BarDoor, type RedWindow,
} from "../../src/game/coldOpen/barExit.js";

/**
 * The opening's script: out of the bar's doorway facing the street, 2 m out onto the sidewalk, then the looks on her words (the nearest
 * red window in sight, the sky and the street, home), ending facing home; and the door swung shut behind her at 0:01.
 */

/** A bar on the north side of a street running east and west: its door faces south (-z). Home lies to the east. */
const DOOR: BarDoor = { x: 0, z: 0, nx: 0, nz: -1, y: 0 };
const HOME = { x: 200, z: -10 };
const MARKS = [LINE_AT + 0.9, LINE_AT + 4.75, LINE_AT + 8.59];

const angle = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
const yawTo = (from: { x: number; z: number }, to: { x: number; z: number }): number => Math.atan2(to.x - from.x, to.z - from.z);

describe("the opening's script", () => {
  const reds: RedWindow[] = [
    { x: -30, y: 6, z: -16, seen: true },
    // Nearer, but not in sight.
    { x: 3, y: 5, z: -16, seen: false },
    { x: 12, y: 7, z: -17, seen: true },
  ];
  const keys = barExitScript(DOOR, HOME, reds, MARKS);

  it("starts in the doorway facing out, and ends 2 m out on the sidewalk facing home", () => {
    const first = keys[0]!;
    expect(first.at).toBe(0);
    expect(first.pos.x).toBeCloseTo(0, 9);
    expect(first.pos.z).toBeCloseTo(-START_OUT, 9);
    expect(START_OUT).toBeLessThan(0.5);
    expect(first.look.yaw).toBeCloseTo(Math.PI, 9);
    expect(first.look.pitch).toBe(0);
    const last = keys.at(-1)!;
    expect(last.pos).toEqual({ x: 0, z: -OUT });
    expect(OUT).toBe(2);
    expect(angle(last.look.yaw, yawTo(last.pos, HOME))).toBeLessThan(1e-9);
    expect(last.at).toBeCloseTo(MARKS[2]!, 9);
    expect(barExitEnd(keys)).toBe(last.at);
    // She has stopped before her line begins, and stands there to the end.
    expect(barExitAt(keys, STEPS).pos).toEqual({ x: 0, z: -OUT });
    expect(STEPS).toBeLessThan(LINE_AT);
    for (let t = STEPS; t <= last.at + 1; t += 0.25) expect(barExitAt(keys, t).pos).toEqual({ x: 0, z: -OUT });
    expect(barExitStop(DOOR, HOME)).toEqual({ pos: last.pos, look: last.look });
  });

  it("steps out softly: no step at its start or end, and never back", () => {
    let z = barExitAt(keys, 0).pos.z;
    const speed = (t: number): number => Math.abs(barExitAt(keys, t + 0.01).pos.z - barExitAt(keys, t).pos.z) / 0.01;
    expect(speed(0)).toBeLessThan(0.05);
    expect(speed(STEPS - 0.01)).toBeLessThan(0.05);
    for (let t = 0.05; t <= STEPS; t += 0.05) {
      const now = barExitAt(keys, t).pos.z;
      expect(now).toBeLessThanOrEqual(z);
      z = now;
    }
  });

  it("looks at the nearest red window in sight at the first mark, up to the sky and then along the street at the second, home at the third", () => {
    const stop = { x: 0, z: -OUT };
    const eye = { x: 0, y: 1.6, z: -OUT };
    const red = reds[2]!;
    const at0 = barExitAt(keys, MARKS[0]!).look;
    expect(angle(at0.yaw, yawTo(stop, red))).toBeLessThan(1e-9);
    expect(at0.pitch).toBeCloseTo(Math.atan2(-(red.y - eye.y), Math.hypot(red.x, red.z - stop.z)), 9);
    // Before the mark it is on its way; just after it, still there (held until the next look begins).
    expect(angle(barExitAt(keys, MARKS[0]! - 0.6).look.yaw, at0.yaw)).toBeGreaterThan(0.01);
    expect(barExitAt(keys, MARKS[0]! + 0.5).look).toEqual(at0);
    const sky = barExitAt(keys, MARKS[1]!).look;
    expect(sky.pitch).toBeCloseTo(-SKY, 9);
    expect(SKY).toBe(0.5);
    // Then down along the empty street, the way away from home (west).
    const street = barExitAt(keys, MARKS[2]! - 1.5).look;
    expect(street.pitch).toBeGreaterThanOrEqual(0);
    expect(street.pitch).toBeLessThan(0.1);
    expect(Math.sin(street.yaw)).toBeCloseTo(-1, 6);
    const home = barExitAt(keys, MARKS[2]!).look;
    expect(angle(home.yaw, yawTo(stop, HOME))).toBeLessThan(1e-9);
    expect(home.pitch).toBe(0);
  });

  it("starts and stops each look softly: the look barely moves just after it starts and just before it is reached", () => {
    for (const m of MARKS) {
      const step = (t: number): number => angle(barExitAt(keys, t).look.yaw, barExitAt(keys, t + 0.01).look.yaw) + Math.abs(barExitAt(keys, t).look.pitch - barExitAt(keys, t + 0.01).look.pitch);
      expect(step(m - 0.011)).toBeLessThan(1e-3);
      const middle = step(m - 0.6);
      expect(step(m - 0.011)).toBeLessThan(middle / 10);
    }
  });

  it("where no red window is in sight across the street, looks at the nearest one on the way home, never one behind her", () => {
    const hidden: RedWindow[] = [
      // Nearest, but away from home.
      { x: -6, y: 6, z: -16, seen: false },
      { x: 25, y: 6, z: -18, seen: false },
      { x: 60, y: 6, z: -16, seen: false },
    ];
    const k = barExitScript(DOOR, HOME, hidden, MARKS);
    expect(angle(barExitAt(k, MARKS[0]!).look.yaw, yawTo({ x: 0, z: -OUT }, hidden[1]!))).toBeLessThan(1e-9);
    // The bar's own front, in sight behind her, is not across the street: the one on the way home is looked at.
    const own: RedWindow[] = [{ x: -1, y: 4, z: -0.4, seen: true }, ...hidden];
    expect(angle(barExitAt(barExitScript(DOOR, HOME, own, MARKS), MARKS[0]!).look.yaw, yawTo({ x: 0, z: -OUT }, hidden[1]!))).toBeLessThan(1e-9);
    // With none at all, the fronts across the street, a little up.
    const none = barExitAt(barExitScript(DOOR, HOME, [], MARKS), MARKS[0]!).look;
    expect(angle(none.yaw, Math.PI)).toBeLessThan(1e-9);
    expect(none.pitch).toBeLessThan(0);
  });

  it("holds the door open until she is clear of its sweep, then turns it shut over 0.8 s", () => {
    expect(doorOpenAt(null)).toBe(DOOR_OPEN);
    expect(DOOR_OPEN).toBeGreaterThan(0.8);
    expect(doorOpenAt(0)).toBe(DOOR_OPEN);
    expect(DOOR_SHUT).toBe(0.8);
    expect(doorOpenAt(DOOR_SHUT / 2)).toBeCloseTo(DOOR_OPEN / 2, 9);
    expect(doorOpenAt(DOOR_SHUT)).toBe(0);
    expect(doorOpenAt(5)).toBe(0);
  });

  it("hinges one leaf at the doorway's jamb, or a pair at both jambs for a wide one; open, each runs out over the sidewalk, shut, across the doorway", () => {
    const door = { ...DOOR, tx: -1, tz: 0, width: 1.05 };
    const [one, none] = doorLeaves(door, 0);
    expect(none).toBeUndefined();
    // Hinged at the left jamb as the street sees it (toward -t), and shut it runs across the doorway (+t) for its whole width.
    expect([one!.x, one!.z]).toEqual([1.05 / 2, 0]);
    expect([one!.ux, one!.uz]).toEqual([-1, 0]);
    expect(one!.width).toBe(1.05);
    const open = doorLeaves(door, DOOR_OPEN)[0]!;
    expect(open.ux * door.nx + open.uz * door.nz).toBeGreaterThan(0.95);
    const wide = doorLeaves({ ...door, width: 1.8 }, 0);
    expect(DOOR_PAIR_FROM).toBeLessThan(1.8);
    expect(wide.map((l) => l.width)).toEqual([0.9, 0.9]);
    expect(wide.map((l) => l.x)).toEqual([0.9, -0.9]);
    // The pair meets in the middle.
    expect(wide[0]!.x + wide[0]!.ux * 0.9).toBeCloseTo(0, 12);
    expect(wide[1]!.x + wide[1]!.ux * 0.9).toBeCloseTo(0, 12);
  });

  it("counts her clear of the door once she stands farther from each hinge than its leaf and half a metre; on her script she is clear before her stop", () => {
    expect(DOOR_CLEAR).toBe(0.5);
    for (const width of [0.95, 1.1, 1.8]) {
      const door = { ...DOOR, tx: -1, tz: 0, width };
      const leaves = doorLeaves(door, DOOR_OPEN);
      expect(doorClear(leaves, { x: 0, z: -START_OUT }), `${width}`).toBe(false);
      expect(doorClear(leaves, barExitStop(door, HOME).pos), `${width}`).toBe(true);
    }
  });
});
