/**
 * A recordable picture of what the player sees, for a measuring machine (which records the game's canvas only, and so would hold nothing
 * of the scare's layers): a canvas off the page, the game's picture's size, and its stream (`captureStream`, 30 a second). Each frame it
 * is drawn (`draw`): the game's picture as its canvas's own stream gives it (`feed.ts`, a frame or so late; black until it has a frame),
 * then the scare's layers as they are shown, with the screen's own blends (`layers.ts`'s `composite`), the held black after the finish
 * as well, and a frame sent to the stream (`requestFrame`) at most `PICTURE_FPS` a second, however often it is drawn and whether or not it
 * changed, until it is stopped or the scare is let go. A `drawImage` of a WebGPU canvas
 * from the scene's frame reads black (its picture lasts only for the task that drew it), so the canvas itself is never drawn.
 *
 * What is drawn on a canvas off the page is carried out only when something reads the canvas; with no read the work piles up and the
 * recording's picture hangs, or its stream stops. So the context is kept in memory (`willReadFrequently`) and each draw ends with a
 * read of one pixel (its result unused) before the frame is sent: the frame's drawing is carried out then, a frame at a time.
 *
 * Once a second it reads a few pixels of the game's picture as drawn (before the layers) and says whether any was lit (`lit`): so a
 * measurement says at once whether its recording holds the game. Made only when asked for; `dispose` stops the stream and frees the canvas.
 */
import type { GameImage } from "./feed.js";
import type { ScareSurface } from "./layers.js";

export type ScarePicture = {
  readonly stream: MediaStream;
  /** Whether the game's picture, as last read, had a lit pixel; null before it is read. */
  readonly lit: boolean | null;
  draw(): void;
  dispose(): void;
};

export const PICTURE_FPS = 30;
/** How often the game's picture is read for `lit` (ms), and the least of a channel that is lit (of 255). */
const LOOK_EVERY_MS = 1000;
const LIT = 16;
/** The one pixel read after each draw, for nothing but to have the frame's drawing carried out before the frame is sent. */
const FLUSH_AT = { x: 0, y: 0, size: 1 } as const;
/** The time between two frames sent (ms). */
const SEND_MS = 1000 / PICTURE_FPS;
/** Where it is read, as shares of the width and height: the middle and four points about it. */
const LOOK_AT: readonly (readonly [number, number])[] = [[0.5, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];

export function createScarePicture(
  doc: Document,
  game: GameImage,
  /** The size until the game's picture has one: the game's canvas's. */
  size: { readonly width: number; readonly height: number },
  layers: Pick<ScareSurface, "composite">,
  now: () => number,
): ScarePicture | null {
  const canvas = doc.createElement("canvas");
  canvas.width = Math.max(2, game.width || size.width);
  canvas.height = Math.max(2, game.height || size.height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const capture = (canvas as HTMLCanvasElement & { captureStream?: (fps: number) => MediaStream }).captureStream;
  if (ctx === null || typeof capture !== "function") {
    canvas.width = 0;
    canvas.height = 0;
    return null;
  }
  // A stream that sends nothing on its own (frame rate 0): the picture sends each frame itself, at most `PICTURE_FPS` a second, so a
  // page drawing at 120 a second does not hand the encoder four times the frames. Where its track cannot be asked for a frame, the
  // browser's own capture at `PICTURE_FPS` instead.
  let stream = capture.call(canvas, 0);
  let frame = (stream.getVideoTracks?.()[0] ?? null) as (MediaStreamTrack & { requestFrame?: () => void }) | null;
  if (typeof frame?.requestFrame !== "function") {
    for (const track of stream.getTracks()) track.stop();
    stream = capture.call(canvas, PICTURE_FPS);
    frame = null;
  }
  /** When the last frame was sent (the page's clock, ms). */
  let sentAt = Number.NEGATIVE_INFINITY;
  let gone = false;
  let lit: boolean | null = null;
  let lookedAt = Number.NEGATIVE_INFINITY;
  return {
    stream,
    get lit() {
      return lit;
    },
    draw() {
      if (gone) return;
      const w = Math.max(2, game.width || size.width), h = Math.max(2, game.height || size.height);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      const image = game.image();
      if (image === null) {
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, w, h);
      } else ctx.drawImage(image, 0, 0, w, h);
      const t = now();
      if (t - lookedAt >= LOOK_EVERY_MS) {
        lookedAt = t;
        let any = false;
        for (const [x, y] of LOOK_AT) {
          const d = ctx.getImageData(Math.floor(x * w), Math.floor(y * h), 1, 1).data;
          if ((d[0] as number) > LIT || (d[1] as number) > LIT || (d[2] as number) > LIT) any = true;
        }
        lit = any;
      }
      layers.composite(ctx, w, h);
      ctx.getImageData(FLUSH_AT.x, FLUSH_AT.y, FLUSH_AT.size, FLUSH_AT.size);
      // A frame sent once a thirtieth of a second has passed since the last, the same as the last or not: a browser may send a canvas's
      // frame only when it judges it changed, and a recording must never end on a frame (the mouth's last) the screen has left for
      // the held black. On a steady clock, each thirtieth after the last; after a gap, from now.
      if (frame !== null && t - sentAt >= SEND_MS - 0.5) {
        sentAt = t - sentAt < 2 * SEND_MS ? sentAt + SEND_MS : t;
        frame.requestFrame?.();
      }
    },
    dispose() {
      if (gone) return;
      gone = true;
      for (const track of stream.getTracks()) track.stop();
      canvas.width = 0;
      canvas.height = 0;
    },
  };
}
