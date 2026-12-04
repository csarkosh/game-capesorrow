import { describe, expect, it } from "vitest";
import { createPlayClock } from "../../src/game/scare/clock.js";
import { SCARE_GRACE_MS, createScare, splitsHere } from "../../src/game/scare/scare.js";
import { makeScore, type ScareLook } from "../../src/game/scare/score.js";
import { FakeEl, fakeDoc, fakeWin } from "./fakeDom.js";

/** The scare as a scene holds it: its clock, its frames, its layers and its player, and every way out. */

const SCORE = makeScore({
  sections: [
    { name: "build", anchor: "lull", cues: [{ at: 0, states: [{ tint: "#ff0000", sound: { name: "tear", level: 0.3 } }] }, { at: 5, states: [{ tint: "#ff0000", clip: 0.5, opacity: 0.4 }] }, { at: 8, states: [{ tint: "#ff0000", tear: true }] }] },
    { name: "finish", anchor: "sting", cues: [{ at: -2, states: [{ black: true }] }, { at: 0, states: [{ solid: true, clip: 0 }, { solid: true, clip: 1 }] }, { at: 30, states: [{ black: true }], held: true }] },
  ],
  calm: [{ name: "finish", anchor: "sting", cues: [{ at: 0, states: Array.from({ length: 15 }, () => ({ solid: true, clip: 0 })) }, { at: 15, states: [{ black: true }], held: true }] }],
});

/** Time and timers by hand: `now` in ms, timers run as it is advanced. */
function handTime() {
  let t = 0;
  const due: { at: number; fn: () => void; off: boolean }[] = [];
  return {
    now: () => t,
    later: (ms: number, fn: () => void) => {
      const e = { at: t + ms, fn, off: false };
      due.push(e);
      return () => void (e.off = true);
    },
    advance(ms: number): void {
      const until = t + ms;
      for (;;) {
        const next = due.filter((d) => !d.off && d.at <= until).sort((a, b) => a.at - b.at)[0];
        if (next === undefined) break;
        t = next.at;
        next.off = true;
        next.fn();
      }
      t = until;
    },
    pending: () => due.filter((d) => !d.off).length,
  };
}

function setUp(o: { calm?: boolean } = {}) {
  const time = handTime();
  const { doc, made } = fakeDoc();
  const game = new FakeEl("canvas");
  game.width = 1280;
  game.height = 720;
  const { win, el: winEl } = fakeWin();
  const log: string[] = [];
  const frames = {
    count: 0,
    decoded: 0,
    width: 0,
    height: 0,
    failed: false,
    steps: 0,
    step() {
      frames.steps++;
    },
    image: (i: number) => (i < frames.decoded ? `img${i}` : null),
    dispose: () => void log.push("frames.dispose"),
  };
  const layers = {
    composite: (ctx: unknown, w: number, h: number) => {
      log.push(`composite ${w}x${h}`);
      (ctx as { calls?: unknown[] }).calls?.push(["composite", w, h]);
    },
    show: (l: ScareLook, img: unknown) => void log.push(`show ${l.black ? "black" : l.solid ? "solid" : l.tint !== null ? "R" : "T"}${l.clip >= 0 ? ` ${String(img)}` : ""}`),
    clear: () => void log.push("clear"),
    size: (w: number, h: number) => void log.push(`size ${w}x${h}`),
    warm: (on: boolean) => void log.push(`warm ${on}`),
    fit: () => void log.push("fit"),
    dispose: () => void log.push("layers.dispose"),
  };
  /** The game's picture as read from its canvas's stream: made when asked (`makeFeed`), its frame set by a test. */
  const feed = {
    img: null as unknown,
    width: 1280,
    height: 720,
    image: () => feed.img,
    frame: () => void log.push("feed.frame"),
    dispose: () => void log.push("feed.dispose"),
  };
  const sounds: string[] = [];
  const scare = createScare({
    url: "clip.mp4",
    doc: doc as never,
    win: win as never,
    score: () => SCORE,
    calm: () => o.calm === true,
    sounds: { tear: (l: number) => void sounds.push(`tear ${l}`) },
    duck: (d: number) => void log.push(`duck ${d}`),
    game: game as never,
    now: time.now,
    later: time.later,
    frames: frames as never,
    layers: layers as never,
    makeFeed: (g) => (log.push(`feed ${g === (game as never) ? "of the game" : "?"}`), feed as never),
  });
  /** One frame of the screen: `ms` of time, then the scene's step. */
  const frame = (ms: number, engaged = true): void => {
    time.advance(ms);
    scare.step(engaged);
  };
  return { scare, time, doc, made, game, feed, winEl, frames, log, sounds, frame };
}
const F = 1000 / 30;
/** What the layers were last told to show (or to clear). */
const shownOf = (log: readonly string[]): string | undefined => log.filter((l) => l.startsWith("show") || l === "clear").at(-1);

describe("the clock that stands still while the scene is paused", () => {
  it("counts only the time it runs, in seconds", () => {
    let now = 0;
    const c = createPlayClock(() => now);
    now = 500;
    expect(c.seconds()).toBe(0);
    c.run(true);
    now = 1500;
    expect(c.seconds()).toBeCloseTo(1, 9);
    c.run(false);
    now = 9000;
    expect(c.seconds()).toBeCloseTo(1, 9);
    c.run(true);
    c.run(true);
    now = 9250;
    expect(c.seconds()).toBeCloseTo(1.25, 9);
  });
});

