import { describe, expect, it } from "vitest";
import { CATCH_BLACK_MS, CATCH_SILENCE_MS, CATCH_STRIKE_MS, CATCH_SWELL_MS } from "../../src/game/coldOpen/coldCatch.js";
import { coldDebug } from "../../src/game/coldOpen/coldDebug.js";
import { COLD_MIX, FINISH_CEILING_DB, FINISH_SPAN, dbGain, finishCurve, motifLevel, swellLevel } from "../../src/game/coldOpen/coldMix.js";
import { ROAR_NOTCH, coldScore } from "../../src/game/coldOpen/coldScore.js";
import { COLD_JOBS, EDGE_TAUS, PAN_LAW, coldSound, type ColdFeed } from "../../src/game/coldOpen/coldSound.js";
import { motifScore, type MotifVariant } from "../../src/game/coldOpen/motif.js";
import { DIRECTOR } from "../../src/game/coldOpen/director.js";
import { renderMotif } from "../../src/game/coldOpen/motifVoice.js";
import { CRACKLE_LENGTH, renderCrackle } from "../../src/game/coldOpen/sound/crackle.js";
import { ROAR_LENGTH, renderRoar } from "../../src/game/coldOpen/sound/roar.js";
import { ZIP_LENGTH, renderZip } from "../../src/game/coldOpen/sound/zip.js";
import { CRACK_LENGTH } from "../../src/game/coldOpen/sound/crack.js";
import { renderAir } from "../../src/game/coldOpen/sound/air.js";
import { renderShriek } from "../../src/game/coldOpen/sound/shriek.js";
import { BLAST_FADES_AT, BLAST_JOIN, BLAST_LENGTH } from "../../src/game/coldOpen/sound/blast.js";
import { cardRise } from "../../src/game/coldOpen/coldPageAudio.js";
import { renderStrings } from "../../src/game/coldOpen/sound/strings.js";
import { RISER_LENGTH, renderHit } from "../../src/game/coldOpen/sound/sting.js";
import { SWELL_LOOP, renderSwell } from "../../src/game/coldOpen/sound/swell.js";
import { renderTear } from "../../src/game/coldOpen/sound/tear.js";
import { renderBreath } from "../../src/game/coldOpen/sound/breath.js";
import { CREAK_VARIANTS, renderCreak } from "../../src/game/coldOpen/sound/creak.js";
import { streetEcho } from "../../src/game/coldOpen/sound/echo.js";
import { renderGutter } from "../../src/game/coldOpen/sound/gutter.js";
import { STEP_VARIANTS, renderStep } from "../../src/game/coldOpen/sound/steps.js";
import { createScarePlayer } from "../../src/game/scare/player.js";
import { SCARE_FPS } from "../../src/game/scare/score.js";
import { reaches } from "../car/fakeAudio.js";
import { highPass, tick } from "../../src/game/coldOpen/sound/dsp.js";
import { db, mono, peakOf, rmsOf, voicing } from "./sound/measure.js";
import { RUNS, finishOf, frameAt, onsetOf, shapeBy, stageOf, type Finish } from "./finish.js";
import { next, sceneHost, type SceneNode } from "./sceneAudio.js";

/** The scare's sound in the scene: the swell, the crackle, the duck, the roar, driven by the real player on the cold open's score. */

const RATE = 8_000;
const STRIKE = CATCH_STRIKE_MS / 1000;
/** The catch's swell, then its silence, before the sting (s). */
const SWELL = CATCH_SWELL_MS / 1000;
const SILENCE = CATCH_SILENCE_MS / 1000;
/** The scene's whole bus in the silence. */
const DEPTH = dbGain(COLD_MIX.silence);
/** The most that can sound under the silence over its own 0.39 s, dBFS RMS at full volume (the test that measures it says what). */
const SILENCE_HONEST = -57.5;

function rig(o: { calm?: boolean; prepare?: boolean } = {}) {
  const bus = sceneHost();
  const s = coldSound();
  s.side.unlocked(bus.host);
  s.api.coldStart();
  // Each job rendered whole, as the scene's render queue does a slice a frame.
  if (o.prepare !== false) for (const job of COLD_JOBS) while (s.api.coldPrepare(job) === "again");
  const api = s.api;
  /** The scare's clock: seconds played. */
  let t = 0;
  /** Every duck the player told, in order. */
  const ducks: number[] = [];
  const player = createScarePlayer({
    score: coldScore,
    calm: () => o.calm === true,
    clock: () => t,
    layers: { show: () => undefined, clear: () => undefined },
    sounds: { tear: (l) => api.coldTear(l), crackle: (l) => api.coldCrackle(l) },
    duck: (d, holdFor) => {
      ducks.push(d);
      api.coldDuck(d, holdFor);
    },
    gains: { roar: (l, cut) => api.coldRoar(l, cut) },
    gainPlans: { roar: (steps) => api.coldRoarPlan(steps) },
  });
  const feed: ColdFeed = { dt: 1 / 60, playing: true, x: 0, z: 0, yaw: 0, grounded: true };
  /** One screen frame of `dt` seconds, as the side runs it: the scene's sound fed, then the scare's frame. */
  const frame = (dt = 1 / 60, playing = true): void => {
    bus.ctx.now += dt;
    if (playing) t += dt;
    feed.dt = dt;
    feed.playing = playing;
    api.coldFrame(feed);
    player.frame();
  };
  /** Time passing with no screen frame (a stall). */
  const stall = (seconds: number): void => {
    bus.ctx.now += seconds;
    t += seconds;
  };
  const frames = (seconds: number, fps = 60, playing = true): void => {
    for (let k = 0; k < Math.round(seconds * fps); k++) frame(1 / fps, playing);
  };
  /** The lull, as the side hears it: the scene's beat, the swell where the scare plays its full variant, and the build. */
  const lull = (): void => {
    api.coldBeat({ kind: "lull" });
    if (o.calm !== true) api.coldSwell();
    player.anchor("lull");
  };
  /** The catch's beat, the sting expected, and, where the scare plays its full variant, the bright swell asked for (as the side does). */
  const catchBegins = (): void => {
    api.coldBeat({ kind: "catch", why: "turned", x: 0, z: 0 });
    player.expect("sting", STRIKE);
    if (o.calm !== true) api.coldZip();
  };
  /** The sting, in the catch's one callback: the finish's first frame, then the beat (the hit, and the roar where the finish plays). */
  const sting = (): void => {
    player.anchor("sting");
    api.coldBeat(o.calm === true ? { kind: "sting", finish: true, calm: true } : { kind: "sting", finish: true });
  };
  const sources = (): SceneNode[] => bus.ctx.nodesOf("source");
  const ofLength = (seconds: number): SceneNode[] => sources().filter((x) => (x.buffer as { length: number } | null)?.length === Math.round(seconds * RATE));
  return { ...bus, api, player, feed, frame, frames, stall, ducks, lull, catchBegins, sting, sources, ofLength, clock: () => t, release: () => player.release(), dispose: () => s.side.disposed() };
}

const swellOf = (r: ReturnType<typeof rig>): SceneNode | undefined => r.ofLength(SWELL_LOOP).find((x) => x.loop);
/** The sources of a buffer whose samples are a render's (the roar, the air and the shriek are all a second long). */
const playing = (r: ReturnType<typeof rig>, of: { left: Float32Array }): SceneNode[] =>
  r.ofLength(ROAR_LENGTH).filter((x) => {
    const ch = (x.buffer as { channels: Float32Array[] }).channels[0]!;
    return [101, 1999, 4321, 7001].every((i) => ch[i] === of.left[i]);
  });
const AT_RATE = { roar: renderRoar(RATE), air: renderAir(RATE), shriek: renderShriek(RATE) };
const roarsOf = (r: ReturnType<typeof rig>): SceneNode[] => playing(r, AT_RATE.roar);
/** The sources of the blast held (its buffer's own length). */
const blastsOf = (r: ReturnType<typeof rig>): SceneNode[] => r.ofLength(BLAST_LENGTH);
const airsOf = (r: ReturnType<typeof rig>): SceneNode[] => playing(r, AT_RATE.air);
const shrieksOf = (r: ReturnType<typeof rig>): SceneNode[] => playing(r, AT_RATE.shriek);
/**
 * The roar's hold for pause (between its source and the finish's shaper) and the finish's level (after the shaper, before the master):
 * the roar's source, its hold, the shaper's input, the shaper, the level.
 */
const roarChain = (r: ReturnType<typeof rig>): { level: SceneNode; hold: SceneNode } => {
  const hold = next(roarsOf(r)[0]!, "gain")!;
  const shaper = r.ctx.nodesOf("shaper")[0]!;
  return { level: next(shaper, "gain")!, hold };
};

describe("the swell", () => {
  it("is driven from the lull's clock: nothing for two seconds, then its level rising to its peak at the end of a full lull's strike", () => {
    const r = rig();
    r.frames(1);
    r.lull();
    const swell = swellOf(r)!;
    expect(swell).toBeDefined();
    expect(swell.started).toBe(1);
    const gain = next(swell, "gain")!;
    // Under the loops' hold (so a pause holds it), on the scene's own bus.
    expect(reaches(gain, r.scene)).toBe(true);
    expect(reaches(gain, r.master)).toBe(false);
    let lullT = 0;
    const seen: number[] = [];
    for (let k = 0; k < 4 * 60; k++) {
      r.frame();
      lullT += 1 / 60;
      seen.push(gain.gain.target());
      expect(gain.gain.target(), `${lullT.toFixed(3)} s`).toBeCloseTo(swellLevel(lullT, null, COLD_MIX), 9);
    }
    expect(seen.slice(0, 119).every((v) => v === 0)).toBe(true);
    r.catchBegins();
    const caught = lullT;
    const silenceAt = r.ctx.now + SWELL;
    // Through the catch's swell: its law, to its peak at the silence.
    while (r.ctx.now + 1 / 60 < silenceAt - 1e-9) {
      r.frame();
      lullT += 1 / 60;
      expect(gain.gain.target(), `${lullT.toFixed(3)} s`).toBeCloseTo(swellLevel(lullT, caught, COLD_MIX), 9);
    }
    expect(swellLevel(caught + SWELL, caught, COLD_MIX)).toBeCloseTo(dbGain(COLD_MIX.swellPeak), 9);
    // Cut there, on the audio clock, within the silence's edge, and never written over nothing again before the sting.
    const cut = gain.gain.calls.find((c) => c.value === 0 && Math.abs(c.at - silenceAt) < 1e-9)!;
    expect(cut).toBeDefined();
    expect(cut.constant! * EDGE_TAUS).toBeLessThanOrEqual(COLD_MIX.silenceEdge + 1e-12);
    r.frames(SILENCE);
    for (const c of gain.gain.calls) if (c.at >= silenceAt - 1e-9) expect(c.value, `${c.at}`).toBe(0);
    for (let t = silenceAt; t < silenceAt + SILENCE; t += 0.001) expect(gain.gain.target(t)).toBe(0);
  });

  it("never clicks: its level eased on a short time constant, each frame's step a small share of its peak, from silence at its start", () => {
    const r = rig();
    r.lull();
    const gain = next(swellOf(r)!, "gain")!;
    r.frames(4);
    r.catchBegins();
    // Before the silence (whose cut is its own: the swell's end, tested with the silence).
    const silenceAt = r.ctx.now + SWELL;
    r.frames(STRIKE);
    const calls = gain.gain.calls.filter((c) => c.at < silenceAt - 1e-9);
    expect(calls.length).toBeGreaterThan(100);
    let was = 0;
    for (const c of calls) {
      expect(c.kind).toBe("target");
      expect(c.constant!).toBeLessThanOrEqual(0.02);
      expect(Math.abs(c.value - was)).toBeLessThan(0.05 * dbGain(COLD_MIX.swellPeak));
      was = c.value;
    }
    // Made at nothing: the source started under a gain of 0, before its level was ever asked for.
    expect(gain.gain.value).toBe(0);
  });

  it("takes the catch's swell (320 ms) the rest of the way when the catch comes early, and is the swell's rise alone before two seconds; cut at the silence", () => {
    for (const at of [3, 1]) {
      const r = rig();
      r.lull();
      const gain = next(swellOf(r)!, "gain")!;
      r.frames(at);
      r.catchBegins();
      const silenceAt = r.ctx.now + SWELL;
      r.frames(SWELL - 1 / 60);
      r.frame(silenceAt - 1e-6 - r.ctx.now);
      expect(gain.gain.target(), `${at}`).toBeCloseTo(dbGain(COLD_MIX.swellPeak), 4);
      r.frames(SILENCE / 2);
      expect(gain.gain.target(), `${at}`).toBe(0);
    }
  });

  it("stands still in a pause: its clock does not run, the loops' hold takes it down, and it goes on where it was", () => {
    const r = rig();
    r.lull();
    const gain = next(swellOf(r)!, "gain")!;
    r.frames(3);
    const level = gain.gain.target();
    // The loops' hold: between the swell's level and the scene's own bus.
    const hold = r.ctx.nodesOf("gain").find((g) => g !== gain && g !== r.scene && reaches(gain, g) && !g.outputs.has(r.scene) && reaches(g, r.scene))!;
    r.frames(2, 60, false);
    expect(gain.gain.target()).toBe(level);
    expect(hold.gain.target()).toBe(0);
    expect(hold.gain.calls.at(-1)!.constant! * 4.6).toBeLessThanOrEqual(0.1);
    r.frames(1 / 60);
    expect(gain.gain.target()).toBeCloseTo(swellLevel(3 + 1 / 60, null, COLD_MIX), 9);
    expect(hold.gain.target()).toBe(1);
  });

  it("is cut with the scene's bus on the sting, and is not played where the scare is calm (the side does not ask for it)", () => {
    const r = rig();
    r.lull();
    r.frames(4);
    r.catchBegins();
    r.frames(STRIKE);
    const at = r.ctx.now;
    r.sting();
    expect(swellOf(r)!.stoppedAt!).toBeLessThanOrEqual(at + COLD_MIX.cut + 1e-9);
    const calm = rig({ calm: true });
    calm.lull();
    calm.frames(4);
    expect(swellOf(calm)).toBeUndefined();
  });
});

