// What the town's people do when the player pushes them too far: knocked down by a sprint the way they were hit, up to a wall and no further;
// then they run or stand their ground and shove; whoever is with them is angry too; and the player is held out of them and thrown back.
import { describe, expect, it } from "vitest";
import { MoveButton, type InputCommand } from "@csarkosh/engine/sim/core";
import { wishDirection } from "@csarkosh/engine/sim/movement";
import { FED_UP, FLEEING, FRIEND_ANGRY, SHOVING, STAFF_ANGRY, STANDING, TACKLED } from "../../src/game/peopleWords.js";
import { BUMP_NEAR, LIE_REACH, WALL_SHORT, chance, clearAlong, newReact, nudgeOf, stepReact, type ActSpecs, type DiveSpec, type Nudge, type ReactPlayer, type ReactSet, type Seen } from "../../src/game/town/peopleReact.js";
import {
  BUMP_PUSH, CALM_AFTER, CALM_FAR, FED_UP_AT, FLEE_FAR, HOLD_HARD, HOLD_NEAR, SHOVE_AGAIN, SHOVE_NEAR, SHOVE_PUSH, SLAM_STUN, STAND_SHARE, TACKLE_FROM, TACKLE_PUSH, fallOf, newPush, newTemper, provoke, stepTemper, temperState,
  type TemperSet, type TemperWorld,
} from "../../src/game/town/peopleTemper.js";
import { HOLD_OUT, shapeCommand } from "../../src/game/town/playerPush.js";

const DT = 1 / 60;
const open = (): boolean => false;
const person = (key: number, x: number, z: number, over: Partial<Seen> = {}): Seen => ({ key, x, y: 0, z, yaw: 0, scale: 1, walking: false, seated: false, sheltered: false, partner: -1, venue: "street", ...over });
const at = (x: number, z: number, vx = 0, vz = 0): ReactPlayer => ({ x, y: 0, z, vx, vz, onFoot: true });
const nudge = (): Nudge => ({ dx: 0, dy: 0, dz: 0, yaw: 0, lx: 1, lz: 0, lean: 0, dive: -1, act: "dive", run: false });
/** A fall of 3 s that carries a body 1.2 m, nearly all of it in the first 0.6 s; and a shove of 1 s. */
const FALL: DiveSpec = { seconds: 3, travel: Array.from({ length: 91 }, (_, i) => 1.2 * Math.min(1, i / 18)) };
const SHOVE: DiveSpec = { seconds: 1, travel: Array.from({ length: 31 }, () => 0) };
const ACTS: ActSpecs = { fall_back: FALL, fall_front: FALL, fall_left: FALL, fall_right: FALL, shove: SHOVE };
const world = (blocked: (x: number, z: number) => boolean = open): TemperWorld => ({ blocked, run: 3.2, contact: 0.3 });
/** A key who stands their ground, or one who runs. */
const keyWho = (stands: boolean): number => {
  for (let k = 1; k < 500; k++) if ((chance(k, 71) < STAND_SHARE) === stands) return k;
  throw new Error("no such key");
};
/** One frame of both, as the town steps them. */
const frame = (temper: TemperSet, react: ReactSet, people: readonly Seen[], player: ReactPlayer | null, w: TemperWorld = world()): void => {
  stepTemper(temper, react, people, player, DT, w);
  stepReact(react, people, [], player, DT, 12, w.blocked);
};
const run = (seconds: number, temper: TemperSet, react: ReactSet, people: readonly Seen[], player: ReactPlayer | null, w: TemperWorld = world()): void => {
  for (let t = 0; t < seconds; t += DT) frame(temper, react, people, player, w);
};