describe("the scare", () => {
  it("decodes its frames a step a frame, sizes its canvas once they know their size, and shows nothing before an anchor", () => {
    const s = setUp();
    s.frame(16);
    s.frame(16);
    expect(s.frames.steps).toBe(2);
    Object.assign(s.frames, { count: 52, width: 640, height: 360 });
    s.frame(16);
    s.frame(16);
    expect(s.log.filter((l) => l.startsWith("size"))).toEqual(["size 640x360"]);
    expect(s.log.filter((l) => l.startsWith("show") || l === "clear")).toEqual([]);
  });

  it("warms its layers once, on its first frame under the opening's cover, and hides them on the next", () => {
    const s = setUp();
    s.frame(16, false);
    s.frame(16, false);
    s.frame(16, true);
    s.frame(16, false);
    expect(s.log.filter((l) => l.startsWith("warm"))).toEqual(["warm true", "warm false"]);
    // Never where the scene is played from its first frame: a warm would be seen.
    const t = setUp();
    t.frame(16, true);
    t.frame(16, false);
    expect(t.log.filter((l) => l.startsWith("warm"))).toEqual([]);
  });

  it("plays a section from its anchor on the clock that stands still in pause, with its sounds", () => {
    const s = setUp();
    s.frame(16);
    s.scare.anchor("lull");
    expect(shownOf(s.log)).toBe("show R");
    expect(s.sounds).toEqual(["tear 0.3"]);
    expect(s.scare.readout()).toMatchObject({ section: "build", frame: 0 });
    // Paused: however long, the frame stays.
    s.frame(0, false);
    for (let i = 0; i < 100; i++) s.frame(F, false);
    expect(s.scare.readout()).toMatchObject({ section: "build", frame: 0 });
    // Played again: five frames on, the glimpse, without its clip until its frame is decoded.
    s.frame(0, true);
    for (let f = 0; f < 4; f++) s.frame(F);
    s.frame(F + 1);
    expect(s.scare.readout()).toMatchObject({ section: "build", frame: 5 });
    expect(shownOf(s.log)).toBe("show R null");
  });

  it("says how long from now a section ends on its clock, once its anchor has come, so the scene can time the sound after it", () => {
    const s = setUp();
    s.frame(16);
    expect(s.scare.endsIn("finish")).toBeNull();
    s.scare.anchor("sting");
    expect(s.scare.endsIn("finish")).toBeCloseTo(30 / 30, 12);
    s.frame(F * 3);
    expect(s.scare.endsIn("finish")).toBeCloseTo(27 / 30, 9);
    expect(s.scare.endsIn("nothing")).toBeNull();
    const c = setUp({ calm: true });
    c.frame(16);
    c.scare.anchor("sting");
    expect(c.scare.endsIn("finish")).toBeCloseTo(15 / 30, 12);
    c.scare.dispose();
    expect(c.scare.endsIn("finish")).toBeNull();
  });

  it("calls a function once its clock has played a time past a section's end: held in a pause, counted through a stall, once, and cancellable", () => {
    // Played straight: the finish ends at 1 s; 1.6 s of play past it.
    const s = setUp();
    s.frame(16);
    s.scare.anchor("sting");
    const got: string[] = [];
    s.scare.afterEnd("finish", 1600, () => got.push("black's end"));
    for (let f = 0; f < 77; f++) s.frame(F);
    expect(got).toEqual([]);
    s.frame(F);
    s.time.advance(F);
    expect(got).toEqual(["black's end"]);
    s.time.advance(60_000);
    expect(got).toEqual(["black's end"]);
    // A pause across it holds it for as long as the pause; a stall (no frames, time going on) does not.
    const p = setUp();
    p.frame(16);
    p.scare.anchor("sting");
    const at: number[] = [];
    p.scare.afterEnd("finish", 1600, () => at.push(p.time.now()));
    const start = p.time.now();
    for (let f = 0; f < 45; f++) p.frame(F);
    p.frame(1, false);
    p.time.advance(5000);
    expect(at).toEqual([]);
    p.frame(1, true);
    p.time.advance(400);
    for (let f = 0; f < 60 && at.length === 0; f++) p.frame(F);
    expect(at.length).toBe(1);
    // 2.6 s of play, and the 5 s held (and the two ms of the pause's frames).
    expect(at[0]! - start).toBeGreaterThanOrEqual(2600 + 5000 - 1);
    expect(at[0]! - start).toBeLessThanOrEqual(2600 + 5000 + F + 2);
    // Cancelled: never.
    const c = setUp();
    c.frame(16);
    c.scare.anchor("sting");
    const never: string[] = [];
    const off = c.scare.afterEnd("finish", 100, () => never.push("x"));
    expect(off).not.toBeNull();
    off!();
    c.time.advance(10_000);
    expect(never).toEqual([]);
    // No such section, or its anchor not come: null, and nothing called.
    expect(c.scare.afterEnd("nothing", 100, () => never.push("y"))).toBeNull();
    // Let go with a wait running: called after what was left of it, on the page's time.
    const g = setUp();
    g.frame(16);
    g.scare.anchor("sting");
    const late: number[] = [];
    g.scare.afterEnd("finish", 1600, () => late.push(g.time.now()));
    const goneAt = g.time.now();
    g.scare.dispose();
    g.time.advance(5000);
    expect(late.length).toBe(1);
    expect(late[0]! - goneAt).toBeCloseTo(2600, 0);
  });

  it("says a section's end at its last frame, and is bounded where frames stop coming: its end and a grace of play, never counted in pause", () => {
    const s = setUp();
    s.frame(16);
    s.scare.anchor("sting");
    const ends: string[] = [];
    expect(s.scare.whenOver("finish", () => ends.push("over"))).toBe(true);
    expect(s.scare.whenOver("nothing", () => ends.push("never"))).toBe(false);
    for (let f = 1; f < 30; f++) s.frame(F);
    expect(ends).toEqual([]);
    s.frame(F + 1);
    expect(ends).toEqual(["over"]);
    s.time.advance(60_000);
    expect(ends).toEqual(["over"]);
    expect(s.time.pending()).toBe(0);

    // No frames after the sting: the bound.
    const t = setUp();
    t.frame(16);
    t.scare.anchor("sting");
    const got: string[] = [];
    t.scare.whenOver("finish", () => got.push("over"));
    // Paused (the clock stands still) a long time: not over.
    t.frame(1, false);
    t.time.advance(60_000);
    expect(got).toEqual([]);
    t.frame(1, true);
    t.time.advance(1000 + SCARE_GRACE_MS - 10);
    expect(got).toEqual([]);
    t.time.advance(20);
    expect(got).toEqual(["over"]);
    t.time.advance(60_000);
    expect(got).toEqual(["over"]);
  });

  it("starts a section ahead of its anchor where the anchor is expected, and plays the calm variant where its caller says", () => {
    const s = setUp();
    s.frame(16);
    s.scare.expect("sting", 100);
    s.frame(F + 1);
    expect(shownOf(s.log)).toBe("show black");
    const c = setUp({ calm: true });
    c.frame(16);
    c.scare.expect("sting", 100);
    c.frame(F + 1);
    c.scare.anchor("lull");
    expect(c.log.filter((l) => l.startsWith("show"))).toEqual([]);
    c.scare.anchor("sting");
    expect(shownOf(c.log)).toBe("show solid null");
  });

  it("says how far it is and whether its frames are ready, cheaply", () => {
    const s = setUp();
    expect(s.scare.readout()).toEqual({ section: null, frame: null, ready: false, decoded: 0, frames: 0, pictureLit: null });
    Object.assign(s.frames, { count: 3, decoded: 2 });
    expect(s.scare.readout()).toEqual({ section: null, frame: null, ready: false, decoded: 2, frames: 3, pictureLit: null });
    s.frames.decoded = 3;
    expect(s.scare.readout().ready).toBe(true);
  });

  it("is let go on dispose: its layers removed, its frames freed, its listeners off, a wait said once, and nothing after", () => {
    const s = setUp();
    s.frame(16);
    expect(s.winEl.count()).toBe(1);
    expect(s.doc.listeners.count()).toBe(1);
    s.scare.anchor("sting");
    const ends: string[] = [];
    s.scare.whenOver("finish", () => ends.push("over"));
    s.scare.dispose();
    expect(ends).toEqual(["over"]);
    expect(s.log.filter((l) => l.endsWith("dispose"))).toEqual(["feed.dispose", "frames.dispose", "layers.dispose"]);
    expect(s.winEl.count()).toBe(0);
    expect(s.doc.listeners.count()).toBe(0);
    expect(s.time.pending()).toBe(0);
    const n = s.log.length;
    s.scare.dispose();
    s.frame(F);
    s.scare.anchor("lull");
    s.scare.expect("sting", 10);
    expect(s.scare.whenOver("finish", () => ends.push("again"))).toBe(false);
    s.time.advance(60_000);
    expect(s.log.length).toBe(n);
    expect(ends).toEqual(["over"]);
    expect(s.frames.steps).toBe(1);
  });

  it("is let go when the page is left, at any time", () => {
    const s = setUp();
    s.winEl.fire("pagehide");
    expect(s.log.filter((l) => l.endsWith("dispose"))).toEqual(["feed.dispose", "frames.dispose", "layers.dispose"]);
  });

  it("is let go when the page is hidden once it has begun, and keeps decoding when hidden before", () => {
    const s = setUp();
    s.doc.visibilityState = "hidden";
    s.doc.listeners.fire("visibilitychange");
    expect(s.log.filter((l) => l.endsWith("dispose"))).toEqual([]);
    s.doc.visibilityState = "visible";
    s.doc.listeners.fire("visibilitychange");
    s.scare.anchor("lull");
    s.doc.visibilityState = "hidden";
    s.doc.listeners.fire("visibilitychange");
    expect(s.log.filter((l) => l.endsWith("dispose"))).toEqual(["feed.dispose", "frames.dispose", "layers.dispose"]);
  });

  it("gives the scene's sound back whole as it is let go, where a duck held it", () => {
    const score = makeScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [{ duck: 0.3 }], held: true }] }], calm: [] });
    const { doc } = fakeDoc();
    const { win } = fakeWin();
    const ducks: number[] = [];
    const layers = { show: () => undefined, clear: () => undefined, size: () => undefined, warm: () => undefined, dispose: () => undefined, composite: () => undefined };
    const frames = { count: 0, decoded: 0, width: 0, height: 0, failed: false, step: () => undefined, image: () => null, dispose: () => undefined };
    const scare = createScare({ url: "u", doc: doc as never, win: win as never, score: () => score, calm: () => false, duck: (d) => void ducks.push(d), frames: frames as never, layers: layers as never });
    scare.anchor("a");
    expect(ducks).toEqual([0.3]);
    scare.dispose();
    expect(ducks).toEqual([0.3, 1]);
  });

  it("makes no picture until asked; asked, a stream of a canvas the game's size at 30 a second, drawn each frame: the game's picture (its stream's frame), then the layers as shown", () => {
    const s = setUp();
    s.frame(16);
    s.scare.anchor("lull");
    s.frame(16);
    expect(s.made.filter((e) => e.tag === "canvas")).toEqual([]);
    expect(s.log.filter((l) => l.startsWith("composite"))).toEqual([]);
    const stream = s.scare.picture(true) as unknown as { fps: number; stopped: boolean };
    const canvas = s.made.filter((e) => e.tag === "canvas")[0]!;
    expect(canvas.streams.length).toBe(1);
    expect(stream).toBe(canvas.streams[0]);
    // Made to send nothing on its own (0): the picture sends each frame itself, at most 30 a second.
    expect(stream.fps).toBe(0);
    expect([canvas.width, canvas.height]).toEqual([1280, 720]);
    // The same stream while it is asked for.
    expect(s.scare.picture(true)).toBe(stream as never);
    s.feed.img = "the game's frame";
    s.log.length = 0;
    for (let f = 0; f < 5; f++) s.frame(F);
    // Each frame the layers are told first, then the picture is drawn from them.
    expect(s.log.filter((l) => l !== "fit").slice(-2)).toEqual(["show R null", "composite 1280x720"]);
    expect(s.log.filter((l) => l.startsWith("composite")).length).toBe(5);
    const ctx = canvas.getContext("2d")!;
    // Never the game's canvas itself (black, read from the scene's frame): its stream's frame.
    expect(ctx.named("drawImage").every((c) => c[1] === "the game's frame")).toBe(true);
    expect(ctx.named("drawImage")[0]!.slice(2)).toEqual([0, 0, 1280, 720]);
    expect(s.scare.picture(false)).toBeNull();
    expect(stream.stopped).toBe(true);
    expect([canvas.width, canvas.height]).toEqual([0, 0]);
    s.log.length = 0;
    s.frame(F);
    expect(s.log.filter((l) => l.startsWith("composite"))).toEqual([]);
  });

  it("says, once a second while the picture runs, whether the game's picture in it was lit or black", () => {
    const s = setUp();
    s.frame(16);
    s.scare.picture(true);
    const ctx = s.made.filter((e) => e.tag === "canvas")[0]!.getContext("2d")!;
    // No frame of the game's yet: black drawn, and said.
    s.frame(F);
    expect(s.scare.readout().pictureLit).toBe(false);
    s.feed.img = "frame";
    ctx.pixel = [90, 40, 30, 255];
    s.frame(F);
    // Not asked again within the second.
    expect(s.scare.readout().pictureLit).toBe(false);
    for (let i = 0; i < 30; i++) s.frame(F);
    expect(s.scare.readout().pictureLit).toBe(true);
    // The look's reads (five pixels, none at the corner) are told from the per-frame read (one pixel at (0, 0)) by place; at most two looks.
    const reads = ctx.named("getImageData");
    const looks = reads.filter((c) => !(c[1] === 0 && c[2] === 0));
    expect(looks.length % 5).toBe(0);
    expect(looks.length).toBeLessThanOrEqual(2 * 5);
    expect(looks.length).toBeGreaterThan(0);
    expect(looks.every((c) => c[3] === 1 && c[4] === 1)).toBe(true);
    s.scare.picture(false);
    expect(s.scare.readout().pictureLit).toBeNull();
  });

  it("makes the game's picture's stream once, as the scare is made (never on a beat), asks it for frames only while a torn frame lies ahead or the picture is asked for, and lets it go once a section that ends has none ahead", () => {
    const s = setUp();
    expect(s.log.filter((l) => l.startsWith("feed"))).toEqual(["feed of the game"]);
    for (let i = 0; i < 5; i++) s.frame(F);
    expect(s.log).not.toContain("feed.frame");
    s.scare.anchor("lull");
    s.frame(F);
    expect(s.log).toContain("feed.frame");
    expect(s.log).toContain("fit");
    // The sting: the build (the only torn frames) is over, so the picture is let go, and asked for nothing more.
    s.scare.anchor("sting");
    s.frame(F);
    expect(s.log.filter((l) => l.startsWith("feed") && l !== "feed.frame")).toEqual(["feed of the game", "feed.dispose"]);
    s.log.length = 0;
    s.frame(F);
    expect(s.log).not.toContain("fit");
    expect(s.log).not.toContain("feed.frame");
    s.scare.dispose();
    expect(s.log.filter((l) => l.startsWith("feed"))).toEqual([]);
    // The calm variant tears nothing: no stream made at all.
    const c = setUp({ calm: true });
    c.frame(F);
    c.scare.anchor("lull");
    c.scare.anchor("sting");
    c.scare.dispose();
    expect(c.log.filter((l) => l.startsWith("feed"))).toEqual([]);
    // Asked for the picture: frames asked for while it is, the stream freed as the scare goes.
    const p = setUp();
    p.frame(F);
    p.scare.picture(true);
    p.scare.anchor("lull");
    p.scare.anchor("sting");
    p.frame(F);
    expect(p.log.filter((l) => l.startsWith("feed") && l !== "feed.frame")).toEqual(["feed of the game"]);
    p.log.length = 0;
    p.frame(F);
    expect(p.log).toContain("feed.frame");
    p.scare.dispose();
    expect(p.log).toContain("feed.dispose");
  });

  it("sizes its layers on its first frame, at the default size where the clip's is not known, so static is never made on the beat", () => {
    const s = setUp();
    Object.assign(s.frames, { failed: true });
    s.frame(F, true);
    expect(s.log.filter((l) => l.startsWith("size"))).toEqual(["size 640x360"]);
    Object.assign(s.frames, { width: 854, height: 480 });
    s.frame(F);
    s.frame(F);
    expect(s.log.filter((l) => l.startsWith("size"))).toEqual(["size 640x360", "size 854x480"]);
  });

  it("takes its layers off the page where making its frames throws", () => {
    const { doc } = fakeDoc();
    const make = doc.createElement.bind(doc);
    doc.createElement = (tag: string) => {
      if (tag === "video") throw new Error("no video");
      return make(tag);
    };
    const { win, el } = fakeWin();
    const log: string[] = [];
    const layers = { show: () => undefined, clear: () => undefined, size: () => undefined, warm: () => undefined, composite: () => undefined, fit: () => undefined, dispose: () => void log.push("layers.dispose") };
    expect(() => createScare({ url: "u", doc: doc as never, win: win as never, score: () => SCORE, calm: () => false, layers: layers as never })).toThrow();
    expect(log).toEqual(["layers.dispose"]);
    expect(el.count()).toBe(0);
  });

  it("waits on one section at a time: a second wait while one is waiting is refused aloud, and the first still ends", () => {
    const s = setUp();
    s.frame(16);
    s.scare.anchor("sting");
    const ends: string[] = [];
    expect(s.scare.whenOver("finish", () => ends.push("first"))).toBe(true);
    expect(() => s.scare.whenOver("finish", () => ends.push("second"))).toThrow(/one/);
    for (let f = 0; f < 31; f++) s.frame(F);
    expect(ends).toEqual(["first"]);
    // Once it is said, another may wait.
    expect(s.scare.whenOver("finish", () => ends.push("third"))).toBe(true);
  });
});