describe("the crackle", () => {
  for (const fps of [60, 15]) {
    it(`plays on each glimpse of the build and nowhere else, at the frame's level, with the frame's tear (${fps} frames a second)`, () => {
      const r = rig();
      r.frames(0.5);
      const lullAt = r.ctx.now;
      r.lull();
      r.frames(3.7, fps);
      const crackles = r.ofLength(CRACKLE_LENGTH);
      const build = coldScore().full[0]!;
      const glimpses: number[] = [];
      for (let f = 0; f < build.end; f++) if ((build.looks[f]?.clip ?? -1) >= 0) glimpses.push(f);
      expect(crackles.length).toBe(glimpses.length);
      crackles.forEach((c, k) => {
        const f = glimpses[k]!;
        // Started on the screen frame that passed its frame.
        expect(c.startedAt!, `${f}`).toBeGreaterThanOrEqual(lullAt + f / SCARE_FPS - 1e-9);
        expect(c.startedAt!, `${f}`).toBeLessThanOrEqual(lullAt + (f + 1) / SCARE_FPS + 1 / fps + 1e-9);
        // At the frame's level times the mix's, levelled exactly as the burst's ceiling levels it with the tear started with it.
        const level = build.looks[f]!.sounds[1]!.level;
        const tear = r.ofLength(0.045).find((x) => x.startedAt === c.startedAt)!;
        const tearLevel = level * dbGain(COLD_MIX.tear), crackleLevel = level * dbGain(COLD_MIX.crackle);
        const tearPeak = peakOf(renderTear(RATE)), cracklePeak = peakOf(renderCrackle(RATE));
        const crackleGain = next(c, "gain")!.gain.value, tearGain = next(tear, "gain")!.gain.value;
        if (fps === 60) {
          const levelled = Math.min(1, dbGain(COLD_MIX.burst) / (tearLevel * tearPeak + crackleLevel * cracklePeak));
          expect(crackleGain, `${f}`).toBeCloseTo(crackleLevel * levelled, 9);
          expect(tearGain, `${f}`).toBeCloseTo(tearLevel * levelled, 9);
        } else {
          // A screen frame that passes two red frames plays one tear at the later (louder) one's level: the pair levelled together.
          expect(crackleGain / dbGain(COLD_MIX.crackle), `${f}`).toBeLessThanOrEqual((tearGain / dbGain(COLD_MIX.tear)) * (1 + 1e-9));
          expect(crackleGain * cracklePeak + tearGain * tearPeak, `${f}`).toBeLessThanOrEqual(dbGain(COLD_MIX.burst) + 1e-9);
          expect(crackleGain, `${f}`).toBeLessThanOrEqual(crackleLevel + 1e-12);
        }
        expect(reaches(c, r.scene)).toBe(true);
      });
      // Every red frame its tear: 19; at 15 frames a second two red frames passed by one screen frame are one tear, never two at once.
      if (fps === 60) expect(r.ofLength(0.045).length).toBe(19);
      else {
        expect(r.ofLength(0.045).length).toBeGreaterThanOrEqual(15);
        expect(r.ofLength(0.045).length).toBeLessThanOrEqual(19);
        const starts = r.ofLength(0.045).map((x) => x.startedAt!);
        expect(new Set(starts).size).toBe(starts.length);
      }
    });
  }
});

describe("the silence", () => {
  /**
   * What the silence is held to, from a catch at `catchAt` to a sting that came at `stungAt` (both on the audio clock): the scene's whole
   * bus whole through the catch's swell (no hole, no clear), taken down to `silence` at the swell's end within the silence's edge, and
   * nothing written over that from then to the sting, every half millisecond; every one-shot of the scene's started from then is under it.
   */
  const holds = (r: ReturnType<typeof rig>, catchAt: number, stungAt: number, label: string, wholeTo = catchAt + SWELL): void => {
    const silenceAt = catchAt + SWELL;
    for (let t = catchAt + 0.0005; t < Math.min(wholeTo, silenceAt) - 1e-6; t += 0.0005) expect(r.scene.gain.target(t), `${label}: in the swell at ${(t - silenceAt).toFixed(4)}`).toBe(1);
    const down = r.scene.gain.calls.filter((c) => Math.abs(c.at - silenceAt) < 1e-9 && c.value === DEPTH);
    expect(down.length, `${label}: down at the silence`).toBeGreaterThan(0);
    for (const c of down) expect([c.kind, c.constant! * EDGE_TAUS <= COLD_MIX.silenceEdge + 1e-12], label).toEqual(["target", true]);
    for (const c of r.scene.gain.calls) if (c.at >= silenceAt - 1e-9) expect(c.value, `${label}: a write at ${(c.at - silenceAt).toFixed(4)} into the silence`).toBeLessThanOrEqual(DEPTH);
    for (let t = silenceAt; t <= stungAt + 1e-9; t += 0.0005) expect(r.scene.gain.target(t), `${label}: ${(t - silenceAt).toFixed(4)} into the silence`).toBeLessThanOrEqual(DEPTH);
    for (const x of r.sources()) if (x.startedAt !== null && x.startedAt >= silenceAt && x.startedAt < stungAt - 1e-9) expect(reaches(x, r.scene), `${label}: a sound at ${x.startedAt}`).toBe(true);
  };
  /**
   * A catch `catchAt` seconds into the lull, screen frames at `fps` from it offset by `phase` of a frame, along a `path`: steady; a pause
   * across the silence's start (the audio clock runs on, the scare's stands); a stall across it (no screen frame); the audio clock ahead
   * of the scare's (a paused frame early in the swell); the scare let go inside the silence where its score had ducked (its let-go gives
   * the bus back whole: `coldDuck(1, 0)`); a duck (a score's, through the hook) asked just before the silence and running into it, then
   * a partial and a whole one inside it; or the hook's mix changed in the swell (the duck's depth, the silence's edge) and inside the
   * silence (its depth), then a whole duck. The last three reach the code that writes the scene's gain after the catch. The sting when the
   * scare's clock reaches the strike's end, as the catch's own timer would.
   */
  type Path = "steady" | "paused" | "stalled" | "ahead" | "released" | "ducked" | "mixed";
  const run = (catchAt: number, fps: number, phase: number, path: Path, calm = false): { r: ReturnType<typeof rig>; catchAt: number; stungAt: number; wholeTo: number } => {
    const r = rig({ calm });
    r.frames(0.3, fps);
    r.lull();
    r.frames(catchAt, fps);
    r.catchBegins();
    const at = r.ctx.now;
    const stingT = r.clock() + STRIKE;
    const silenceAt = at + SWELL;
    r.frame(phase / fps);
    if (path === "ahead") r.frame(0.24, false);
    let done = false;
    let stage = 0;
    let wholeTo = silenceAt;
    while (r.clock() + 1 / fps < stingT - 1e-9) {
      if (!done && path === "paused" && r.ctx.now >= silenceAt - 0.05) {
        r.frames(0.3, fps, false);
        done = true;
      } else if (!done && path === "stalled" && r.ctx.now >= silenceAt - 0.1) {
        r.stall(0.3);
        done = true;
      } else if (!done && path === "released" && r.ctx.now >= silenceAt + 0.1) {
        r.release();
        r.api.coldDuck(1, 0);
        done = true;
      } else if (path === "ducked" && stage === 0 && r.ctx.now >= silenceAt - 0.04) {
        wholeTo = r.ctx.now;
        r.api.coldDuck(0.5, 0.05);
        stage = 1;
      } else if (path === "ducked" && stage === 1 && r.ctx.now >= silenceAt + 0.05) {
        r.api.coldDuck(0.3, 0.02);
        stage = 2;
      } else if (path === "ducked" && stage === 2 && r.ctx.now >= silenceAt + 0.15) {
        r.api.coldDuck(1, 0);
        stage = 3;
      } else if (path === "mixed" && stage === 0 && r.ctx.now >= at + 0.1 && r.ctx.now < silenceAt) {
        r.api.coldMix({ duck: -30, silenceEdge: 0.008 });
        stage = 1;
      } else if (path === "mixed" && stage <= 1 && r.ctx.now >= silenceAt + 0.05) {
        r.api.coldMix({ silence: -40 });
        r.api.coldDuck(0.5, 0.02);
        stage = 2;
      } else if (path === "mixed" && stage === 2 && r.ctx.now >= silenceAt + 0.12) {
        r.api.coldDuck(1, 0);
        stage = 3;
      } else r.frame(1 / fps);
    }
    r.frame(Math.max(0, stingT - r.clock()));
    const stungAt = r.ctx.now;
    r.sting();
    r.frames(0.2, fps);
    return { r, catchAt: at, stungAt, wholeTo };
  };

  for (const fps of [60, 30, 20, 15]) {
    for (const path of ["steady", "paused", "stalled", "ahead", "released", "ducked", "mixed"] as const) {
      it(`holds the scene's whole bus down from the swell's end to the sting, and nothing raises it (${fps} frames a second, ${path}; a catch at 1.0, 2.0, 2.6, 3.3 and 4.0 s of the lull, at three phases)`, () => {
        for (const catchAt of [1.0, 2.0, 2.6, 3.3, 4.0]) {
          for (const phase of [0, 0.37, 0.71]) {
            const { r, catchAt: at, stungAt, wholeTo } = run(catchAt, fps, phase, path);
            holds(r, at, stungAt, `${catchAt} s, phase ${phase}`, wholeTo);
          }
        }
      });
    }
  }

  it("holds under the calm variant too: the silence, then the hit", () => {
    for (const fps of [60, 15]) {
      const { r, catchAt, stungAt } = run(2.6, fps, 0.37, "steady", true);
      holds(r, catchAt, stungAt, `calm ${fps}`);
    }
  });

  it(`is about 38 dB under the scene, reached within about 12 ms; over its own 0.39 s what can still sound under it is at most ${SILENCE_HONEST} dBFS RMS at full volume (a creak ringing is cut at its start)`, () => {
    expect(COLD_MIX.silence).toBeCloseTo(-38.4, 9);
    expect(DEPTH).toBeCloseTo(0.012, 3);
    expect(COLD_MIX.silenceEdge).toBe(0.012);
    expect([CATCH_SWELL_MS, CATCH_SILENCE_MS]).toEqual([320, 450]);
    // Each sound by its loudest 0.39 s (the stretch the target's silence is measured over: -0.42 to -0.03 s), the mono sum's RMS, added in
    // power as unrelated sounds add, at the mix's level, under the silence's depth:
    // - the lull's beds (the rain, measured in the scene's mix at -38.4 dBFS RMS);
    // - both breaths at a sprint's lift (the player is held, so this is more than is there);
    // - the build's tear and crackle at their loudest, a pair every two frames, unlevelled (a catch early in the lull);
    // - the gutter at its downpipe;
    // - the loudest step at a sprint begun just before the silence (its whole length in the stretch);
    // and not a creak: one still ringing at the silence's start is cut there on its own, and none starts after the catch (the creak's
    // loudest 0.39 s, -17.6 dBFS at 32 m, would put it at about -54). The low swell, the chord and the bright swell are cut there too.
    const rate = 48_000, w = Math.round(0.39 * rate);
    const power = (...dbs: number[]): number => 10 * Math.log10(dbs.reduce((a, x) => a + Math.pow(10, x / 10), 0));
    const loudest = (x: { left: Float32Array; right: Float32Array }, mix: number): number => {
      const m = mono({ ...x, sampleRate: rate });
      let best = 0;
      for (let from = 0; from + w <= m.length; from += Math.round(0.01 * rate)) best = Math.max(best, rmsOf(m, from, from + w));
      return db(best * dbGain(mix));
    };
    /** A short sound's energy spread over the stretch (it starts and ends in it). */
    const inStretch = (x: { left: Float32Array; right: Float32Array }, mix: number, times = 1): number => {
      const m = mono({ ...x, sampleRate: rate });
      let e = 0;
      for (const v of m) e += v * v;
      return 10 * Math.log10(Math.max((times * e) / w, 1e-30)) + mix;
    };
    const breaths = power(loudest(renderBreath("settled", rate), COLD_MIX.breathSettled), loudest(renderBreath("frightened", rate), COLD_MIX.breathFrightened)) + COLD_MIX.breathSprint;
    const ticks = power(inStretch(renderTear(rate), COLD_MIX.tear, 6), inStretch(renderCrackle(rate), COLD_MIX.crackle, 6));
    const gutter = loudest(renderGutter(rate), COLD_MIX.gutter) + db(PAN_LAW);
    let step = -300;
    for (let v = 0; v < STEP_VARIANTS; v++) step = Math.max(step, inStretch(renderStep({ variant: v, foot: "left", weight: 1 }, rate), COLD_MIX.steps));
    const under = power(-38.4, breaths, ticks, gutter, step) + COLD_MIX.silence;
    const say = `breaths ${breaths.toFixed(1)}, ticks ${ticks.toFixed(1)}, gutter ${gutter.toFixed(1)}, step ${step.toFixed(1)}: ${under.toFixed(1)} under the silence`;
    expect(under, say).toBeLessThanOrEqual(SILENCE_HONEST);
    // Held as the catch holds the player (no sprint's lift, no step): the rain, the frightened breath, the ticks and the gutter, at most
    // -60.
    const held = power(-38.4, loudest(renderBreath("frightened", rate), COLD_MIX.breathFrightened), ticks, gutter) + COLD_MIX.silence;
    expect(held, `held: ${held.toFixed(1)}`).toBeLessThanOrEqual(-60);
    // A single sound still ringing that could put it over about -55 is cut at the silence's start: the creak (the test below).
    const creak = Math.max(...Array.from({ length: CREAK_VARIANTS }, (_, v) => loudest(renderCreak({ variant: v, nearness: 1 }, rate), COLD_MIX.creak32))) + db(PAN_LAW);
    expect(creak + COLD_MIX.silence, `a creak at 32 m ${creak.toFixed(1)}`).toBeGreaterThan(-58);
  });

  it("never raises a hole deeper than itself that runs on into it (a score handed the hook may duck)", () => {
    const r = rig();
    r.api.coldMix({ duck: -60 });
    r.catchBegins();
    const silenceAt = r.ctx.now + SWELL;
    r.frames(SWELL - 0.02);
    // A hole of the mix's deepest asked 20 ms before the silence, held for 100 ms: into it.
    r.api.coldDuck(0, 0.1);
    const downAt = r.ctx.now;
    r.frames(0.05);
    r.api.coldDuck(1, 0);
    r.frames(SILENCE);
    for (const c of r.scene.gain.calls) if (c.at >= downAt) expect(c.value, `${(c.at - silenceAt).toFixed(4)}`).toBeLessThanOrEqual(dbGain(-60) + 1e-12);
  });

  it("gives the bus back whole where the scene is let go inside it, and holds it where only the scare is", () => {
    for (const out of ["end", "disposed", "release"] as const) {
      const r = rig();
      r.catchBegins();
      const silenceAt = r.ctx.now + SWELL;
      r.frames(SWELL + 0.1);
      expect(r.scene.gain.target(), out).toBe(DEPTH);
      if (out === "release") r.release();
      else if (out === "end") r.api.coldEnd();
      else r.dispose();
      expect(r.scene.gain.target(), out).toBe(out === "release" ? DEPTH : 1);
      if (out === "release") for (const c of r.scene.gain.calls) if (c.at >= silenceAt) expect(c.value).toBeLessThanOrEqual(DEPTH);
    }
  });

  it("is the only thing that takes the bus down before the sting: the black warnings are silent, with no hole and no tear", () => {
    const r = rig();
    r.frames(0.2);
    r.catchBegins();
    r.frames(STRIKE);
    r.sting();
    // No tear (the crack is the finish's, 45 ms too, on the master).
    expect(r.ofLength(0.045).filter((x) => reaches(x, r.scene))).toEqual([]);
    expect(r.ducks).toEqual([]);
    expect(r.scene.gain.calls.map((c) => c.value)).toEqual([1, DEPTH]);
  });
});

