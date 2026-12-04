import { describe, expect, it } from "vitest";
import {
  DOOR_CLEAR, DOOR_OPEN, DOOR_PAIR_FROM, DOOR_SHUT, LINE_AT, OUT, SKY, START_OUT, STEPS, barExitAt, barExitEnd, barExitScript, barExitStop, doorClear, doorLeaves,
  doorOpenAt, TURN, ZOOM, openingZoom, widenLensAt, zoomLensAt, type BarDoor, type RedWindow,
} from "../../src/game/coldOpen/barExit.js";
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";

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
/** The picture's scale through a lens, as a log: ln tan(lens / 2) (the scale itself is its inverse). */
const scaleOf = (lens: number): number => Math.log(Math.tan(lens / 2));
/** The lens whose scale is halfway, in the log, between two lenses'. */
const scaleMid = (a: number, b: number): number => 2 * Math.atan(Math.sqrt(Math.tan(a / 2) * Math.tan(b / 2)));
const smoothed = (u: number): number => {
  const c = Math.min(1, Math.max(0, u));
  return c * c * (3 - 2 * c);
};
/** The fastest change of the scale's log between two frames of a lens over `span` seconds at `fps`, per second. */
function scalePeak(lens: (t: number) => number, span: number, fps: number): number {
  let most = 0;
  const n = Math.ceil(span * fps);
  for (let i = 0; i < n; i++) most = Math.max(most, Math.abs(scaleOf(lens((i + 1) / fps)) - scaleOf(lens(i / fps))) * fps);
  return most;
}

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

describe("the last look's height", () => {
  it("is level with no height given, and pitched to home's light where it stands above or below her eye", () => {
    expect(barExitStop(DOOR, HOME).look.pitch).toBe(0);
    const stop = barExitStop(DOOR, HOME).pos;
    const d = Math.hypot(HOME.x - stop.x, HOME.z - stop.z);
    // 30 m up the hill, 200 m off: looked up at (the engine's pitch is negative upward).
    const up = barExitStop(DOOR, { ...HOME, y: 31.6 });
    expect(up.look.pitch).toBeCloseTo(-Math.atan2(30, d), 12);
    expect(up.look.yaw).toBe(barExitStop(DOOR, HOME).look.yaw);
    // Below: looked down at; and the script ends on that look.
    const down = barExitStop({ ...DOOR, y: 10 }, { ...HOME, y: 1.6 });
    expect(down.look.pitch).toBeCloseTo(Math.atan2(10, d), 12);
    expect(barExitScript(DOOR, { ...HOME, y: 31.6 }, [], MARKS).at(-1)!.look).toEqual(up.look);
  });
});