describe("the scare's held gains and variant", () => {
  it("hands the scene's gains to its player, says its variant, and sets every held gain to nothing as it is let go", () => {
    const score = makeScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [{ black: true, gain: { name: "roar", level: 0.8 } }], held: true }] }], calm: [] });
    const { doc } = fakeDoc();
    const { win } = fakeWin();
    const gains: number[] = [];
    const layers = { show: () => undefined, clear: () => undefined, size: () => undefined, warm: () => undefined, dispose: () => undefined, composite: () => undefined };
    const frames = { count: 0, decoded: 0, width: 0, height: 0, failed: false, step: () => undefined, image: () => null, dispose: () => undefined };
    const scare = createScare({ url: "u", doc: doc as never, win: win as never, score: () => score, calm: () => false, gains: { roar: (l) => void gains.push(l) }, frames: frames as never, layers: layers as never });
    expect(scare.calm).toBeNull();
    scare.anchor("a");
    expect(scare.calm).toBe(false);
    expect(gains).toEqual([0.8]);
    scare.dispose();
    expect(gains).toEqual([0.8, 0]);
  });
});

describe("the game's picture when making its feed throws", () => {
  it("keeps the throw out of the anchor: no feed, and the scene's frame goes on", () => {
    const score = makeScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [{ tint: "#ff0000", tear: true }] }] }], calm: [] });
    const { doc } = fakeDoc();
    const { win } = fakeWin();
    const layers = { show: () => undefined, clear: () => undefined, size: () => undefined, warm: () => undefined, fit: () => undefined, dispose: () => undefined, composite: () => undefined };
    const frames = { count: 0, decoded: 0, width: 0, height: 0, failed: false, step: () => undefined, image: () => null, dispose: () => undefined };
    const game = new FakeEl("canvas");
    const scare = createScare({ url: "u", doc: doc as never, win: win as never, score: () => score, calm: () => false, game: game as never, frames: frames as never, layers: layers as never, makeFeed: () => { throw new Error("no video"); } });
    expect(() => scare.anchor("a")).not.toThrow();
    expect(() => scare.step(true)).not.toThrow();
    scare.dispose();
  });
});