describe("which way a person falls", () => {
  it("is onto their back when hit from the front, their front from behind, and the side they are thrown to from a side, the body turned so the clip's own way is the way they go", () => {
    // Facing +z (yaw 0), thrown toward -z: backward.
    expect(fallOf(0, 0, -1).act).toBe("fall_back");
    expect(fallOf(0, 0, 1).act).toBe("fall_front");
    // Their right is +x.
    expect(fallOf(0, 1, 0).act).toBe("fall_right");
    expect(fallOf(0, -1, 0).act).toBe("fall_left");
    // Facing +x (yaw a quarter turn): thrown toward -x is backward, toward +z is to their left.
    expect(fallOf(Math.PI / 2, -1, 0).act).toBe("fall_back");
    expect(fallOf(Math.PI / 2, 0, 1).act).toBe("fall_left");
    // The clip's own way (back: behind them; front: ahead; right, left: their sides), turned by the yaw given, is the way they are thrown.
    const own = { fall_back: Math.PI, fall_front: 0, fall_right: Math.PI / 2, fall_left: -Math.PI / 2 } as const;
    for (const yaw of [0, 0.7, -2.1, 3]) {
      for (const way of [0, 0.4, 1.3, 2.2, 3.1, -0.9, -1.8, -2.7]) {
        const f = fallOf(yaw, Math.sin(way), Math.cos(way));
        const goes = f.yaw + own[f.act as keyof typeof own];
        expect(Math.cos(goes - way)).toBeCloseTo(1, 9);
        // And they are turned by no more than an eighth of a turn to take it.
        expect(Math.cos(f.yaw - yaw)).toBeGreaterThan(Math.cos(Math.PI / 4) - 1e-9);
      }
    }
  });
});

