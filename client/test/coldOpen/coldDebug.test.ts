import "../../src/terrain.js";
import { afterEach, describe, expect, it } from "vitest";
import { COLD_DEBUG_GLOBAL, coldDebug, installColdDebug } from "../../src/game/coldOpen/coldDebug.js";
import { DIRECTOR, createDirector, stateLine } from "../../src/game/coldOpen/director.js";
import { skylineOf } from "../../src/game/coldOpen/skyline.js";
import { homeFor, measuringRoute } from "../../src/game/coldOpen/home.js";
import { homeLight, homeLightKnob } from "../../src/game/coldOpen/creatureParts.js";
import { HOME_LIGHT } from "../../src/game/coldOpen/glow.js";
import { TITLE_LOOK } from "../../src/titleLook.js";
import { routeOf } from "../../src/game/coldOpen/coldSide.js";
import { COLD_MIX, setMix, type ColdMix } from "../../src/game/coldOpen/coldMix.js";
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
    const hook = coldDebug({ director: () => (ready ? director : null), player: () => (ready ? player : null), eye: () => eye, home: () => ({ x: 9, y: 2, z: 8 }), route: () => null });
    expect(hook.state()).toBeNull();
    ready = true;
    const seen = hook.state()!;
    expect(seen).toMatchObject({ ...director.state(), player: { x: 3, y: 1, z: 4, yaw: 0.5 }, eye: { x: 3, y: 2.6, z: 4 }, home: { x: 9, y: 2, z: 8 } });
    expect(seen.played).toBe(0);
    // What a rig needs of an appearance out of the murk: the figure's fade, whether it arrived in view, and whether it withdrew.
    expect(seen).toMatchObject({ fade: 0, inView: false, withdrew: false });
    // The scene walks at play's pace: the hook has no pace to read or set.
    expect("pace" in seen).toBe(false);
    expect("pace" in hook).toBe(false);
    expect(JSON.parse(JSON.stringify(seen))).toEqual(seen);
    // Copies: what a tool does to them reaches nothing the scene holds.
    seen.player.x = 99;
    seen.eye.y = 99;
    expect(player.x).toBe(3);
    expect(eye.y).toBe(2.6);
  });

  it("reads an appearance out of the murk as it fades in, and as it withdraws into it", () => {
    // The open fixture town, a player on the street at x = 320 facing up it, seen through a frame that sees everything.
    const director = createDirector(fixtureTown(skylineOf([])));
    const view = { eye: { x: 320, y: 1.6, z: 0 }, inFrame: () => true };
    const hook = coldDebug({ director: () => director, player: () => ({ x: 320, y: 0, z: 0, yaw: 0 }), eye: () => view.eye, home: () => null, route: () => null });
    const step = (z: number) => {
      view.eye.z = z;
      director.step({ dt: 1 / 60, playing: true, x: 320, z, yaw: 0, view });
    };
    let z = 0;
    while (director.state().appearances === 0) step(z);
    expect(hook.state()).toMatchObject({ inView: true, withdrew: false });
    expect(hook.state()!.fade).toBeLessThan(0.05);
    for (let i = 0; i < 60; i++) step(z);
    expect(hook.state()!.fade).toBeCloseTo(0.5, 1);
    // Walked at, to within its withdrawal distance (60 m for the first): withdrawing, its fade falling.
    const c = director.stage.creature!;
    while (Math.hypot(c.x - 320, c.z - z) >= DIRECTOR.withdrawWithin[0]!) step((z += 5.25 / 60));
    step((z += 5.25 / 60));
    const s = hook.state()!;
    expect(s.withdrew).toBe(true);
    expect(s.fade).toBeLessThan(1);
    expect(stateLine(s)).toContain("withdrawing");
  });

  it("says which look the running scene was made with: built unless the source says another", () => {
    const base = { director: () => createDirector(fixtureTown(), DIRECTOR), player: () => ({ x: 0, y: 0, z: 0, yaw: 0 }), eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, route: () => null };
    expect(coldDebug(base).state()!.look).toBe("built");
    for (const look of ["plain", "dry", "plaindry"] as const) expect(coldDebug({ ...base, look: () => look }).state()!.look).toBe(look);
  });

  it("brings the next beat as coldnext does, returning its line", () => {
    const director = createDirector(fixtureTown(), DIRECTOR);
    const hook = coldDebug({ director: () => director, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, route: () => null });
    expect(hook.next()).toBe("The omen, now.");
    expect(coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, route: () => null }).next()).toBe("The opening has not begun: no player yet.");
  });

  it("reads the way home on foot as points in walking order, a copy each time, or none where there is no home", () => {
    const pts = [0, 0, 3, 4, 6, 8];
    const hook = coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, route: () => pts });
    const route = hook.route();
    expect(route).toEqual([{ x: 0, z: 0 }, { x: 3, z: 4 }, { x: 6, z: 8 }]);
    route[0]!.x = 99;
    route.push({ x: 1, z: 1 });
    expect(pts).toEqual([0, 0, 3, 4, 6, 8]);
    expect(hook.route()).toEqual([{ x: 0, z: 0 }, { x: 3, z: 4 }, { x: 6, z: 8 }]);
    expect(coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, route: () => null }).route()).toEqual([]);
  });

  it("reads the route the scene's home plans, from the bar's door to the porch, its start going round what stands on its first leg", () => {
    const home = homeFor(SEED)!;
    const hook = coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => home.porch, route: () => routeOf(SEED) });
    const route = hook.route();
    expect(route.flatMap((p) => [p.x, p.z])).toEqual(measuringRoute(SEED));
    // The planned route from its first street point on (on the game's seed a car stands before the bar's door: `steppedGround.test.ts`).
    expect(route.flatMap((p) => [p.x, p.z]).slice(-(home.route.pts.length - 2))).toEqual(home.route.pts.slice(2));
    expect(Math.hypot(route[0]!.x - home.start.x, route[0]!.z - home.start.z)).toBeLessThan(20);
    expect(Math.hypot(route.at(-1)!.x - home.porch.x, route.at(-1)!.z - home.porch.z)).toBeLessThan(20);
  });

  it("reads and sets home's light by light(): the values in force, and the halation's threshold as a gain, its taps' step and the drawn frame's height", () => {
    const knob = homeLightKnob(TITLE_LOOK);
    let height: number | null = null;
    knob.frameHeight = () => height;
    const hook = coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, route: () => null, light: (v) => homeLight(knob, v) });
    const read = hook.light()!;
    expect(read).toMatchObject(HOME_LIGHT);
    expect(HOME_LIGHT).toEqual({ r: 1, g: 0.4, b: 0, gain: 3, core: 4.8, halo: 14.4, from: 200, least: 0.25, nearGain: 1.5 });
    expect(Object.keys(read).sort()).toEqual(["b", "core", "drawnGain", "drawnScale", "frameHeight", "from", "g", "gain", "halo", "least", "nearGain", "r", "tapStep", "thresholdGain"]);
    // Before a frame is drawn, the light as it is drawn from `from` out: unscaled, at its gain.
    expect([read.drawnScale, read.drawnGain]).toEqual([1, HOME_LIGHT.gain]);
    // The look's glow threshold (0.5) over this colour's glow measure (red over the rest, 0.6) and the exposure (1.0906).
    expect(read.thresholdGain).toBeCloseTo(0.5 / (0.6 * 1.090625), 6);
    expect(read.tapStep).toBeCloseTo(23.8, 1);
    expect(read.frameHeight).toBeNull();
    height = 626;
    expect(hook.light()!.frameHeight).toBe(626);
    // Set: any of the seven, the rest kept; what is not a finite number of its kind is not taken.
    const set = hook.light({ gain: 8, minSpan: 0, core: -1, halo: Number.NaN, bogus: 3 } as never)!;
    expect(set).toMatchObject({ ...HOME_LIGHT, gain: 8 });
    expect("bogus" in set || "minSpan" in set).toBe(false);
    // A copy: what a tool does to it reaches nothing.
    set.gain = 99;
    expect(hook.light()!.gain).toBe(8);
    // The threshold as a gain follows the colour.
    expect(hook.light({ r: 1, g: 1, b: 1 })!.thresholdGain).toBeCloseTo(0.5 / 1.090625, 6);
    expect(JSON.parse(JSON.stringify(hook.light()))).toEqual(hook.light());
    // Without a light to set (play's part, or none made yet), it answers null.
    expect(coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, route: () => null }).light()).toBeNull();
  });

  it("reads the scene's mix by mix(), and sets any of its numbers on the live scene, a copy each time", () => {
    const live: ColdMix = { ...COLD_MIX };
    const handed: unknown[] = [];
    const hook = coldDebug({
      director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, route: () => null,
      mix: (v) => {
        handed.push(v);
        if (v !== undefined) setMix(live, v);
        return { ...live };
      },
    });
    const read = hook.mix()!;
    expect(read).toEqual(COLD_MIX);
    read.steps = 40;
    expect(hook.mix()!.steps).toBe(COLD_MIX.steps);
    expect(hook.mix({ steps: -2, lullDrop: -9 })).toMatchObject({ steps: -2, lullDrop: -9 });
    expect(live.steps).toBe(-2);
    expect(handed).toEqual([undefined, undefined, { steps: -2, lullDrop: -9 }]);
    expect(JSON.parse(JSON.stringify(hook.mix()))).toEqual(hook.mix());
    // Without the scene's sound (a bus not yet unlocked, or play's), it answers null.
    expect(coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, route: () => null }).mix()).toBeNull();
  });

  it("hands a recording the page's sound as a stream by audio(): the same one each time, null before there is one", () => {
    const stream = { id: "heard" } as unknown as MediaStream;
    let made: MediaStream | null = null;
    const hook = coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, route: () => null, audio: () => made });
    expect(hook.audio()).toBeNull();
    made = stream;
    expect(hook.audio()).toBe(stream);
    expect(hook.audio()).toBe(hook.audio());
    expect(coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, route: () => null }).audio()).toBeNull();
  });

  it("is put where a tool looks for it, and taken away only by the one that put it", () => {
    const a = coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, route: () => null });
    const b = coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, route: () => null });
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
