import { WORLD_OPEN_HZ } from "@csarkosh/engine/game/ambientAudio";
import { describe, expect, it } from "vitest";
import { BREATH_HELD_DB, BREATH_HOLD_TAU, COLD_MIX, creakDb, dbGain, gutterLevel } from "../../src/game/coldOpen/coldMix.js";
import { useSliceClock } from "../../src/game/coldOpen/renderSlices.js";
import { COLD_JOBS, CREAK_RUNGS, OMEN_CREAK_AT, PAN_LAW, coldSound, coldSoundOf, resumeOnGesture, type ColdFeed } from "../../src/game/coldOpen/coldSound.js";
import { renderBreath } from "../../src/game/coldOpen/sound/breath.js";
import { RISER_LENGTH } from "../../src/game/coldOpen/sound/sting.js";
import { stepLength } from "../../src/game/coldOpen/sound/steps.js";
import { SNAP_WET } from "../../src/game/coldOpen/sound/snap.js";
import { gameSound } from "../../src/game/sound.js";
import { coldGameSound } from "../../src/game/coldOpen/coldBus.js";
import { DIRECTOR } from "../../src/game/coldOpen/director.js";
import { afterEach, vi } from "vitest";
import { reaches } from "../car/fakeAudio.js";
import { SceneContext, next, sceneHost, type SceneNode } from "./sceneAudio.js";

/** The scene's sounds on the engine's bus: what each beat and each frame of the player's own movement plays, through which nodes. */

const DT = 1 / 60;

function rig(prepare = true) {
  const bus = sceneHost();
  const s = coldSound();
  s.side.unlocked(bus.host);
  s.api.coldStart();
  // Each job rendered whole, as the scene's render queue does a slice a frame.
  if (prepare) for (const job of COLD_JOBS) while (s.api.coldPrepare(job) === "again");
  const feed: ColdFeed = { dt: DT, playing: true, x: 0, z: 0, yaw: 0, grounded: true };
  /** Frames for `seconds` at `speed` m/s along +z (the facing), the context's clock moving with them. */
  const run = (seconds: number, speed = 5.25, playing = true): void => {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      bus.ctx.now += DT;
      feed.playing = playing;
      if (playing) feed.z += speed * DT;
      s.api.coldFrame(feed);
    }
  };
  return { ...bus, s, api: s.api, feed, run };
}

const sources = (ctx: SceneContext): SceneNode[] => ctx.nodesOf("source");
/** The gain a source feeds first. */
const gainOf = (src: SceneNode): SceneNode => next(src, "gain")!;
const convolverOf = (ctx: SceneContext): SceneNode => ctx.nodesOf("convolver")[0]!;
/** The step sources: what reaches the street's echo. */
const stepSources = (ctx: SceneContext): SceneNode[] => sources(ctx).filter((s) => reaches(s, convolverOf(ctx)));
/** The creak's sources: through a low-pass of their own. */
const creakSources = (ctx: SceneContext): SceneNode[] => sources(ctx).filter((s) => next(s, "filter") !== undefined);
/** The panner after a level: through the mono downmix that feeds it. */
const panAfter = (level: SceneNode): SceneNode => next(next(level, "gain")!, "panner")!;
/** The loops' hold: the gain every loop goes through on the way to the scene's own out, and nothing else does. */
const loopsOf = (ctx: SceneContext, scene: SceneNode): SceneNode =>
  ctx.nodesOf("gain").find((g) => g !== scene && !g.outputs.has(scene) && sources(ctx).some((s) => s.loop && reaches(s, g)) && !sources(ctx).some((s) => !s.loop && reaches(s, g)) && sources(ctx).filter((s) => s.loop).every((s) => reaches(s, g)))!;