describe("the recordable picture's carried-out drawing", () => {
  const make = () => {
    const s = setUp();
    s.frame(16);
    s.scare.picture(true);
    const canvas = s.made.filter((e) => e.tag === "canvas")[0]!;
    return { s, canvas, ctx: canvas.getContext("2d")! };
  };

  it("asks for its 2D context kept in memory", () => {
    const { canvas } = make();
    expect(canvas.contextOptions[0]).toEqual({ willReadFrequently: true });
  });

  it("reads one pixel at (0, 0) on every draw, after the layers' composite and before the frame is asked for", () => {
    const { s, ctx } = make();
    ctx.calls.length = 0;
    for (let k = 0; k < 6; k++) s.frame(F);
    const names = ctx.calls.map((c) => c[0]);
    const flush = ctx.calls.filter((c) => c[0] === "getImageData" && c[1] === 0 && c[2] === 0 && c[3] === 1 && c[4] === 1);
    expect(flush.length).toBe(6);
    // Each draw's corner read comes after its composite and before the frame it asks for.
    let drawn = 0;
    for (let i = 0; i < ctx.calls.length; i++) {
      const c = ctx.calls[i]!;
      if (c[0] !== "composite") continue;
      drawn++;
      const rest = names.slice(i + 1);
      const read = rest.findIndex((n, j) => n === "getImageData" && ctx.calls[i + 1 + j]![1] === 0 && ctx.calls[i + 1 + j]![2] === 0);
      expect(read, `draw ${drawn}`).toBeGreaterThanOrEqual(0);
      const ask = rest.indexOf("requestFrame");
      if (ask >= 0) expect(read).toBeLessThan(ask);
    }
    expect(drawn).toBe(6);
    expect(names.includes("requestFrame")).toBe(true);
  });
});