describe("the catch's swell, cut off", () => {
  it("is the bright swell from the catch, on the scene's own bus at the mix's level, ending exactly where the silence begins", () => {
    const r = rig();
    r.frames(0.5);
    r.catchBegins();
    const at = r.ctx.now;
    expect(ZIP_LENGTH).toBe(SWELL);
    const [zip, more] = r.ofLength(ZIP_LENGTH);
    expect(more).toBeUndefined();
    expect(zip!.startedAt).toBe(at);
    expect(zip!.startOffset).toBe(0);
    expect(zip!.startedAt! + (zip!.buffer as { length: number }).length / RATE).toBeCloseTo(at + SWELL, 9);
    expect(Array.from((zip!.buffer as { channels: Float32Array[] }).channels[0]!)).toEqual(Array.from(renderZip(RATE, SWELL).left));
    expect(next(zip!, "gain")!.gain.value).toBeCloseTo(dbGain(COLD_MIX.zip), 12);
    expect(reaches(zip!, r.scene)).toBe(true);
    expect(reaches(zip!, r.master)).toBe(false);
  });

  it("asked for a frame after the catch, still ends where the silence begins (started part way into its samples); never after it, never twice", () => {
    const r = rig();
    r.api.coldBeat({ kind: "catch", why: "turned", x: 0, z: 0 });
    const at = r.ctx.now;
    r.frame(0.05);
    r.api.coldZip();
    r.api.coldZip();
    const zips = r.ofLength(ZIP_LENGTH);
    expect(zips.length).toBe(1);
    expect(zips[0]!.startedAt).toBe(r.ctx.now);
    expect(zips[0]!.startOffset).toBeCloseTo(0.05, 9);
    const late = rig();
    late.api.coldBeat({ kind: "catch", why: "turned", x: 0, z: 0 });
    late.frame(SWELL + 0.01);
    late.api.coldZip();
    expect(late.ofLength(ZIP_LENGTH)).toEqual([]);
    // With no catch, nothing.
    const none = rig();
    none.api.coldZip();
    expect(none.ofLength(ZIP_LENGTH)).toEqual([]);
    void at;
  });

  it("is taken away over a few milliseconds on every way out inside the swell, and stopped", () => {
    for (const out of ["end", "disposed"] as const) {
      const r = rig();
      r.catchBegins();
      r.frames(0.1);
      const now = r.ctx.now;
      const [zip] = r.ofLength(ZIP_LENGTH);
      const gain = next(zip!, "gain")!;
      if (out === "end") r.api.coldEnd();
      else r.dispose();
      expect(gain.gain.calls.at(-1)!.value, out).toBe(0);
      expect(gain.gain.calls.at(-1)!.constant! * EDGE_TAUS, out).toBeLessThanOrEqual(COLD_MIX.roarEdge + 1e-12);
      expect(zip!.stoppedAt!, out).toBeCloseTo(now + 2 * COLD_MIX.roarEdge, 12);
    }
  });

  it("cuts a creak still ringing at the silence, and starts none after the catch (the omen's too)", () => {
    const r = rig();
    r.api.coldBeat({ kind: "appearance", n: 5, x: 0, y: 0, z: 32, distance: 32 });
    r.frames(0.2);
    const creak = r.sources().filter((x) => next(x, "filter") !== undefined);
    expect(creak.length).toBe(1);
    // An omen whose creak would come 0.5 s after the catch, in the silence.
    r.api.coldBeat({ kind: "omen", x: 0, z: 100 });
    r.frames(COLD_MIX.creakAfterOmen - 0.5);
    r.catchBegins();
    const silenceAt = r.ctx.now + SWELL;
    r.api.coldBeat({ kind: "appearance", n: 5, x: 0, y: 0, z: 32, distance: 32 });
    r.frames(STRIKE);
    // Its level to nothing at the silence within its edge, never written over nothing after, and its source stopped two edges on.
    const level = next(next(creak[0]!, "filter")!, "gain")!;
    for (const c of level.gain.calls) if (c.at >= silenceAt - 1e-9) expect(c.value).toBe(0);
    expect(level.gain.target(silenceAt)).toBe(0);
    expect(creak[0]!.stoppedAt!).toBeCloseTo(silenceAt + 2 * COLD_MIX.silenceEdge, 9);
    expect(r.sources().filter((x) => next(x, "filter") !== undefined).length).toBe(1);
  });

  it("plays no riser (the bright swell is the riser now), and cuts the low swell at the silence, on the audio clock, within its edge", () => {
    const r = rig();
    r.lull();
    r.frames(3);
    r.catchBegins();
    const at = r.ctx.now, silenceAt = at + SWELL;
    expect((COLD_JOBS as readonly string[]).includes("riser")).toBe(false);
    expect(r.ofLength(RISER_LENGTH)).toEqual([]);
    r.frames(STRIKE);
    expect(r.ofLength(RISER_LENGTH)).toEqual([]);
    const swell = next(swellOf(r)!, "gain")!;
    for (let t = silenceAt; t < at + STRIKE; t += 0.001) expect(swell.gain.target(t)).toBe(0);
  });
});

/** The finish's end (its held black's first frame) and the blast's end on the card's beat, frames from the sting. */
const FINISH_END = 57;
const ENDS = FINISH_END + (CATCH_BLACK_MS / 1000) * SCARE_FPS;

describe("the roar's gain on the audio clock", () => {
  const full = dbGain(COLD_MIX.roar);
  /** Full but the notch, through the patterned stretch and the black, to the blast's end on the card's beat (frame 105), then nothing. */
  const scored = (f: number): number => (f < 18 ? 1 : f < 21 ? ROAR_NOTCH : f < ENDS ? 1 : 0);
  /** The finish's level, frame by frame of the finish from `from` on, as the audio clock has it (half a frame into each), from `at`. */
  const asScored = (r: ReturnType<typeof rig>, at: number, from: number, label: string): void => {
    const { level } = roarChain(r);
    for (let f = from; f <= ENDS + 6; f++) expect(level.gain.target(at + (f - from + 0.5) / SCARE_FPS), `${label}: frame ${f}`).toBeCloseTo(scored(f) * full, 12);
  };
  const toSting = (r: ReturnType<typeof rig>): number => {
    r.catchBegins();
    r.frames(STRIKE);
    const at = r.ctx.now;
    r.sting();
    return at;
  };

  for (const fps of [60, 30, 20, 15]) {
    it(`is scheduled for the whole finish at the sting, each run at its frame's time (${fps} frames a second)`, () => {
      const r = rig();
      const stingAt = toSting(r);
      asScored(r, stingAt, 0, "at the sting");
      r.frames(3.8, fps);
      asScored(r, stingAt, 0, `after ${fps} fps`);
      // Whole at the sting (set, not eased: nothing reaches the shaper before the hit), every later change eased within 5 ms.
      for (const c of roarChain(r).level.gain.calls) {
        if (c.kind === "set") {
          expect([c.at, c.value]).toEqual([stingAt, full]);
          continue;
        }
        expect(c.kind).toBe("target");
        expect(c.constant! * EDGE_TAUS).toBeLessThanOrEqual(COLD_MIX.roarEdge + 1e-12);
      }
    });
  }

  for (const at of [4, 10, 17, 18, 19, 20, 28, 40, 70]) {
    it(`holds its scored levels through a stall of 300 ms begun on frame ${at}`, () => {
      const r = rig();
      const stingAt = toSting(r);
      while (r.ctx.now + 1 / 60 < stingAt + at / SCARE_FPS + 0.004) r.frame();
      r.frame(stingAt + at / SCARE_FPS + 0.004 - r.ctx.now);
      r.stall(0.3);
      // On the audio clock, through the stall and after it, every frame as scored.
      asScored(r, stingAt, 0, `stall on ${at}`);
      r.frames(0.5);
      asScored(r, stingAt, 0, `after the stall on ${at}`);
    });
  }

  for (const at of [3, 9, 19, 40, 70]) {
    it(`is held in a pause on frame ${at} and scheduled again, with play, from the frame the scare's clock is on`, () => {
      const r = rig();
      const stingAt = toSting(r);
      while (r.ctx.now + 1 / 60 < stingAt + (at + 0.5) / SCARE_FPS) r.frame();
      r.frame(stingAt + (at + 0.5) / SCARE_FPS - r.ctx.now);
      const played = r.ctx.now - stingAt;
      r.frame(1 / 60, false);
      const pausedAt = r.ctx.now;
      // Nothing of the schedule left past the pause: the level held where it was.
      const { level } = roarChain(r);
      expect(level.gain.calls.filter((c) => c.at > pausedAt + 1e-9)).toEqual([]);
      r.frames(1, 60, false);
      r.frame(1 / 60, true);
      const resumed = r.ctx.now;
      // Played on from where it was held: the frame `played + 1/60` into the finish, now.
      const o = played + 1 / 60;
      for (let f = Math.ceil(o * SCARE_FPS); f <= ENDS + 6; f++) expect(level.gain.target(resumed + (f + 0.5) / SCARE_FPS - o), `frame ${f}`).toBeCloseTo(scored(f) * full, 12);
    });
  }
});

describe("the roar", () => {
  for (const fps of [60, 20, 15]) {
    it(`is held by the picture: full, full through the patterned black, a notch on the mirrored frames, full through the patterned stretch and the black, cut at the blast's end (${fps} frames a second)`, () => {
      const r = rig();
      r.catchBegins();
      r.frames(STRIKE);
      const stingAt = r.ctx.now;
      const stingT = r.clock();
      r.sting();
      const [roar] = roarsOf(r);
      expect(roar).toBeDefined();
      expect(roar!.startedAt).toBe(stingAt);
      expect(reaches(roar!, r.master)).toBe(true);
      expect(reaches(roar!, r.scene)).toBe(false);
      const { level } = roarChain(r);
      const full = dbGain(COLD_MIX.roar);
      const want = (f: number): number => (f < 18 ? 1 : f < 21 ? ROAR_NOTCH : f < ENDS ? 1 : 0);
      expect(level.gain.target()).toBeCloseTo(full, 12);
      for (let k = 0; k < Math.round(3.8 * fps); k++) {
        r.frame(1 / fps);
        const f = Math.floor((r.clock() - stingT) * SCARE_FPS + 1e-6);
        // On the audio clock, a microsecond in (a screen frame on a frame's edge reads the frame it begins: the schedule's step there).
        expect(level.gain.target(r.ctx.now + 1e-6), `frame ${f}`).toBeCloseTo(want(f) * full, 12);
      }
      for (const c of level.gain.calls) {
        // Whole at the sting, set (nothing reaches the shaper before the hit, and the curve maps nothing to nothing).
        if (c.kind === "set") {
          expect([c.at, c.value]).toEqual([stingAt, full]);
          continue;
        }
        expect(c.kind).toBe("target");
        // 99 % there within 5 ms: no fade, no click.
        expect(c.constant! * 4.6).toBeLessThanOrEqual(COLD_MIX.roarEdge + 1e-12);
      }
      // Its samples end on frame 30, where the blast held has come in over the join.
      expect(roar!.startedAt! + (roar!.buffer as { length: number }).length / RATE).toBeCloseTo(stingAt + 30 / SCARE_FPS, 9);
      expect(roarsOf(r).length).toBe(1);
      const [blast] = blastsOf(r);
      expect(blast!.startedAt).toBeCloseTo(stingAt + 30 / SCARE_FPS - BLAST_JOIN, 9);
      expect(blast!.startOffset).toBe(0);
      expect(reaches(blast!, r.ctx.nodesOf("shaper")[0]!)).toBe(true);
    });
  }

  it("leaves nothing of the scare sounding after the blast's fade but the card's: everything of it has ended by the card's beat, and all but the blast by frame 30", () => {
    const r = rig();
    r.lull();
    r.frames(3);
    r.catchBegins();
    r.frames(STRIKE);
    const stingAt = r.ctx.now;
    r.sting();
    r.frames(3.8);
    const ends = (s: SceneNode): number => s.stoppedAt ?? s.startedAt! + (s.loop ? Infinity : (s.buffer as { length: number }).length / RATE - s.startOffset);
    const mine = [...r.ofLength(SWELL_LOOP), ...r.ofLength(CRACKLE_LENGTH), ...r.ofLength(0.045), ...r.ofLength(ZIP_LENGTH), ...r.ofLength(CRACK_LENGTH), ...roarsOf(r), ...airsOf(r), ...shrieksOf(r)];
    for (const s of mine) expect(ends(s)).toBeLessThanOrEqual(stingAt + 30 / SCARE_FPS + 1e-9);
    // The blast to the card's beat, and nothing after it: the finish's level cut there too.
    const blasts = blastsOf(r);
    expect(blasts.length).toBe(1);
    expect(ends(blasts[0]!)).toBeCloseTo(stingAt + ENDS / SCARE_FPS, 9);
    expect(roarChain(r).level.gain.target(stingAt + ENDS / SCARE_FPS + 0.01)).toBe(0);
    // Nothing of it started after the sting but the blast, timed then.
    expect(r.sources().filter((s) => s.startedAt! > stingAt + 1e-9)).toEqual(blasts);
  });

  it("holds in a pause within 100 ms and comes back with play where the picture's clock is", () => {
    const r = rig();
    r.catchBegins();
    r.frames(STRIKE);
    r.sting();
    r.frames(8 / 60);
    const played = r.ctx.now - roarsOf(r)[0]!.startedAt!;
    const { hold } = roarChain(r);
    r.frame(1 / 60, false);
    const pausedAt = r.ctx.now;
    expect(hold.gain.target()).toBe(0);
    expect(hold.gain.calls.at(-1)!.constant! * 4.6).toBeLessThanOrEqual(0.1);
    expect(roarsOf(r)[0]!.stoppedAt!).toBeLessThanOrEqual(pausedAt + 0.1 + 1e-9);
    r.frames(2, 60, false);
    expect(roarsOf(r).length).toBe(1);
    r.frame(1 / 60, true);
    const again = roarsOf(r)[1]!;
    expect(again.startedAt).toBe(r.ctx.now);
    // From where it was held: the second of the picture it had played.
    expect(again.startOffset).toBeCloseTo(played + 1 / 60, 9);
    // Into the same chain: its hold, the shaper, the finish's level.
    expect(next(again, "gain")).toBe(roarChain(r).hold);
    expect(hold.gain.target()).toBe(1);
  });

  it("is held from the start where the sting comes in a pause, and plays from its start with play", () => {
    const r = rig();
    r.catchBegins();
    r.frames(0.2);
    r.frame(1 / 60, false);
    r.sting();
    expect(roarsOf(r)).toEqual([]);
    r.frame(1 / 60, true);
    expect(roarsOf(r).length).toBe(1);
    expect(roarsOf(r)[0]!.startOffset).toBe(0);
  });

  it("is stopped at once by every way out", () => {
    for (const out of ["end", "disposed"] as const) {
      const r = rig();
      r.catchBegins();
      r.frames(STRIKE);
      r.sting();
      r.frames(0.2);
      const now = r.ctx.now;
      if (out === "end") r.api.coldEnd();
      else r.dispose();
      const roar = roarsOf(r)[0]!;
      expect(roar.stoppedAt!, out).toBeLessThanOrEqual(now + 0.01 + 1e-9);
      expect(roarChain(r).hold.gain.target(now + 0.01), out).toBe(0);
    }
  });

  it("is played only where the finish plays: a sting with none is the hit alone", () => {
    const r = rig();
    r.api.coldBeat({ kind: "sting" });
    expect(roarsOf(r)).toEqual([]);
  });

  it("has the finish whole the moment the hit starts: its level set there, never easing up from nothing under the crack", () => {
    for (const calm of [false, true]) {
      for (const early of [0, 0.004]) {
        const r = rig({ calm });
        r.catchBegins();
        const stingAt = r.ctx.now + STRIKE;
        r.frames(STRIKE - 0.02);
        r.ctx.now = stingAt - early;
        r.sting();
        const hit = r.sources().at(-1)!;
        const { level } = roarChain(r);
        const whole = calm ? dbGain(COLD_MIX.roar + COLD_MIX.calmDrop) : dbGain(COLD_MIX.roar);
        // From the hit's first sample on, the finish's level is whole (to the next scored change at frame 5).
        for (let t = hit.startedAt!; t < hit.startedAt! + 0.01; t += 0.0001) expect(level.gain.target(t), `${calm} ${early} ${t - hit.startedAt!}`).toBeCloseTo(whole, 12);
        const at = level.gain.calls.filter((c) => c.at <= hit.startedAt! + 1e-9);
        expect(at.at(-1)!.kind, `${calm} ${early}`).toBe("set");
      }
    }
  });

  it("holds the hit with no finish under the bound too: through the finish's shaper at its own level, whole after it", () => {
    const r = rig();
    r.catchBegins();
    r.frames(STRIKE);
    r.api.coldBeat({ kind: "sting" });
    const lone = r.sources().at(-1)!;
    const shaper = r.ctx.nodesOf("shaper")[0]!;
    expect(reaches(lone, shaper)).toBe(true);
    expect(reaches(lone, r.scene)).toBe(false);
    const input = r.ctx.nodesOf("gain").find((g) => g.outputs.has(shaper))!;
    // Into the shaper at the hit's own level (the drive taken back), and whole after it from the hit's first sample.
    expect(next(lone, "gain")!.gain.value * input.gain.value * FINISH_SPAN).toBeCloseTo(dbGain(COLD_MIX.hit), 12);
    expect(next(shaper, "gain")!.gain.target(lone.startedAt!)).toBe(1);
    // Its peak, plus the scene under the silence, under -1 dBFS at both rates.
    const curve = finishCurve();
    for (const rate of [48_000, 44_100]) {
      const hit = renderHit(rate);
      let peak = 0;
      for (const ch of [hit.left, hit.right]) for (const v of ch) peak = Math.max(peak, Math.abs(shapeBy(curve, (v * dbGain(COLD_MIX.hit)) / FINISH_SPAN)));
      expect(peak + worstCase(rate).sceneAtSting, `${rate}: ${db(peak).toFixed(2)}`).toBeLessThanOrEqual(dbGain(-1));
    }
  });
});

