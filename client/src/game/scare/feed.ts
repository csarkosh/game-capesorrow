/**
 * The game's picture as the scare can read it: the game's canvas's own captured stream (`captureStream`, 30 a second) played in a
 * muted `<video>` that is never put on the page, whose current frame is what is drawn (`image`), a frame or so late. A WebGPU canvas keeps
 * its picture only until the task that drew it ends, so a `drawImage` of the canvas itself from the scene's frame reads black; its
 * captured stream holds each frame as it is shown. Made only while the scare needs it (a torn frame ahead, or the measuring hook's
 * picture), and let go with the scare: the stream's tracks stopped and the element emptied.
 *
 * While it runs, the browser copies each new frame of the game's canvas into the stream (a copy of the canvas on the GPU, 30 a second)
 * and keeps a frame or two of it for the element; nothing is read on the main thread but the frames drawn from it.
 */

/** The game's canvas as the feed reads it. */
export type FeedSource = { captureStream?(fps: number): MediaStream };

/** The game's picture, a frame or so late, and its size: null and 0 until the first frame is in. */
export type GameImage = {
  image(): CanvasImageSource | null;
  readonly width: number;
  readonly height: number;
};

export type GameFeed = GameImage & { dispose(): void };

/** `HTMLMediaElement.HAVE_CURRENT_DATA`: a frame to draw. */
const HAVE_CURRENT_DATA = 2;
export const FEED_FPS = 30;

/** The feed, or null where the canvas cannot be captured or its stream cannot be played (its tracks then stopped). */
export function createGameFeed(doc: Document, game: FeedSource): GameFeed | null {
  if (typeof game.captureStream !== "function") return null;
  let stream: MediaStream;
  try {
    stream = game.captureStream(FEED_FPS);
  } catch {
    return null;
  }
  // Anything after the capture that throws leaves no stream running: its tracks are stopped and there is no feed.
  let video: HTMLVideoElement;
  try {
    video = doc.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.setAttribute("muted", "");
    video.setAttribute("playsinline", "");
    video.srcObject = stream;
  } catch {
    for (const track of stream.getTracks()) track.stop();
    return null;
  }
  try {
    void Promise.resolve(video.play()).catch(() => undefined);
  } catch {
    // Refused: it plays on autoplay where it can, and draws nothing where it cannot.
  }
  let gone = false;
  const ready = (): boolean => !gone && video.readyState >= HAVE_CURRENT_DATA && video.videoWidth > 0;
  return {
    image: () => (ready() ? video : null),
    get width() {
      return ready() ? video.videoWidth : 0;
    },
    get height() {
      return ready() ? video.videoHeight : 0;
    },
    dispose() {
      if (gone) return;
      gone = true;
      for (const track of stream.getTracks()) track.stop();
      try {
        video.pause();
      } catch {
        // Nothing depends on it.
      }
      video.srcObject = null;
    },
  };
}