describe("the recordable picture after the finish", () => {
  it("draws the held black from the finish's last cue on, and sends every drawn frame to its stream, though the state does not change", () => {
    const score = makeScore({ sections: [{ name: "finish", anchor: "sting", cues: [{ at: 0, states: [{ solid: true, clip: 0 }, { solid: true, clip: 1 }] }, { at: 2, states: [{ black: true }], held: true }] }], calm: [] });
    let t = 0;
    const { doc, made } = fakeDoc();
    const { win } = fakeWin();
    const game = new FakeEl("canvas");
    game.width = 1280;
    game.height = 720;
    const frames = { count: 2, decoded: 2, width: 640, height: 360, failed: false, step: () => undefined, image: (i: number) => `img${i}`, dispose: () => undefined };
    const feed = { image: () => "the game's frame", width: 1280, height: 720, dispose: () => undefined };
    const scare = createScare({ url: "u", doc: doc as never, win: win as never, score: () => score, calm: () => false, game: game as never, now: () => t * 1000, frames: frames as never, makeFeed: () => feed as never });
    scare.step(true);
    scare.anchor("sting");
    scare.picture(true);
    const canvas = made.filter((e) => e.tag === "canvas").at(-1)!;
    const ctx = canvas.getContext("2d")!;
    const stream = canvas.streams[0]!;
    for (let k = 1; k <= 40; k++) {
      t = k / 30;
      const before = ctx.calls.length;
      const asked = stream.frames;
      scare.step(true);
      const drawn = ctx.calls.slice(before);
      // Drawn each frame, and each frame sent to the stream.
      expect(drawn.length, `${k}`).toBeGreaterThan(0);
      expect(stream.frames, `${k}`).toBe(asked + 1);
      if (k >= 2) {
        // From the held black on: the last thing drawn over the whole canvas is black, with the clip drawn after it never.
        const lastFill = drawn.map((c, i) => [c, i] as const).filter(([c]) => c[0] === "fillRect" && c[3] === 1280 && c[4] === 720).at(-1);
        expect(lastFill, `${k}`).toBeDefined();
        const fill = drawn.slice(0, lastFill![1]).filter((c) => c[0] === "fillStyle=").at(-1);
        expect(fill?.[1], `${k}`).toBe("#000");
        expect(drawn.slice(lastFill![1] + 1).some((c) => c[0] === "drawImage"), `${k}`).toBe(false);
      }
    }
    scare.picture(false);
    const asked = stream.frames;
    scare.step(true);
    expect(stream.frames).toBe(asked);
    scare.dispose();
  });
});