describe("the blast held", () => {
  const toSting = (r: ReturnType<typeof rig>): number => {
    r.catchBegins();
    r.frames(STRIKE);
    const at = r.ctx.now;
    r.sting();
    return at;
  };
  it("is started with the finish, to come in over the join before frame 30, into the finish's shaper at the mix's level on a hold of its own", () => {
    const r = rig();
    const stingAt = toSting(r);
    const [blast] = blastsOf(r);
    expect(blast!.startedAt).toBeCloseTo(stingAt + 1 - BLAST_JOIN, 9);
    const hold = next(blast!, "gain")!;
    const level = next(hold, "gain")!;
    expect(level.gain.value).toBeCloseTo(dbGain(COLD_MIX.blast), 12);
    expect(next(level, "gain")).toBe(next(roarChain(r).hold, "gain") === undefined ? undefined : next(next(roarChain(r).hold, "gain")!, "gain"));
    expect(reaches(blast!, r.ctx.nodesOf("shaper")[0]!)).toBe(true);
    expect(reaches(blast!, r.scene)).toBe(false);
    // Its level live from the hook.
    r.api.coldMix({ blast: -12 });
    expect(level.gain.target(r.ctx.now + 1)).toBeCloseTo(dbGain(-12), 12);
  });

  for (const at of [12, 40, 70, 100]) {
    it(`is held in a pause on frame ${at} and goes on with play from where the finish's course is, its fade with it, to its end`, () => {
      const r = rig();
      const stingAt = toSting(r);
      while (r.ctx.now + 1 / 60 < stingAt + (at + 0.5) / SCARE_FPS) r.frame();
      r.frame(stingAt + (at + 0.5) / SCARE_FPS - r.ctx.now);
      const played = r.ctx.now - stingAt;
      r.frame(1 / 60, false);
      const pausedAt = r.ctx.now;
      const first = blastsOf(r)[0]!;
      const hold = next(first, "gain")!;
      // Down within the hold's time, its source stopped by then, nothing of its schedule left past the pause.
      expect(hold.gain.target(pausedAt + 0.1)).toBe(0);
      expect(first.stoppedAt!).toBeLessThanOrEqual(pausedAt + 0.1 + 1e-9);
      expect(hold.gain.calls.filter((c) => c.at > pausedAt + 1e-9)).toEqual([]);
      r.frames(2, 60, false);
      expect(blastsOf(r).length).toBe(1);
      r.frame(1 / 60, true);
      const resumed = r.ctx.now;
      const o = played + 1 / 60;
      const again = blastsOf(r)[1]!;
      // Where the course is: still to come (frame 12), or that far into its samples.
      const from = 1 - BLAST_JOIN;
      expect(again.startedAt).toBeCloseTo(resumed + Math.max(0, from - o), 9);
      expect(again.startOffset).toBeCloseTo(Math.max(0, o - from), 9);
      expect(hold.gain.target(resumed + 0.2)).toBe(1);
      // Its end, and the finish's cut there, that much later on the audio clock than they would have been.
      const ends = again.startedAt! + (again.buffer as { length: number }).length / RATE - again.startOffset;
      expect(ends).toBeCloseTo(resumed + ENDS / SCARE_FPS - o, 4);
      expect(roarChain(r).level.gain.target(ends + 0.01)).toBe(0);
      expect(roarChain(r).level.gain.target(ends - 0.01)).toBeGreaterThan(0.9);
    });
  }

  for (const fps of [60, 30, 20, 15]) {
    for (const [what, at] of [["a pause across the pattern", 40], ["a pause across the black", 70], ["a stall across the pattern", 40], ["a stall across the black", 70], ["nothing", -1]] as const) {
      it(`ends with the card's beat on the scene's clock, within a frame, after ${what} (${fps} frames a second); cut there, nothing of it sounds on or after it`, () => {
        const r = rig();
        r.catchBegins();
        r.frames(STRIKE);
        const stingT = r.clock();
        r.sting();
        const dt = 1 / fps;
        // The card's beat comes when the scene's clock (the scare's, which stands still in a pause) has played 3.5 s from the sting.
        let beatAt = Number.NaN;
        let paused = false, stalled = false;
        for (let k = 0; k < 20 * fps && Number.isNaN(beatAt); k++) {
          const f = (r.clock() - stingT) * SCARE_FPS;
          if (at >= 0 && f >= at && !paused && !stalled) {
            if (what.startsWith("a pause")) {
              paused = true;
              r.frames(1.5, fps, false);
            } else {
              stalled = true;
              r.stall(0.4);
            }
          }
          r.frame(dt);
          if (r.clock() - stingT >= ENDS / SCARE_FPS - 1e-9) beatAt = r.ctx.now;
        }
        const blasts = blastsOf(r);
        const last = blasts.at(-1)!;
        const ends = last.startedAt! + (last.buffer as { length: number }).length / RATE - last.startOffset;
        expect(Math.abs(ends - beatAt), `${what}: the blast's end ${ends.toFixed(4)}, the beat ${beatAt.toFixed(4)}`).toBeLessThanOrEqual(dt + 1e-6);
        // The scene's end, at the beat, cuts what is left at once.
        r.api.coldRoar(0, true);
        const level = roarChain(r).level.gain;
        expect(level.target(beatAt + COLD_MIX.roarEdge)).toBe(0);
        for (const c of level.calls.filter((x) => x.at >= beatAt - 1e-9)) expect(c.value, `${what}`).toBe(0);
      });
    }
  }

  it("is stopped at once by every way out, in the patterned stretch and in the black", () => {
    for (const out of ["end", "disposed", "release"] as const) {
      for (const at of [1.3, 2.6]) {
        const r = rig();
        const stingAt = toSting(r);
        while (r.ctx.now < stingAt + at) r.frame();
        const now = r.ctx.now;
        if (out === "end") r.api.coldEnd();
        else if (out === "disposed") r.dispose();
        else r.release();
        const label = `${out} at ${at}`;
        if (out === "release") {
          // The scare let go: the finish's level to nothing at once.
          expect(roarChain(r).level.gain.target(now + COLD_MIX.roarEdge), label).toBe(0);
          continue;
        }
        const blast = blastsOf(r)[0]!;
        expect(blast.stoppedAt!, label).toBeLessThanOrEqual(now + 2 * COLD_MIX.roarEdge + 1e-9);
        expect(next(blast, "gain")!.gain.target(now + 0.01), label).toBe(0);
      }
    }
  });
});

describe("the calm variant", () => {
  it("has no swell, no crackle, no bright swell; the silence, then on the sting the hit, the crack and the roar 6 dB less for the still's half second, the roar cut there over the join and the blast's fade from there; no air, no shriek", () => {
    const r = rig({ calm: true });
    r.lull();
    r.frames(4);
    const catchAt = r.ctx.now;
    r.catchBegins();
    r.frames(STRIKE);
    expect(r.ofLength(CRACKLE_LENGTH)).toEqual([]);
    expect(r.ofLength(ZIP_LENGTH)).toEqual([]);
    // No hole: the bus's scene is written twice, both at the catch: whole, and the silence from the swell's end.
    expect(r.scene.gain.calls.map((c) => [c.value, c.at, c.kind, c.constant])).toEqual([
      [1, catchAt, "target", COLD_MIX.duckEdge / EDGE_TAUS],
      [DEPTH, catchAt + SWELL, "target", COLD_MIX.silenceEdge / EDGE_TAUS],
    ]);
    const stingT = r.clock();
    r.sting();
    const hit = r.sources().at(-1)!;
    // Into the shaper as the full finish's (the same sound); the 6 dB off after it, on the finish's level, with the roar's.
    expect(next(hit, "gain")!.gain.value).toBeCloseTo(dbGain(COLD_MIX.hit + COLD_MIX.hitUnderRoar), 12);
    expect(reaches(hit, r.ctx.nodesOf("shaper")[0]!)).toBe(true);
    // The crack with it, into the shaper; no air and no shriek.
    const [crack] = r.ofLength(CRACK_LENGTH);
    expect(crack!.startedAt).toBe(hit.startedAt);
    expect(reaches(crack!, r.ctx.nodesOf("shaper")[0]!)).toBe(true);
    expect([airsOf(r), shrieksOf(r)]).toEqual([[], []]);
    const { level } = roarChain(r);
    const less = dbGain(COLD_MIX.roar + COLD_MIX.calmDrop);
    expect(level.gain.target()).toBeCloseTo(less, 12);
    const stingAt = hit.startedAt!;
    for (let k = 0; k < 150; k++) {
      r.frame();
      const f = Math.floor((r.clock() - stingT) * SCARE_FPS + 1e-6);
      // 6 dB less through the still and the fade after it, to the blast's end (1.6 s after the still's), then nothing.
      expect(level.gain.target(r.ctx.now + 1e-6), `${f}`).toBeCloseTo(f < 15 + 48 ? less : 0, 12);
    }
    // The roar cut over the join before the still's end, on its own hold, and stopped there.
    const roar = roarsOf(r)[0]!;
    expect(roar.stoppedAt).toBeCloseTo(stingAt + 0.5, 9);
    const hold = roarChain(r).hold.gain;
    expect(hold.calls.filter((c) => c.kind === "ramp").map((c) => [c.at - stingAt, c.value])).toEqual([[expect.closeTo(0.5, 9), 0]]);
    expect(hold.target(stingAt + 0.5 - BLAST_JOIN)).toBe(1);
    // The blast from its fade (part way into its samples), brought in over the same join on its own hold, to its end 1.6 s on.
    const [blast] = blastsOf(r);
    expect(blast!.startedAt).toBeCloseTo(stingAt + 0.5 - BLAST_JOIN, 9);
    expect(blast!.startOffset).toBeCloseTo(BLAST_FADES_AT - BLAST_JOIN, 9);
    const bh = next(blast!, "gain")!.gain;
    expect(bh.target(stingAt + 0.5 - BLAST_JOIN)).toBe(0);
    expect(bh.calls.filter((c) => c.kind === "ramp").map((c) => [c.at - stingAt, c.value])).toEqual([[expect.closeTo(0.5, 9), 1]]);
    expect(blast!.startedAt! + (blast!.buffer as { length: number }).length / RATE - blast!.startOffset).toBeCloseTo(stingAt + 0.5 + CATCH_BLACK_MS / 1000, 4);
  });
});

