import { describe, expect, it } from "vitest";
import { GATE_GRACE, createScarePlayer } from "../../src/game/scare/player.js";
import { makeScore, type ScareLook, type ScareScore } from "../../src/game/scare/score.js";

/** The player: given a score, the clip's frames and a clock that stands still while the scene is paused, what is on screen each frame. */

const R = { tint: "#ff0000" };
const SCORE: ScareScore = {
  sections: [
    // Frames 0, 2..5 and 10 of the lull; frame 3 a glimpse at the clip's middle, with a sound.
    { name: "build", anchor: "lull", cues: [{ at: 0, states: [R] }, { at: 2, states: [R, { ...R, clip: 0.5, opacity: 0.5, sound: { name: "tear", level: 0.4 } }, {}, R] }, { at: 10, states: [R] }] },
    // Warnings before the sting, then the clip on black, then black held.
    { name: "finish", anchor: "sting", cues: [{ at: -3, states: [{ black: true, sound: { name: "tear", level: 1 } }] }, { at: 0, states: [{ solid: true, clip: 0 }, { solid: true, clip: 1 }] }, { at: 4, states: [{ black: true }], held: true }] },
  ],
  calm: [{ name: "finish", anchor: "sting", cues: [{ at: 0, states: Array.from({ length: 15 }, () => ({ solid: true, clip: 0 })) }, { at: 15, states: [{ black: true }], held: true }] }],
};
const RESOLVED = makeScore(SCORE);

/** What the layers were told, as words: a look by what it shows, and the image it was handed. */
function fakeLayers() {
  const told: string[] = [];
  const word = (l: ScareLook, img: unknown): string => {
    const parts: string[] = [];
    if (l.black) parts.push("black");
    if (l.solid) parts.push("solid");
    if (l.tint !== null) parts.push("R");
    if (l.clip >= 0) parts.push(`clip ${l.clip}${img === null ? " (none)" : ` ${String(img)}`}`);
    return parts.length === 0 ? "T" : parts.join(" ");
  };
  return { told, layers: { show: (l: ScareLook, img: unknown) => void told.push(word(l, img)), clear: () => void told.push("clear") } };
}

/** A clock in frames, a thirtieth of a second each. */
function frameClock() {
  let t = 0;
  return { clock: () => t, to: (frame: number) => void (t = frame / 30), add: (frames: number) => void (t += frames / 30) };
}

function setUp(o: { calm?: boolean; ready?: number; count?: number } = {}) {
  const c = frameClock();
  const { told, layers } = fakeLayers();
  const sounds: string[] = [];
  const ends: string[] = [];
  let ready = o.ready ?? 99;
  const count = o.count ?? 5;
  const images = { count, image: (i: number) => (i < ready ? `img${i}` : null) };
  const player = createScarePlayer({
    score: () => RESOLVED,
    calm: () => o.calm === true,
    clock: c.clock,
    layers: layers as never,
    images: images as never,
    sounds: { tear: (level: number) => void sounds.push(`tear ${level}`) },
    ended: (name) => void ends.push(name),
  });
  /** A screen frame on each score frame from `from` to `to`. */
  const walk = (from: number, to: number): void => {
    for (let f = from; f <= to; f++) {
      c.to(f);
      player.frame();
    }
  };
  return { player, c, told, sounds, ends, walk, setReady: (n: number) => void (ready = n) };
}