describe("the recordable picture's rate", () => {
  it("sends at most 30 frames a second however often it is drawn, an unchanged canvas at that rate too, and nothing unless asked", () => {
    const score = makeScore({ sections: [{ name: "finish", anchor: "sting", cues: [{ at: 0, states: [{ black: true }], held: true }] }], calm: [] });
    let ms = 0;
    const { doc, made } = fakeDoc();
    const { win } = fakeWin();
    const game = new FakeEl("canvas");
    game.width = 1280;
    game.height = 720;
    const frames = { count: 0, decoded: 0, width: 0, height: 0, failed: false, step: () => undefined, image: () => null, dispose: () => undefined };
    const feed = { image: () => "the game's frame", width: 1280, height: 720, dispose: () => undefined };
    const scare = createScare({ url: "u", doc: doc as never, win: win as never, score: () => score, calm: () => false, game: game as never, now: () => ms, frames: frames as never, makeFeed: () => feed as never });
    scare.step(true);
    scare.anchor("sting");
    // Not asked: no canvas, nothing sent.
    for (let k = 0; k < 10; k++) scare.step(true);
    expect(made.filter((e) => e.tag === "canvas" && e.streams.length > 0)).toEqual([]);
    scare.picture(true);
    const stream = made.filter((e) => e.tag === "canvas").at(-1)!.streams[0]!;
    // 124 draws a second, for a second, of a canvas that does not change (the held black): 30 sent.
    const from = ms;
    for (let k = 0; k < 124; k++) {
      ms = from + (k * 1000) / 124;
      scare.step(true);
    }
    expect(stream.frames).toBe(30);
    // And on at that rate for a second more.
    for (let k = 124; k < 248; k++) {
      ms = from + (k * 1000) / 124;
      scare.step(true);
    }
    expect(stream.frames).toBe(60);
    scare.picture(false);
    scare.dispose();
  });
});