describe("the finish's layers", () => {
  /** The gain a layer's source feeds (its hold, for the pause) and the gain after it (its level), into the shaper. */
  const chainOf = (x: SceneNode): { hold: SceneNode; level: SceneNode } => {
    const hold = next(x, "gain")!;
    return { hold, level: next(hold, "gain")! };
  };
  it("strikes the crack with the hit and starts the air and the shriek with the roar, each at its mix's level into the finish's shaper", () => {
    const r = rig();
    r.catchBegins();
    r.frames(STRIKE);
    r.sting();
    const shaper = r.ctx.nodesOf("shaper")[0]!;
    const hit = r.sources().at(-1)!;
    const [crack] = r.ofLength(CRACK_LENGTH);
    const [roar] = roarsOf(r), [air] = airsOf(r), [shriek] = shrieksOf(r);
    for (const x of [crack!, roar!, air!, shriek!]) {
      expect(x.startedAt).toBe(hit.startedAt);
      expect(reaches(x, shaper)).toBe(true);
      expect(reaches(x, r.scene)).toBe(false);
    }
    const input = r.ctx.nodesOf("gain").find((g) => g.outputs.has(shaper))!;
    expect(next(crack!, "gain")!.gain.value).toBeCloseTo(dbGain(COLD_MIX.crack), 12);
    expect(next(crack!, "gain")!.outputs.has(input)).toBe(true);
    for (const [x, mix] of [[roar!, COLD_MIX.roarIn], [air!, COLD_MIX.air], [shriek!, COLD_MIX.shriek]] as const) {
      const { hold, level } = chainOf(x);
      expect(hold.gain.target()).toBe(1);
      expect(level.gain.target()).toBeCloseTo(dbGain(mix), 12);
      expect(level.outputs.has(input)).toBe(true);
    }
    expect(roarChain(r).hold).toBe(chainOf(roar!).hold);
    // Each its own buffer, made once: a second's air and shriek.
    expect(Array.from((air!.buffer as { channels: Float32Array[] }).channels[1]!)).toEqual(Array.from(AT_RATE.air.right));
    expect(Array.from((shriek!.buffer as { channels: Float32Array[] }).channels[1]!)).toEqual(Array.from(AT_RATE.shriek.right));
  });

  it("holds the air and the shriek in a pause with the roar, and starts them again with it at the roar's place", () => {
    const r = rig();
    r.catchBegins();
    r.frames(STRIKE);
    r.sting();
    r.frames(8 / 60);
    const played = r.ctx.now - roarsOf(r)[0]!.startedAt!;
    r.frame(1 / 60, false);
    const pausedAt = r.ctx.now;
    for (const x of [...airsOf(r), ...shrieksOf(r)]) {
      expect(chainOf(x).hold.gain.target()).toBe(0);
      expect(x.stoppedAt!).toBeLessThanOrEqual(pausedAt + 0.1 + 1e-9);
    }
    r.frames(1, 60, false);
    r.frame(1 / 60, true);
    for (const list of [roarsOf(r), airsOf(r), shrieksOf(r)]) {
      expect(list.length).toBe(2);
      expect(list[1]!.startedAt).toBe(r.ctx.now);
      expect(list[1]!.startOffset).toBeCloseTo(played + 1 / 60, 9);
      expect(chainOf(list[1]!).hold).toBe(chainOf(list[0]!).hold);
      expect(chainOf(list[1]!).hold.gain.target()).toBe(1);
    }
  });

  it("stops the air and the shriek with the roar on every way out", () => {
    for (const out of ["end", "disposed"] as const) {
      const r = rig();
      r.catchBegins();
      r.frames(STRIKE);
      r.sting();
      r.frames(0.2);
      const now = r.ctx.now;
      if (out === "end") r.api.coldEnd();
      else r.dispose();
      for (const x of [...roarsOf(r), ...airsOf(r), ...shrieksOf(r)]) {
        expect(x.stoppedAt!, out).toBeLessThanOrEqual(now + 0.01 + 1e-9);
        expect(chainOf(x).hold.gain.target(now + 0.01), out).toBe(0);
      }
    }
  });

  it("builds each layer's level once, before the sting, and sets it live from the mix", () => {
    const r = rig();
    const gains = r.ctx.nodesOf("gain").length;
    const hook = coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, route: () => null, mix: (v) => r.api.coldMix(v) });
    r.catchBegins();
    r.frames(STRIKE);
    r.sting();
    const [air] = airsOf(r);
    hook.mix({ air: -20, shriek: -21, roarIn: -3 });
    expect(chainOf(air!).level.gain.target()).toBeCloseTo(dbGain(-20), 12);
    expect(chainOf(shrieksOf(r)[0]!).level.gain.target()).toBeCloseTo(dbGain(-21), 12);
    expect(chainOf(roarsOf(r)[0]!).level.gain.target()).toBeCloseTo(dbGain(-3), 12);
    // At the sting only the one-shots' own gains are made (the bright swell's at the catch, the crack's and the hit's at the sting).
    expect(r.ctx.nodesOf("gain").length).toBe(gains + 3);
  });
});

describe("the scare's mix", () => {
  it("is on the measuring hook with the rest of the scene's numbers, and a number set there reaches the live scene", () => {
    const r = rig();
    const hook = coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, route: () => null, mix: (v) => r.api.coldMix(v) });
    expect(hook.mix()).toMatchObject({ swellFrom: COLD_MIX.swellFrom, swellIn: COLD_MIX.swellIn, swellFloor: COLD_MIX.swellFloor, swellPeak: COLD_MIX.swellPeak, crackle: COLD_MIX.crackle, tear: COLD_MIX.tear, roar: COLD_MIX.roar, hitUnderRoar: COLD_MIX.hitUnderRoar, finishDrive: COLD_MIX.finishDrive, calmDrop: COLD_MIX.calmDrop, duck: COLD_MIX.duck, duckEdge: COLD_MIX.duckEdge, roarEdge: COLD_MIX.roarEdge, silence: COLD_MIX.silence, silenceEdge: COLD_MIX.silenceEdge, burst: COLD_MIX.burst, zip: COLD_MIX.zip, crack: COLD_MIX.crack, roarIn: COLD_MIX.roarIn, air: COLD_MIX.air, shriek: COLD_MIX.shriek, blast: COLD_MIX.blast });
    r.catchBegins();
    r.frames(STRIKE);
    r.sting();
    hook.mix({ roar: -3 });
    expect(roarChain(r).level.gain.target()).toBeCloseTo(dbGain(-3), 12);
  });

  it("holds everything that can sound at the sting under -1 dBFS at full volume, sample by sample over its first 50 ms, at both rates", () => {
    for (const rate of [48_000, 44_100]) {
      const w = worstCase(rate);
      expect(w.top, `${rate}: ${JSON.stringify(w)}`).toBeLessThanOrEqual(dbGain(-1));
      // By construction: the shaper's ceiling (nothing after it but levels of at most whole) and all of the silenced scene at once.
      expect(w.ceiling + w.sceneAtSting, `${rate}`).toBeLessThanOrEqual(dbGain(-1));
      // And so through the hook: the silence can be set no shallower than keeps it so.
      const r = rig();
      const most = r.api.coldMix({ silence: 100 });
      expect(most.silence).toBeLessThan(-38);
      expect(w.ceiling + w.scene * dbGain(most.silence), `${rate}`).toBeLessThanOrEqual(dbGain(-1));
      expect(w.hitAndRoar, `${rate}`).toBeLessThanOrEqual(w.ceiling);
      // The finish the loudest thing the scene makes: its body over the hit's own first second through the shaper, and over the
      // catch's chord.
      expect(w.roarRms, `${rate}`).toBeGreaterThan(w.hitRms);
      expect(w.roarRms, `${rate}`).toBeGreaterThan(w.chordRms);
    }
  });

  it("plays the catch's chord at its own level in the swell, a cut only, on the hook and bounded", () => {
    expect(COLD_MIX.chord).toBe(-14);
    expect(motifLevel(COLD_MIX, "catch")).toBeCloseTo(dbGain(COLD_MIX.motifCatch + COLD_MIX.chord), 12);
    const r = rig();
    const hook = coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, route: () => null, mix: (v) => r.api.coldMix(v) });
    expect(hook.mix()!.chord).toBe(COLD_MIX.chord);
    expect(hook.mix({ chord: 20 })!.chord).toBe(0);
    expect(hook.mix({ chord: -200 })!.chord).toBe(-60);
    // Under the low swell at its peak, by RMS: the swell is the stage's body, the chord a colour in it.
    const swell = rmsOf(renderSwell(48_000)) * dbGain(COLD_MIX.swellPeak);
    const chord = rmsOf(renderMotif(motifScore("catch"), 48_000)) * motifLevel(COLD_MIX, "catch");
    expect(chord).toBeLessThan(swell);
  });

  it("caps the build's one-shots together at least 12 dB under the finish's peak, the hit and the roar", () => {
    for (const rate of [48_000, 44_100]) {
      const w = worstCase(rate);
      expect(db(dbGain(COLD_MIX.burst) / w.hitAndRoar), `${rate}`).toBeLessThanOrEqual(-12);
    }
  });

  it("puts the crackle at its loudest some dB under the tear (RMS), and a glimpse's tear and crackle together under the burst's ceiling", () => {
    const crackle = rmsOf(renderCrackle(48_000)) * dbGain(COLD_MIX.crackle);
    const tear = rmsOf(renderTear(48_000)) * dbGain(COLD_MIX.tear);
    expect(db(crackle / tear)).toBeLessThan(-3);
    expect(db(crackle / tear)).toBeGreaterThan(-15);
    expect(COLD_MIX.burst).toBeLessThanOrEqual(-3);
    // Each alone under full scale.
    expect(peakOf(renderCrackle(48_000)) * dbGain(COLD_MIX.crackle)).toBeLessThan(1);
    expect(peakOf(renderTear(48_000)) * dbGain(COLD_MIX.tear)).toBeLessThan(1);
  });
});

/**
 * The worst case at the sting, at full volume, from the real instruments and the real mix: the finish (the hit, the crack, the roar, the
 * air and the shriek through the shaper, which nothing after it but levels of at most whole can raise: at most the curve's ceiling, by
 * construction), and everything of the bus's scene that can still sound in the silence at its peak in its worst phase, all at once (the
 * beds outside the lull with the world's bus held at full scale, the scare's one-shots at the burst's ceiling, which a passed frame's
 * batch cannot pass, the breaths at a sprint, the loudest step and its echo, the gutter at its downpipe and the nearest creak, each placed
 * one at the pan law's lift, an earlier appearance's motif phrase still in its fade, a second creak in the last one's cut, and three more
 * steps and their echoes at their loudest), all of it under the silence's depth, where the scene has been held since the swell's end.
 * Not in it: the low swell and the motif's top chord, each cut to nothing on its own at the silence's start (0.45 s before the
 * sting, on a time constant of a 4.6th of 12 ms: e^-172 of themselves by then), and the bright swell, whose samples end there.
 */
function worstCase(rate: number) {
  const hit = renderHit(rate);
  const chordSamples = renderMotif(motifScore("catch"), rate);
  // The loudest step and its echo, at a sprint; the nearest creak of each variant; panned sounds at the pan law's lift.
  let step = 0, echo = 0, creak = 0, phrase = 0;
  for (let v = 0; v < STEP_VARIANTS; v++) {
    for (const foot of ["left", "right"] as const) {
      const s = renderStep({ variant: v, foot, weight: 1 }, rate);
      step = Math.max(step, peakOf(s));
      echo = Math.max(echo, peakOf(streetEcho(s)));
    }
  }
  for (let v = 0; v < CREAK_VARIANTS; v++) creak = Math.max(creak, peakOf(renderCreak({ variant: v, nearness: 1 }, rate)));
  for (const v of ["omen", "a0", "a1", "a2", "a3", "a4"] as const satisfies readonly MotifVariant[]) phrase = Math.max(phrase, peakOf(renderMotif(motifScore(v), rate)));
  const sources = {
    // The beds outside the lull (a catch with none, or early in its fade), the world's bus at full scale.
    beds: COLD_MIX.worldShare,
    oneShots: dbGain(COLD_MIX.burst),
    // The scene's own loops and steps, at their loudest.
    breath: (peakOf(renderBreath("settled", rate)) * dbGain(COLD_MIX.breathSettled) + peakOf(renderBreath("frightened", rate)) * dbGain(COLD_MIX.breathFrightened)) * dbGain(COLD_MIX.breathSprint),
    steps: step * dbGain(COLD_MIX.steps),
    echo: echo * dbGain(COLD_MIX.steps) * dbGain(COLD_MIX.echo),
    gutter: peakOf(renderGutter(rate)) * dbGain(COLD_MIX.gutter) * PAN_LAW,
    // What was once left out, counted: an earlier phrase in its fade, three more steps and their echoes.
    phrase: phrase * dbGain(Math.max(COLD_MIX.motifA4, COLD_MIX.motifA3, COLD_MIX.motifA2, COLD_MIX.motifA1, COLD_MIX.motifA0, COLD_MIX.motifOmen)),
    moreSteps: 3 * step * dbGain(COLD_MIX.steps),
    moreEchoes: 3 * echo * dbGain(COLD_MIX.steps) * dbGain(COLD_MIX.echo),
  };
  const scene = Object.values(sources).reduce((a, b) => a + b, 0);
  // The silence: the scene at its depth from the swell's end, 0.45 s before the sting (its edge long done).
  const silenced = dbGain(COLD_MIX.silence);
  const curve = finishCurve();
  let ceiling = 0;
  for (const v of curve) ceiling = Math.max(ceiling, Math.abs(v));
  const f = finishOf(rate);
  let top = 0, finishPeak = 0;
  for (let i = 0; i < Math.round(0.05 * rate); i++) top = Math.max(top, Math.max(Math.abs(f.left[i] as number), Math.abs(f.right[i] as number)) + silenced * scene);
  finishPeak = peakOf(f);
  // The hit alone through the shaper, at its level into it, for its first second.
  let hitSq = 0;
  const drive = dbGain(COLD_MIX.finishDrive) * dbGain(COLD_MIX.hit + COLD_MIX.hitUnderRoar) / FINISH_SPAN;
  for (const ch of [hit.left, hit.right]) for (let i = 0; i < rate; i++) hitSq += shapeBy(curve, (ch[i] as number) * drive) ** 2;
  const { body } = bodyOf(f);
  // What is out of the sum, at its own peak and mix level: cut to nothing at the silence's start.
  const cut = {
    swell: peakOf(renderSwell(rate)) * dbGain(COLD_MIX.swellPeak),
    // The nearest creak and a second in its cut: a creak still ringing is cut at the silence's start, and none starts after the catch.
    creaks: 2 * creak * dbGain(COLD_MIX.creak32) * PAN_LAW,
    chord: peakOf(chordSamples) * motifLevel(COLD_MIX, "catch"),
  };
  return {
    top,
    ceiling,
    hitAndRoar: finishPeak,
    scene,
    sceneAtSting: silenced * scene,
    sources,
    cut,
    roarRms: dbGain(body),
    hitRms: Math.sqrt(hitSq / (2 * rate)),
    chordRms: rmsOf(chordSamples) * motifLevel(COLD_MIX, "catch"),
  };
}