describe("the opening's zoom on home", () => {
  const stop = barExitStop(DOOR, HOME).pos;
  /** Her line's end, in the scene's seconds: the file's 12.12 s less its 0.08 s quiet, from 0:03. */
  const END = LINE_AT + 12.04;
  const zoom = openingZoom(MARKS, stop, HOME, END);

  it("keeps its numbers: a 0.15 rad lens at most, a 40 m frame about home, a 2.8 s widening back", () => {
    expect(ZOOM).toEqual({ lens: 0.15, frame: 40, widen: 2.8 });
    expect(GAME_FOV).toBe(1.4);
    // Begun as the turn to home ends, on "Something's", and full at her line's end, so the push in plays under her words.
    expect(zoom.at).toBeCloseTo(MARKS[2]!, 12);
    expect(zoom.full).toBe(END);
    // Home about 200 m off: framed 40 m across, narrower than at 90 m.
    expect(zoom.lens).toBeCloseTo(2 * Math.atan(20 / Math.hypot(HOME.x - stop.x, HOME.z - stop.z)), 12);
    expect(zoom.lens).toBeLessThan(0.2);
    // Past the reach a home is seen within, 260 m: the narrowest.
    expect(openingZoom(MARKS, stop, { x: stop.x + 300, z: stop.z }, END).lens).toBe(0.15);
    // A line whose end is not after the mark still pushes in over a second.
    expect(openingZoom(MARKS, stop, HOME, MARKS[2]! - 1).full).toBeCloseTo(MARKS[2]! + 1, 12);
  });

  it("frames home nearer by a wider lens: 40 m across at home, never wider than the game's own", () => {
    for (const d of [60, 80, 100, 150, 200, 260]) {
      const z = openingZoom(MARKS, stop, { x: stop.x + d, z: stop.z }, END);
      expect(z.lens, `${d} m`).toBeCloseTo(Math.max(0.15, 2 * Math.atan(20 / d)), 12);
    }
    // A home 150 to 260 m off: pushed in on to 0.27 to 0.15 rad.
    expect(openingZoom(MARKS, stop, { x: stop.x + 150, z: stop.z }, END).lens).toBeCloseTo(0.2651, 4);
    expect(openingZoom(MARKS, stop, { x: stop.x + 260, z: stop.z }, END).lens).toBeCloseTo(0.1535, 4);
    expect(openingZoom(MARKS, stop, { x: stop.x + 60, z: stop.z }, END).lens).toBeCloseTo(0.6435, 4);
    expect(openingZoom(MARKS, stop, { x: stop.x + 20, z: stop.z }, END).lens).toBe(GAME_FOV);
  });

  it("narrows softly from the game's lens to the zoom's by the scene's clock, and holds it", () => {
    expect(zoomLensAt(zoom, 0)).toBe(GAME_FOV);
    expect(zoomLensAt(zoom, zoom.at)).toBe(GAME_FOV);
    expect(zoomLensAt(zoom, zoom.at - TURN / 2)).toBe(GAME_FOV);
    // Eased in the picture's scale (ln tan of half the lens): halfway, the scale halfway between the two.
    expect(zoomLensAt(zoom, (zoom.at + zoom.full) / 2)).toBeCloseTo(scaleMid(GAME_FOV, zoom.lens), 12);
    expect(zoomLensAt(zoom, zoom.full)).toBe(zoom.lens);
    expect(zoomLensAt(zoom, zoom.full + 10)).toBe(zoom.lens);
    // Starting and stopping with no speed, never wider on the way.
    const step = 1 / 120;
    expect(GAME_FOV - zoomLensAt(zoom, zoom.at + step)).toBeLessThan(0.002);
    expect(zoomLensAt(zoom, zoom.full - step) - zoom.lens).toBeLessThan(0.002);
    for (let t = zoom.at; t < zoom.full; t += step) expect(zoomLensAt(zoom, t + step)).toBeLessThanOrEqual(zoomLensAt(zoom, t) + 1e-12);
  });

  it("widens back to the game's lens over 2.8 s of play from where it stood, softly, eased in the picture's scale", () => {
    const w = ZOOM.widen;
    expect(widenLensAt(0.15, 0)).toBe(0.15);
    expect(widenLensAt(0.15, w / 2)).toBeCloseTo(scaleMid(0.15, GAME_FOV), 12);
    expect(widenLensAt(0.15, w)).toBe(GAME_FOV);
    expect(widenLensAt(0.15, 9)).toBe(GAME_FOV);
    // From a lens part way in (control given before the push was full).
    expect(widenLensAt(1, w / 2)).toBeCloseTo(scaleMid(1, GAME_FOV), 12);
    expect(GAME_FOV - widenLensAt(0.15, w - 1 / 120)).toBeLessThan(0.002);
    for (let t = 0; t < w; t += 1 / 120) expect(widenLensAt(0.15, t + 1 / 120)).toBeGreaterThanOrEqual(widenLensAt(0.15, t) - 1e-12);
  });

  it("widens back no faster in the picture's scale than 1.5 s from 0.45 rad did, at 30 and 60 frames a second, from the narrowest", () => {
    for (const fps of [30, 60]) {
      const was = scalePeak((t) => 0.45 + (GAME_FOV - 0.45) * smoothed(t / 1.5), 1.5, fps);
      for (const from of [ZOOM.lens, 0.179, 0.45]) expect(scalePeak((t) => widenLensAt(from, t), ZOOM.widen, fps), `${fps} fps, from ${from}`).toBeLessThanOrEqual(was);
    }
  });

  it("pushes in no faster in the picture's scale than before from 0.45 rad; to the narrowest, at most 1.84 times as fast", () => {
    const span = zoom.full - zoom.at;
    expect(span).toBeCloseTo(3.45, 9);
    for (const fps of [30, 60]) {
      // The push as it was: from the game's lens to 0.45, eased in the lens itself, over the same span of her line.
      const was = scalePeak((t) => GAME_FOV + (0.45 - GAME_FOV) * smoothed(t / span), span, fps);
      const to = (lens: number) => scalePeak((t) => zoomLensAt({ ...zoom, lens }, zoom.at + t), span, fps);
      expect(to(0.45), `${fps} fps`).toBeLessThanOrEqual(was);
      // Its span is her line's, from "Something's" to its end, and cannot grow: a change of scale of 9.3 times (0.15 rad) against
      // the 3.1 times it was (0.45) comes 1.84 times as fast at its fastest, eased in the scale (2.2 times, eased in the lens).
      expect(to(ZOOM.lens), `${fps} fps`).toBeLessThanOrEqual(1.84 * was);
      expect(to(ZOOM.lens), `${fps} fps`).toBeGreaterThan(1.8 * was);
    }
  });

});