describe("the scene's sound", () => {
  it("is inert before the unlock, and builds nothing on the bus until the scene starts it", () => {
    const s = coldSound();
    s.api.coldStart();
    for (const job of COLD_JOBS) expect(s.api.coldPrepare(job)).toBe(false);
    s.api.coldFrame({ dt: DT, playing: true, x: 0, z: 0, yaw: 0, grounded: true });
    s.api.coldBeat({ kind: "sting" });
    expect(s.api.coldUnlocked()).toBe(false);
    expect(s.api.coldMaster()).toBeNull();
    s.side.disposed();
    // Unlocked on a session that is not the scene's: not a node is made.
    const bus = sceneHost();
    const before = bus.ctx.nodes.length;
    const other = coldSound();
    other.side.unlocked(bus.host);
    expect(other.api.coldUnlocked()).toBe(false);
    for (const job of COLD_JOBS) expect(other.api.coldPrepare(job)).toBe(false);
    other.api.coldFrame({ dt: DT, playing: true, x: 0, z: 0, yaw: 0, grounded: true });
    expect(bus.ctx.nodes.length).toBe(before);
    expect(bus.ctx.buffers).toEqual([]);
  });

  it("is worn by the cold open's bus beside the game's own sounds, made only when the scene starts it; play's bus does not wear it", () => {
    // Play's sound is the car's, the room's and the motif's, as before the scene had a sound.
    const play = gameSound();
    expect(coldSoundOf(play.api)).toBeNull();
    play.side.disposed();
    const whole = coldGameSound();
    for (const key of Object.keys(gameSound().api)) expect(typeof (whole.api as Record<string, unknown>)[key], key).toBe("function");
    const api = coldSoundOf(whole.api);
    expect(api).not.toBeNull();
    const bus = sceneHost();
    const before = bus.ctx.nodes.length;
    whole.side.unlocked(bus.host);
    // The car's and the room's voices are made at the unlock, as on main; none of the scene's.
    expect(bus.ctx.nodesOf("convolver")).toEqual([]);
    expect(bus.ctx.nodesOf("panner")).toEqual([]);
    const made = bus.ctx.nodes.length - before;
    api!.coldStart();
    expect(bus.ctx.nodes.length - before).toBeGreaterThan(made);
    expect(bus.ctx.nodesOf("convolver").length).toBe(1);
    whole.side.disposed();
    // Something without it wears none.
    expect(coldSoundOf({ motif() {} })).toBeNull();
  });

  it("renders a creak for the omen and for each of the director's rungs, at its nearness", () => {
    expect(CREAK_RUNGS.map((r) => r.at)).toEqual([OMEN_CREAK_AT, ...DIRECTOR.ladder]);
    expect(CREAK_RUNGS.map((r) => r.variant)).toEqual([0, 1, 2, 3, 4, 0]);
  });

  it("renders each job once, at the context's rate, and only when asked", () => {
    const { ctx, s, api } = rig(false);
    let charged = 0;
    expect(ctx.buffers).toEqual([]);
    expect(api.coldReady("stepsWalk")).toBe(false);
    // A slice a call, the last saying it is done: on a clock that charges for its samples, so that there are several.
    useSliceClock({ now: () => charged, charge: (samples) => void (charged += samples * 0.001) });
    let did = api.coldPrepare("stepsWalk");
    while (did === "again") {
      expect(ctx.buffers.length).toBeLessThan(16);
      did = api.coldPrepare("stepsWalk");
    }
    useSliceClock(null);
    expect(did).toBe(true);
    expect(ctx.buffers.length).toBe(16);
    expect(ctx.buffers.every((b) => b.sampleRate === 8_000)).toBe(true);
    expect(api.coldPrepare("stepsWalk")).toBe(false);
    expect(api.coldReady("stepsWalk")).toBe(true);
    for (const job of COLD_JOBS) while (api.coldPrepare(job) === "again");
    // 16 walk + 16 sprint steps, the echo's response, two breaths, the gutter, six creaks, the hit, and the scare's tear, crackle,
    // swell and roar, and its bright swell, crack, air and shriek, and the blast held after it; and each dry snap (the wet creak is not rendered).
    expect(ctx.buffers.length).toBe(16 + 16 + 1 + 2 + 1 + 6 + 1 + 1 + 3 + 4 + 1 + SNAP_WET);
    s.side.disposed();
  });

  it("plays the steps dry on the scene's bus and through the street's echo: a convolver unnormalised, fed a mono send", () => {
    const { ctx, scene, world, master, run } = rig();
    const conv = convolverOf(ctx);
    expect(conv.normalize).toBe(false);
    expect(conv.buffer).not.toBeNull();
    const send = ctx.nodesOf("gain").find((g) => g.outputs.has(conv))!;
    expect(send.channelCount).toBe(1);
    expect(send.channelCountMode).toBe("explicit");
    expect(reaches(conv, scene)).toBe(true);
    run(2);
    const steps = stepSources(ctx);
    expect(steps.length).toBeGreaterThan(5);
    for (const s of steps) {
      expect(reaches(s, scene)).toBe(true);
      expect(reaches(s, world)).toBe(false);
      expect(s.started).toBe(1);
    }
    // The page's volume and mute: through the scene's bus, which the engine hangs under its master; nothing of the steps' skips it.
    for (const s of steps) expect(reaches(s, master)).toBe(false);
  });

  it("steps from the walked path by the stride, with the sprint's samples at a sprint's speed, and none standing", () => {
    const walked = rig();
    walked.run(10, 5.25);
    expect(stepSources(walked.ctx).length).toBeGreaterThanOrEqual(41);
    expect(stepSources(walked.ctx).length).toBeLessThanOrEqual(42);
    const walkLen = stepLength(0, 8_000);
    expect(stepSources(walked.ctx).every((s) => (s.buffer as { length: number }).length === walkLen)).toBe(true);
    const sprinted = rig();
    sprinted.run(10, 7);
    const sprintLen = stepLength(1, 8_000);
    expect(stepSources(sprinted.ctx).slice(5).every((s) => (s.buffer as { length: number }).length === sprintLen)).toBe(true);
    const stood = rig();
    stood.run(5, 0);
    expect(stepSources(stood.ctx)).toEqual([]);
  });

  it("breathes settled from the start, low, and crossfades to the frightened breath over about 2 s at the first visit, never both at full, and never settles again", () => {
    const { ctx, api, run } = rig();
    const settledLen = renderBreath("settled", 8_000).left.length;
    const loops = sources(ctx).filter((s) => s.loop);
    const settled = loops.find((s) => (s.buffer as { length: number }).length === settledLen)!;
    const frightened = loops.find((s) => s !== settled && next(s, "gain") !== undefined && !reaches(s, ctx.nodesOf("panner")[0]!))!;
    expect(settled.started).toBe(1);
    expect(frightened.started).toBe(1);
    run(1);
    expect(gainOf(settled).gain.target()).toBeCloseTo(dbGain(COLD_MIX.breathSettled), 6);
    expect(gainOf(frightened).gain.target()).toBeCloseTo(0, 6);
    api.coldBeat({ kind: "visit", n: 1, x: 0, y: 0, z: 110, head: { x: 0, y: 9.6, z: 110 }, distance: 110, turn: 1 });
    run(COLD_MIX.breathFade / 2);
    const s = gainOf(settled).gain.target() / dbGain(COLD_MIX.breathSettled);
    const f = gainOf(frightened).gain.target() / dbGain(COLD_MIX.breathFrightened);
    expect(s).toBeCloseTo(Math.SQRT1_2, 1);
    expect(f).toBeCloseTo(Math.SQRT1_2, 1);
    expect(s * s + f * f).toBeCloseTo(1, 1);
    run(COLD_MIX.breathFade);
    expect(gainOf(settled).gain.target()).toBeCloseTo(0, 6);
    expect(gainOf(frightened).gain.target()).toBeCloseTo(dbGain(COLD_MIX.breathFrightened), 6);
    // A later visit does not start it again, and from the first to the end the breath is the frightened one: never the settled again.
    for (let n = 2; n <= 7; n++) {
      api.coldBeat({ kind: "visit", n, x: 0, y: 0, z: 200, head: { x: 0, y: 9.6, z: 200 }, distance: 80, turn: 1 });
      api.coldBeat({ kind: "voice", n });
      if (n < 7) api.coldBeat({ kind: "leave", n, how: "cut" });
      run(3);
      expect(gainOf(settled).gain.target(), `visit ${n}`).toBeCloseTo(0, 6);
      expect(gainOf(frightened).gain.target(), `visit ${n}`).toBeCloseTo(dbGain(COLD_MIX.breathFrightened), 6);
    }
  });

  it("lifts the breath's level and pace a little while sprinting", () => {
    const { ctx, run } = rig();
    const breathBus = (src: SceneNode) => next(gainOf(src), "gain")!;
    const loop = sources(ctx).find((s) => s.loop && reaches(s, ctx.nodesOf("panner")[0]!) === false)!;
    run(2, 5.25);
    expect(breathBus(loop).gain.target()).toBeCloseTo(1, 3);
    expect(loop.playbackRate.target()).toBeCloseTo(1, 3);
    run(2, 7);
    expect(breathBus(loop).gain.target()).toBeCloseTo(dbGain(COLD_MIX.breathSprint), 3);
    expect(loop.playbackRate.target()).toBeCloseTo(COLD_MIX.breathPace, 3);
    expect(COLD_MIX.breathPace).toBeGreaterThan(1);
    expect(COLD_MIX.breathPace).toBeLessThan(1.15);
  });

  it("holds her breath when asked, down by BREATH_HELD_DB within its quick edge and at once, and lets it go when the time is up", () => {
    const { ctx, api, run } = rig();
    const breathBus = (src: SceneNode) => next(gainOf(src), "gain")!;
    const loop = sources(ctx).find((s) => s.loop && reaches(s, ctx.nodesOf("panner")[0]!) === false)!;
    run(1);
    expect(breathBus(loop).gain.target()).toBeCloseTo(1, 6);
    api.coldHoldBreath(2);
    // Down from the very call (the voice may come in this frame), within its edge.
    const at = ctx.now;
    expect(breathBus(loop).gain.target(at + 5 * BREATH_HOLD_TAU)).toBeCloseTo(dbGain(BREATH_HELD_DB), 2);
    expect(BREATH_HOLD_TAU).toBeLessThanOrEqual(0.02);
    run(1.5);
    expect(breathBus(loop).gain.target()).toBeCloseTo(dbGain(BREATH_HELD_DB), 6);
    run(1);
    expect(breathBus(loop).gain.target()).toBeCloseTo(1, 6);
  });

  it("creaks at the first visit, far off, at its place, following the player's turn; no later visit creaks", () => {
    const { ctx, api, feed, run } = rig();
    api.coldBeat({ kind: "visit", n: 1, x: -80, y: 0, z: 75, head: { x: -80, y: 9.6, z: 75 }, distance: 110, turn: 1.2 });
    run(DT);
    const first = creakSources(ctx)[0]!;
    // The render at the first visit's distance.
    expect(CREAK_RUNGS[1]!.at).toBe(110);
    const pan = panAfter(next(next(first, "filter")!, "gain")!);
    expect(pan.pan.target()).toBeLessThan(-0.5);
    // The player turns round: the creak goes to the other ear.
    feed.yaw = Math.PI;
    run(DT);
    expect(pan.pan.target()).toBeGreaterThan(0.5);
    feed.yaw = 0;
    for (let n = 2; n <= 7; n++) api.coldBeat({ kind: "visit", n, x: 0, y: 0, z: 85, head: { x: 0, y: 9.6, z: 85 }, distance: 80, turn: 1 });
    run(4);
    expect(creakSources(ctx).length).toBe(1);
  });

  it("runs the gutter from its place by the bar, fading as the player runs off, to nothing by 40 m", () => {
    const { ctx, api, feed, run } = rig();
    api.coldGutterAt(-3, -2);
    run(DT, 0);
    const gutter = sources(ctx).find((s) => s.loop && reaches(s, ctx.nodesOf("panner")[0]!))!;
    expect(gutter).toBeDefined();
    const gain = gainOf(gutter);
    expect(gain.gain.target()).toBeCloseTo(gutterLevel(Math.hypot(3, 2), COLD_MIX), 6);
    expect(panAfter(gain).pan.target()).toBeLessThan(0);
    run(2, 5.25);
    expect(gain.gain.target()).toBeCloseTo(gutterLevel(Math.hypot(3, feed.z + 2), COLD_MIX), 6);
    run(6, 5.25);
    expect(gain.gain.target()).toBe(0);
  });

  it("holds the loops down within 100 ms when the scene is paused, triggers nothing, and brings them back with play", () => {
    const { ctx, scene, run } = rig();
    run(1);
    const loops = loopsOf(ctx, scene);
    const last = () => loops.gain.calls.at(-1)!;
    expect(last().value).toBe(1);
    const steps = stepSources(ctx).length;
    run(1, 5.25, false);
    expect(last().value).toBe(0);
    // A time constant that is 99 % there within 100 ms.
    expect(last().kind).toBe("target");
    expect(last().constant! * 4.6).toBeLessThanOrEqual(0.1);
    expect(stepSources(ctx).length).toBe(steps);
    run(1);
    expect(last().value).toBe(1);
    expect(stepSources(ctx).length).toBeGreaterThan(steps);
  });

  it("holds the loops down under the opening's cover, before play begins", () => {
    const { ctx, scene, run } = rig();
    run(1, 0, false);
    const loops = loopsOf(ctx, scene);
    expect(loops.gain.target()).toBe(0);
  });

  it("takes the rain down 6 dB from its standing level and the steps' echo off over about 0.8 s in the lull, leaves the breath, and opens the world at the scene's end", () => {
    const { ctx, api, muffles, run } = rig();
    run(1);
    const conv = convolverOf(ctx);
    const send = ctx.nodesOf("gain").find((g) => g.outputs.has(conv))!;
    const breathLoop = sources(ctx).find((s) => s.loop && !reaches(s, ctx.nodesOf("panner")[0]!))!;
    const breathBefore = gainOf(breathLoop).gain.target();
    // The world stands where the scene holds it: asked once, at the first frame.
    expect(muffles).toEqual([[COLD_MIX.worldLowpassHz, COLD_MIX.worldShare]]);
    api.coldBeat({ kind: "lull" });
    const at = ctx.now;
    const frames = muffles.length;
    run(COLD_MIX.lullFade / 2);
    // One ask a frame at most, never two fighting.
    expect(muffles.length - frames).toBeLessThanOrEqual(Math.round(COLD_MIX.lullFade / 2 / DT));
    const mid = muffles.at(-1)!;
    expect(mid[0]).toBe(COLD_MIX.worldLowpassHz);
    expect(mid[1]).toBeLessThan(COLD_MIX.worldShare);
    expect(mid[1]).toBeGreaterThan(COLD_MIX.worldShare * dbGain(COLD_MIX.lullDrop));
    run(COLD_MIX.lullFade);
    expect(muffles.at(-1)![0]).toBe(COLD_MIX.worldLowpassHz);
    expect(muffles.at(-1)![1]).toBe(COLD_MIX.worldShare * dbGain(COLD_MIX.lullDrop));
    // Once there, it is asked no more.
    const asked = muffles.length;
    run(1);
    expect(muffles.length).toBe(asked);
    // The echo's send is off by the fade's end; the breath is as it was.
    expect(send.gain.target(at + COLD_MIX.lullFade)).toBe(0);
    expect(send.gain.target(at)).toBe(1);
    expect(gainOf(breathLoop).gain.target()).toBeCloseTo(breathBefore, 6);
    api.coldEnd();
    expect(muffles.at(-1)).toEqual([WORLD_OPEN_HZ, 1]);
  });

  it("stands the world's beds lower and duller from the scene's first frame, and opens them fully at its end", () => {
    const { api, muffles, run } = rig();
    expect(muffles).toEqual([]);
    run(DT, 0, false);
    expect(muffles).toEqual([[COLD_MIX.worldLowpassHz, COLD_MIX.worldShare]]);
    expect(COLD_MIX.worldShare).toBe(0.5);
    expect(COLD_MIX.worldLowpassHz).toBe(5000);
    run(2);
    expect(muffles.length).toBe(1);
    api.coldEnd();
    expect(muffles.at(-1)).toEqual([WORLD_OPEN_HZ, 1]);
  });

  it("sets the world's standing level and low-pass from the knob, and the lull falls from the new level", () => {
    const { api, muffles, run } = rig();
    run(DT);
    api.coldMix({ worldShare: 0.3, worldLowpassHz: 3000 });
    run(DT);
    expect(muffles.at(-1)).toEqual([3000, 0.3]);
    api.coldBeat({ kind: "lull" });
    run(COLD_MIX.lullFade + 0.1);
    expect(muffles.at(-1)![0]).toBe(3000);
    expect(muffles.at(-1)![1]).toBeCloseTo(0.3 * dbGain(COLD_MIX.lullDrop), 12);
    // A share out of reason is held to one: the world never louder than it stands outside the scene.
    expect(api.coldMix({ worldShare: 4 }).worldShare).toBe(1);
  });

  it("plays no riser at the catch: the bright swell is the riser now (the riser's samples are not rendered)", () => {
    const { ctx, api } = rig();
    ctx.now = 50;
    api.coldBeat({ kind: "catch", x: 0, z: 0 });
    expect(sources(ctx).filter((s) => s.startedAt !== null && !s.loop)).toEqual([]);
    expect(ctx.buffers.some((b) => b.length === Math.round(RISER_LENGTH * 8_000))).toBe(false);
  });

  it("strikes the hit on the cut, at once, on the master beside the scene, and cuts everything else within 30 ms", () => {
    const { ctx, scene, master, api, run } = rig();
    api.coldGutterAt(0, 3);
    run(1);
    api.coldBeat({ kind: "visit", n: 1, x: 0, y: 0, z: 110, head: { x: 0, y: 9.6, z: 110 }, distance: 110, turn: 1 });
    run(0.2);
    const at = ctx.now;
    // What is sounding now: the loops, and the one-shots not yet run out.
    const playing = sources(ctx).filter((s) => s.started > 0 && s.stoppedAt === null && (s.loop || s.startedAt! + (s.buffer as { length: number }).length / 8_000 > at));
    expect(playing.length).toBeGreaterThan(3);
    api.coldBeat({ kind: "sting" });
    const hit = sources(ctx).at(-1)!;
    expect(hit.startedAt).toBe(at);
    expect(reaches(hit, master)).toBe(true);
    expect(reaches(hit, scene)).toBe(false);
    for (const s of playing) {
      expect(s.stoppedAt).not.toBeNull();
      expect(s.stoppedAt!).toBeLessThanOrEqual(at + COLD_MIX.cut + 1e-9);
    }
    expect(COLD_MIX.cut).toBeLessThanOrEqual(0.03);
    // The scene's own bus is down by the cut.
    const out = ctx.nodesOf("gain").find((g) => g.outputs.has(scene))!;
    expect(out.gain.target(at + COLD_MIX.cut)).toBe(0);
    // Nothing is triggered after it.
    const made = sources(ctx).length;
    run(2, 7);
    api.coldBeat({ kind: "visit", n: 2, x: 0, y: 0, z: 80, head: { x: 0, y: 9.6, z: 80 }, distance: 80, turn: 1 });
    expect(sources(ctx).length).toBe(made);
  });

  it("skips a sound whose samples are not rendered when its beat comes: nothing is rendered on the beat", () => {
    const { ctx, api, run } = rig(false);
    while (api.coldPrepare("echo") === "again");
    const rendered = ctx.buffers.length;
    api.coldBeat({ kind: "visit", n: 1, x: 0, y: 0, z: 110, head: { x: 0, y: 9.6, z: 110 }, distance: 110, turn: 1 });
    api.coldBeat({ kind: "catch", x: 0, z: 0 });
    api.coldBeat({ kind: "sting" });
    run(1);
    expect(ctx.buffers.length).toBe(rendered);
    expect(sources(ctx)).toEqual([]);
  });

  it("reads its mix, and sets any of its numbers on the live scene", () => {
    const { ctx, api, feed, run } = rig();
    expect(api.coldMix()).toEqual({ ...COLD_MIX });
    const read = api.coldMix();
    read.steps = 99;
    expect(api.coldMix().steps).toBe(COLD_MIX.steps);
    const after = api.coldMix({ steps: -1, creak110: -20 });
    expect(after.steps).toBe(-1);
    run(1);
    const stepsBus = ctx.nodesOf("gain").find((g) => stepSources(ctx).some((s) => s.outputs.has(g)))!;
    expect(stepsBus.gain.target()).toBeCloseTo(dbGain(-1), 6);
    api.coldBeat({ kind: "visit", n: 1, x: 0, y: 0, z: 115, head: { x: 0, y: 9.6, z: 115 }, distance: 110, turn: 1 });
    run(DT);
    const creak = creakSources(ctx)[0]!;
    expect(next(next(creak, "filter")!, "gain")!.gain.target()).toBeCloseTo(dbGain(creakDb(115 - feed.z, api.coldMix())), 6);
    expect(creakDb(110, api.coldMix())).toBeCloseTo(-20, 1);
    // The record itself is not changed.
    expect(COLD_MIX.steps).toBe(-7);
  });

  it("lets go of what plays when the bus goes, and gives its master for the measuring hook's stream", () => {
    const { ctx, master, s, api, run } = rig();
    expect(api.coldMaster()).toBe(master);
    run(1);
    const loops = sources(ctx).filter((x) => x.loop);
    s.side.disposed();
    for (const l of loops) expect(l.stopped).toBe(1);
    expect(api.coldMaster()).toBeNull();
  });
});

