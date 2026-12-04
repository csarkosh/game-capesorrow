import { describe, expect, it } from "vitest";
import { FEED_FPS, createGameFeed } from "../../src/game/scare/feed.js";
import { FakeEl, FakeVideo, fakeDoc } from "./fakeDom.js";

/** The game's picture as the scare reads it: the game canvas's own captured stream, played in a video never put on the page. */

describe("the game's picture feed", () => {
  it("is nothing where the game's canvas cannot be captured", () => {
    const { doc, made } = fakeDoc();
    expect(createGameFeed(doc as never, {})).toBeNull();
    expect(createGameFeed(doc as never, { captureStream: () => { throw new Error("no"); } })).toBeNull();
    expect(made).toEqual([]);
  });

  it("plays the canvas's stream, its frames asked for one at a time (`frame`), in a muted, inline video off the page, and gives its frame once it has one", async () => {
    const { doc, body, made } = fakeDoc();
    const game = new FakeEl("canvas");
    const feed = createGameFeed(doc as never, game as never)!;
    const video = made.find((e) => e.tag === "video") as FakeVideo;
    // A stream that captures nothing on its own: a frame only when asked.
    expect(game.streams.map((s) => s.fps)).toEqual([FEED_FPS]);
    expect(FEED_FPS).toBe(0);
    expect(game.streams[0]!.frames).toBe(0);
    feed.frame();
    feed.frame();
    expect(game.streams[0]!.frames).toBe(2);
    expect(video.srcObject).toBe(game.streams[0]);
    expect([video.muted, video.playsInline, video.autoplay]).toEqual([true, true, true]);
    expect(video.plays).toBe(1);
    expect(video.parent).toBeNull();
    expect(body.children).toEqual([]);
    expect([feed.image(), feed.width, feed.height]).toEqual([null, 0, 0]);
    video.readyState = 2;
    video.videoWidth = 1280;
    video.videoHeight = 720;
    expect([feed.image(), feed.width, feed.height]).toEqual([video, 1280, 720]);
    feed.dispose();
    expect(game.streams[0]!.stopped).toBe(true);
    expect(video.srcObject).toBeNull();
    expect(video.paused).toBe(true);
    expect(feed.image()).toBeNull();
  });

  it("stops the stream's tracks and is nothing where anything after the capture throws", () => {
    const { doc } = fakeDoc();
    const game = new FakeEl("canvas");
    const refusing = { ...doc, createElement: () => { throw new Error("no video"); } };
    expect(createGameFeed(refusing as never, game as never)).toBeNull();
    expect(game.streams.length).toBe(1);
    expect(game.streams[0]!.stopped).toBe(true);
  });

  it("counts the frames handed to its video (`delivered`), so a frame from before can be told from a new one; none where the browser cannot say", () => {
    const { doc, made } = fakeDoc();
    const game = new FakeEl("canvas");
    const feed = createGameFeed(doc as never, game as never)!;
    const video = made.find((e) => e.tag === "video") as FakeVideo;
    expect(feed.delivered()).toBe(0);
    video.deliver();
    video.deliver();
    expect(feed.delivered()).toBe(2);
    feed.dispose();
    video.deliver();
    expect(feed.delivered()).toBe(2);
    // A video with no frame callback: nothing is ever counted.
    const other = fakeDoc();
    const g2 = new FakeEl("canvas");
    const orig = other.doc.createElement;
    other.doc.createElement = (tag: string) => {
      const el = orig(tag);
      if (tag === "video") (el as unknown as { requestVideoFrameCallback?: unknown }).requestVideoFrameCallback = undefined;
      return el;
    };
    const blind = createGameFeed(other.doc as never, g2 as never)!;
    expect(blind.delivered()).toBe(0);
    blind.dispose();
  });
});