/** The finish's body: its three runs at full, joined (the RMS of all of them), and each alone, in dBFS at full volume. */
function bodyOf(f: Finish): { body: number; runs: number[]; joined: { left: Float32Array; right: Float32Array; sampleRate: number } } {
  const rate = f.sampleRate;
  const parts = (ch: Float32Array): Float32Array => Float32Array.from(RUNS.flatMap(([a, b]) => Array.from(ch.subarray(frameAt(a, rate), frameAt(b, rate)))));
  const joined = { left: parts(f.left), right: parts(f.right), sampleRate: rate };
  return { body: db(rmsOf(joined)), runs: RUNS.map(([a, b]) => db(rmsOf(f, frameAt(a, rate), frameAt(b, rate)))), joined };
}
/** Every whole 10 ms block of each run at full, from its edge's end (`roarEdge` after the run begins) to the run's end, in dBFS. */
function blocksOf(f: Finish): { at: number; db: number }[] {
  const rate = f.sampleRate, w = Math.round(0.01 * rate), edge = Math.round(COLD_MIX.roarEdge * rate);
  const out: { at: number; db: number }[] = [];
  for (const [a, b] of RUNS) for (let i = frameAt(a, rate) + edge; i + w <= frameAt(b, rate); i += w) out.push({ at: i / rate, db: db(rmsOf(f, i, i + w)) });
  return out;
}

/**
 * The measured target, at the page's full volume (dBFS), each stage from the sting (s): the RMS of the mono sum, the peak, the two ears'
 * correlation, and the nine bands (`BAND_EDGES`), as `stageOf` measures them.
 */
const TARGET = {
  run1: { from: 0, to: 0.16, rms: -9.9, peak: -1.0, corr: 0.66, bands: [-12, -18, -21, -26, -24, -20, -25, -27, -37] },
  run2: { from: 0.38, to: 0.59, rms: -10.2, peak: -1.6, corr: 0.65, bands: [-13, -17, -24, -27, -25, -20, -25, -27, -36] },
  run3: { from: 0.72, to: 0.99, rms: -10.3, peak: -1.5, corr: 0.65, bands: [-13, -18, -22, -28, -26, -19, -26, -29, -36] },
} as const;
/** The target's notch (0.61 to 0.69 s), and its bright swell's top two bands (from 0.77 to 0.45 s before the sting). */
const TARGET_NOTCH = -20.0;
/** The target's bright swell alone over its 0.32 s, as `stageOf` measures it: RMS and its 4 to 8 and 8 to 16 kHz bands. */
const TARGET_ZIP = { rms: -28.8, top: [-31.2, -32.4] } as const;
/** The target's swell stage (0.77 to 0.45 s before the sting): RMS and nine bands. */
const TARGET_SWELL = { rms: -22.5, bands: [-25, -31, -37, -38, -37, -35, -33, -34, -37] } as const;

/**
 * The catch's swell as the scene plays it, from the catch of a full lull (4 s) to the silence, at full volume: the low swell along its
 * law, the bright swell, the motif's top chord at its level, and the frightened breath under them (the world's rain, the engine's, is not
 * rendered here). No riser.
 */
function swellStage(rate: number): { left: Float32Array; right: Float32Array; sampleRate: number } {
  const n = Math.round(SWELL * rate);
  const swell = renderSwell(rate), chord = renderMotif(motifScore("catch"), rate), zip = renderZip(rate, SWELL), breath = renderBreath("frightened", rate);
  const left = new Float32Array(n), right = new Float32Array(n);
  const ck = motifLevel(COLD_MIX, "catch"), zk = dbGain(COLD_MIX.zip), bk = dbGain(COLD_MIX.breathFrightened);
  const at = Math.round(DIRECTOR.catchWait * rate);
  for (let i = 0; i < n; i++) {
    const sw = swellLevel(DIRECTOR.catchWait + i / rate, DIRECTOR.catchWait, COLD_MIX);
    for (const [out, s, c, z, b] of [[left, swell.left, chord.left, zip.left, breath.left], [right, swell.right, chord.right, zip.right, breath.right]] as const) {
      out[i] = (s[(at + i) % s.length] as number) * sw + (c[i] as number) * ck + (z[i] as number) * zk + (b[i % b.length] as number) * bk;
    }
  }
  return { left, right, sampleRate: rate };
}

/**
 * The ending's measured target, from the sting (s), at full volume: RMS of both ears (dBFS), its peak, correlation and nine bands (the
 * mono sum's, as `stageOf` has them): the patterned black inside the finish, the patterned stretch, and the black's four quarters.
 */
const ENDING = {
  inner: { from: 0.19, to: 0.35, rms: -9.1 },
  pattern: { from: 1.05, to: 1.85, rms: -10.0, peak: -2.0, crest: 8.0, corr: 0.59, bands: [-13.1, -19.0, -26.0, -25.9, -25.2, -21.9, -26.9, -30.3, -40.8] },
  quarters: [-16.4, -34.1, -50.8, -69.2],
} as const;

describe("the ending against the measured target", () => {
  for (const rate of [48_000, 44_100]) {
    it(`holds the blast through the patterned black inside the finish at ${rate / 1000} kHz: its RMS within 2 dB of the target's`, () => {
      const f = finishOf(rate);
      const m = stageOf(f, Math.round(ENDING.inner.from * rate), Math.round(ENDING.inner.to * rate));
      expect(Math.abs(m.both - ENDING.inner.rms), `${rate}: ${m.both.toFixed(2)}`).toBeLessThanOrEqual(2);
    });

    it(`holds the blast through the patterned stretch at ${rate / 1000} kHz: its RMS, its crest and each band within 2 dB, its peak within 2 dB and under the ceiling, its ears' correlation 0.45 to 0.75`, () => {
      const f = finishOf(rate, { through: true });
      const m = stageOf(f, Math.round(ENDING.pattern.from * rate), Math.round(ENDING.pattern.to * rate));
      const say = `${rate}: RMS ${m.both.toFixed(2)}, bands ${m.bands.map((b) => b.toFixed(1)).join(" ")}, corr ${m.corr.toFixed(2)}, peak ${m.peak.toFixed(2)}, crest ${(m.peak - m.both).toFixed(2)}`;
      expect(Math.abs(m.both - ENDING.pattern.rms), say).toBeLessThanOrEqual(2);
      for (let b = 0; b < 9; b++) expect(Math.abs((m.bands[b] as number) - (ENDING.pattern.bands[b] as number)), `${say}: band ${b}`).toBeLessThanOrEqual(2);
      // A sound, not only a level: its peaks ride near the ceiling as the target's do (the crest, peak over RMS, within 2 dB of its 8).
      expect(Math.abs(m.peak - m.both - ENDING.pattern.crest), say).toBeLessThanOrEqual(2);
      expect(Math.abs(m.peak - ENDING.pattern.peak), say).toBeLessThanOrEqual(2);
      expect(m.corr, say).toBeGreaterThanOrEqual(0.45);
      expect(m.corr, say).toBeLessThanOrEqual(0.75);
      expect(m.peak, say).toBeLessThanOrEqual(FINISH_CEILING_DB);
    });

    it(`fades over the black at ${rate / 1000} kHz: each quarter within 2 dB of the target's (the last at or under -60 dBFS), closing from the top, nothing after it`, () => {
      const f = finishOf(rate, { through: true });
      expect(f.fadeFrom).toBeCloseTo(1.9, 12);
      expect(f.blastEnd).toBeCloseTo(1.9 + CATCH_BLACK_MS / 1000, 4);
      const q = [0, 1, 2, 3].map((k) => stageOf(f, Math.round((1.9 + 0.4 * k) * rate), Math.round((1.9 + 0.4 * (k + 1)) * rate)));
      q.forEach((m, k) => {
        const say = `${rate} quarter ${k}: ${m.both.toFixed(2)}, bands ${m.bands.map((b) => b.toFixed(1)).join(" ")}`;
        if (k < 3) expect(Math.abs(m.both - (ENDING.quarters[k] as number)), say).toBeLessThanOrEqual(2);
        else expect(m.both, say).toBeLessThanOrEqual(-60);
      });
      // As the target: nothing above 4 kHz in its second quarter, nothing above 2 kHz in its third (each 40 dB or more under the quarter).
      expect(Math.max(q[1]!.bands[7]!, q[1]!.bands[8]!) - q[1]!.rms).toBeLessThan(-40);
      expect(Math.max(q[2]!.bands[6]!, q[2]!.bands[7]!, q[2]!.bands[8]!) - q[2]!.rms).toBeLessThan(-40);
      // Exact silence from its end (the card's beat) on.
      for (let i = Math.round(f.blastEnd * rate); i < f.left.length; i++) expect(Math.abs(f.left[i]!) + Math.abs(f.right[i]!), `${i}`).toBe(0);
    });

    it(`joins the last run to the blast held with no gap and no click at ${rate / 1000} kHz: no 5 ms through the join under the run's own quietest`, () => {
      const f = finishOf(rate, { through: true });
      const w = (t: number): number => stageOf(f, Math.round(t * rate), Math.round((t + 0.005) * rate)).both;
      // The run's own 5 ms windows dip with its growl, the blast's with its gate and its beat: no window through the join (from 15 ms
      // before the roar's end to 5 ms after it) is deeper than the deeper of the two sides' own quietest, or louder than the louder's loudest.
      const range = (from: number, to: number): [number, number] => {
        let q = 0, l = -200;
        for (let t = from; t < to; t += 0.001) {
          q = Math.min(q, w(t));
          l = Math.max(l, w(t));
        }
        return [q, l];
      };
      const [runQ, runL] = range(0.72, 0.975), [blastQ, blastL] = range(1.05, 1.85);
      for (let t = 0.975; t < 1.005; t += 0.001) {
        expect(w(t), `${rate} ${t.toFixed(3)}: run ${runQ.toFixed(2)} to ${runL.toFixed(2)}, blast ${blastQ.toFixed(2)} to ${blastL.toFixed(2)}`).toBeGreaterThanOrEqual(Math.min(runQ, blastQ) - 0.5);
        expect(w(t), `${rate} ${t.toFixed(3)}`).toBeLessThanOrEqual(Math.max(runL, blastL) + 0.5);
      }
      // No sample's step through the join over the largest of the run's own and the blast's own.
      const steps = (from: number, to: number): number => {
        let most = 0;
        for (let i = Math.round(from * rate); i < Math.round(to * rate); i++) most = Math.max(most, Math.abs(f.left[i]! - f.left[i - 1]!), Math.abs(f.right[i]! - f.right[i - 1]!));
        return most;
      };
      expect(steps(0.98, 1.02)).toBeLessThanOrEqual(Math.max(steps(0.72, 0.98), steps(1.05, 1.85)));
    });

    it(`under calm, fades the same from the still's end over the black, 6 dB down, with no held stretch before it (${rate / 1000} kHz)`, () => {
      const calm = finishOf(rate, { calm: true, through: true });
      const full = finishOf(rate, { through: true });
      expect(calm.fadeFrom).toBeCloseTo(0.5, 12);
      expect(calm.blastFrom).toBeCloseTo(0.5 - 0.008, 12);
      expect(calm.blastEnd).toBeCloseTo(0.5 + CATCH_BLACK_MS / 1000, 4);
      for (let k = 0; k < 3; k++) {
        const c = stageOf(calm, Math.round((0.5 + 0.4 * k) * rate), Math.round((0.9 + 0.4 * k) * rate)).both;
        const w = stageOf(full, Math.round((1.9 + 0.4 * k) * rate), Math.round((2.3 + 0.4 * k) * rate)).both;
        expect(Math.abs(c - (w + COLD_MIX.calmDrop)), `${rate} quarter ${k}: calm ${c.toFixed(2)}, full ${w.toFixed(2)}`).toBeLessThanOrEqual(1.5);
      }
      // The roar out over the join before the still's end, nothing of it after.
      for (let i = Math.round(0.5 * rate); i < Math.round(0.6 * rate); i++) expect(Math.abs(calm.roarIn[i]!), `${i}`).toBe(0);
      for (let i = Math.round(calm.blastEnd * rate); i < calm.left.length; i++) expect(Math.abs(calm.left[i]!), `${i}`).toBe(0);
    });
  }
});

describe("the card's beat", () => {
  for (const rate of [48_000, 44_100]) {
    it(`is under -1 dBFS at full volume at ${rate / 1000} kHz, sample by sample: the card's music risen in, and all the blast can still hold over its last 0.4 s`, () => {
      const f = finishOf(rate, { through: true });
      // Whatever of the blast the card's beat may find still sounding (its last quarter, where the page's clock runs ahead of the audio's).
      let tail = 0;
      for (let i = Math.round((f.blastEnd - 0.4) * rate); i < f.left.length; i++) tail = Math.max(tail, Math.abs(f.left[i]!), Math.abs(f.right[i]!));
      const music = renderStrings(rate);
      let worst = 0;
      for (let i = 0; i < music.left.length; i++) {
        const k = dbGain(COLD_MIX.card) * cardRise(i / rate);
        worst = Math.max(worst, Math.abs(music.left[i]!) * k + tail, Math.abs(music.right[i]!) * k + tail);
      }
      expect(db(worst), `${rate}: music ${db(peakOf(music)).toFixed(2)}, blast's tail ${db(tail).toFixed(1)}`).toBeLessThanOrEqual(-1);
      // It rises in: the first 5 ms at or under -24 dBFS at the page's full volume, and the 0.2 to 0.3 s peak the instrument's own within 1 dB.
      let first = 0, mid = 0, midBare = 0;
      for (let i = 0; i < Math.round(0.005 * rate); i++) first = Math.max(first, Math.abs(music.left[i]!) * cardRise(i / rate), Math.abs(music.right[i]!) * cardRise(i / rate));
      expect(db(first * dbGain(COLD_MIX.card))).toBeLessThanOrEqual(-24);
      for (let i = Math.round(0.2 * rate); i < Math.round(0.3 * rate); i++) {
        mid = Math.max(mid, Math.abs(music.left[i]!) * cardRise(i / rate), Math.abs(music.right[i]!) * cardRise(i / rate));
        midBare = Math.max(midBare, Math.abs(music.left[i]!), Math.abs(music.right[i]!));
      }
      expect(Math.abs(db(mid) - db(midBare))).toBeLessThanOrEqual(1);
    });
  }
});

