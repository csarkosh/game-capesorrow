import "../../src/terrain.js";
import { afterEach, describe, expect, it } from "vitest";
import { COLD_DEBUG_GLOBAL, coldDebug, installColdDebug } from "../../src/game/coldOpen/coldDebug.js";
import { DIRECTOR, createDirector } from "../../src/game/coldOpen/director.js";
import { homeFor } from "../../src/game/coldOpen/home.js";
import { routeOf } from "../../src/game/coldOpen/coldSide.js";
import { fixtureTown } from "./fixtureTown.js";

/** The world seed the scene's own tests walk. */
const SEED = 20261121;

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
    const hook = coldDebug({ director: () => (ready ? director : null), player: () => (ready ? player : null), eye: () => eye, home: () => ({ x: 9, y: 2, z: 8 }), pace: () => "slow" as const, setPace: () => undefined, route: () => null });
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
    const hook = coldDebug({ director: () => director, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, pace: () => "play" as const, setPace: () => undefined, route: () => null });
    expect(hook.next()).toBe("The omen, now.");
    expect(coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, pace: () => "play" as const, setPace: () => undefined, route: () => null }).next()).toBe("The opening has not begun: no player yet.");
  });

  it("reads the way home on foot as points in walking order, a copy each time, or none where there is no home", () => {
    const pts = [0, 0, 3, 4, 6, 8];
    const hook = coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, pace: () => "play" as const, setPace: () => undefined, route: () => pts });
    const route = hook.route();
    expect(route).toEqual([{ x: 0, z: 0 }, { x: 3, z: 4 }, { x: 6, z: 8 }]);
    route[0]!.x = 99;
    route.push({ x: 1, z: 1 });
    expect(pts).toEqual([0, 0, 3, 4, 6, 8]);
    expect(hook.route()).toEqual([{ x: 0, z: 0 }, { x: 3, z: 4 }, { x: 6, z: 8 }]);
    expect(coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, pace: () => "play" as const, setPace: () => undefined, route: () => null }).route()).toEqual([]);
  });

  it("reads the route the scene's home plans, from the bar's door to the porch", () => {
    const home = homeFor(SEED)!;
    const hook = coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => home.porch, pace: () => "play" as const, setPace: () => undefined, route: () => routeOf(SEED) });
    const route = hook.route();
    expect(route.flatMap((p) => [p.x, p.z])).toEqual(home.route.pts);
    expect(Math.hypot(route[0]!.x - home.start.x, route[0]!.z - home.start.z)).toBeLessThan(20);
    expect(Math.hypot(route.at(-1)!.x - home.porch.x, route.at(-1)!.z - home.porch.z)).toBeLessThan(20);
  });

  it("is put where a tool looks for it, and taken away only by the one that put it", () => {
    const a = coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, pace: () => "play" as const, setPace: () => undefined, route: () => null });
    const b = coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, pace: () => "play" as const, setPace: () => undefined, route: () => null });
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