describe("a scare's distortion over the walk", () => {
  const LOOPED = makeScore({
    sections: [
      { name: "near", anchor: "visit", loop: true, gate: "seen", cues: [{ at: 0, states: [{ split: 0.01, snow: 0.1, edge: 0.3 }] }] },
      { name: "finish", anchor: "sting", cues: [{ at: 0, states: [{ black: true }], held: true }] },
    ],
    calm: [{ name: "finish", anchor: "sting", cues: [{ at: 0, states: [{ black: true }], held: true }] }],
  });
  function looped() {
    const time = handTime();
    const { doc } = fakeDoc();
    const { win } = fakeWin();
    const game = new FakeEl("canvas");
    const log: string[] = [];
    const layers = {
      show: (l: ScareLook) => void log.push(`show ${l.black ? "black" : `split ${l.split}`}`), clear: () => void log.push("clear"), size: () => undefined,
      warm: () => undefined, fit: () => undefined, composite: () => undefined, dispose: () => void log.push("layers.dispose"),
    };
    const frames = { count: 0, decoded: 0, width: 0, height: 0, failed: false, step: () => undefined, image: () => null, dispose: () => void log.push("frames.dispose") };
    const feed = { width: 1, height: 1, image: () => null, frame: () => void log.push("feed.frame"), dispose: () => void log.push("feed.dispose") };
    const scare = createScare({
      url: "clip.mp4", doc: doc as never, win: win as never, score: () => LOOPED, calm: () => false, game: game as never, now: time.now, later: time.later,
      frames: frames as never, layers: layers as never, makeFeed: () => (log.push("feed"), feed as never),
    });
    return { scare, doc, log, frame: () => (time.advance(F), scare.step(true)) };
  }

  it("shows a gated section only while the scene holds its gate open, and asks the picture's stream (made as the scare is) for frames only then and half a second after", () => {
    const s = looped();
    // Made once, as the scare is made: nothing made as the gate opens.
    expect(s.log.filter((l) => l === "feed")).toHaveLength(1);
    s.frame();
    s.scare.anchor("visit");
    s.frame();
    expect(s.log).not.toContain("feed.frame");
    expect(s.log.filter((l) => l.startsWith("show"))).toEqual([]);
    s.scare.gate("seen", true);
    s.frame();
    expect(s.log.filter((l) => l === "feed")).toHaveLength(1);
    expect(s.log.at(-1) === "feed.frame" || s.log.includes("feed.frame")).toBe(true);
    expect(s.log.filter((l) => l.startsWith("show") || l === "clear").at(-1)).toBe("show split 0.01");
    s.scare.gate("seen", false);
    s.frame();
    expect(s.log.filter((l) => l.startsWith("show") || l === "clear").at(-1)).toBe("clear");
    // Frames asked for half a second after it shuts, then none; the stream kept (only a loop has begun).
    for (let i = 0; i < 13; i++) s.frame();
    s.log.length = 0;
    for (let i = 0; i < 4; i++) s.frame();
    s.log.length = 0;
    for (let i = 0; i < 4; i++) s.frame();
    expect(s.log).not.toContain("feed.frame");
    expect(s.log).not.toContain("feed.dispose");
  });

  it("is not let go when the page is hidden while only a loop has begun, and is once a section that ends has", () => {
    const s = looped();
    s.scare.anchor("visit");
    s.scare.gate("seen", true);
    s.doc.visibilityState = "hidden";
    s.doc.listeners.fire("visibilitychange");
    expect(s.log.filter((l) => l.endsWith("dispose"))).toEqual([]);
    s.doc.visibilityState = "visible";
    s.scare.anchor("sting");
    s.doc.visibilityState = "hidden";
    s.doc.listeners.fire("visibilitychange");
    expect(s.log.filter((l) => l.endsWith("dispose"))).toEqual(["feed.dispose", "frames.dispose", "layers.dispose"]);
  });
});

describe("a scare's layers on the page", () => {
  it("puts the picture's own layers right after the game's canvas (under the HUD), and splits nothing where it is told not to (the low tier)", () => {
    for (const split of [true, false]) {
      const time = handTime();
      const { doc, body, made } = fakeDoc();
      const { win } = fakeWin();
      const container = new FakeEl("div");
      const game = new FakeEl("canvas");
      const hud = new FakeEl("div");
      body.append(container);
      container.append(game, hud);
      const frames = { count: 0, decoded: 0, width: 0, height: 0, failed: false, step: () => undefined, image: () => null, dispose: () => undefined };
      const scare = createScare({ url: "u", doc: doc as never, win: win as never, score: () => SCORE, calm: () => false, game: game as never, now: time.now, later: time.later, frames: frames as never, split });
      expect(container.children.map((e) => (e === game ? "game" : e === hud ? "hud" : e.getAttribute("data-scare")))).toEqual(["game", "torn", "snow", "edge", "hud"]);
      scare.step(false);
      const torn = made.find((e) => e.getAttribute("data-scare") === "torn")!;
      // Warmed under the cover: the split's filter on it only where it splits.
      expect((torn.style.filter ?? "none") !== "none", `${split}`).toBe(split);
      scare.dispose();
    }
  });
});

describe("where the picture is split", () => {
  it("splits only on a Chromium-based browser (its brands say so); WebKit, Firefox and any browser that says nothing get the tear, the static and the edges", () => {
    const brands = (...names: string[]) => ({ userAgentData: { brands: names.map((brand) => ({ brand, version: "1" })) } });
    expect(splitsHere(brands("Chromium", "Google Chrome", "Not?A_Brand"))).toBe(true);
    expect(splitsHere(brands("Microsoft Edge", "Chromium"))).toBe(true);
    expect(splitsHere(brands("Not?A_Brand"))).toBe(false);
    // Safari and Firefox have no `userAgentData`.
    expect(splitsHere({ userAgent: "Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15" })).toBe(false);
    expect(splitsHere({ userAgent: "Mozilla/5.0 (X11; Linux) Gecko/20100101 Firefox/130.0" })).toBe(false);
    expect(splitsHere(undefined)).toBe(false);
    expect(splitsHere({ userAgentData: { brands: "x" } } as never)).toBe(false);
  });
});