describe("the scene's sound, placed", () => {
  it("feeds each panner mono, at the pan law's 3 dB, so a sound at the side carries the same power as one ahead", () => {
    const { ctx, api, run } = rig();
    api.coldGutterAt(-3, -2);
    api.coldBeat({ kind: "visit", n: 1, x: 40, y: 0, z: 100, head: { x: 40, y: 9.6, z: 100 }, distance: 110, turn: 1 });
    run(DT);
    const panners = ctx.nodesOf("panner");
    expect(panners.length).toBe(2);
    for (const pan of panners) {
      const before = ctx.nodes.filter((n) => n.outputs.has(pan)) as SceneNode[];
      expect(before.length).toBe(1);
      expect(before[0]!.kind).toBe("gain");
      expect(before[0]!.channelCount).toBe(1);
      expect(before[0]!.channelCountMode).toBe("explicit");
      expect(before[0]!.gain.target()).toBeCloseTo(PAN_LAW, 9);
    }
    // The mono panner's equal-power law, made unity per ear at the centre as the levels were measured.
    expect(PAN_LAW).toBeCloseTo(Math.SQRT2, 9);
  });

  it("writes the creak's level, darkness and side only when they move, and the gutter's side not at all while it is silent", () => {
    const { ctx, api, feed, run } = rig();
    api.coldGutterAt(0, -5);
    api.coldBeat({ kind: "visit", n: 1, x: 30, y: 0, z: 100, head: { x: 30, y: 9.6, z: 100 }, distance: 105, turn: 1 });
    run(DT, 0);
    const creak = creakSources(ctx)[0]!;
    const filter = next(creak, "filter")!;
    const level = next(filter, "gain")!;
    const pan = panAfter(level);
    const counts = () => [level.gain.calls.length, filter.frequency.calls.length, pan.pan.calls.length];
    const still = counts();
    run(1, 0);
    expect(counts()).toEqual(still);
    feed.yaw = 0.5;
    run(DT, 0);
    expect(pan.pan.calls.length).toBe(still[2]! + 1);
    // The gutter out of hearing: its side is not written as the player turns.
    const gutter = sources(ctx).find((s) => s.loop && reaches(s, ctx.nodesOf("panner")[0]!))!;
    const gutterPan = panAfter(gainOf(gutter));
    run(6, 7);
    expect(gainOf(gutter).gain.target()).toBe(0);
    const written = gutterPan.pan.calls.length;
    for (const yaw of [1, 2, 3, -1]) {
      feed.yaw = yaw;
      run(DT, 0);
    }
    expect(gutterPan.pan.calls.length).toBe(written);
  });
});