describe("the finish against the measured target", () => {
  for (const rate of [48_000, 44_100]) {
    it(`measures as the target on each run at ${rate / 1000} kHz: its RMS within 1 dB, each band from 60 Hz to 16 kHz within 3 dB, its ears' correlation 0.5 to 0.8, its peak at or under -1.5 dBFS`, () => {
      const f = finishOf(rate);
      for (const [name, t] of Object.entries(TARGET)) {
        const m = stageOf(f, Math.round(t.from * rate), Math.round(t.to * rate));
        const say = `${rate} ${name}: RMS ${m.rms.toFixed(1)}, bands ${m.bands.map((b) => b.toFixed(1)).join(" ")}, corr ${m.corr.toFixed(2)}, peak ${m.peak.toFixed(2)}`;
        expect(Math.abs(m.rms - t.rms), say).toBeLessThanOrEqual(1);
        for (let b = 1; b < 9; b++) expect(Math.abs((m.bands[b] as number) - (t.bands[b] as number)), `${say}: band ${b}`).toBeLessThanOrEqual(3);
        expect(m.corr, say).toBeGreaterThanOrEqual(0.5);
        expect(m.corr, say).toBeLessThanOrEqual(0.8);
        expect(m.peak, say).toBeLessThanOrEqual(-1.5);
      }
      // The notch: the whole finish's scored cut, within 1.5 dB of the target's.
      const notch = stageOf(f, Math.round(0.61 * rate), Math.round(0.69 * rate));
      expect(Math.abs(notch.rms - TARGET_NOTCH), `${rate}: ${notch.rms.toFixed(1)}`).toBeLessThanOrEqual(1.5);
    });
  }

  // The target's onset, from the hit's first sample: its first 1 and 3 ms (peak, RMS, over 4 kHz).
  const ONSET = { 1: { peak: -1.0, rms: -4.75, over4k: -14.1 }, 3: { peak: -1.0, rms: -6.57, over4k: -15.05 } } as const;
  for (const rate of [48_000, 44_100]) {
    it(`strikes as the target does at ${rate / 1000} kHz: its first 1 and 3 ms within 2 dB of the target's peak, 2.5 dB of its RMS and 3 dB over 4 kHz, the crack the most of it`, () => {
      for (const ms of [1, 3] as const) {
        const t = ONSET[ms];
        const m = onsetOf(finishOf(rate), Math.round((ms / 1000) * rate));
        const say = `${rate} ${ms} ms: peak ${m.peak.toFixed(2)}, RMS ${m.rms.toFixed(2)}, over 4 kHz ${m.over4k.toFixed(2)}`;
        expect(Math.abs(m.peak - t.peak), say).toBeLessThanOrEqual(2);
        expect(Math.abs(m.rms - t.rms), say).toBeLessThanOrEqual(2.5);
        expect(Math.abs(m.over4k - t.over4k), say).toBeLessThanOrEqual(3);
        // Without the crack it is no strike: each of the three misses.
        const bare = onsetOf(finishOf(rate, { mix: { ...COLD_MIX, crack: -200 } }), Math.round((ms / 1000) * rate));
        const sayBare = `${rate} ${ms} ms with no crack: peak ${bare.peak.toFixed(2)}, RMS ${bare.rms.toFixed(2)}, over 4 kHz ${bare.over4k.toFixed(2)}`;
        expect(Math.abs(bare.peak - t.peak) > 2 && Math.abs(bare.rms - t.rms) > 2.5 && Math.abs(bare.over4k - t.over4k) > 3, sayBare).toBe(true);
      }
    });
  }

  it("has its top now: its two top bands within 3 dB of the target where the finish before had next to nothing (-50 and -80)", () => {
    for (const rate of [48_000, 44_100]) {
      const f = finishOf(rate), bare = finishOf(rate, { layers: false, mix: { ...COLD_MIX, crack: -200 } });
      const t = TARGET.run2;
      const m = stageOf(f, Math.round(t.from * rate), Math.round(t.to * rate)), b = stageOf(bare, Math.round(t.from * rate), Math.round(t.to * rate));
      // The layers are what gives it: without them the top two bands are 15 dB and more under.
      expect((m.bands[7] as number) - (b.bands[7] as number), `${rate}`).toBeGreaterThan(15);
      expect((m.bands[8] as number) - (b.bands[8] as number), `${rate}`).toBeGreaterThan(15);
    }
  });

  for (const rate of [48_000, 44_100]) {
    it(`measures as the target's swell stage at ${rate / 1000} kHz: its RMS within 2 dB, each of its nine bands within 3 dB but 500 Hz to 1 kHz (within 5.5 dB, under)`, () => {
      const s = swellStage(rate);
      const m = stageOf(s, 0, s.left.length);
      const say = `${rate}: RMS ${m.rms.toFixed(1)}, bands ${m.bands.map((b) => b.toFixed(1)).join(" ")}`;
      expect(Math.abs(m.rms - TARGET_SWELL.rms), say).toBeLessThanOrEqual(2);
      // The chord's own spectrum: with its 250 to 500 Hz band in, its 500 Hz to 1 kHz band falls 3.4 (48 kHz) and 5.2 dB (44.1 kHz)
      // under the target's, where the target's bed filled it.
      for (let b = 0; b < 9; b++) expect(Math.abs((m.bands[b] as number) - (TARGET_SWELL.bands[b] as number)), `${say}: band ${b}`).toBeLessThanOrEqual(b === 4 ? 5.5 : 3);
    });
  }

  it("is the target's bright swell alone, alone: its RMS within 2 dB of it, its top two bands within 3 dB, its peak under -6 dBFS", () => {
    for (const rate of [48_000, 44_100]) {
      const z = renderZip(rate, SWELL);
      const k = dbGain(COLD_MIX.zip);
      const s = { left: z.left.map((x) => x * k), right: z.right.map((x) => x * k), sampleRate: rate };
      const m = stageOf(s, 0, s.left.length);
      const say = `${rate}: RMS ${m.rms.toFixed(1)}, top ${(m.bands[7] as number).toFixed(1)} ${(m.bands[8] as number).toFixed(1)}`;
      expect(Math.abs(m.rms - TARGET_ZIP.rms), say).toBeLessThanOrEqual(2);
      expect(Math.abs((m.bands[7] as number) - TARGET_ZIP.top[0]), say).toBeLessThanOrEqual(3);
      expect(Math.abs((m.bands[8] as number) - TARGET_ZIP.top[1]), say).toBeLessThanOrEqual(3);
      expect(m.peak, say).toBeLessThanOrEqual(-6);
    }
  });

  it("is not a voice: the finish with its shriek has no steady pitch a voice would have in it", () => {
    const f = finishOf(48_000);
    const t = TARGET.run2;
    expect(voicing(mono(f), 48_000, 70, Math.round(t.from * 48_000), Math.round(t.to * 48_000))).toBeLessThan(0.8);
  });
});