describe("a person run into at a sprint", () => {
  it("is knocked down the way the player was going, carried as far as the fall goes, says so, and the player is thrown back; walked into, they are not", () => {
    const temper = newTemper();
    const react = newReact(null, ACTS);
    const p = person(keyWho(true), 0, 0);
    const n = nudge();
    // At a walk: no fall.
    frame(temper, react, [p], at(0, -0.9, 0, 5.25));
    expect(temperState(temper, p.key)).toBe("calm");
    // At a sprint, from in front of them (they face +z, the player comes from +z going -z).
    frame(temper, react, [p], at(0, 0.9, 0, -7));
    expect(temperState(temper, p.key)).toBe("down");
    expect(TACKLED).toContain(react.said.at(-1)!.text);
    expect(react.said.at(-1)!.kind).toBe("angry");
    expect(temper.push.left).toBeCloseTo(TACKLE_PUSH, 9);
    expect(temper.push.tz).toBeCloseTo(1, 9);
    expect(nudgeOf(react, p.key, 0, n)).toBe(true);
    expect(n.act).toBe("fall_back");
    expect(n.dive).toBeGreaterThanOrEqual(0);
    // Carried the way the player was going, by the clip's distances; lying, nobody is held out of them.
    run(1, temper, react, [p], at(0, 3));
    nudgeOf(react, p.key, 0, n);
    expect(n.dz).toBeCloseTo(-1.2, 6);
    expect(n.dx).toBeCloseTo(0, 6);
    frame(temper, react, [p], at(0, -1.0));
    expect(temper.push.holds.length).toBe(0);
    expect(TACKLE_FROM).toBeGreaterThan(5.25);
  });

  it("falls no further than a wall lets them, with room to lie; and with no room to fall is thrown against the wall and stunned there, never into it", () => {
    // A wall 1.5 m behind them: the fall stops with a lying body's reach to spare.
    const wall = (_x: number, z: number): boolean => z < -1.5;
    const temper = newTemper();
    const react = newReact(null, ACTS);
    const p = person(keyWho(true), 0, 0);
    const n = nudge();
    frame(temper, react, [p], at(0, 0.9, 0, -7), world(wall));
    expect(temperState(temper, p.key)).toBe("down");
    run(1.2, temper, react, [p], at(0, 4), world(wall));
    nudgeOf(react, p.key, 0, n);
    expect(n.dz).toBeLessThan(0);
    expect(n.dz - LIE_REACH).toBeGreaterThanOrEqual(-1.5);
    expect(n.dz).toBeCloseTo(-(clearAlong(wall, 0, 0, 0, -1, 1.2 + LIE_REACH) - LIE_REACH), 6);
    // A wall 0.6 m behind them: no room to fall.
    const near = (_x: number, z: number): boolean => z < -0.6;
    const t2 = newTemper();
    const r2 = newReact(null, ACTS);
    frame(t2, r2, [p], at(0, 0.9, 0, -7), world(near));
    expect(temperState(t2, p.key)).toBe("slammed");
    let deepest = 0;
    for (let t = 0; t < SLAM_STUN - 0.1; t += DT) {
      frame(t2, r2, [p], at(0, 4), world(near));
      expect(nudgeOf(r2, p.key, 0, n)).toBe(true);
      expect(n.dive).toBe(-1);
      deepest = Math.min(deepest, n.dz);
      expect(temperState(t2, p.key)).toBe("slammed");
    }
    // Their middle stays a body short of the wall.
    expect(deepest).toBeGreaterThanOrEqual(-0.6 + WALL_SHORT);
    run(0.3, t2, r2, [p], at(0, 4), world(near));
    expect(temperState(t2, p.key)).toBe("angry");
    // With no fall in the models at all, the same.
    const t3 = newTemper();
    const r3 = newReact();
    frame(t3, r3, [p], at(0, 0.9, 0, -7));
    expect(temperState(t3, p.key)).toBe("slammed");
  });

  it("gets up to stand their ground, turned to the player and saying so, and shoves the player back whenever they come too near; until the player has kept away", () => {
    const temper = newTemper();
    const react = newReact(null, ACTS);
    const p = person(keyWho(true), 0, 0);
    const n = nudge();
    frame(temper, react, [p], at(0, 0.9, 0, -7));
    run(FALL.seconds + 0.1, temper, react, [p], at(0, 5));
    expect(temperState(temper, p.key)).toBe("angry");
    expect(STANDING).toContain(react.said.at(-1)!.text);
    // Where the fall left them, turned to the player (who is at +z of them: the yaw of their schedule, 0).
    run(1, temper, react, [p], at(0, 5));
    nudgeOf(react, p.key, 0, n);
    expect(n.dz).toBeCloseTo(-1.2, 6);
    expect(Math.cos(n.yaw)).toBeGreaterThan(0.99);
    // The player comes within reach: a shove, a word, and at the moment its hands land the player is thrown straight back off them.
    const close = at(0, -1.2 + SHOVE_NEAR - 0.1);
    frame(temper, react, [p], close);
    expect(SHOVING).toContain(react.said.at(-1)!.text);
    nudgeOf(react, p.key, 0, n);
    expect(n.act).toBe("shove");
    expect(temper.push.left).toBe(0);
    run(0.32, temper, react, [p], close);
    expect(temper.push.left).toBeGreaterThan(SHOVE_PUSH - 0.05);
    expect(temper.push.tz).toBeCloseTo(1, 6);
    expect(temper.push.tx).toBeCloseTo(0, 6);
    // Not again at once; and again if the player is still there after a while.
    const lines = react.said.length;
    run(0.6, temper, react, [p], close);
    expect(react.said.filter((s) => SHOVING.includes(s.text)).length).toBeLessThanOrEqual(lines);
    // Kept away long enough, they let it be and go home.
    run(CALM_AFTER + 0.5, temper, react, [p], at(0, CALM_FAR + 3));
    expect(temperState(temper, p.key)).toBe("calm");
    run(6, temper, react, [p], at(0, CALM_FAR + 3));
    expect(nudgeOf(react, p.key, 0, n)).toBe(false);
  });

  it("or gets up and runs from the player, round what stands in the way and never into it, then goes about their day", () => {
    const temper = newTemper();
    const react = newReact(null, ACTS);
    const p = person(keyWho(false), 0, 0);
    const n = nudge();
    // A wall across their way 4 m behind them, open to the sides.
    const wall = (x: number, z: number): boolean => z < -5.2 && z > -6 && Math.abs(x) < 30;
    frame(temper, react, [p], at(0, 0.9, 0, -7), world(wall));
    run(FALL.seconds + 0.1, temper, react, [p], at(0, 2), world(wall));
    expect(temperState(temper, p.key)).toBe("fleeing");
    expect(FLEEING).toContain(react.said.at(-1)!.text);
    let ran = false;
    let far = 0;
    for (let t = 0; t < 8; t += DT) {
      frame(temper, react, [p], at(0, 2), world(wall));
      if (!nudgeOf(react, p.key, 0, n)) continue;
      ran = ran || n.run;
      expect(wall(n.dx, n.dz)).toBe(false);
      far = Math.max(far, Math.hypot(n.dx, n.dz + 1.2));
    }
    expect(ran).toBe(true);
    expect(far).toBeGreaterThan(3);
    expect(far).toBeLessThanOrEqual(FLEE_FAR + 0.5);
    expect(temperState(temper, p.key)).toBe("calm");
    // One in a room has nowhere to run: they stand their ground.
    const t2 = newTemper();
    const r2 = newReact(null, ACTS);
    const inside = person(keyWho(false), 0, 0, { sheltered: true });
    frame(t2, r2, [inside], at(0, 0.9, 0, -7));
    run(FALL.seconds + 0.1, t2, r2, [inside], at(0, 4));
    expect(temperState(t2, inside.key)).toBe("angry");
  });

  it("leaves whoever is with them angry too, whether they run or not, and whoever works in the shop telling the player to leave", () => {
    const temper = newTemper();
    const react = newReact(null, ACTS);
    const runner = keyWho(false);
    // (In a shop the player has walked into: its people are the room's own, `fixed`, and what they say is read.)
    const a = person(runner, 0, 0, { partner: 900, place: 7, sheltered: true, fixed: true });
    const friend = person(900, 0.8, 0, { partner: runner, place: 7, sheltered: true, fixed: true });
    const clerk = person(901, 3, 1, { staff: true, place: 7, sheltered: true, fixed: true });
    const elsewhere = person(902, 6, 1, { staff: true, place: 8, sheltered: true, fixed: true });
    const all = [a, friend, clerk, elsewhere];
    frame(temper, react, all, at(0, 0.9, 0, -7));
    expect(temperState(temper, runner)).toBe("down");
    expect(temperState(temper, 900)).toBe("angry");
    expect(temperState(temper, 901)).toBe("angry");
    expect(temperState(temper, 902)).toBe("calm");
    // (Out on the street in front of the shop it is no business of the clerk's behind the glass.)
    const t0 = newTemper();
    const r0 = newReact(null, ACTS);
    frame(t0, r0, [person(runner, 0, 0, { place: 7 }), clerk], at(0, 0.9, 0, -7));
    expect(temperState(t0, 901)).toBe("calm");
    expect(react.said.some((s) => s.key === 900 && FRIEND_ANGRY.includes(s.text))).toBe(true);
    expect(react.said.some((s) => s.key === 901 && STAFF_ANGRY.includes(s.text))).toBe(true);
    // The friend shoves too when the player comes near them (they shoved once already as the player ran past: not again at once).
    run(SHOVE_AGAIN, temper, react, all, at(4, 4));
    run(0.5, temper, react, all, at(0.8, SHOVE_NEAR - 0.2));
    expect(react.said.some((s) => s.key === 900 && SHOVING.includes(s.text))).toBe(true);
    expect(temper.push.left).toBeGreaterThan(0);
  });
});