describe("letting a suspended context run on a gesture", () => {
  const listeners = new Map<string, () => void>();
  afterEach(() => {
    listeners.clear();
    vi.unstubAllGlobals();
  });
  const stub = (): void => {
    vi.stubGlobal("addEventListener", (type: string, fn: () => void) => void listeners.set(type, fn));
    vi.stubGlobal("removeEventListener", (type: string, fn: () => void) => {
      if (listeners.get(type) === fn) listeners.delete(type);
    });
  };
  /** A context held suspended, whose resumes answer as the test says, and which says when its state changes. */
  const held = (answers: ("reject" | "stay" | "run")[]) => {
    const ctx = new SceneContext();
    ctx.state = "suspended";
    const changes: (() => void)[] = [];
    let asked = 0;
    Object.assign(ctx, {
      addEventListener: (type: string, fn: () => void) => void (type === "statechange" && changes.push(fn)),
      removeEventListener: (type: string, fn: () => void) => {
        const i = changes.indexOf(fn);
        if (type === "statechange" && i >= 0) changes.splice(i, 1);
      },
      resume: () => {
        const a = answers[asked++] ?? "stay";
        if (a === "reject") return Promise.reject(new Error("not allowed"));
        if (a === "run") ctx.state = "running";
        return Promise.resolve();
      },
    });
    return { ctx, changes, asked: () => asked };
  };
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
  };

  it("keeps listening on a key, a click and a touch until the context runs: a refused resume, then one that takes", async () => {
    stub();
    const unhandled: unknown[] = [];
    const catcher = (e: unknown): void => void unhandled.push(e);
    process.on("unhandledRejection", catcher);
    try {
      const { ctx, asked } = held(["reject", "run"]);
      resumeOnGesture(ctx as unknown as BaseAudioContext);
      expect([...listeners.keys()].sort()).toEqual(["keydown", "pointerdown", "touchend"]);
      listeners.get("keydown")!();
      await settle();
      expect(asked()).toBe(1);
      expect(ctx.state).toBe("suspended");
      expect(listeners.size).toBe(3);
      listeners.get("pointerdown")!();
      await settle();
      expect(ctx.state).toBe("running");
      expect(listeners.size).toBe(0);
      await new Promise((r) => setTimeout(r, 0));
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", catcher);
    }
  });

  it("keeps listening where a resume resolves but leaves the context suspended", async () => {
    stub();
    const { ctx, asked } = held(["stay", "stay", "run"]);
    resumeOnGesture(ctx as unknown as BaseAudioContext);
    listeners.get("keydown")!();
    await settle();
    expect(listeners.size).toBe(3);
    listeners.get("touchend")!();
    await settle();
    expect(listeners.size).toBe(3);
    listeners.get("keydown")!();
    await settle();
    expect(asked()).toBe(3);
    expect(listeners.size).toBe(0);
  });

  it("stops listening when the context comes to run by another road, or when it is let go", async () => {
    stub();
    const a = held([]);
    resumeOnGesture(a.ctx as unknown as BaseAudioContext);
    a.ctx.state = "running";
    for (const fn of [...a.changes]) fn();
    expect(listeners.size).toBe(0);
    expect(a.changes).toEqual([]);
    const b = held([]);
    const off = resumeOnGesture(b.ctx as unknown as BaseAudioContext);
    expect(listeners.size).toBe(3);
    off();
    expect(listeners.size).toBe(0);
    expect(b.changes).toEqual([]);
    // A context already running needs nothing.
    const c = new SceneContext();
    resumeOnGesture(c as unknown as BaseAudioContext);
    expect(listeners.size).toBe(0);
  });

  it("takes its listeners away with the scene's sound when the bus goes", () => {
    stub();
    const bus = sceneHost();
    bus.ctx.state = "suspended";
    const s = coldSound();
    s.side.unlocked(bus.host);
    s.api.coldStart();
    expect(listeners.size).toBe(3);
    s.side.disposed();
    expect(listeners.size).toBe(0);
  });
});

