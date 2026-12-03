import "../../src/terrain.js";
import { afterEach, describe, expect, it } from "vitest";
import { COLD_DEBUG_GLOBAL, coldDebug, installColdDebug, sceneLine } from "../../src/game/coldOpen/coldDebug.js";
import { createVisits } from "../../src/game/coldOpen/visits.js";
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

/** `__portAshtonCold`: what a measuring tool may read of the cold open, as copies, and the one visit it may bring. */

const g = globalThis as { __portAshtonCold?: unknown };

describe("the cold open's measuring hook", () => {
  afterEach(() => {
    delete g.__portAshtonCold;
  });

  it("reads the scene's state, the player, the eye and home as plain copies, or null before the scene has a player", () => {
    const director = createVisits(fixtureTown());
    const player = { x: 3, y: 1, z: 4, yaw: 0.5 };
    const eye = { x: 3, y: 2.6, z: 4 };
    let ready = false;
    const hook = coldDebug({ director: () => (ready ? director : null), player: () => (ready ? player : null), eye: () => eye, home: () => ({ x: 9, y: 2, z: 8 }), route: () => null });
    expect(hook.state()).toBeNull();
    ready = true;
    const seen = hook.state()!;
    const { phase, ...rest } = director.state();
    expect(seen).toMatchObject({ ...rest, phase: "walk", step: phase, creature: null, player: { x: 3, y: 1, z: 4, yaw: 0.5 }, eye: { x: 3, y: 2.6, z: 4 }, home: { x: 9, y: 2, z: 8 } });
    expect(seen.played).toBe(0);
    expect(seen).toMatchObject({ visits: 0, on: null, distance: null, fade: 0 });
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

  it("reads the visits as they come, by its phase: the walk before the first, the visits, the last's hold, then the catch; and the creature where it stands", () => {
    // The open fixture town, a player on the street at x = 320 facing up it.
    const director = createVisits(fixtureTown(skylineOf([])));
    const view = { eye: { x: 320, y: 1.6, z: 0 }, inFrame: () => true };
    let caught = false;
    const hook = coldDebug({ director: () => director, caught: () => caught, player: () => ({ x: 320, y: 0, z: 0, yaw: 0 }), eye: () => view.eye, home: () => null, route: () => null });
    const step = (): void => {
      for (const b of director.step({ dt: 1 / 60, playing: true, x: 320, z: 0, yaw: 0, view })) if (b.kind === "catch") caught = true;
    };
    step();
    expect(hook.state()).toMatchObject({ phase: "walk", visits: 0, creature: null });
    const said: string[] = [];
    for (let n = 1; n <= 7; n++) {
      said.push(hook.next());
      step();
      const s = hook.state()!;
      // The last's hold is a phase of its own: the finale's build plays under it.
      expect(s.phase, `visit ${n}`).toBe(n === 7 ? "hold" : "visits");
      expect(s.visits, `visit ${n}`).toBe(n);
      expect(s.on, `visit ${n}`).toBe(n);
      expect(s.creature, `visit ${n}`).not.toBeNull();
      expect(s.creature!.y).toBe(director.stage.creature!.y);
      expect(Math.hypot(s.creature!.x - 320, s.creature!.z)).toBeCloseTo(s.distance!, 9);
    }
    expect(said).toEqual(["Visit 1, now.", "Visit 2, now.", "Visit 3, now.", "Visit 4, now.", "Visit 5, now.", "Visit 6, now.", "Visit 7, now."]);
    expect(hook.state()!.step).toBe("hold");
    expect(sceneLine(director.state())).toContain("held");
    expect(hook.next()).toBe("The catch, now.");
    step();
    expect(caught).toBe(true);
    expect(hook.state()).toMatchObject({ phase: "caught", step: "caught" });
    // The creature stays where the last visit stood, into the finale.
    expect(hook.state()!.creature).not.toBeNull();
    expect(hook.next()).toBe("It has caught them already.");
  });

  it("says which look the running scene was made with: built unless the source says another", () => {
    const base = { director: () => createVisits(fixtureTown()), player: () => ({ x: 0, y: 0, z: 0, yaw: 0 }), eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, route: () => null };
    expect(coldDebug(base).state()!.look).toBe("built");
    for (const look of ["plain", "dry", "plaindry"] as const) expect(coldDebug({ ...base, look: () => look }).state()!.look).toBe(look);
  });

  it("brings the next visit as coldnext does, returning its line", () => {
    const director = createVisits(fixtureTown());
    const hook = coldDebug({ director: () => director, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, route: () => null });
    expect(hook.next()).toBe("Visit 1, now.");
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
    expect(HOME_LIGHT).toEqual({ r: 1, g: 0.4, b: 0, gain: 3.6, core: 9.6, halo: 28.8, from: 200, least: 0.25, nearGain: 1.5 });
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