describe("a person walked into once too often", () => {
  it("throws the player back a little each time, and at the third time or the fourth has had enough: angry, and shoving at once", () => {
    // A key that has had enough at the third time.
    let key = 0;
    for (let k = 1; k < 500 && key === 0; k++) if (chance(k, FED_UP_AT * 13 + 5) < 0.7) key = k;
    const temper = newTemper();
    const react = newReact(null, ACTS);
    const p = person(key, 0, 0.5, { seated: false, fixed: true });
    let pushes = 0;
    for (let i = 0; i < FED_UP_AT; i++) {
      expect(temperState(temper, key)).toBe("calm");
      // Walked into: the bump is `peopleReact.ts`'s, counted here the frame after.
      frame(temper, react, [p], at(0, 0.5 - BUMP_NEAR + 0.05, 0, 3));
      frame(temper, react, [p], at(0, 0.5 - BUMP_NEAR + 0.05, 0, 0));
      if (temper.push.left > 0) pushes++;
      expect(temper.push.left).toBeGreaterThan(BUMP_PUSH - 0.03);
      expect(temper.push.tz).toBeCloseTo(-1, 6);
      run(0.6, temper, react, [p], at(0, -3));
    }
    expect(pushes).toBe(FED_UP_AT);
    expect(temperState(temper, key)).toBe("angry");
    expect(react.said.some((s) => FED_UP.includes(s.text))).toBe(true);
    // `provoke` is the same for any other cause; one who works there says what staff say.
    const t2 = newTemper();
    const r2 = newReact(null, ACTS);
    const clerk = person(5, 0, 0, { staff: true, place: 3, sheltered: true, fixed: true });
    const other = person(6, 2, 0, { staff: true, place: 3, sheltered: true, fixed: true });
    provoke(t2, r2, [clerk, other], clerk);
    expect(temperState(t2, 5)).toBe("angry");
    expect(temperState(t2, 6)).toBe("angry");
    expect(STAFF_ANGRY).toContain(r2.said.find((s) => s.key === 5)!.text);
  });
});