describe("the finish, dense and sudden", () => {
  // The measured scare it is held to (10 ms blocks, dBFS): its body 0.85 s at -8 to -13 a block, mean -11 RMS, block peaks -1 to -5 (a
  // crest of 6 to 8 dB); under 250 Hz as loud as the whole, 250 Hz to 2 kHz 7 dB under that, over 2 kHz 16 under; from silence to
  // within a few dB of its body in 30 to 70 ms; cut to -47 within 50 ms. Its level now is the measured target's (above).
  const RATES = [48_000, 44_100] as const;

  it("is dense on each of its three runs, the runs within 1.5 dB of each other: no thin stretch (its level is the measured target's)", () => {
    for (const rate of RATES) {
      const f = finishOf(rate);
      const { body, runs } = bodyOf(f);
      expect(Math.max(...runs) - Math.min(...runs), `${rate}: ${runs.map((x) => x.toFixed(2)).join(" ")}`).toBeLessThanOrEqual(1.5);
      // Dense, and moving: every 60 ms (the measured scare's dips were 60 ms long) within 1.5 dB of its body; every 10 ms block within
      // 4 dB over it and nine in ten within 4 dB under, the rest single growl troughs (never two blocks in a row) no deeper than 6.5 dB
      // under.
      const rateW = Math.round(0.01 * rate), edge = Math.round(COLD_MIX.roarEdge * rate);
      for (const [a, b] of RUNS) {
        for (let i = frameAt(a, rate) + edge; i + 6 * rateW <= frameAt(b, rate); i += rateW) expect(Math.abs(db(rmsOf(f, i, i + 6 * rateW)) - body), `${rate}: 60 ms from ${((i / rate) * 1000).toFixed(0)} ms`).toBeLessThanOrEqual(1.5);
      }
      const blocks = blocksOf(f);
      let inRow = 0;
      for (const b of blocks) {
        expect(b.db - body, `${rate}: the block at ${(b.at * 1000).toFixed(0)} ms, ${b.db.toFixed(1)}`).toBeLessThanOrEqual(4);
        expect(b.db - body, `${rate}: the block at ${(b.at * 1000).toFixed(0)} ms, ${b.db.toFixed(1)}`).toBeGreaterThanOrEqual(-6.5);
        inRow = b.db - body < -4 ? inRow + 1 : 0;
        expect(inRow, `${rate}: two thin blocks in a row at ${(b.at * 1000).toFixed(0)} ms`).toBeLessThanOrEqual(1);
      }
      expect(blocks.filter((b) => b.db - body >= -4).length / blocks.length, `${rate}`).toBeGreaterThanOrEqual(0.9);
    }
  });

  it("moves on each run by itself: each run's own crest 5.5 dB or more, its 10 ms block peaks reaching -2.5 dBFS three times or more", () => {
    for (const rate of RATES) {
      const f = finishOf(rate);
      const w = Math.round(0.01 * rate), edge = Math.round(COLD_MIX.roarEdge * rate);
      for (const [k, [a, b]] of RUNS.entries()) {
        const from = frameAt(a, rate), to = frameAt(b, rate);
        const run = { left: f.left.subarray(from, to), right: f.right.subarray(from, to), sampleRate: rate };
        const crest = db(peakOf(run)) - db(rmsOf(run));
        expect(crest, `${rate}: run ${k}, ${crest.toFixed(2)}`).toBeGreaterThanOrEqual(5.5);
        let reaching = 0;
        for (let i = from + (a > 0 ? edge : 0); i + w <= to; i += w) if (db(peakOf({ left: f.left.subarray(i, i + w), right: f.right.subarray(i, i + w), sampleRate: rate })) >= -2.5) reaching++;
        expect(reaching, `${rate}: run ${k}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("has a crest of 6 to 8 dB: its peak at or under -1.5 dBFS, the body 6 to 8 dB under it", () => {
    for (const rate of RATES) {
      const f = finishOf(rate);
      const peak = db(peakOf(f));
      const crest = peak - bodyOf(f).body;
      expect(peak, `${rate}`).toBeLessThanOrEqual(-1.5);
      expect(crest, `${rate}: ${crest.toFixed(2)}`).toBeGreaterThanOrEqual(6);
      expect(crest, `${rate}: ${crest.toFixed(2)}`).toBeLessThanOrEqual(8);
    }
  });

  it("is over the walk on a speaker with nothing under 150 Hz (its bands are the measured target's)", () => {
    for (const rate of RATES) {
      const { joined } = bodyOf(finishOf(rate));
      // A small speaker that plays nothing under 150 Hz still gives it well over the walk before it (about -24 dBFS RMS).
      const hp = [highPass(150, Math.SQRT1_2, rate), highPass(150, Math.SQRT1_2, rate)] as const;
      const small = db(rmsOf({ left: joined.left.map((x) => tick(hp[0], x)), right: joined.right.map((x) => tick(hp[1], x)), sampleRate: rate }));
      expect(small, `${rate}: over 150 Hz ${small.toFixed(1)}`).toBeGreaterThanOrEqual(-16);
    }
  });

  it("comes from silence to within 3 dB of its body in 60 ms or less, the hit's transient first; back at full within the roar's edge after the black and the notch", () => {
    for (const rate of RATES) {
      const f = finishOf(rate);
      const { body } = bodyOf(f);
      const w = Math.round(0.01 * rate);
      let reached = Number.POSITIVE_INFINITY;
      for (let k = 0; k < 10; k++) if (db(rmsOf(f, k * w, (k + 1) * w)) >= body - 3) {
        reached = (k + 1) * 10;
        break;
      }
      expect(reached, `${rate}`).toBeLessThanOrEqual(60);
      // The hit's transient leads: over the first 3 ms more of what goes into the shaper is the hit's than the roar's, and the first
      // sample over a tenth of full scale is within its first 2 ms.
      const ms3 = Math.round(0.003 * rate);
      expect(rmsOf(f.hitIn, 0, ms3), `${rate}`).toBeGreaterThan(rmsOf(f.roarIn, 0, ms3));
      let first = -1;
      for (let i = 0; i < f.left.length && first < 0; i++) if (Math.abs(f.left[i] as number) > 0.1 || Math.abs(f.right[i] as number) > 0.1) first = i;
      expect(first / rate, `${rate}`).toBeLessThanOrEqual(0.002);
      // After the black (11) and after the notch (21): the first 10 ms block from the roar's edge within 3 dB of the body.
      for (const at of [11, 21]) {
        const i = frameAt(at, rate) + Math.round(COLD_MIX.roarEdge * rate);
        expect(db(rmsOf(f, i, i + w)), `${rate}: frame ${at}`).toBeGreaterThanOrEqual(body - 3);
      }
    }
  });

  it("keeps the notch as scored, holds the blast through the patterned black (5 to 10) at the body's level, and has the roar's own samples end on frame 30, the blast on from there", () => {
    for (const rate of RATES) {
      const f = finishOf(rate);
      const { body } = bodyOf(f);
      const edge = Math.round(COLD_MIX.roarEdge * rate);
      // The patterned black (5 to 10): the body held, within 1.5 dB.
      const inner = db(rmsOf(f, frameAt(5, rate), frameAt(11, rate)));
      expect(Math.abs(inner - body), `${rate}: ${inner.toFixed(1)}`).toBeLessThanOrEqual(1.5);
      // The notch (18 to 20): the scored level's own cut of the body, within 1 dB.
      const notch = db(rmsOf(f, frameAt(18, rate) + edge, frameAt(21, rate)));
      expect(Math.abs(notch - (body + db(ROAR_NOTCH))), `${rate}: ${notch.toFixed(1)}`).toBeLessThanOrEqual(1);
      // Frame 30: the roar's, the air's and the shriek's samples all over; the blast alone from there.
      const cut = frameAt(30, rate);
      for (let i = cut; i < f.left.length; i++) {
        expect(Math.abs(f.roarIn[i] as number), `${rate}: ${i}`).toBe(0);
        expect(Math.abs(f.layersIn[i] as number) > 0 && i > cut + Math.round(0.11 * rate) ? "crack or layer" : "none", `${rate}: ${i}`).toBe("none");
      }
      expect(rmsOf(f.blastIn, cut, f.left.length)).toBeGreaterThan(0);
    }
  });

  it("is 6 dB less under calm, the hit, the crack and the roar the same sound (no air, no shriek), its still about the target's first run less 6 dB", () => {
    for (const rate of RATES) {
      const full = finishOf(rate, { layers: false }), calm = finishOf(rate, { calm: true });
      const edge = Math.round(COLD_MIX.roarEdge * rate);
      const a = db(rmsOf(full, edge, frameAt(5, rate))), b = db(rmsOf(calm, edge, frameAt(5, rate)));
      expect(b - a, `${rate}`).toBeCloseTo(COLD_MIX.calmDrop, 2);
      const still = stageOf(calm, edge, frameAt(15, rate)).rms;
      expect(Math.abs(still - (TARGET.run1.rms + COLD_MIX.calmDrop)), `${rate}: ${still.toFixed(2)}`).toBeLessThanOrEqual(1);
    }
    // The same sound into the shaper on the scene's own graph: the calm sting's hit and roar go in at the full sting's levels, by the
    // same drive; only the finish's level after the shaper differs, by the drop.
    const chainOf = (calmly: boolean) => {
      const r = rig({ calm: calmly });
      r.catchBegins();
      r.frames(STRIKE);
      r.sting();
      const hit = r.sources().at(-1)!;
      const shaper = r.ctx.nodesOf("shaper")[0]!;
      const input = r.ctx.nodesOf("gain").find((g) => g.outputs.has(shaper))!;
      return { hit: next(hit, "gain")!.gain.value, hold: roarChain(r).hold.gain.target(), drive: input.gain.target(), level: roarChain(r).level.gain.target(), into: reaches(hit, shaper) };
    };
    const a = chainOf(false), b = chainOf(true);
    expect([b.hit, b.hold, b.drive, b.into]).toEqual([a.hit, a.hold, a.drive, true]);
    expect(b.level / a.level).toBeCloseTo(dbGain(COLD_MIX.calmDrop), 12);
  });

  it("is still a mass, not a voice, now saturated: no steady pitch in it", () => {
    const f = finishOf(48_000);
    const { joined } = bodyOf(f);
    expect(voicing(mono(joined), 48_000)).toBeLessThan(0.8);
  });

  it("passes the hit and the roar through one shaper of its own, built once, on the master's path under the page's volume and mute", () => {
    const r = rig();
    const shapers = r.ctx.nodesOf("shaper");
    expect(shapers.length).toBe(1);
    const shaper = shapers[0]!;
    expect(shaper.oversample).toBe("none");
    expect(Array.from(shaper.curve!)).toEqual(Array.from(finishCurve()));
    expect(reaches(shaper, r.master)).toBe(true);
    expect(reaches(shaper, r.scene)).toBe(false);
    r.catchBegins();
    r.frames(STRIKE);
    r.sting();
    const [roar] = roarsOf(r);
    const hit = r.sources().at(-1)!;
    expect(reaches(roar!, shaper)).toBe(true);
    expect(reaches(hit, shaper)).toBe(true);
    // Into it: the hit at its level under the roar, the roar whole, both driven by `finishDrive` over the curve's span.
    expect(next(hit, "gain")!.gain.value).toBeCloseTo(dbGain(COLD_MIX.hit + COLD_MIX.hitUnderRoar), 12);
    const input = r.ctx.nodesOf("gain").find((g) => g.outputs.has(shaper))!;
    expect(input.gain.value).toBeCloseTo(dbGain(COLD_MIX.finishDrive) / FINISH_SPAN, 12);
    // After it, only the finish's level (at most whole), then the master.
    expect(next(shaper, "gain")).toBe(roarChain(r).level);
    expect(roarChain(r).level.outputs.has(r.master)).toBe(true);
    r.frames(1.2);
    expect(r.ctx.nodesOf("shaper").length).toBe(1);
    // A sting with no finish is the hit alone, on the master, through the same shaper (its bound is the finish's).
    const alone = rig();
    alone.api.coldBeat({ kind: "sting" });
    const lone = alone.sources().at(-1)!;
    expect(reaches(lone, alone.master)).toBe(true);
    expect(reaches(lone, alone.ctx.nodesOf("shaper")[0]!)).toBe(true);
  });

  it("names its body on the hook as one number, the drive into the shaper, bounded: nothing set there passes the shaper's ceiling", () => {
    const r = rig();
    const hook = coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, route: () => null, mix: (v) => r.api.coldMix(v) });
    expect(hook.mix()!.finishDrive).toBe(COLD_MIX.finishDrive);
    const input = r.ctx.nodesOf("gain").find((g) => g.outputs.has(r.ctx.nodesOf("shaper")[0]!))!;
    hook.mix({ finishDrive: 3 });
    expect(input.gain.target()).toBeCloseTo(dbGain(3) / FINISH_SPAN, 12);
    // The most anything can be set to: the drive, the hit and the roar into the shaper as loud as they go, the roar's level after it
    // held to whole.
    const most = hook.mix({ finishDrive: 100, hit: 100, hitUnderRoar: 100, roar: 100, calmDrop: 100, crack: 100, roarIn: 100, air: 100, shriek: 100, blast: 100 })!;
    expect(most.finishDrive).toBeLessThanOrEqual(24);
    expect(most.blast).toBeLessThanOrEqual(24);
    expect(most.roar).toBeLessThanOrEqual(0);
    expect(most.calmDrop).toBeLessThanOrEqual(0);
    r.catchBegins();
    r.frames(STRIKE);
    r.sting();
    expect(roarChain(r).level.gain.target()).toBeLessThanOrEqual(1);
    for (const rate of RATES) expect(peakOf(finishOf(rate, { mix: most, through: true })), `${rate}`).toBeLessThanOrEqual(dbGain(FINISH_CEILING_DB));
  });
});

describe("the sting, out of the silence", () => {
  it("never starts the hit, the crack, the roar, the air or the shriek before the silence is down: a sting very early waits, a little early or late is at once", () => {
    for (const early of [0.6, 0.44, 0.015, 0.005, 0, -0.02]) {
      const r = rig();
      r.catchBegins();
      const stingAt = r.ctx.now + STRIKE;
      r.frames(0.2);
      r.ctx.now = Math.max(r.ctx.now, stingAt - early);
      const now = r.ctx.now;
      r.sting();
      const hit = r.sources().at(-1)!;
      const want = Math.max(stingAt - COLD_MIX.silenceEdge, now);
      expect(hit.startedAt, `${early}`).toBeCloseTo(want, 12);
      for (const x of [...roarsOf(r), ...airsOf(r), ...shrieksOf(r), ...r.ofLength(CRACK_LENGTH)]) expect(x.startedAt, `${early}`).toBe(hit.startedAt);
    }
  });
});

describe("a duck never held past its frames", () => {
  it("gives the bus back on the audio clock at the end of its frames or of the tear started in it, whichever is later, though no screen frame comes (a score's duck, through the hook)", () => {
    const r = rig();
    r.frames(0.2);
    const landed = r.ctx.now;
    r.api.coldDuck(0, 1 / SCARE_FPS);
    r.api.coldTear(1);
    expect(r.scene.gain.target(landed)).toBe(dbGain(COLD_MIX.duck));
    r.stall(0.6);
    const back = r.scene.gain.calls.find((c) => c.value === 1 && c.at > landed)!;
    expect(back).toBeDefined();
    const tear = r.ofLength(0.045).at(-1)!;
    const end = Math.max(landed + 1 / SCARE_FPS, tear.startedAt! + 0.045);
    expect(back.at).toBeCloseTo(end, 6);
    for (let at = landed; at < end; at += 0.001) expect(r.scene.gain.target(at)).toBe(dbGain(COLD_MIX.duck));
    expect(r.scene.gain.target(end + 0.001)).toBe(1);
  });
});

describe("the scare's one-shots in one screen frame", () => {
  for (const fps of [60, 15]) {
    it(`never start more together than the burst's ceiling, peak on peak, in the build or after a stall in it (${fps} frames a second)`, () => {
      const r = rig();
      r.lull();
      r.frames(2.6, fps);
      // A stall of 0.6 s over the build's densest frames (84 to 106), then on.
      r.stall(0.6);
      r.frames(0.6, fps);
      const tearPeak = peakOf(renderTear(RATE)), cracklePeak = peakOf(renderCrackle(RATE));
      const shots = [...r.ofLength(0.045).map((x) => ({ x, peak: tearPeak })), ...r.ofLength(CRACKLE_LENGTH).map((x) => ({ x, peak: cracklePeak }))];
      const at = new Map<number, number>();
      for (const { x, peak } of shots) at.set(x.startedAt!, (at.get(x.startedAt!) ?? 0) + next(x, "gain")!.gain.value * peak);
      for (const [time, sum] of at) expect(sum, `${time}`).toBeLessThanOrEqual(dbGain(COLD_MIX.burst) + 1e-9);
      // And no two of one sound start together.
      const tearStarts = r.ofLength(0.045).map((x) => x.startedAt);
      expect(new Set(tearStarts).size).toBe(tearStarts.length);
    });
  }
});

describe("the swell, driven and heard", () => {
  // The lull's beds as the mix stands them (the scene's mix measured the rain in the lull at -38.4 dBFS RMS): the swell starts under
  // them at 2.0 s and is over them from 3.0 s, rising.
  const BEDS_IN_THE_LULL = -38.4;
  for (const fps of [60, 30, 20, 15]) {
    for (const stall of [0, 0.4]) {
      it(`follows the lull's clock at ${fps} frames a second${stall > 0 ? ", across a stall of 0.4 s" : ""}, heard from its fade's end to the strike`, () => {
        const r = rig();
        r.lull();
        const gain = next(swellOf(r)!, "gain")!;
        const drone = rmsOf(renderSwell(RATE));
        let lullT = 0;
        const step = (dt: number): void => {
          r.frame(dt);
          lullT += dt;
          expect(gain.gain.target(), `${fps}: ${lullT.toFixed(3)} s`).toBeCloseTo(swellLevel(lullT, null, COLD_MIX), 9);
          const heard = db(drone * gain.gain.target());
          if (lullT >= COLD_MIX.swellFrom && lullT <= COLD_MIX.swellFrom + COLD_MIX.swellIn) expect(heard, `${fps}: ${lullT.toFixed(3)} s`).toBeLessThan(BEDS_IN_THE_LULL);
          if (lullT >= 3) expect(heard, `${fps}: ${lullT.toFixed(3)} s`).toBeGreaterThan(BEDS_IN_THE_LULL);
        };
        while (lullT < 2.5) step(1 / fps);
        if (stall > 0) {
          r.stall(stall);
          lullT += stall;
        }
        while (lullT < 4 - 1 / fps) step(1 / fps);
        r.catchBegins();
        const caught = lullT;
        const silenceAt = r.ctx.now + SWELL;
        // Its law through the catch's swell, to the silence; nothing from there.
        while (r.ctx.now + 1 / fps < silenceAt - 1e-9) {
          r.frame(1 / fps);
          lullT += 1 / fps;
          expect(gain.gain.target()).toBeCloseTo(swellLevel(lullT, caught, COLD_MIX), 9);
        }
        for (let k = 0; k < Math.round(SILENCE * fps); k++) {
          r.frame(1 / fps);
          expect(gain.gain.target(), `${fps}: in the silence`).toBe(0);
        }
        // By the swell's end the scene's loudest held sound short of the finish, and the finish a jump over it: its body 10 to 16 dB
        // over the swell at its peak (the measured scare stands 11 dB over what came before it).
        const jump = bodyOf(finishOf(48_000)).body - db(drone * swellLevel(caught + SWELL, caught, COLD_MIX));
        expect(jump, `${fps}`).toBeGreaterThanOrEqual(10);
        expect(jump, `${fps}`).toBeLessThanOrEqual(16);
      });
    }
  }
});

describe("the roar and the swell at the edges", () => {
  it("never starts the roar again at a negative place: a pause between an early sting and the roar's start", () => {
    const r = rig();
    r.catchBegins();
    const stingAt = r.ctx.now + STRIKE;
    r.frames(0.2);
    r.ctx.now = stingAt - COLD_MIX.silenceEdge - 0.005;
    r.sting();
    r.frame(0.001, false);
    r.frame(1 / 60, true);
    const roars = roarsOf(r);
    expect(roars.length).toBe(2);
    for (const x of roars) expect(x.startOffset, `${x.startedAt}`).toBeGreaterThanOrEqual(0);
  });

  it("does not sound two roars where play comes back within the hold's time: the held one is stopped as the new one starts", () => {
    const r = rig();
    r.catchBegins();
    r.frames(STRIKE);
    r.sting();
    r.frames(0.1);
    r.frame(1 / 60, false);
    r.frame(1 / 60, true);
    const [held, again] = roarsOf(r);
    expect(again).toBeDefined();
    expect(held!.stoppedAt).toBe(r.ctx.now);
  });

  it("lets the roar go once its samples have run out, so a pause after it leaves its hold whole", () => {
    const r = rig();
    r.catchBegins();
    r.frames(STRIKE);
    r.sting();
    r.frames(1.2);
    r.frames(0.3, 60, false);
    r.frames(0.1);
    expect(roarsOf(r).length).toBe(1);
    expect(roarChain(r).hold.gain.target()).toBe(1);
  });

  it("takes the swell away over a few milliseconds on a way out, not at once", () => {
    for (const out of ["end", "disposed"] as const) {
      const r = rig();
      r.lull();
      r.frames(3.5);
      const swell = swellOf(r)!;
      const gain = next(swell, "gain")!;
      const now = r.ctx.now;
      if (out === "end") r.api.coldEnd();
      else r.dispose();
      expect(gain.gain.calls.at(-1)!.value, out).toBe(0);
      expect(gain.gain.calls.at(-1)!.constant! * EDGE_TAUS, out).toBeLessThanOrEqual(COLD_MIX.roarEdge + 1e-12);
      expect(swell.stoppedAt!, out).toBeCloseTo(now + 2 * COLD_MIX.roarEdge, 12);
    }
  });

  it("sets the roar to nothing within its edge where the scare is let go in the finish", () => {
    const r = rig();
    r.catchBegins();
    r.frames(STRIKE);
    r.sting();
    r.frames(0.1);
    r.release();
    const last = roarChain(r).level.gain.calls.at(-1)!;
    expect([last.value, last.at]).toEqual([0, r.ctx.now]);
    expect(last.constant! * EDGE_TAUS).toBeLessThanOrEqual(COLD_MIX.roarEdge + 1e-12);
  });
});
