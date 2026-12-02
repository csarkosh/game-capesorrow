import { describe, expect, it } from "vitest";
import { CATCH_STRIKE_MS } from "../../src/game/coldOpen/coldCatch.js";
import { coldDebug } from "../../src/game/coldOpen/coldDebug.js";
import { COLD_MIX, FINISH_CEILING_DB, FINISH_SPAN, dbGain, finishCurve, swellLevel } from "../../src/game/coldOpen/coldMix.js";
import { ROAR_NOTCH, coldScore } from "../../src/game/coldOpen/coldScore.js";
import { COLD_JOBS, EDGE_TAUS, PAN_LAW, coldSound, type ColdFeed } from "../../src/game/coldOpen/coldSound.js";
import { motifScore, type MotifVariant } from "../../src/game/coldOpen/motif.js";
import { renderMotif } from "../../src/game/coldOpen/motifVoice.js";
import { CRACKLE_LENGTH, renderCrackle } from "../../src/game/coldOpen/sound/crackle.js";
import { ROAR_LENGTH } from "../../src/game/coldOpen/sound/roar.js";
import { renderHit, renderRiser } from "../../src/game/coldOpen/sound/sting.js";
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
import { bandShare, db, mono, peakOf, rmsOf, spectrumOf, voicing } from "./sound/measure.js";
import { RUNS, finishOf, frameAt, shapeBy, type Finish } from "./finish.js";
import { next, sceneHost, type SceneNode } from "./sceneAudio.js";

/** The scare's sound in the scene: the swell, the crackle, the duck, the roar, driven by the real player on the cold open's score. */

const RATE = 8_000;
const STRIKE = CATCH_STRIKE_MS / 1000;