describe("the scare's player", () => {
  it("shows nothing and tells the layers nothing before any anchor", () => {
    const s = setUp();
    for (let i = 0; i < 10; i++) {
      s.c.add(1);
      s.player.frame();
    }
    expect(s.told).toEqual([]);
    expect(s.player.section).toBeNull();
    expect(s.player.at).toBeNull();
    expect(s.player.begun).toBe(false);
  });

  it("plays a section from its anchor's event, a state a frame, and nothing on a frame with none", () => {
    const s = setUp();
    s.c.to(100);
    s.player.anchor("lull");
    // The anchor draws its frame at once.
    expect(s.told).toEqual(["R"]);
    expect([s.player.section, s.player.at]).toEqual(["build", 0]);
    const seen: (string | null)[] = [];
    for (let f = 1; f <= 12; f++) {
      s.c.to(100 + f);
      s.player.frame();
      seen.push(s.player.at === null ? null : `${s.player.at}`);
    }
    expect(seen).toEqual([null, "2", "3", "4", "5", null, null, null, null, "10", null, null]);
    expect(s.told).toEqual(["R", "clear", "R", "R clip 0.5 img2", "T", "R", "clear", "R", "clear"]);
    // The sound of a state, once, as its frame comes.
    expect(s.sounds).toEqual(["tear 0.4"]);
  });

  it("tells the layers only when what is on screen changes: a frame's look is drawn once, however many times the screen is drawn", () => {
    const s = setUp();
    s.player.anchor("lull");
    for (let i = 0; i < 5; i++) s.player.frame();
    s.c.to(0.5);
    s.player.frame();
    expect(s.told).toEqual(["R"]);
  });

  it("uses the clip's frame at its share of the clip, and skips the clip of a state whose frame is not ready, showing the rest", () => {
    const s = setUp({ ready: 0, count: 5 });
    s.player.anchor("lull");
    s.walk(1, 3);
    expect(s.told.at(-1)).toBe("R clip 0.5 (none)");
    // It comes ready on the same frame: drawn again, with it; the sound is not played again.
    s.setReady(5);
    s.player.frame();
    expect(s.told.at(-1)).toBe("R clip 0.5 img2");
    expect(s.sounds).toEqual(["tear 0.4"]);
  });

  it("starts a section whose anchor is known ahead before its event: its warnings, and the earlier section wins where the later has none", () => {
    const s = setUp();
    s.player.anchor("lull");
    // The sting expected 5 frames on, from frame 0: its -3 is frame 2 of the lull, where the build has R.
    s.player.expect("sting", 5 / 30);
    s.c.to(1);
    s.player.frame();
    expect(s.player.at).toBeNull();
    s.c.to(2);
    s.player.frame();
    // The later section's cue wins on the same frame.
    expect([s.player.section, s.player.at]).toEqual(["finish", -3]);
    expect(s.told.at(-1)).toBe("black");
    expect(s.sounds).toEqual(["tear 1"]);
    // Where the later has nothing (its -2), the earlier's state is on screen.
    s.c.to(3);
    s.player.frame();
    expect([s.player.section, s.player.at]).toEqual(["build", 3]);
  });

  it("an early sting cuts the build: the earlier section is simply over when the later anchor's event comes", () => {
    const s = setUp();
    s.player.anchor("lull");
    s.c.to(3);
    s.player.anchor("sting");
    expect([s.player.section, s.player.at]).toEqual(["finish", 0]);
    expect(s.told.at(-1)).toBe("solid clip 0 img0");
    // The finish's gaps are not filled with the build's frames any more.
    s.walk(4, 10);
    expect(s.player.section).toBe("finish");
    s.walk(11, 13);
    expect(s.told.at(-1)).toBe("black");
    expect(s.told).not.toContain("R clip 0.5 img2");
  });

  it("holds the held state from its frame on, drawn once, and says the section's end at its first frame, once", () => {
    const s = setUp();
    s.player.anchor("sting");
    s.c.to(1);
    s.player.frame();
    expect(s.told).toEqual(["solid clip 0 img0", "solid clip 1 img4"]);
    s.c.to(3);
    s.player.frame();
    expect(s.ends).toEqual([]);
    s.c.to(4);
    s.player.frame();
    expect(s.ends).toEqual(["finish"]);
    for (let f = 5; f < 60; f++) {
      s.c.to(f);
      s.player.frame();
    }
    expect(s.told).toEqual(["solid clip 0 img0", "solid clip 1 img4", "clear", "black"]);
    expect([s.player.section, s.player.at]).toEqual(["finish", 4]);
    expect(s.ends).toEqual(["finish"]);
    expect(s.player.endOf("finish")).toBeCloseTo(4 / 30, 9);
    expect(s.player.endOf("build")).toBeNull();
  });

  it("never says the end of a section whose event has not come (only expected), nor of one that is over", () => {
    const s = setUp();
    s.player.expect("sting", 0);
    for (let f = 0; f < 30; f++) {
      s.c.to(f);
      s.player.frame();
    }
    expect(s.ends).toEqual([]);
    expect(s.player.endOf("finish")).toBeNull();
    // An expected section shows only its frames before the expected time: nothing from its frame 0 on until its event comes.
    expect(s.told).toEqual([]);
    expect(s.player.section).toBeNull();
  });

  it("shows only the negative frames of a section that is only expected, counted back from the expected time, and its frame 0 at its event", () => {
    const s = setUp();
    s.player.expect("sting", 5 / 30);
    const seen: (number | null)[] = [];
    for (let f = 1; f <= 12; f++) {
      s.c.to(f);
      s.player.frame();
      seen.push(s.player.section === "finish" ? s.player.at : null);
    }
    // The -3 warning at frame 2; nothing at the expected sting (5) or after, though the timer is late.
    expect(seen).toEqual([null, -3, null, null, null, null, null, null, null, null, null, null]);
    expect(s.told).toEqual(["black", "clear"]);
    s.player.anchor("sting");
    expect([s.player.section, s.player.at]).toEqual(["finish", 0]);
    expect(s.told.at(-1)).toBe("solid clip 0 img0");
  });

  it("stands still with the clock: paused, the frame it shows stays and nothing more is drawn or heard", () => {
    const s = setUp();
    s.player.anchor("lull");
    s.walk(1, 3);
    const told = s.told.length;
    // The clock does not move while paused: any number of frames drawn.
    for (let i = 0; i < 100; i++) s.player.frame();
    expect(s.told.length).toBe(told);
    expect(s.player.at).toBe(3);
    expect(s.sounds).toEqual(["tear 0.4"]);
  });

  it("plays the calm variant where its caller says, read once as the first section begins", () => {
    let calm = true;
    const c = frameClock();
    const { told, layers } = fakeLayers();
    const player = createScarePlayer({ score: () => RESOLVED, calm: () => calm, clock: c.clock, layers: layers as never, images: { count: 5, image: (i: number) => `img${i}` } as never });
    player.anchor("lull");
    calm = false;
    expect(told).toEqual([]);
    player.anchor("sting");
    expect(told).toEqual(["solid clip 0 img0"]);
    c.to(14);
    player.frame();
    expect(told).toEqual(["solid clip 0 img0"]);
    c.to(15);
    player.frame();
    expect(told).toEqual(["solid clip 0 img0", "black"]);
  });

  it("reads the score once, as the first section begins: a later change is for the next play", () => {
    let score = RESOLVED;
    const c = frameClock();
    const { told, layers } = fakeLayers();
    const player = createScarePlayer({ score: () => score, calm: () => false, clock: c.clock, layers: layers as never, images: null });
    player.anchor("lull");
    score = makeScore({ sections: [{ name: "build", anchor: "lull", cues: [{ at: 0, states: [{ black: true }] }] }], calm: [] });
    for (let f = 1; f <= 2; f++) {
      c.to(f);
      player.frame();
    }
    // The score read at the lull plays on: nothing on frame 1, its R on frame 2; the new one would hold black on frame 0 only.
    expect(told).toEqual(["R", "clear", "R"]);
    expect(player.at).toBe(2);
  });

  it("with no images at all, shows every state without its clip", () => {
    const c = frameClock();
    const { told, layers } = fakeLayers();
    const player = createScarePlayer({ score: () => RESOLVED, calm: () => false, clock: c.clock, layers: layers as never, images: null });
    player.anchor("sting");
    expect(told).toEqual(["solid clip 0 (none)"]);
  });

  it("plays a state's sound from the table the scene hands it, and a name the table lacks is nothing", () => {
    const c = frameClock();
    const { layers } = fakeLayers();
    const heard: string[] = [];
    const score = makeScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [{ sound: { name: "thud", level: 0.5 } }, { sound: { name: "tear", level: 0.25 } }] }] }], calm: [] });
    const player = createScarePlayer({ score: () => score, calm: () => false, clock: c.clock, layers: layers as never, sounds: { tear: (l) => void heard.push(`tear ${l}`) } });
    player.anchor("a");
    c.to(1);
    player.frame();
    expect(heard).toEqual(["tear 0.25"]);
  });

  it("holds the scene's sound at a state's duck for its frames, and gives it back whole on the next frame without one, or when let go", () => {
    const c = frameClock();
    const { layers } = fakeLayers();
    const ducks: number[] = [];
    const score = makeScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [{ duck: 0.5 }, { duck: 0.5 }, { duck: 0.2 }, {}] }, { at: 6, states: [{ duck: 0 }] }] }], calm: [] });
    const player = createScarePlayer({ score: () => score, calm: () => false, clock: c.clock, layers: layers as never, duck: (share) => void ducks.push(share) });
    player.anchor("a");
    expect(ducks).toEqual([0.5]);
    for (let f = 1; f <= 6; f++) {
      c.to(f);
      player.frame();
    }
    expect(ducks).toEqual([0.5, 0.2, 1, 0]);
    player.release();
    player.release();
    expect(ducks).toEqual([0.5, 0.2, 1, 0, 1]);
  });
});