describe("a picture drawn only fresh", () => {
  const SPLIT = makeScore({
    // Each frame its own (its static new every frame), so each is drawn.
    sections: [{ name: "near", anchor: "visit", loop: true, gate: "seen", cues: [{ at: 0, states: Array.from({ length: 30 }, () => ({ split: 0.01, tear: true, snow: 0.1, edge: 0.3 })) }] }],
    calm: [],
  });
  /** The same, with a build under no gate on `lull` after it: each frame its own, torn (no split). */
  const WITH_BUILD = makeScore({
    sections: [
      { name: "near", anchor: "visit", loop: true, gate: "seen", cues: [{ at: 0, states: Array.from({ length: 30 }, () => ({ split: 0.01, tear: true, snow: 0.1, edge: 0.3 })) }] },
      { name: "build", anchor: "lull", cues: [{ at: 0, states: Array.from({ length: 30 }, () => ({ tint: "#ff0000", tear: true })) }] },
    ],
    calm: [],
  });
  function freshScene(o: { build?: boolean } = {}) {
    const time = handTime();
    const { doc, body, made } = fakeDoc();
    const { win } = fakeWin();
    const container = new FakeEl("div");
    const game = new FakeEl("canvas");
    game.width = 1280;
    game.height = 720;
    body.append(container);
    container.append(game);
    /** The stream's video, as the feed hands it: its last frame, and how many it has been handed. */
    const shot = new FakeEl("video");
    const feed = { n: 0, asked: 0, width: 1280, height: 720, image: () => shot, delivered: () => feed.n, frame: () => void feed.asked++, dispose: () => undefined };
    const frames = { count: 0, decoded: 0, width: 0, height: 0, failed: false, step: () => undefined, image: () => null, dispose: () => undefined };
    const scare = createScare({ url: "u", doc: doc as never, win: win as never, score: () => (o.build === true ? WITH_BUILD : SPLIT), calm: () => false, game: game as never, now: time.now, later: time.later, frames: frames as never, makeFeed: () => feed as never });
    const el = (name: string) => made.find((e) => e.getAttribute("data-scare") === name)!;
    const reads = (): number => el("torn").getContext("2d")!.named("drawImage").filter((c) => c[1] === shot).length;
    return { scare, feed, el, reads, frame: () => (time.advance(F), scare.step(true)) };
  }

  it("asks for frames from a visit's coming (`prime`), before its gate opens, and draws only a frame handed over after the gate opened: none at first, and none of an old view when it opens again", () => {
    const s = freshScene();
    s.frame();
    s.scare.prime();
    s.scare.anchor("visit");
    for (let i = 0; i < 10; i++) {
      s.frame();
      s.feed.n++;
    }
    expect(s.feed.asked).toBeGreaterThanOrEqual(10);
    s.scare.gate("seen", true);
    s.frame();
    // No frame yet since the gate opened: nothing of the picture, the static and the edges only.
    expect(s.reads()).toBe(0);
    expect(s.el("torn").style.visibility).not.toBe("visible");
    expect(s.el("snow").style.visibility).toBe("visible");
    expect(s.el("edge").style.visibility).toBe("visible");
    s.feed.n++;
    s.frame();
    expect(s.reads()).toBe(1);
    // Shut for seconds, then open again: the video still holds the old view; nothing drawn until a new frame comes.
    s.scare.gate("seen", false);
    for (let i = 0; i < 90; i++) s.frame();
    const before = s.reads();
    s.scare.gate("seen", true);
    s.frame();
    s.frame();
    expect(s.reads()).toBe(before);
    s.feed.n++;
    s.frame();
    expect(s.reads()).toBe(before + 1);
  });

  it("draws nothing of the picture where the browser hands no new frame on request: the static and the edges only", () => {
    const s = freshScene();
    s.scare.prime();
    s.scare.anchor("visit");
    s.scare.gate("seen", true);
    for (let i = 0; i < 60; i++) s.frame();
    expect(s.feed.asked).toBeGreaterThan(0);
    expect(s.reads()).toBe(0);
    expect(s.el("snow").style.visibility).toBe("visible");
  });

  it("reads the game's picture for a section under no gate (the build) as it always did, though its feed counts no frame and a visit came and its gate opened and shut", () => {
    const s = freshScene({ build: true });
    s.scare.prime();
    s.scare.anchor("visit");
    s.scare.gate("seen", true);
    for (let i = 0; i < 10; i++) s.frame();
    s.scare.gate("seen", false);
    // The hold: a visit came (primed), its gate open, and the build begins; the feed has counted nothing.
    s.scare.prime();
    s.scare.gate("seen", true);
    s.scare.anchor("lull");
    for (let i = 0; i < 10; i++) s.frame();
    expect(s.feed.n).toBe(0);
    // Every one of the build's frames tears the game's own picture.
    expect(s.reads()).toBeGreaterThanOrEqual(10);
    expect(s.el("torn").style.visibility).toBe("visible");
  });
});