describe("the player's own body among the people", () => {
  const cmd = (moveX: number, moveZ: number, yaw = 0, buttons = 0): InputCommand => ({ seq: 1, moveX, moveZ, yaw, pitch: 0, buttons });
  const wish = (c: InputCommand): { x: number; z: number } => wishDirection(c.moveX, c.moveZ, c.yaw);

  it("is held out of a person: within reach of one, each frame says which way is out and how hard the player is pressed", () => {
    const temper = newTemper();
    const react = newReact();
    const p = person(1, 0, 0);
    frame(temper, react, [p], at(0, -(HOLD_NEAR + 0.1)));
    expect(temper.push.holds.length).toBe(0);
    frame(temper, react, [p], at(0, -(HOLD_NEAR - 0.02)));
    expect(temper.push.holds.length).toBe(1);
    expect(temper.push.holds[0]!.z).toBeCloseTo(-1, 9);
    expect(temper.push.holds[0]!.press).toBe(0);
    frame(temper, react, [p], at(0, -(HOLD_HARD - 0.1)));
    expect(temper.push.holds[0]!.press).toBeCloseTo(0.5, 6);
    // One of a designed room's people has a block of their own; one in a car is not held.
    frame(temper, react, [person(1, 0, 0, { fixed: true })], at(0, -0.5));
    expect(temper.push.holds.length).toBe(0);
    frame(temper, react, [p], { ...at(0, -0.5), onFoot: false });
    expect(temper.push.holds.length).toBe(0);
  });

  it("has the part of its wish that goes into a person taken out, and is pressed out of one it is deep in; any other way it goes as it wished", () => {
    const push = newPush();
    // A person straight ahead (+z of the player): out is -z.
    push.holds.push({ x: 0, z: -1, press: 0 });
    for (const yaw of [0, 0.9, -2.4]) {
      // The wish straight at them is taken whole; a wish across them is left; a wish half at them keeps its half across.
      const w0 = wish(cmd(0, 1, 0));
      const c = shapeCommand({ ...cmd(0, 0, yaw), moveX: w0.x * Math.cos(yaw) - w0.z * Math.sin(yaw), moveZ: w0.x * Math.sin(yaw) + w0.z * Math.cos(yaw) }, push);
      expect(wish(c).z).toBeLessThan(0.02);
      expect(Math.abs(wish(c).x)).toBeLessThan(0.02);
    }
    const across = shapeCommand(cmd(1, 0), push);
    expect(wish(across).x).toBeCloseTo(wish(cmd(1, 0)).x, 2);
    const away = cmd(0, -1);
    expect(shapeCommand(away, push)).toBe(away);
    // Deep in them: pressed out even with no wish at all.
    push.holds[0]!.press = 1;
    const out = shapeCommand(cmd(0, 0), push);
    expect(wish(out).z).toBeCloseTo(-HOLD_OUT, 2);
    // Nothing in the way: the command itself.
    const free = cmd(0.3, 1);
    expect(shapeCommand(free, newPush())).toBe(free);
    expect(shapeCommand(free, null)).toBe(free);
  });

  it("is thrown the way of a shove while it lasts, whatever is wished, and neither sprints nor jumps", () => {
    const push = newPush();
    push.tx = 1;
    push.tz = 0;
    push.left = 0.2;
    for (const yaw of [0, 1.1, -2.6]) {
      const c = shapeCommand(cmd(0, 1, yaw, MoveButton.Sprint | MoveButton.Jump | 64), push);
      expect(wish(c).x).toBeCloseTo(1, 1);
      expect(wish(c).z).toBeCloseTo(0, 1);
      expect(c.buttons).toBe(64);
      expect(Math.abs(c.moveX)).toBeLessThanOrEqual(1);
      expect(Math.abs(c.moveZ)).toBeLessThanOrEqual(1);
    }
  });
});
