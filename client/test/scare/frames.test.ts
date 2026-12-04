import { describe, expect, it } from "vitest";
import { FRAME_BUDGET, createClipFrames, frameSize } from "../../src/game/scare/frames.js";
import { FakeEl, FakeVideo, fakeDoc } from "./fakeDom.js";

/** The clip's frames, decoded once while the scene is young: one a frame, to bitmaps at a size that keeps the whole clip under budget. */

/** Bitmaps made by hand: each resolves when the test says. */
function bitmaps() {
  const made: { from: unknown; close: () => void; closed: boolean; resolve: () => void; reject: () => void }[] = [];
  const bitmap = (from: unknown): Promise<{ close(): void }> =>
    new Promise((resolve, reject) => {
      const b = {
        from,
        closed: false,
        close() {
          b.closed = true;
        },
        resolve: () => resolve(b),
        reject: () => reject(new Error("refused")),
      };
      made.push(b);
    });
  return { made, bitmap };
}
const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

function setUp() {
  const { doc, body, made: els } = fakeDoc();
  const b = bitmaps();
  const frames = createClipFrames("clip.mp4", { doc: doc as never, bitmap: b.bitmap as never });
  const video = els.find((e) => e.tag === "video") as FakeVideo;
  const scratch = els.find((e) => e.tag === "canvas") as FakeEl;
  return { frames, video, scratch, body, b };
}

describe("the clip's frames", () => {
  it("are sized to keep the whole clip under about 60 MB, from steps of the file's own size", () => {
    expect(FRAME_BUDGET).toBeLessThanOrEqual(60e6);
    // The catch clip: 52 frames of 1280x720 would be 192 MB; at half size, 48 MB.
    expect(frameSize(1280, 720, 52)).toEqual({ width: 640, height: 360 });
    expect(frameSize(1280, 720, 10)).toEqual({ width: 1280, height: 720 });
    for (const [w, h, n] of [[1280, 720, 52], [1920, 1080, 120], [1280, 720, 300], [640, 360, 5]] as const) {
      const s = frameSize(w, h, n);
      expect(s.width * s.height * 4 * n, `${w}x${h}x${n}`).toBeLessThanOrEqual(FRAME_BUDGET);
      expect(s.width % 2).toBe(0);
      expect(s.height % 2).toBe(0);
      expect(s.width / s.height).toBeCloseTo(w / h, 1);
    }
  });

  it("load the file off the page, muted and inline, and decode nothing until its length is known", () => {
    const s = setUp();
    expect(s.video.getAttribute("src")).toBe("clip.mp4");
    expect(s.video.muted).toBe(true);
    expect(s.video.playsInline).toBe(true);
    expect(s.video.getAttribute("preload")).toBe("auto");
    expect(s.video.parent).toBeNull();
    expect(s.body.children).toEqual([]);
    expect([s.frames.count, s.frames.decoded]).toEqual([0, 0]);
    s.frames.step();
    expect(s.video.seeks).toEqual([]);
  });

  it("seek to each frame's middle in turn, one at a time, and keep each as a bitmap at the budget's size", async () => {
    const s = setUp();
    s.video.arrive(52);
    expect([s.frames.count, s.frames.width, s.frames.height]).toEqual([52, 640, 360]);
    expect([s.scratch.width, s.scratch.height]).toEqual([640, 360]);
    s.frames.step();
    s.frames.step();
    // One in flight at a time.
    expect(s.video.seeks).toEqual([0.5 / 30]);
    expect(s.frames.image(0)).toBeNull();
    s.video.fire("seeked");
    const ctx = s.scratch.ctx!;
    expect(ctx.named("drawImage")).toEqual([["drawImage", s.video, 0, 0, 640, 360]]);
    expect(s.b.made.length).toBe(1);
    expect(s.b.made[0]!.from).toBe(s.scratch);
    s.frames.step();
    expect(s.video.seeks.length).toBe(1);
    s.b.made[0]!.resolve();
    await flush();
    expect(s.frames.decoded).toBe(1);
    expect(s.frames.image(0)).toBe(s.b.made[0]);
    expect(s.frames.image(1)).toBeNull();
    s.frames.step();
    expect(s.video.seeks).toEqual([0.5 / 30, 1.5 / 30]);
    // To the end.
    for (let i = 1; i < 52; i++) {
      s.video.fire("seeked");
      s.b.made[i]!.resolve();
      await flush();
      s.frames.step();
    }
    expect(s.frames.decoded).toBe(52);
    expect(s.frames.image(51)).toBe(s.b.made[51]);
    expect(s.video.seeks.length).toBe(52);
  });

  it("stop where the file fails or a bitmap is refused, keeping what is decoded", async () => {
    const s = setUp();
    s.video.arrive(10);
    s.frames.step();
    s.video.fire("seeked");
    s.b.made[0]!.resolve();
    await flush();
    s.frames.step();
    s.video.fire("seeked");
    s.b.made[1]!.reject();
    await flush();
    s.frames.step();
    expect(s.video.seeks.length).toBe(2);
    expect(s.frames.decoded).toBe(1);
    expect(s.frames.failed).toBe(true);

    const t = setUp();
    t.video.fire("error");
    t.video.arrive(10);
    t.frames.step();
    expect(t.video.seeks).toEqual([]);
    expect(t.frames.failed).toBe(true);
  });

  it("free everything on dispose: the bitmaps closed, the file let go, a bitmap still on its way closed as it comes, and nothing after", async () => {
    const s = setUp();
    s.video.arrive(10);
    s.frames.step();
    s.video.fire("seeked");
    s.b.made[0]!.resolve();
    await flush();
    s.frames.step();
    s.video.fire("seeked");
    s.frames.dispose();
    expect(s.b.made[0]!.closed).toBe(true);
    expect(s.video.getAttribute("src")).toBeNull();
    expect(s.video.loads).toBe(1);
    expect(s.video.count()).toBe(0);
    expect([s.scratch.width, s.scratch.height]).toEqual([0, 0]);
    expect(s.frames.image(0)).toBeNull();
    s.b.made[1]!.resolve();
    await flush();
    expect(s.b.made[1]!.closed).toBe(true);
    expect(s.frames.decoded).toBe(0);
    s.frames.step();
    expect(s.video.seeks.length).toBe(2);
  });
});