describe("the creature's voice on the scene's bus", () => {
  /** A decoded line: one channel of a second. */
  const line = (ctx: SceneContext): AudioBuffer => ctx.createBuffer(1, 8_000, 8_000) as unknown as AudioBuffer;

  it("plays the creature's line on the scene's own bus at its level, eases it to another within 20 ms, and cuts it at once", () => {
    const { ctx, api, scene } = rig();
    const before = sources(ctx).length;
    api.coldVoice(line(ctx), 0.4);
    const src = sources(ctx).slice(before)[0]!;
    expect(src.startedAt).toBe(ctx.now);
    expect(reaches(src, scene)).toBe(true);
    const gain = next(src, "gain")!;
    expect(gain.gain.target()).toBeCloseTo(0.4, 9);
    api.coldVoiceTo(0.1);
    expect(gain.gain.target(ctx.now + 0.02)).toBeCloseTo(0.1, 2);
    api.coldVoiceCut();
    expect(src.stoppedAt).not.toBeNull();
    expect((src.stoppedAt as number) - ctx.now).toBeLessThanOrEqual(0.01);
    // A new line cuts the one before.
    api.coldVoice(line(ctx), 0.5);
    const a = sources(ctx).at(-1)!;
    api.coldVoice(line(ctx), 0.5);
    expect(a.stoppedAt).not.toBeNull();
  });

  it("plays nothing after the catch or the scene's end, and stops the line under way at either", () => {
    const { ctx, api } = rig();
    api.coldVoice(line(ctx), 0.4);
    const src = sources(ctx).at(-1)!;
    api.coldBeat({ kind: "catch", x: 0, z: 0 });
    expect(src.stoppedAt).not.toBeNull();
    const n = sources(ctx).length;
    api.coldVoice(line(ctx), 0.4);
    expect(sources(ctx).length).toBe(n);
    const other = rig();
    other.api.coldEnd();
    const m = sources(other.ctx).length;
    other.api.coldVoice(line(other.ctx), 0.4);
    expect(sources(other.ctx).length).toBe(m);
  });
});