describe("the scare's player below thirty frames a second", () => {
  /** Red on every even frame of the build (each with a tear at its frame's level), the picture on the odd; warnings before the sting. */
  const ALTERNATE = (n: number): ScareScore => ({
    sections: [
      { name: "build", anchor: "lull", cues: [{ at: 0, states: Array.from({ length: n }, (_, f) => (f % 2 === 0 ? { tint: "#ff0000", sound: { name: "tear", level: (f + 2) / 100 } } : {})) }] },
      { name: "finish", anchor: "sting", cues: [{ at: -10, states: [{ black: true, sound: { name: "tear", level: 1 } }] }, { at: -6, states: [{ black: true, sound: { name: "tear", level: 1 } }] }, { at: -3, states: [{ black: true, sound: { name: "tear", level: 1 } }] }, { at: 0, states: [{ solid: true, clip: 0 }, { solid: true, clip: 0 }, { solid: true, clip: 0 }] }, { at: 3, states: [{ black: true }], held: true }] },
    ],
    calm: [],
  });

  /** A player on `score`, its screen frames at the times given (s); what each screen frame shows (R, black, solid, or -), and the sounds. */
  function screens(score: ScareScore, first: (p: ReturnType<typeof createScarePlayer>) => void, times: readonly number[]) {
    let t = 0;
    const { told, layers } = fakeLayers();
    const sounds: string[] = [];
    const player = createScarePlayer({ score: () => makeScore(score), calm: () => false, clock: () => t, layers: layers as never, images: { count: 5, image: (i: number) => `img${i}` } as never, sounds: { tear: (l) => void sounds.push(`tear ${l}`) } });
    first(player);
    const shown: string[] = [];
    const now = (): string => {
      const last = told.at(-1);
      return last === undefined || last === "clear" || last === "T" ? "-" : last.startsWith("R") ? "R" : last.startsWith("black") ? "black" : "solid";
    };
    shown.push(now());
    for (const at of times) {
      t = at;
      player.frame();
      shown.push(now());
    }
    return { shown, sounds, player, set: (at: number) => void (t = at) };
  }
  /** How many separate runs of `what` the screen shows. */
  const runs = (shown: readonly string[], what: string): number => shown.filter((s, i) => s === what && shown[i - 1] !== what).length;
  const every = (fps: number, until: number): number[] => Array.from({ length: Math.floor(until * fps) }, (_, k) => (k + 1) / fps);

  it("at 20 frames a second keeps the flicker and every tear of the build, in order", () => {
    const r = screens(ALTERNATE(7), (p) => p.anchor("lull"), every(20, 0.4));
    expect(r.sounds).toEqual(["tear 0.02", "tear 0.04", "tear 0.06", "tear 0.08"]);
    // Red, then not, then red again: the four red frames are at least three flashes, not one long red.
    expect(runs(r.shown, "R")).toBeGreaterThanOrEqual(3);
    expect(r.shown.at(-1)).toBe("-");
  });

  it("at 15 frames a second keeps the flicker and every tear of the build, in order", () => {
    const r = screens(ALTERNATE(7), (p) => p.anchor("lull"), every(15, 0.5));
    expect(r.sounds).toEqual(["tear 0.02", "tear 0.04", "tear 0.06", "tear 0.08"]);
    expect(runs(r.shown, "R")).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < r.shown.length; i++) if (r.shown[i] === "R") expect(r.shown[i - 1], `${i}`).not.toBe("R");
  });

  it("with frames jittering round 30 a second keeps every tear and nearly every flash", () => {
    const steps = [1.7, 0.4, 1.8, 0.3, 1.5, 0.5, 1.9, 0.6, 1.2, 0.4, 1.6, 0.6];
    const times: number[] = [];
    let at = 0;
    for (let k = 0; at < 0.8; k++) times.push((at += steps[k % steps.length]! / 30));
    const r = screens(ALTERNATE(21), (p) => p.anchor("lull"), times);
    expect(r.sounds).toEqual(Array.from({ length: 11 }, (_, i) => `tear ${(2 * i + 2) / 100}`));
    expect(runs(r.shown, "R")).toBeGreaterThanOrEqual(9);
  });

  for (const fps of [20, 15]) {
    it(`at ${fps} frames a second shows and sounds each of the three warnings before the sting`, () => {
      const r = screens(ALTERNATE(7), (p) => p.expect("sting", 0.5), every(fps, 0.49));
      expect(r.sounds).toEqual(["tear 1", "tear 1", "tear 1"]);
      expect(runs(r.shown, "black"), r.shown.join(" ")).toBe(3);
      // The sting itself draws its first frame, exactly.
      r.set(0.5);
      r.player.anchor("sting");
      expect([r.player.section, r.player.at]).toEqual(["finish", 0]);
    });
  }

  it("plays one sound of a name for all the frames one screen frame passes, at the loudest of them, after a long stall", () => {
    const r = screens(ALTERNATE(41), (p) => p.anchor("lull"), [2 / 30, 41 / 30]);
    // Frame 0 at the anchor, frame 2 on the first screen frame, then a stall over the rest (read back 16 frames, 25 to 41): their
    // tears are one tear, at the loudest passed (frame 40's), never eight copies of one sound summed.
    expect(r.sounds).toEqual(["tear 0.02", "tear 0.04", "tear 0.42"]);
  });
});

