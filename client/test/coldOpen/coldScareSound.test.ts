import { describe, expect, it } from "vitest";
import { CATCH_STRIKE_MS } from "../../src/game/coldOpen/coldCatch.js";
import { coldDebug } from "../../src/game/coldOpen/coldDebug.js";
import { COLD_MIX, dbGain, swellLevel } from "../../src/game/coldOpen/coldMix.js";
import { ROAR_NOTCH, coldScore } from "../../src/game/coldOpen/coldScore.js";
import { COLD_JOBS, coldSound, type ColdFeed } from "../../src/game/coldOpen/coldSound.js";
import { CRACKLE_LENGTH, renderCrackle } from "../../src/game/coldOpen/sound/crackle.js";
import { ROAR_LENGTH, renderRoar } from "../../src/game/coldOpen/sound/roar.js";
import { renderHit, renderRiser } from "../../src/game/coldOpen/sound/sting.js";
import { SWELL_LOOP, renderSwell } from "../../src/game/coldOpen/sound/swell.js";
import { renderTear } from "../../src/game/coldOpen/sound/tear.js";
import { SOUND_PEAK } from "../../src/game/coldOpen/sound/dsp.js";
import { createScarePlayer } from "../../src/game/scare/player.js";
import { SCARE_FPS } from "../../src/game/scare/score.js";
import { reaches } from "../car/fakeAudio.js";
import { db, peakOf, rmsOf } from "./sound/measure.js";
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
    duck: (d) => {
      ducks.push(d);
      api.coldDuck(d);
    },
    gains: { roar: (l) => api.coldRoar(l) },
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
/** The roar's level and its hold for pause, in that order, between its source and the master. */
const roarChain = (r: ReturnType<typeof rig>): { level: SceneNode; hold: SceneNode } => {
  const level = next(roarsOf(r)[0]!, "gain")!;
  return { level, hold: next(level, "gain")! };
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
        const level = build.looks[f]!.sounds[1]!.level;
        expect(next(c, "gain")!.gain.value, `${f}`).toBeCloseTo(level * dbGain(COLD_MIX.crackle), 12);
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
  /** The scene's gain events that are the duck's (not the clear before the sting). */
  const duckCalls = (r: ReturnType<typeof rig>) => r.scene.gain.calls.filter((c) => c.value !== 0);
  /**
   * Every warning's tear sounds inside a hole: it starts once a duck's edge is down, the bus held at the duck's floor then; none is
   * louder than the hole lets it be.
   */
  const tearsInHoles = (r: ReturnType<typeof rig>, label: string): void => {
    for (const tear of r.ofLength(0.045)) {
      const level = next(tear, "gain")!.gain.value;
      expect(level, label).toBeGreaterThan(0);
      expect(r.scene.gain.target(tear.startedAt!), `${label}: a tear at ${tear.startedAt!.toFixed(4)} s`).toBe(floor);
      // The hole's edge was down a duck's edge or more before it started.
      const down = duckCalls(r).filter((c) => c.at <= tear.startedAt! + 1e-9).at(-1)!;
      expect([down.value, tear.startedAt! - down.at >= COLD_MIX.duckEdge - 1e-9], label).toEqual([floor, true]);
    }
  };

  for (const fps of [60, 30, 20, 15]) {
    for (const phase of [0, 0.37, 0.71]) {
      it(`holes the scene's whole bus on each warning, its tear inside, edges of a few milliseconds, whole after (${fps} frames a second, phase ${phase})`, () => {
        const r = rig();
        r.frames(0.2);
        // The catch on a screen frame, then the screen frames at `fps`, offset by `phase` of a frame.
        r.catchBegins();
        const stingAt = r.ctx.now + STRIKE;
        r.frame(phase / fps);
        while (r.ctx.now + 1 / fps < stingAt - 1e-9) r.frame(1 / fps);
        // Three holes (two, where two fall on screen frames in a row at 15 frames a second), each a screen frame or more.
        const downs = duckCalls(r).filter((c) => c.value === floor).length;
        if (fps === 15) expect(downs).toBeGreaterThanOrEqual(2);
        else expect(downs).toBe(3);
        const ups = duckCalls(r).filter((c) => c.value === 1).length;
        expect(ups).toBeGreaterThanOrEqual(downs - 1);
        for (const c of duckCalls(r)) {
          expect(c.kind).toBe("target");
          expect(c.constant! * 4.6).toBeLessThanOrEqual(COLD_MIX.duckEdge + 1e-12);
        }
        // All three tears, one each, every one under its hole.
        expect(r.ofLength(0.045).length).toBe(3);
        tearsInHoles(r, `${fps} fps`);
        // Given back by the sting; the duck no more after it.
        r.sting();
        expect(r.ducks.at(-1)).toBe(1);
        const events = r.scene.gain.calls.length;
        r.api.coldDuck(0);
        expect(r.scene.gain.calls.length).toBe(events);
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
        expect(level.gain.target(), `frame ${f}`).toBeCloseTo(want(f) * full, 12);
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
    expect(next(again, "gain")).toBe(roarChain(r).level);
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
    r.catchBegins();
    r.frames(STRIKE);
    expect(r.ofLength(CRACKLE_LENGTH)).toEqual([]);
    expect(r.scene.gain.calls).toEqual([]);
    const stingT = r.clock();
    r.sting();
    const hit = r.sources().at(-1)!;
    expect(next(hit, "gain")!.gain.value).toBeCloseTo(dbGain(COLD_MIX.hit + COLD_MIX.calmDrop), 12);
    const { level } = roarChain(r);
    const less = dbGain(COLD_MIX.roar + COLD_MIX.calmDrop);
    expect(level.gain.target()).toBeCloseTo(less, 12);
    for (let k = 0; k < 40; k++) {
      r.frame();
      const f = Math.floor((r.clock() - stingT) * SCARE_FPS + 1e-6);
      expect(level.gain.target(), `${f}`).toBeCloseTo(f < 15 ? less : 0, 12);
    }
  });
});

describe("the scare's mix", () => {
  it("is on the measuring hook with the rest of the scene's numbers, and a number set there reaches the live scene", () => {
    const r = rig();
    const hook = coldDebug({ director: () => null, player: () => null, eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, route: () => null, mix: (v) => r.api.coldMix(v) });
    expect(hook.mix()).toMatchObject({ swellFrom: COLD_MIX.swellFrom, swellIn: COLD_MIX.swellIn, swellFloor: COLD_MIX.swellFloor, swellPeak: COLD_MIX.swellPeak, crackle: COLD_MIX.crackle, tear: COLD_MIX.tear, roar: COLD_MIX.roar, calmDrop: COLD_MIX.calmDrop, duck: COLD_MIX.duck, duckEdge: COLD_MIX.duckEdge, roarEdge: COLD_MIX.roarEdge });
    r.catchBegins();
    r.frames(STRIKE);
    r.sting();
    hook.mix({ roar: -3 });
    expect(roarChain(r).level.gain.target()).toBeCloseTo(dbGain(-3), 12);
  });

  it("puts the scare's loudest moment, the hit and the roar together, under the ceiling, the roar within 3 dB of the hit's first 0.3 s", () => {
    for (const rate of [48_000, 44_100]) {
      const hit = renderHit(rate), roar = renderRoar(rate);
      const n = Math.max(hit.left.length, roar.left.length);
      let top = 0;
      for (let i = 0; i < n; i++) {
        for (const [h, x] of [[hit.left, roar.left], [hit.right, roar.right]] as const) {
          const v = (h[i] ?? 0) * dbGain(COLD_MIX.hit) + (x[i] ?? 0) * dbGain(COLD_MIX.roar);
          top = Math.max(top, Math.abs(v));
        }
      }
      // Under the ceiling every one of the scene's sounds is held to, with no limiter on the master.
      expect(top, `${rate}`).toBeLessThan(SOUND_PEAK);
      const roarRms = rmsOf(roar) * dbGain(COLD_MIX.roar), hitFirst = rmsOf(hit, 0, Math.round(0.3 * rate)) * dbGain(COLD_MIX.hit);
      expect(Math.abs(db(roarRms / hitFirst)), `${rate}`).toBeLessThan(3);
    }
  });

  it("brings the swell at its peak to about the riser's level, under the catch's chord, and its floor 20 dB under that", () => {
    const swell = rmsOf(renderSwell(48_000)) * dbGain(COLD_MIX.swellPeak);
    const riser = rmsOf(renderRiser(48_000)) * dbGain(COLD_MIX.riser);
    expect(Math.abs(db(swell / riser))).toBeLessThan(3);
  });

  it("puts the crackle at its loudest a few dB under the tear at its loudest", () => {
    const crackle = rmsOf(renderCrackle(48_000)) * dbGain(COLD_MIX.crackle);
    const tear = rmsOf(renderTear(48_000)) * dbGain(COLD_MIX.tear);
    expect(db(crackle / tear)).toBeLessThan(0);
    expect(db(crackle / tear)).toBeGreaterThan(-6);
    expect(peakOf(renderCrackle(48_000)) * dbGain(COLD_MIX.crackle)).toBeLessThan(1);
  });
});
