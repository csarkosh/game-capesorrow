/**
 * The game's picture as the scare can read it: the game's canvas's own captured stream (`captureStream`) played in a muted `<video>`
 * that is never put on the page, whose current frame is what is drawn (`image`), a frame or so late. A WebGPU canvas keeps its picture
 * only until the task that drew it ends, so a `drawImage` of the canvas itself from the scene's frame reads black; its captured stream
 * holds each frame as it is shown. The stream captures nothing on its own (`FEED_FPS` 0): a frame is copied only when asked (`frame`,
 * each frame the scare needs the picture), so it can be made once, as the scene starts, and cost nothing until then. The frames handed
 * to the video are counted (`delivered`, by `requestVideoFrameCallback`), so the scare can draw only a frame newer than a moment. Let go with the
 * scare, or once the scare will not need it again: the stream's tracks stopped and the element emptied.
 */

/** The game's canvas as the feed reads it. */
export type FeedSource = { captureStream?(fps: number): MediaStream };

/** The game's picture, a frame or so late, and its size: null and 0 until the first frame is in. */
export type GameImage = {
  image(): CanvasImageSource | null;
  readonly width: number;
  readonly height: number;
};

export type GameFeed = GameImage & {
  /** The game's canvas's next frame copied into the stream (a copy on the GPU). */
  frame(): void;
  /** How many frames the video has been handed so far (0, always, where the browser cannot say): a frame from before told from a new one. */
  delivered(): number;
  dispose(): void;
};

/** `HTMLMediaElement.HAVE_CURRENT_DATA`: a frame to draw. */
const HAVE_CURRENT_DATA = 2;
/** The stream's own rate: none, a frame only when asked. */
export const FEED_FPS = 0;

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
  // Each frame the video is handed, counted as it comes (where the browser says so).
  let count = 0;
  const watch = video as HTMLVideoElement & { requestVideoFrameCallback?(cb: () => void): number };
  const counted = (): void => {
    if (gone) return;
    count++;
    watch.requestVideoFrameCallback?.(counted);
  };
  try {
    watch.requestVideoFrameCallback?.(counted);
  } catch {
    // Not counted: no frame is ever new.
  }
  return {
    image: () => (ready() ? video : null),
    get width() {
      return ready() ? video.videoWidth : 0;
    },
    get height() {
      return ready() ? video.videoHeight : 0;
    },
    delivered: () => count,
    frame() {
      if (gone) return;
      try {
        (stream.getVideoTracks()[0] as (MediaStreamTrack & { requestFrame?(): void }) | undefined)?.requestFrame?.();
      } catch {
        // Nothing is copied: the frame before is drawn.
      }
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