describe("the scare's player: sounds together, held gains, and the frames passed before an anchor", () => {
  const RED = { tint: "#ff0000" };
  it("plays every sound of a frame in order, after the frame's duck", () => {
    const c = frameClock();
    const { layers } = fakeLayers();
    const log: string[] = [];
    const score = makeScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [{ ...RED, duck: 0.5, sound: [{ name: "tear", level: 0.4 }, { name: "crackle", level: 0.6 }] }, {}] }] }], calm: [] });
    const player = createScarePlayer({
      score: () => score, calm: () => false, clock: c.clock, layers: layers as never,
      sounds: { tear: (l) => void log.push(`tear ${l}`), crackle: (l) => void log.push(`crackle ${l}`) },
      duck: (d) => void log.push(`duck ${d}`),
    });
    player.anchor("a");
    expect(log).toEqual(["duck 0.5", "tear 0.4", "crackle 0.6"]);
    c.to(1);
    player.frame();
    expect(log.slice(3)).toEqual(["duck 1"]);
  });

  it("holds a named gain at each landed frame's level, sets it to nothing on a frame without one, and lets it go with the scare", () => {
    const c = frameClock();
    const { layers } = fakeLayers();
    const gains: string[] = [];
    const roar = (level: number) => ({ black: true, gain: { name: "roar", level } });
    const score = makeScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [roar(1), roar(1), roar(0), roar(0.3), roar(1), { black: true }] }, { at: 6, states: [roar(0.5)], held: true }] }], calm: [] });
    const player = createScarePlayer({ score: () => score, calm: () => false, clock: c.clock, layers: layers as never, gains: { roar: (l) => void gains.push(`roar ${l}`) } });
    player.anchor("a");
    for (let f = 1; f <= 8; f++) {
      c.to(f);
      player.frame();
    }
    // Told only as the level changes; the held state's level holds.
    expect(gains).toEqual(["roar 1", "roar 0", "roar 0.3", "roar 1", "roar 0", "roar 0.5"]);
    player.release();
    player.release();
    expect(gains.slice(6)).toEqual(["roar 0"]);
  });

  for (const fps of [20, 15, 10]) {
    it(`at ${fps} frames a second holds the gain at the level of the frame the clock is on, so a cut holds`, () => {
      let t = 0;
      const { layers } = fakeLayers();
      let level = -1;
      const levels = [1, 1, 1, 0, 0, 0, 0, 1, 1, 0.3, 0.3, 1, 1];
      const score = makeScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: levels.map((l) => ({ black: true, gain: { name: "roar", level: l } })) }, { at: levels.length, states: [{ black: true }], held: true }] }], calm: [] });
      const player = createScarePlayer({ score: () => score, calm: () => false, clock: () => t, layers: layers as never, gains: { roar: (l) => void (level = l) } });
      player.anchor("a");
      for (let k = 1; k <= Math.ceil((levels.length + 2) / 30 * fps); k++) {
        t = k / fps;
        player.frame();
        const f = Math.floor(t * 30 + 1e-6);
        expect(level, `${fps} fps at ${t.toFixed(3)} s`).toBe(levels[f] ?? 0);
      }
    });
  }

  it("says which variant it plays once a section has begun", () => {
    const c = frameClock();
    const { layers } = fakeLayers();
    const full = createScarePlayer({ score: () => RESOLVED, calm: () => false, clock: c.clock, layers: layers as never });
    expect(full.calm).toBeNull();
    full.anchor("lull");
    expect(full.calm).toBe(false);
    const calm = createScarePlayer({ score: () => RESOLVED, calm: () => true, clock: c.clock, layers: layers as never });
    calm.expect("sting", 0.3);
    expect(calm.calm).toBe(true);
  });

  it("plays the sounds of the frames passed since the last screen frame before it re-anchors: no warning lost to a stall", () => {
    const warn = { black: true, sound: { name: "tear", level: 1 }, duck: 0 };
    const score = makeScore({ sections: [{ name: "finish", anchor: "sting", cues: [{ at: -10, states: [warn] }, { at: -6, states: [warn] }, { at: -3, states: [warn] }, { at: 0, states: [{ solid: true, clip: 0 }] }, { at: 1, states: [{ black: true }], held: true }] }], calm: [] });
    let t = 0;
    const { layers } = fakeLayers();
    const sounds: string[] = [];
    const player = createScarePlayer({ score: () => score, calm: () => false, clock: () => t, layers: layers as never, sounds: { tear: (l) => void sounds.push(`tear ${l}`) } });
    player.expect("sting", 0.5);
    // The last screen frame at 0.35 s, past the -10 and -6 warnings (from 0.167 and 0.3 s), then a stall over the -3 (0.4 s) to the sting.
    t = 0.35;
    player.frame();
    // One tear for the two (one name, one batch), under the hole carried to this frame.
    expect(sounds).toEqual(["tear 1"]);
    t = 0.5;
    player.anchor("sting");
    // The -3 warning, passed in the stall, is heard at its hole's level: its duck is 0, so it adds nothing to the sting.
    expect(sounds).toEqual(["tear 1"]);
    expect([player.section, player.at]).toEqual(["finish", 0]);
  });

  it("carries a passed frame's duck to the screen frame that passed it, so the hole is heard, at 30, 20 and 15 frames a second", () => {
    const warn = { black: true, sound: { name: "tear", level: 1 }, duck: 0 };
    const score = makeScore({ sections: [{ name: "finish", anchor: "sting", cues: [{ at: -10, states: [warn] }, { at: -6, states: [warn] }, { at: -3, states: [warn] }, { at: 0, states: [{ solid: true, clip: 0 }] }, { at: 1, states: [{ black: true }], held: true }] }], calm: [] });
    for (const fps of [30, 20, 15]) {
      for (const phase of [0, 0.3, 0.6]) {
        let t = 0;
        const { layers } = fakeLayers();
        const log: string[] = [];
        const player = createScarePlayer({ score: () => score, calm: () => false, clock: () => t, layers: layers as never, sounds: { tear: (l) => void log.push(`tear ${l}`) }, duck: (d) => void log.push(`duck ${d}`) });
        player.expect("sting", 0.5);
        for (let k = 1; (k + phase) / fps < 0.5; k++) {
          t = (k + phase) / fps;
          player.frame();
        }
        // Three holes, each opened before its tear, and given back between them; at 15 frames a second the -6 and -3 holes can fall on
        // two screen frames in a row, one hole of two screen frames, with nothing between to give the bus back.
        const holes = log.filter((l) => l === "duck 0").length;
        if (fps === 15) expect(holes, `${fps} fps, ${phase}`).toBeGreaterThanOrEqual(2);
        else expect(holes, `${fps} fps, ${phase}`).toBe(3);
        expect(log.filter((l) => l === "duck 1").length, `${fps} fps, ${phase}`).toBeGreaterThanOrEqual(holes - 1);
        expect(log.filter((l) => l === "tear 1").length, `${fps} fps, ${phase}`).toBe(3);
        for (let i = 0; i < log.length; i++) if (log[i] === "tear 1") expect(log.slice(0, i).filter((l) => l.startsWith("duck")).at(-1), `${fps} fps, ${phase}`).toBe("duck 0");
      }
    }
  });

  it("plays a frame passed in the stall before an anchor at its duck's level: under a hole of nothing it adds nothing", () => {
    const half = { black: true, sound: [{ name: "tear", level: 1 }, { name: "crackle", level: 0.8 }], duck: 0.5 };
    const score = makeScore({ sections: [{ name: "finish", anchor: "sting", cues: [{ at: -3, states: [half] }, { at: 0, states: [{ solid: true, clip: 0 }] }] }], calm: [] });
    let t = 0;
    const { layers } = fakeLayers();
    const sounds: string[] = [];
    const player = createScarePlayer({ score: () => score, calm: () => false, clock: () => t, layers: layers as never, sounds: { tear: (l) => void sounds.push(`tear ${l}`), crackle: (l) => void sounds.push(`crackle ${l}`) } });
    player.expect("sting", 0.5);
    t = 0.3;
    player.frame();
    t = 0.5;
    player.anchor("sting");
    expect(sounds).toEqual(["tear 0.5", "crackle 0.4"]);
  });
});

