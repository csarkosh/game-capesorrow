import { afterEach, describe, expect, it } from "vitest";
import { COLD_DEBUG_GLOBAL, coldDebug, installColdDebug } from "../../src/game/coldOpen/coldDebug.js";
import { DIRECTOR, createDirector } from "../../src/game/coldOpen/director.js";
import { fixtureTown } from "./fixtureTown.js";

/** `__portAshtonCold`: what a measuring tool may read of the cold open, as copies, and the one beat it may bring. */

const g = globalThis as { __portAshtonCold?: unknown };

describe("the cold open's measuring hook", () => {
  afterEach(() => {
    delete g.__portAshtonCold;
  });

  it("reads the director's state, the player, the eye and home as plain copies, or null before the scene has a player", () => {
    const director = createDirector(fixtureTown());
    const player = { x: 3, y: 1, z: 4, yaw: 0.5 };
    const eye = { x: 3, y: 2.6, z: 4 };
    let ready = false;
    const hook = coldDebug({ director: () => (ready ? director : null), player: () => (ready ? player : null), eye: () => eye, home: () => ({ x: 9, y: 2, z: 8 }), pace: () => "slow" as const, setPace: () => undefined });
    expect(hook.state()).toBeNull();
    ready = true;
    const seen = hook.state()!;
    expect(seen).toMatchObject({ ...director.state(), player: { x: 3, y: 1, z: 4, yaw: 0.5 }, eye: { x: 3, y: 2.6, z: 4 }, home: { x: 9, y: 2, z: 8 }, pace: "slow" });
    expect(seen.played).toBe(0);
    expect(JSON.parse(JSON.stringify(seen))).toEqual(seen);
    // Copies: what a tool does to them reaches nothing the scene holds.
    seen.player.x = 99;
    seen.eye.y = 99;
    expect(player.x).toBe(3);
    expect(eye.y).toBe(2.6);
  });

  it("brings the next beat as coldnext does, returning its line", () => {
    const director = createDirector(fixtureTown(), DIRECTOR);
    const hook = coldDebug({ director: () => director, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, pace: () => "play" as const, setPace: () => undefined });
    expect(hook.next()).toBe("The omen, now.");
    expect(coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, pace: () => "play" as const, setPace: () => undefined }).next()).toBe("The opening has not begun: no player yet.");
  });

  it("is put where a tool looks for it, and taken away only by the one that put it", () => {
    const a = coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, pace: () => "play" as const, setPace: () => undefined });
    const b = coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, pace: () => "play" as const, setPace: () => undefined });
    expect(COLD_DEBUG_GLOBAL).toBe("__portAshtonCold");
    const offA = installColdDebug(a);
    expect(g.__portAshtonCold).toBe(a);
    const offB = installColdDebug(b);
    offA();
    expect(g.__portAshtonCold).toBe(b);
    offB();
    expect("__portAshtonCold" in g).toBe(false);
  });
});