function rig(o: { calm?: boolean; prepare?: boolean } = {}) {
  const bus = sceneHost();
  const s = coldSound();
  s.side.unlocked(bus.host);
  s.api.coldStart();
  if (o.prepare !== false) for (const job of COLD_JOBS) s.api.coldPrepare(job);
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
  const catchBegins = (): void => {
    api.coldBeat({ kind: "catch", why: "turned", x: 0, z: 0 });
    player.expect("sting", STRIKE);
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
const roarsOf = (r: ReturnType<typeof rig>): SceneNode[] => r.ofLength(ROAR_LENGTH);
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
    for (let k = 0; k < 21; k++) {
      r.frame();
      lullT += 1 / 60;
      expect(gain.gain.target(), `${lullT.toFixed(3)} s`).toBeCloseTo(swellLevel(lullT, caught, COLD_MIX), 9);
    }
    expect(gain.gain.target()).toBeCloseTo(dbGain(COLD_MIX.swellPeak), 6);
  });

  it("never clicks: its level eased on a short time constant, each frame's step a small share of its peak, from silence at its start", () => {
    const r = rig();
    r.lull();
    const gain = next(swellOf(r)!, "gain")!;
    r.frames(4);
    r.catchBegins();
    r.frames(STRIKE);
    const calls = gain.gain.calls;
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

  it("takes the strike's 350 ms the rest of the way when the catch comes early, and is the strike's rise alone before two seconds", () => {
    for (const at of [3, 1]) {
      const r = rig();
      r.lull();
      const gain = next(swellOf(r)!, "gain")!;
      r.frames(at);
      r.catchBegins();
      r.frames(STRIKE);
      expect(gain.gain.target(), `${at}`).toBeCloseTo(dbGain(COLD_MIX.swellPeak), 6);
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

describe("the gap", () => {
  const floor = dbGain(COLD_MIX.duck);
  const TEAR = 0.045;
  /** The scene's gain events that are the duck's (not the clear before the sting). */
  const duckCalls = (r: ReturnType<typeof rig>) => r.scene.gain.calls.filter((c) => c.value !== 0);
  /**
   * Every warning's tear sounds inside a hole over its whole length: the bus held at the duck's floor (or under, once the clear before
   * the sting has begun) from a duck's edge before its first sample to its last, every half millisecond.
   */
  const tearsInHoles = (r: ReturnType<typeof rig>, label: string): void => {
    for (const tear of r.ofLength(TEAR)) {
      const level = next(tear, "gain")!.gain.value;
      expect(level, label).toBeGreaterThan(0);
      for (let k = 0; k < Math.round(TEAR * 2000); k++) {
        const at = tear.startedAt! + k / 2000;
        expect(r.scene.gain.target(at), `${label}: a tear at ${tear.startedAt!.toFixed(4)} s, ${(k / 2).toFixed(1)} ms in`).toBeLessThanOrEqual(floor);
      }
      // The hole's edge was down a duck's edge or more before it started.
      const down = duckCalls(r).filter((c) => c.at <= tear.startedAt! + 1e-9).at(-1)!;
      expect([down.value, tear.startedAt! - down.at >= COLD_MIX.duckEdge - 1e-9], label).toEqual([floor, true]);
    }
  };

  for (const fps of [60, 30, 20, 15]) {
    for (const phase of [0, 0.2, 0.37, 0.5, 0.71, 0.9]) {
      it(`holes the scene's whole bus on frames -10, -6 and -3, each tear inside its hole over its whole length, whole between (${fps} frames a second, phase ${phase})`, () => {
        const r = rig();
        r.frames(0.2);
        // The catch on a screen frame, then the screen frames at `fps`, offset by `phase` of a frame.
        r.catchBegins();
        const stingAt = r.ctx.now + STRIKE;
        const clearAt = stingAt - 2 * COLD_MIX.stingClear;
        const frames: number[] = [];
        r.frame(phase / fps);
        frames.push(r.ctx.now);
        while (r.ctx.now + 1 / fps < stingAt - 1e-9) {
          r.frame(1 / fps);
          frames.push(r.ctx.now);
        }
        // All three tears, one each, in order of the warnings.
        const tears = r.ofLength(TEAR).map((x) => x.startedAt!).sort((a, b) => a - b);
        expect(tears.length).toBe(3);
        tearsInHoles(r, `${fps} fps`);
        // The holes fall on frames -10, -6 and -3: each goes down on the screen frame that lands on its warning or first passes it, and
        // nowhere else; it holds through its frame and its tear, and the bus is whole on every other screen frame before the clear (a
        // hole whose giving back would come within two edges of the clear runs on into it).
        const warnings = [-10, -6, -3].map((w) => stingAt + w / SCARE_FPS);
        const downs = duckCalls(r).filter((c) => c.value === floor);
        for (const w of warnings) expect(downs.some((c) => c.at >= w - 1e-9 && c.at < w + 1 / SCARE_FPS + 1 / fps + 1e-9), `a hole on ${w}`).toBe(true);
        for (const c of downs) expect(warnings.some((w) => c.at >= w - 1e-9 && c.at < w + 1 / SCARE_FPS + 1 / fps + 1e-9), `a hole at ${c.at}`).toBe(true);
        const holeEnds = warnings.map((w, k) => {
          const end = Math.max(w + 1 / SCARE_FPS, tears[k]! + TEAR);
          return end + 2 * COLD_MIX.duckEdge > clearAt ? clearAt : end;
        });
        for (const at of frames) {
          if (at >= clearAt) continue;
          const inHole = warnings.some((w, k) => at >= w - 1e-9 && at < holeEnds[k]! - 1e-9);
          const onWarning = warnings.some((w) => at >= w - 1e-9 && at < w + 1 / SCARE_FPS - 1e-9);
          if (onWarning) expect(r.scene.gain.target(at), `on a warning at ${at.toFixed(4)}`).toBe(floor);
          else if (!inHole) expect(r.scene.gain.target(at), `between the warnings at ${at.toFixed(4)}`).toBe(1);
        }
        // The -10 and -6 holes each given back on the audio clock at their ends, before the next warning (where a hole's tear runs on
        // into the next warning, at 15 frames a second, the two are one hole).
        for (const k of [0, 1]) if (holeEnds[k]! < warnings[k + 1]!) expect(duckCalls(r).some((c) => c.value === 1 && c.at >= holeEnds[k]! - 1e-9 && c.at < warnings[k + 1]!), `given back after ${k}`).toBe(true);
        for (const c of duckCalls(r)) {
          expect(c.kind).toBe("target");
          expect(c.constant! * 4.6).toBeLessThanOrEqual(COLD_MIX.duckEdge + 1e-12);
        }
        // Given back by the sting; the duck no more after it.
        r.sting();
        expect(r.ducks.at(-1)).toBe(1);
        const events = r.scene.gain.calls.length;
        r.api.coldDuck(0);
        expect(r.scene.gain.calls.length).toBe(events);
      });
    }
  }

  for (const catchAt of [2.0, 2.6, 3.1, 3.3]) {
    for (const fps of [60, 30]) {
      it(`holds the bus down only in the three holes, though the build sounds between the warnings (a catch at ${catchAt} s of the lull, ${fps} frames a second)`, () => {
        const r = rig();
        r.lull();
        r.frames(catchAt, fps);
        r.catchBegins();
        const catchTime = r.ctx.now;
        const stingAt = catchTime + STRIKE;
        const clearAt = stingAt - 2 * COLD_MIX.stingClear;
        const frameTimes: number[] = [];
        while (r.ctx.now + 1 / fps < stingAt - 1e-9) {
          r.frame(1 / fps);
          frameTimes.push(r.ctx.now);
        }
        const warnings = [-10, -6, -3].map((w) => stingAt + w / SCARE_FPS);
        // The warnings' tears: started a duck's edge after a screen frame (under the hole), inside a warning's window; the build's
        // ticks start on the screen frame itself.
        const delayed = (t: number): boolean => frameTimes.some((f) => Math.abs(t - COLD_MIX.duckEdge - f) < 1e-9);
        const tears = r.ofLength(TEAR).map((x) => x.startedAt!).filter((t) => t > catchTime && delayed(t)).sort((a, b) => a - b);
        expect(tears.length).toBe(3);
        const downs = duckCalls(r).filter((c) => c.value === floor && c.at >= catchTime - 1e-9);
        const windows = warnings.map((w, k) => {
          const down = downs.filter((c) => c.at >= w - 1e-9 && c.at < w + 1 / SCARE_FPS + 1 / fps + 1e-9)[0]!.at;
          const end = Math.max(w + 1 / SCARE_FPS, tears[k]! + TEAR);
          return [down, end + 2 * COLD_MIX.duckEdge > clearAt ? clearAt : end] as const;
        });
        // Over the whole strike before the clear, every half millisecond: the floor in a hole, whole outside them.
        let down = 0;
        for (let t = catchTime + 0.0005; t < clearAt - 0.0005; t += 0.0005) {
          const inHole = windows.some(([a, b]) => t >= a + 1e-6 && t < b - 1e-6);
          const near = windows.some(([a, b]) => Math.abs(t - a) < 1e-6 || Math.abs(t - b) < 1e-6);
          if (near) continue;
          const v = r.scene.gain.target(t);
          if (inHole) expect(v, `in a hole at ${(t - stingAt).toFixed(4)}`).toBeLessThanOrEqual(floor);
          else expect(v, `outside the holes at ${(t - stingAt).toFixed(4)}`).toBe(1);
          if (v < 1) down += 0.0005;
        }
        // At most the three holes' time.
        expect(down).toBeLessThanOrEqual(windows.reduce((n, [a, b]) => n + (b - a), 0) + 0.002);
      });
    }
  }

  for (const fps of [20, 15]) {
    it(`never writes the scene whole within two edges of the clear, at ${fps} frames a second, at any phase`, () => {
      for (let k = 0; k < 100; k++) {
        const r = rig();
        r.frames(0.2);
        r.catchBegins();
        const stingAt = r.ctx.now + STRIKE;
        const clearAt = stingAt - 2 * COLD_MIX.stingClear;
        r.frame(k / 100 / fps);
        while (r.ctx.now + 1 / fps < stingAt - 1e-9) r.frame(1 / fps);
        for (const c of r.scene.gain.calls) if (c.value === 1) expect(c.at, `phase ${k / 100}`).toBeLessThanOrEqual(clearAt - 2 * COLD_MIX.duckEdge + 1e-9);
      }
    });
  }

  for (const [ahead, w] of [[0.04, -3], [0.14, -6], [0.24, -10]] as const) {
    for (const late of [0.001, 0.002, 0.003, 0.008]) {
      it(`never raises the scene once the clear has begun: the audio clock ${ahead * 1000} ms ahead, a frame ${late * 1000} ms before the ${w} warning ends`, () => {
        const r = rig();
        r.frames(0.2);
        r.catchBegins();
        const stingAt = r.ctx.now + STRIKE;
        const stingT = r.clock() + STRIKE;
        // A pause in the strike: the audio clock runs on, the scare's stands still.
        r.frame(ahead, false);
        // The first screen frame on the warning lands in its last milliseconds (the one before it just short of its start).
        const land = stingT + (w + 1) / SCARE_FPS - late;
        const before = stingT + w / SCARE_FPS - 0.001;
        while (r.clock() + 1 / 60 < before - 1e-9) r.frame();
        r.frame(before - r.clock());
        r.frame(land - r.clock());
        const check = (): void => {
          for (const c of r.scene.gain.calls) if (c.value > 0) expect(c.at, `a write of ${c.value} at ${c.at.toFixed(4)}`).toBeLessThan(stingAt - 2 * COLD_MIX.stingClear);
          for (let k = 0; k <= 10; k++) expect(r.scene.gain.target(stingAt - COLD_MIX.stingClear + k / 1000)).toBe(0);
        };
        check();
        while (r.ctx.now + 1 / 60 < stingAt - 1e-9) r.frame();
        check();
      });
    }
  }

  for (const stall of [
    { name: "a stall of 0.33 s over all three warnings to the sting", from: STRIKE - 1 / 60, length: STRIKE - 1 / 60 },
    { name: "a stall of 120 ms over the -6 and into the -3 warning", from: 0.215, length: 0.12 },
    { name: "a stall of 120 ms over the -3 warning to the sting", from: 0.12, length: 0.12 },
  ]) {
    it(`never plays a warning's tear outside its hole: ${stall.name}`, () => {
      const r = rig();
      r.catchBegins();
      const stingAt = r.ctx.now + STRIKE;
      while (r.ctx.now + 1 / 60 <= stingAt - stall.from + 1e-9) r.frame();
      r.stall(stall.length);
      while (r.ctx.now + 1 / 60 < stingAt - 1e-9) r.frame();
      r.stall(Math.max(0, stingAt - r.ctx.now));
      r.sting();
      // Each tear heard is inside a hole; a warning passed in the stall to the sting is heard at its hole's level (nothing).
      tearsInHoles(r, stall.name);
      expect(r.ofLength(0.045).length).toBeLessThanOrEqual(3);
      // The duck given back at the sting.
      expect(r.ducks.at(-1)).toBe(1);
    });
  }

  it("gives the bus back whole on every way out while a hole holds it", () => {
    for (const out of ["release", "end", "disposed"] as const) {
      const r = rig();
      r.catchBegins();
      // Into the first warning's frame.
      r.frames((STRIKE - 10 / SCARE_FPS) + 0.01);
      expect(r.scene.gain.target(), out).toBe(dbGain(COLD_MIX.duck));
      if (out === "release") r.release();
      else if (out === "end") r.api.coldEnd();
      else r.dispose();
      expect(r.scene.gain.target(), out).toBe(1);
    }
  });
});

describe("the roar's gain on the audio clock", () => {
  const full = dbGain(COLD_MIX.roar);
  const scored = (f: number): number => (f < 5 ? 1 : f < 11 ? 0 : f < 18 ? 1 : f < 21 ? ROAR_NOTCH : f < 30 ? 1 : 0);
  /** The roar's gain, frame by frame of the finish from `from` on, as the audio clock has it (half a frame into each), from `at`. */
  const asScored = (r: ReturnType<typeof rig>, at: number, from: number, label: string): void => {
    const { level } = roarChain(r);
    for (let f = from; f <= 36; f++) expect(level.gain.target(at + (f - from + 0.5) / SCARE_FPS), `${label}: frame ${f}`).toBeCloseTo(scored(f) * full, 12);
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
      r.frames(1.3, fps);
      asScored(r, stingAt, 0, `after ${fps} fps`);
      for (const c of roarChain(r).level.gain.calls) {
        expect(c.kind).toBe("target");
        expect(c.constant! * EDGE_TAUS).toBeLessThanOrEqual(COLD_MIX.roarEdge + 1e-12);
      }
    });
  }

  for (const at of [4, 10, 17, 18, 19, 20, 28]) {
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

  for (const at of [3, 9, 19]) {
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
      for (let f = Math.ceil(o * SCARE_FPS); f <= 36; f++) expect(level.gain.target(resumed + (f + 0.5) / SCARE_FPS - o), `frame ${f}`).toBeCloseTo(scored(f) * full, 12);
    });
  }
});

describe("the roar", () => {
  for (const fps of [60, 20, 15]) {
    it(`is cut by the picture: full, silent on the black, full, a notch on the mirrored frames, full, dead on frame 30 (${fps} frames a second)`, () => {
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
      const want = (f: number): number => (f < 5 ? 1 : f < 11 ? 0 : f < 18 ? 1 : f < 21 ? ROAR_NOTCH : f < 30 ? 1 : 0);
      expect(level.gain.target()).toBeCloseTo(full, 12);
      for (let k = 0; k < Math.round(1.2 * fps); k++) {
        r.frame(1 / fps);
        const f = Math.floor((r.clock() - stingT) * SCARE_FPS + 1e-6);
        // On the audio clock, a microsecond in (a screen frame on a frame's edge reads the frame it begins: the schedule's step there).
        expect(level.gain.target(r.ctx.now + 1e-6), `frame ${f}`).toBeCloseTo(want(f) * full, 12);
      }
      for (const c of level.gain.calls) {
        expect(c.kind).toBe("target");
        // 99 % there within 5 ms: no fade, no click.
        expect(c.constant! * 4.6).toBeLessThanOrEqual(COLD_MIX.roarEdge + 1e-12);
      }
      // Its samples end on frame 30 too: nothing of it rings into the black.
      expect(roar!.startedAt! + (roar!.buffer as { length: number }).length / RATE).toBeCloseTo(stingAt + 30 / SCARE_FPS, 9);
      expect(roarsOf(r).length).toBe(1);
    });
  }

  it("leaves nothing of the scare sounding into the black: everything of it has ended by frame 30", () => {
    const r = rig();
    r.lull();
    r.frames(3);
    r.catchBegins();
    r.frames(STRIKE);
    const stingAt = r.ctx.now;
    r.sting();
    r.frames(1.2);
    const mine = [...r.ofLength(SWELL_LOOP), ...r.ofLength(CRACKLE_LENGTH), ...r.ofLength(0.045), ...roarsOf(r)];
    for (const s of mine) {
      const ends = s.stoppedAt ?? s.startedAt! + (s.loop ? Infinity : (s.buffer as { length: number }).length / RATE);
      expect(ends).toBeLessThanOrEqual(stingAt + 30 / SCARE_FPS + 1e-9);
    }
    // Nothing of it started after the sting but the roar.
    expect(r.sources().filter((s) => s.startedAt! > stingAt + 1e-9).length).toBe(0);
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
});

describe("the calm variant", () => {
  it("has no swell and no crackle or gap; on the sting the hit and the roar 6 dB less for the still's half second, then cut", () => {
    const r = rig({ calm: true });
    r.lull();
    r.frames(4);
    const catchAt = r.ctx.now;
    r.catchBegins();
    r.frames(STRIKE);
    expect(r.ofLength(CRACKLE_LENGTH)).toEqual([]);
    // No hole: the bus's scene is written twice, both at the catch: whole, and its clear before the sting.
    expect(r.scene.gain.calls.map((c) => [c.value, c.at, c.kind, c.constant])).toEqual([
      [1, catchAt, "target", COLD_MIX.duckEdge / EDGE_TAUS],
      [0, catchAt + STRIKE - 2 * COLD_MIX.stingClear, "target", COLD_MIX.stingClear / EDGE_TAUS],
    ]);
    const stingT = r.clock();
    r.sting();
    const hit = r.sources().at(-1)!;
    // Into the shaper as the full finish's (the same sound); the 6 dB off after it, on the finish's level, with the roar's.
    expect(next(hit, "gain")!.gain.value).toBeCloseTo(dbGain(COLD_MIX.hit + COLD_MIX.hitUnderRoar), 12);
    expect(reaches(hit, r.ctx.nodesOf("shaper")[0]!)).toBe(true);
    const { level } = roarChain(r);
    const less = dbGain(COLD_MIX.roar + COLD_MIX.calmDrop);
    expect(level.gain.target()).toBeCloseTo(less, 12);
    for (let k = 0; k < 40; k++) {
      r.frame();
      const f = Math.floor((r.clock() - stingT) * SCARE_FPS + 1e-6);
      expect(level.gain.target(r.ctx.now + 1e-6), `${f}`).toBeCloseTo(f < 15 ? less : 0, 12);
    }
  });
});

describe("the scare's mix", () => {
  it("is on the measuring hook with the rest of the scene's numbers, and a number set there reaches the live scene", () => {
    const r = rig();
    const hook = coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, route: () => null, mix: (v) => r.api.coldMix(v) });
    expect(hook.mix()).toMatchObject({ swellFrom: COLD_MIX.swellFrom, swellIn: COLD_MIX.swellIn, swellFloor: COLD_MIX.swellFloor, swellPeak: COLD_MIX.swellPeak, crackle: COLD_MIX.crackle, tear: COLD_MIX.tear, roar: COLD_MIX.roar, hitUnderRoar: COLD_MIX.hitUnderRoar, finishDrive: COLD_MIX.finishDrive, calmDrop: COLD_MIX.calmDrop, duck: COLD_MIX.duck, duckEdge: COLD_MIX.duckEdge, roarEdge: COLD_MIX.roarEdge, stingClear: COLD_MIX.stingClear, burst: COLD_MIX.burst });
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
      // By construction: the shaper's ceiling (nothing after it but levels of at most whole) and all of the cleared scene at once.
      expect(w.ceiling + w.sceneAtSting, `${rate}`).toBeLessThanOrEqual(dbGain(-1));
      expect(w.hitAndRoar, `${rate}`).toBeLessThanOrEqual(w.ceiling);
      // The finish the loudest thing the scene makes: its body over the hit's own first second through the shaper, and over the
      // catch's chord.
      expect(w.roarRms, `${rate}`).toBeGreaterThan(w.hitRms);
      expect(w.roarRms, `${rate}`).toBeGreaterThan(w.chordRms);
    }
  });

  it("brings the swell at its peak between the riser and the catch's chord, under the chord", () => {
    const swell = rmsOf(renderSwell(48_000)) * dbGain(COLD_MIX.swellPeak);
    const riser = rmsOf(renderRiser(48_000)) * dbGain(COLD_MIX.riser);
    const chord = rmsOf(renderMotif(motifScore("catch"), 48_000)) * dbGain(COLD_MIX.motifCatch);
    expect(swell).toBeGreaterThan(riser);
    expect(swell).toBeLessThan(chord);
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
 * The worst case at the sting, at full volume, from the real instruments and the real mix: the finish (the hit and the roar through the
 * shaper, which nothing after it but levels of at most whole can raise: at most the curve's ceiling, by construction), and everything of
 * the bus's scene at its peak in its worst phase, all at once (the swell at its peak, the catch's chord, the riser, the beds outside the
 * lull with the world's bus held at full scale, the scare's one-shots at the burst's ceiling, which a passed frame's batch cannot pass,
 * the breaths at a sprint, the loudest step and its echo, the gutter at its downpipe and the nearest creak, each placed one at the pan
 * law's lift), and what was once left out of the sum as counted at its loudest: an earlier appearance's motif phrase still in its fade
 * (the loudest of them at full), a second creak in the last one's cut, and three more steps and their echoes at their loudest; all of
 * it under the clear that has taken the scene down by the sting (`e^-4.6`, the most it can be when the hit starts).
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
    swell: peakOf(renderSwell(rate)) * dbGain(COLD_MIX.swellPeak),
    chord: peakOf(chordSamples) * dbGain(COLD_MIX.motifCatch),
    riser: peakOf(renderRiser(rate)) * dbGain(COLD_MIX.riser),
    // The beds outside the lull (a catch with none, or early in its fade), the world's bus at full scale.
    beds: COLD_MIX.worldShare,
    oneShots: dbGain(COLD_MIX.burst),
    // The scene's own loops and steps, at their loudest.
    breath: (peakOf(renderBreath("settled", rate)) * dbGain(COLD_MIX.breathSettled) + peakOf(renderBreath("frightened", rate)) * dbGain(COLD_MIX.breathFrightened)) * dbGain(COLD_MIX.breathSprint),
    steps: step * dbGain(COLD_MIX.steps),
    echo: echo * dbGain(COLD_MIX.steps) * dbGain(COLD_MIX.echo),
    gutter: peakOf(renderGutter(rate)) * dbGain(COLD_MIX.gutter) * PAN_LAW,
    creak: creak * dbGain(COLD_MIX.creak32) * PAN_LAW,
    // What was left out before, now counted: an earlier phrase in its fade, a second creak in the last one's cut, three more steps
    // and their echoes.
    phrase: phrase * dbGain(Math.max(COLD_MIX.motifA4, COLD_MIX.motifA3, COLD_MIX.motifA2, COLD_MIX.motifA1, COLD_MIX.motifA0, COLD_MIX.motifOmen)),
    secondCreak: creak * dbGain(COLD_MIX.creak32) * PAN_LAW,
    moreSteps: 3 * step * dbGain(COLD_MIX.steps),
    moreEchoes: 3 * echo * dbGain(COLD_MIX.steps) * dbGain(COLD_MIX.echo),
  };
  const scene = Object.values(sources).reduce((a, b) => a + b, 0);
  // The clear runs `stingClear` on a time constant of a 4.6th of it before the sting: the scene is at e^-4.6 of itself, or less, from it.
  const cleared = Math.exp(-EDGE_TAUS);
  const curve = finishCurve();
  let ceiling = 0;
  for (const v of curve) ceiling = Math.max(ceiling, Math.abs(v));
  const f = finishOf(rate);
  let top = 0, finishPeak = 0;
  for (let i = 0; i < Math.round(0.05 * rate); i++) top = Math.max(top, Math.max(Math.abs(f.left[i] as number), Math.abs(f.right[i] as number)) + cleared * scene);
  finishPeak = peakOf(f);
  // The hit alone through the shaper, at its level into it, for its first second.
  let hitSq = 0;
  const drive = dbGain(COLD_MIX.finishDrive) * dbGain(COLD_MIX.hit + COLD_MIX.hitUnderRoar) / FINISH_SPAN;
  for (const ch of [hit.left, hit.right]) for (let i = 0; i < rate; i++) hitSq += shapeBy(curve, (ch[i] as number) * drive) ** 2;
  const { body } = bodyOf(f);
  return {
    top,
    ceiling,
    hitAndRoar: finishPeak,
    scene,
    sceneAtSting: cleared * scene,
    sources,
    roarRms: dbGain(body),
    hitRms: Math.sqrt(hitSq / (2 * rate)),
    chordRms: rmsOf(chordSamples) * dbGain(COLD_MIX.motifCatch),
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

describe("the finish, dense and sudden", () => {
  // The measured scare it is held to (10 ms blocks, dBFS): its body 0.85 s at -8 to -13 a block, mean -11 RMS, block peaks -1 to -5 (a
  // crest of 6 to 8 dB); under 250 Hz as loud as the whole, 250 Hz to 2 kHz 7 dB under that, over 2 kHz 16 under; from silence to
  // within a few dB of its body in 30 to 70 ms; cut to -47 within 50 ms. Ours at the page's full volume: the body at -8.
  const BODY = -8;
  const RATES = [48_000, 44_100] as const;

  it("is -8 dBFS RMS within 1 dB on each of the roar's three runs, each -8.5 or louder, the runs within 1.5 dB; dense: no thin stretch", () => {
    for (const rate of RATES) {
      const f = finishOf(rate);
      const { runs } = bodyOf(f);
      for (const [k, run] of runs.entries()) {
        expect(Math.abs(run - BODY), `${rate}: run ${k} at ${run.toFixed(2)}`).toBeLessThanOrEqual(1);
        expect(run, `${rate}: run ${k}`).toBeGreaterThanOrEqual(-8.5);
      }
      expect(Math.max(...runs) - Math.min(...runs), `${rate}: ${runs.map((x) => x.toFixed(2)).join(" ")}`).toBeLessThanOrEqual(1.5);
      // Dense, and moving: every 60 ms (the measured scare's dips were 60 ms long) within 1.5 dB of the body's -8; every 10 ms block
      // within 4 dB over it and nine in ten within 4 dB under, the rest single growl troughs (never two blocks in a row) no deeper
      // than 6.5 dB under.
      const rateW = Math.round(0.01 * rate), edge = Math.round(COLD_MIX.roarEdge * rate);
      for (const [a, b] of RUNS) {
        for (let i = frameAt(a, rate) + edge; i + 6 * rateW <= frameAt(b, rate); i += rateW) expect(Math.abs(db(rmsOf(f, i, i + 6 * rateW)) - BODY), `${rate}: 60 ms from ${((i / rate) * 1000).toFixed(0)} ms`).toBeLessThanOrEqual(1.5);
      }
      const blocks = blocksOf(f);
      let inRow = 0;
      for (const b of blocks) {
        expect(b.db - BODY, `${rate}: the block at ${(b.at * 1000).toFixed(0)} ms, ${b.db.toFixed(1)}`).toBeLessThanOrEqual(4);
        expect(b.db - BODY, `${rate}: the block at ${(b.at * 1000).toFixed(0)} ms, ${b.db.toFixed(1)}`).toBeGreaterThanOrEqual(-6.5);
        inRow = b.db - BODY < -4 ? inRow + 1 : 0;
        expect(inRow, `${rate}: two thin blocks in a row at ${(b.at * 1000).toFixed(0)} ms`).toBeLessThanOrEqual(1);
      }
      expect(blocks.filter((b) => b.db - BODY >= -4).length / blocks.length, `${rate}`).toBeGreaterThanOrEqual(0.9);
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

  it("is low-dominant: under 250 Hz most of it, 250 Hz to 2 kHz 6 to 8 dB under that, over 2 kHz 14 to 18 dB under; over the walk on a speaker with nothing under 150 Hz", () => {
    for (const rate of RATES) {
      const f = finishOf(rate);
      const { body, joined } = bodyOf(f);
      const sp = spectrumOf([joined.left, joined.right], rate, 0, joined.left.length, 4096);
      const band = (lo: number, hi: number): number => body + 10 * Math.log10(bandShare(sp, lo, hi));
      const low = band(0, 250), mid = band(250, 2000), high = band(2000, rate / 2);
      expect(body - low, `${rate}: low ${low.toFixed(1)} of ${body.toFixed(1)}`).toBeLessThanOrEqual(1.5);
      expect(low - mid, `${rate}: mid ${(mid - low).toFixed(1)}`).toBeGreaterThanOrEqual(6);
      expect(low - mid, `${rate}: mid ${(mid - low).toFixed(1)}`).toBeLessThanOrEqual(8);
      expect(low - high, `${rate}: high ${(high - low).toFixed(1)}`).toBeGreaterThanOrEqual(14);
      expect(low - high, `${rate}: high ${(high - low).toFixed(1)}`).toBeLessThanOrEqual(18);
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

  it("keeps the notch and the black as scored, and is dead within 5 ms of frame 30 with nothing ringing after", () => {
    for (const rate of RATES) {
      const f = finishOf(rate);
      const { body } = bodyOf(f);
      const edge = Math.round(COLD_MIX.roarEdge * rate);
      // The black (5 to 10): nothing, the hit's tail too, from the edge on.
      expect(peakOf({ left: f.left.subarray(frameAt(5, rate) + edge, frameAt(11, rate)), right: f.right.subarray(frameAt(5, rate) + edge, frameAt(11, rate)), sampleRate: rate }), `${rate}`).toBeLessThan(0.01 * peakOf(f));
      // The notch (18 to 20): the scored level's own cut of the body, within 1 dB.
      const notch = db(rmsOf(f, frameAt(18, rate) + edge, frameAt(21, rate)));
      expect(Math.abs(notch - (body + db(ROAR_NOTCH))), `${rate}: ${notch.toFixed(1)}`).toBeLessThanOrEqual(1);
      // Frame 30: under a hundredth of its peak within the edge, under -80 dBFS by two, and nothing after the roar's own samples end.
      const cut = frameAt(30, rate);
      for (let i = cut + edge; i < f.left.length; i++) {
        const v = Math.max(Math.abs(f.left[i] as number), Math.abs(f.right[i] as number));
        expect(v, `${rate}: ${((i - cut) / rate * 1000).toFixed(2)} ms after frame 30`).toBeLessThan(i < cut + 2 * edge ? 0.01 * peakOf(f) : 1e-4);
      }
    }
  });

  it("is 6 dB less under calm, its body about -14 dBFS RMS, the same sound", () => {
    for (const rate of RATES) {
      const full = finishOf(rate), calm = finishOf(rate, { calm: true });
      const edge = Math.round(COLD_MIX.roarEdge * rate);
      const a = db(rmsOf(full, edge, frameAt(5, rate))), b = db(rmsOf(calm, edge, frameAt(5, rate)));
      expect(b - a, `${rate}`).toBeCloseTo(COLD_MIX.calmDrop, 2);
      const still = db(rmsOf(calm, edge, frameAt(15, rate)));
      expect(Math.abs(still - (BODY + COLD_MIX.calmDrop)), `${rate}: ${still.toFixed(2)}`).toBeLessThanOrEqual(1);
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
    // A sting with no finish is the hit alone, on the master, not through it.
    const alone = rig();
    alone.api.coldBeat({ kind: "sting" });
    const lone = alone.sources().at(-1)!;
    expect(reaches(lone, alone.master)).toBe(true);
    expect(reaches(lone, alone.ctx.nodesOf("shaper")[0]!)).toBe(false);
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
    const most = hook.mix({ finishDrive: 100, hit: 100, hitUnderRoar: 100, roar: 100, calmDrop: 100 })!;
    expect(most.finishDrive).toBeLessThanOrEqual(24);
    expect(most.roar).toBeLessThanOrEqual(0);
    expect(most.calmDrop).toBeLessThanOrEqual(0);
    r.catchBegins();
    r.frames(STRIKE);
    r.sting();
    expect(roarChain(r).level.gain.target()).toBeLessThanOrEqual(1);
    for (const rate of RATES) expect(peakOf(finishOf(rate, { mix: most })), `${rate}`).toBeLessThanOrEqual(dbGain(FINISH_CEILING_DB));
  });
});

describe("the sting, cleared", () => {
  it("takes the bus's whole scene down over the strike's last moments, through the warnings' holes, so nothing of it is under the hit", () => {
    const r = rig();
    r.lull();
    r.frames(3);
    r.catchBegins();
    const stingAt = r.ctx.now + STRIKE;
    r.frames(STRIKE - 1 / 60);
    const clear = r.scene.gain.calls.filter((c) => c.value === 0);
    expect(clear.length).toBeGreaterThan(0);
    // Down from two clears before the sting, on a time constant that has it at a hundredth of itself one clear before it.
    for (const c of clear) {
      expect(c.at).toBeCloseTo(stingAt - 2 * COLD_MIX.stingClear, 9);
      expect(c.constant!).toBeCloseTo(COLD_MIX.stingClear / EDGE_TAUS, 12);
    }
    expect(r.scene.gain.target(stingAt - COLD_MIX.stingClear)).toBe(0);
    expect(COLD_MIX.stingClear).toBeLessThanOrEqual(0.015);
  });

  it("never starts the hit or the roar before the clear is done: a sting a little early waits for it, a late one is at once", () => {
    for (const early of [0.015, 0.005, 0, -0.02]) {
      const r = rig();
      r.catchBegins();
      const stingAt = r.ctx.now + STRIKE;
      r.frames(0.2);
      r.ctx.now = stingAt - early;
      r.sting();
      const hit = r.sources().at(-1)!;
      const roar = roarsOf(r)[0]!;
      expect(hit.startedAt, `${early}`).toBeCloseTo(Math.max(stingAt - COLD_MIX.stingClear, stingAt - early), 12);
      expect(roar.startedAt, `${early}`).toBe(hit.startedAt);
      expect(next(hit, "gain")!.gain.value).toBeCloseTo(dbGain(COLD_MIX.hit + COLD_MIX.hitUnderRoar), 12);
    }
  });
});

describe("a hole never held past its frames", () => {
  it("gives the bus back on the audio clock at its frame's end or its tear's, whichever is later, though no screen frame comes (a stall on a warning)", () => {
    const r = rig();
    r.catchBegins();
    const stingAt = r.ctx.now + STRIKE;
    // Land on the -3 warning, a third of the way through it, then stall.
    while (r.ctx.now + 1 / 60 <= stingAt - 3 / SCARE_FPS + 0.011) r.frame();
    r.frame(stingAt - 3 / SCARE_FPS + 0.011 - r.ctx.now);
    const landed = r.ctx.now;
    expect(r.scene.gain.target(landed)).toBe(dbGain(COLD_MIX.duck));
    r.stall(0.6);
    const back = r.scene.gain.calls.find((c) => c.value === 1 && c.at > landed)!;
    expect(back).toBeDefined();
    const tear = r.ofLength(0.045).at(-1)!;
    const end = Math.max(stingAt - 2 / SCARE_FPS, tear.startedAt! + 0.045);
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
        for (let k = 0; k < Math.round(STRIKE * fps); k++) {
          r.frame(1 / fps);
          lullT += 1 / fps;
          expect(gain.gain.target()).toBeCloseTo(swellLevel(lullT, caught, COLD_MIX), 9);
        }
        // By the strike's end the scene's loudest held sound short of the finish, and the finish a jump over it: its body 10 to 16 dB
        // over the swell at its peak (the measured scare stands 11 dB over what came before it).
        const jump = bodyOf(finishOf(48_000)).body - db(drone * gain.gain.target());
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
    r.ctx.now = stingAt - COLD_MIX.stingClear - 0.005;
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