describe("the scare's player: a duck never held past its frames, and its trace", () => {
  it("tells a duck with how long its run of frames lasts from now, a carried hole a frame, and a held state's for ever", () => {
    const c = frameClock();
    const { layers } = fakeLayers();
    const ducks: [number, number | undefined][] = [];
    const score = makeScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [{ duck: 0.5 }, { duck: 0.5 }, { duck: 0.2 }, {}] }, { at: 6, states: [{ duck: 0 }], held: true }] }], calm: [] });
    const player = createScarePlayer({ score: () => score, calm: () => false, clock: c.clock, layers: layers as never, duck: (share, holdFor) => void ducks.push([share, holdFor]) });
    player.anchor("a");
    c.to(1.5);
    player.frame();
    c.to(2.5);
    player.frame();
    c.to(3);
    player.frame();
    c.to(6.5);
    player.frame();
    expect(ducks.map(([s]) => s)).toEqual([0.5, 0.2, 1, 0]);
    // The run of 0.5 is frames 0 and 1: two frames from the anchor; 0.2 is frame 2, landed half through it; a frame of nothing gives
    // it back; the held state holds.
    expect(ducks[0]![1]).toBeCloseTo(2 / 30, 9);
    expect(ducks[1]![1]).toBeCloseTo(0.5 / 30, 9);
    expect(ducks[2]![1]).toBeUndefined();
    expect(ducks[3]![1]).toBe(Number.POSITIVE_INFINITY);
  });

  it("tells a hole again where a later hole of the same depth follows on the next screen frame, so neither ends early", () => {
    const warn = { black: true, duck: 0 };
    const score = makeScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: 4, states: [warn] }, { at: 7, states: [warn] }] }], calm: [] });
    let t = 0;
    const { layers } = fakeLayers();
    const ducks: [number, number | undefined][] = [];
    const player = createScarePlayer({ score: () => score, calm: () => false, clock: () => t, layers: layers as never, duck: (share, holdFor) => void ducks.push([share, holdFor]) });
    player.anchor("a");
    // 15 frames a second: frame 4 passed (carried, a frame long), frame 7 landed on the next screen frame, half through.
    for (const at of [3.5 / 30, 5.5 / 30, 7.5 / 30]) {
      t = at;
      player.frame();
    }
    expect(ducks.filter(([s]) => s === 0).length).toBe(2);
    expect(ducks[0]![1]).toBeCloseTo(1 / 30, 9);
    expect(ducks.at(-1)![1]).toBeCloseTo(0.5 / 30, 9);
  });

  it("traces each screen frame only while asked: the frame, how many it passed, the sounds it played and the duck", () => {
    const c = frameClock();
    const { layers } = fakeLayers();
    const score = makeScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [{ black: true, sound: { name: "tear", level: 0.5 }, duck: 0 }, { tint: "#ff0000", sound: { name: "tear", level: 0.7 } }, {}, { tint: "#ff0000", sound: [{ name: "tear", level: 0.9 }, { name: "crackle", level: 0.9 }] }] }] }], calm: [] });
    const player = createScarePlayer({ score: () => score, calm: () => false, clock: c.clock, layers: layers as never, sounds: { tear: () => undefined, crackle: () => undefined }, duck: () => undefined });
    const traced: unknown[] = [];
    player.anchor("a");
    player.trace((t) => void traced.push(JSON.parse(JSON.stringify(t))));
    c.to(3);
    player.frame();
    player.trace(null);
    c.to(4);
    player.frame();
    expect(traced).toEqual([{ t: 0.1, section: "s", frame: 3, passed: 3, sounds: [{ name: "tear", level: 0.9 }, { name: "crackle", level: 0.9 }], duck: 1 }]);
  });

  for (const fps of [60, 30, 20, 15]) {
    it(`at ${fps} frames a second shows the patterned static on the frame the clock is on: nothing of a frame passed over is owed`, () => {
      const pattern = (k: number, n: number): ScareScore["sections"][number]["cues"][number]["states"][number] => ({ pattern: k / (n - 1), turn: k });
      const score = makeScore({
        sections: [{
          name: "finish", anchor: "sting", cues: [
            { at: 0, states: Array.from({ length: 5 }, () => ({ static: 0.85 })) },
            { at: 5, states: Array.from({ length: 6 }, (_, k) => pattern(20 + 5 + k, 60)) },
            { at: 11, states: Array.from({ length: 19 }, () => ({ solid: true, clip: 0.5 })) },
            { at: 30, states: Array.from({ length: 27 }, (_, k) => pattern(k, 27)) },
            { at: 57, states: [{ black: true }], held: true },
          ],
        }],
        calm: [],
      });
      let t = 0;
      const shown: (number | null)[] = [];
      const player = createScarePlayer({ score: () => score, calm: () => false, clock: () => t, layers: { show: () => undefined, clear: () => undefined } });
      player.anchor("sting");
      for (let k = 1; k <= Math.ceil((60 / 30) * fps); k++) {
        t = k / fps;
        player.frame();
        const f = Math.floor(t * 30 + 1e-6);
        if (f >= 30 && f < 57) shown.push(player.at === f ? null : player.at);
        // The held black from its frame on.
        if (f >= 57) expect(player.at).toBe(57);
      }
      expect(shown.length).toBeGreaterThan(0);
      expect(shown.filter((x) => x !== null)).toEqual([]);
    });
  }
});

describe("the scare's player: a loop under a gate", () => {
  /** A loop of three frames on `visit`, shown only while `seen` is open, under a build on `lull` with one red frame at 1. */
  const LOOPED = makeScore({
    sections: [
      { name: "near", anchor: "visit", loop: true, gate: "seen", cues: [{ at: 0, states: [{ snow: 0.1 }, { snow: 0.2 }] }, { at: 2, states: [{ edge: 0.5 }] }] },
      { name: "build", anchor: "lull", cues: [{ at: 1, states: [R] }] },
      { name: "finish", anchor: "sting", cues: [{ at: 0, states: [{ black: true }], held: true }] },
    ],
    calm: [{ name: "finish", anchor: "sting", cues: [{ at: 0, states: [{ black: true }], held: true }] }],
  });
  function looped() {
    const c = frameClock();
    const told: string[] = [];
    const word = (l: ScareLook): string => (l.black ? "black" : l.tint !== null ? "R" : l.snow > 0 ? `snow ${l.snow}` : l.edge > 0 ? `edge ${l.edge}` : "T");
    const ends: string[] = [];
    const player = createScarePlayer({
      score: () => LOOPED,
      calm: () => false,
      clock: c.clock,
      layers: { show: (l: ScareLook) => void told.push(word(l)), clear: () => void told.push("clear") },
      ended: (name) => void ends.push(name),
    });
    const step = (): string | undefined => {
      c.add(1);
      const n = told.length;
      player.frame();
      return told.length > n ? told.at(-1) : "=";
    };
    return { c, told, ends, player, step };
  }

  it("plays a loop over and over from its anchor, while its gate is open, and never says its end", () => {
    const s = looped();
    s.player.gate("seen", true);
    s.player.anchor("visit");
    expect(s.told).toEqual(["snow 0.1"]);
    const seen = Array.from({ length: 8 }, () => s.step());
    expect(seen).toEqual(["snow 0.2", "edge 0.5", "snow 0.1", "snow 0.2", "edge 0.5", "snow 0.1", "snow 0.2", "edge 0.5"]);
    expect(s.ends).toEqual([]);
    expect(s.player.endOf("near")).toBeNull();
  });

  it("shows nothing of a gated section while its gate is shut, its frames counted on all the same, and shows it again as it opens", () => {
    const s = looped();
    s.player.anchor("visit");
    expect(s.told).toEqual([]);
    s.step();
    s.player.gate("seen", true);
    // The frame the clock is on: frame 2 of the loop.
    expect(s.step()).toBe("edge 0.5");
    s.player.gate("seen", false);
    expect(s.step()).toBe("clear");
    expect(s.step()).toBe("=");
    // Open again on frame 5: the loop's frame 2 again.
    s.player.gate("seen", true);
    expect(s.step()).toBe("edge 0.5");
    expect(s.step()).toBe("snow 0.1");
  });

  it("puts a loop under the frames of a section on the same anchor listed after it, which win where they have a state; a later anchor ends it", () => {
    const score = makeScore({
      sections: [
        { name: "near", anchor: "lull", loop: true, gate: "seen", cues: [{ at: 0, states: [{ snow: 0.1 }, { snow: 0.2 }, { edge: 0.5 }] }] },
        { name: "build", anchor: "lull", cues: [{ at: 1, states: [R] }] },
        { name: "finish", anchor: "sting", cues: [{ at: 0, states: [{ black: true }], held: true }] },
      ],
      calm: [],
    });
    const c = frameClock();
    const told: string[] = [];
    const word = (l: ScareLook): string => (l.black ? "black" : l.tint !== null ? "R" : l.snow > 0 ? `snow ${l.snow}` : `edge ${l.edge}`);
    const player = createScarePlayer({ score: () => score, calm: () => false, clock: c.clock, layers: { show: (l: ScareLook) => void told.push(word(l)), clear: () => void told.push("clear") } });
    player.gate("seen", true);
    player.anchor("lull");
    const seen = [told.at(-1)];
    for (let i = 0; i < 4; i++) {
      c.add(1);
      player.frame();
      seen.push(told.at(-1));
    }
    expect(seen).toEqual(["snow 0.1", "R", "edge 0.5", "snow 0.1", "snow 0.2"]);
    // A visit's own anchor before it is ended by it, as every earlier section is.
    expect(LOOPED.full.map((p) => p.loop)).toEqual([true, false, false]);
    player.anchor("sting");
    expect(told.at(-1)).toBe("black");
    const n = told.length;
    for (let i = 0; i < 4; i++) {
      c.add(1);
      player.frame();
    }
    expect(told.length).toBe(n);
  });

  it("counts only a section that ends as begun for a page left hidden: a loop alone never does", () => {
    const s = looped();
    s.player.anchor("visit");
    expect(s.player.begun).toBe(true);
    expect(s.player.ending).toBe(false);
    s.player.anchor("lull");
    expect(s.player.ending).toBe(true);
  });

  it("reads the game's picture for a gated loop only while its gate is open and `GATE_GRACE` after it shuts; nothing for a section whose anchor has not come", () => {
    const score = makeScore({
      sections: [
        { name: "near", anchor: "visit", loop: true, gate: "seen", cues: [{ at: 0, states: [{ split: 0.01 }] }] },
        { name: "build", anchor: "lull", cues: [{ at: 0, states: [{ tint: "#ff0000", tear: true }] }] },
        { name: "finish", anchor: "sting", cues: [{ at: 0, states: [{ black: true }], held: true }] },
      ],
      calm: [],
    });
    const c = frameClock();
    const player = createScarePlayer({ score: () => score, calm: () => false, clock: c.clock, layers: { show: () => undefined, clear: () => undefined } });
    expect(player.tornAhead).toBe(false);
    // Anchored, its gate shut: nothing read (the build's torn frame is not due: its anchor has not come).
    player.anchor("visit");
    expect(player.tornAhead).toBe(false);
    player.gate("seen", true);
    expect(player.tornAhead).toBe(true);
    c.add(300);
    player.frame();
    expect(player.tornAhead).toBe(true);
    // Shut: read on for `GATE_GRACE`, then not.
    player.gate("seen", false);
    expect(GATE_GRACE).toBe(0.5);
    c.add(GATE_GRACE * 30 - 1);
    expect(player.tornAhead).toBe(true);
    c.add(2);
    expect(player.tornAhead).toBe(false);
    player.gate("seen", true);
    player.anchor("sting");
    expect(player.tornAhead).toBe(false);
  });
});
