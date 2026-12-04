/**
 * The clip's frames, decoded once while the scene is young, so that a cue that wants one never seeks: the file in a `<video>` that is never
 * put on the page (muted, inline, `preload="auto"`), and, one at a time as the scene steps it (`step`, once a frame), a seek to a frame's
 * middle, the frame drawn at the budget's size on a canvas off the page, and that canvas kept as a bitmap (`createImageBitmap`). The clip
 * is all key frames, so each seek decodes one frame.
 *
 * - **Its size** (`frameSize`): the file's own, or the first of three quarters, two thirds, a half and so on of it, that keeps the whole
 *   clip, four bytes a pixel, under `FRAME_BUDGET` (about 60 MB): the catch clip's 52 frames of 1280x720 are kept at 640x360, 48 MB.
 * - **Its length** is the file's, in frames of `fps` (30): a clip of another length is another count, and a cue's position in it a share.
 * - **Where the file fails** (an error, or a bitmap refused), what is decoded is kept and nothing more is tried; a frame not ready is null.
 * - **`dispose`** closes every bitmap, lets the file go (its source taken and the element emptied) and frees the canvas; a bitmap still on
 *   its way is closed as it comes.
 */

/** The most the decoded clip may hold, bytes. */
export const FRAME_BUDGET = 60e6;

/** The shares of the file's size tried, largest first; past the last, halves. */
const STEPS = [1, 3 / 4, 2 / 3, 1 / 2, 3 / 8, 1 / 3, 1 / 4, 1 / 6, 1 / 8];

const even = (v: number): number => Math.max(2, 2 * Math.round(v / 2));

/** The size the frames are kept at: the largest step of the file's own that keeps `count` frames under `budget`. */
export function frameSize(width: number, height: number, count: number, budget = FRAME_BUDGET): { width: number; height: number } {
  const fits = (k: number): { width: number; height: number } | null => {
    const w = even(width * k), h = even(height * k);
    return w * h * 4 * count <= budget ? { width: w, height: h } : null;
  };
  for (const k of STEPS) {
    const s = fits(k);
    if (s !== null) return s;
  }
  let k = STEPS[STEPS.length - 1] as number;
  for (;;) {
    k /= 2;
    const s = fits(k);
    if (s !== null || k < 1e-3) return s ?? { width: 2, height: 2 };
  }
}

export type ClipFrames = {
  /** One step: the next frame's decode begun, where none is in flight and the file's length is known. */
  step(): void;
  /** A frame, or null where it is not ready. */
  image(i: number): CanvasImageSource | null;
  /** The clip's length in frames (0 until known), how many are decoded, and the size they are kept at. */
  readonly count: number;
  readonly decoded: number;
  readonly width: number;
  readonly height: number;
  /** Whether the file failed (nothing more is decoded). */
  readonly failed: boolean;
  dispose(): void;
};

export type ClipFramesDeps = {
  doc: Document;
  /** A bitmap of a canvas: `createImageBitmap`. */
  bitmap?: (from: HTMLCanvasElement) => Promise<ImageBitmap>;
  fps?: number;
  budget?: number;
};

export function createClipFrames(url: string, deps: ClipFramesDeps): ClipFrames {
  const { doc } = deps;
  const fps = deps.fps ?? 30;
  const bitmap = deps.bitmap ?? ((from: HTMLCanvasElement) => createImageBitmap(from));
  const video = doc.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.controls = false;
  for (const a of ["muted", "playsinline"]) video.setAttribute(a, "");
  video.setAttribute("preload", "auto");
  const canvas = doc.createElement("canvas");
  canvas.width = 2;
  canvas.height = 2;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  let images: (ImageBitmap | null)[] = [];
  let count = 0, decoded = 0, width = 0, height = 0;
  let next = 0;
  let busy = false;
  let failed = false;
  let gone = false;

  const fail = (): void => {
    failed = true;
    busy = false;
  };
  const onMeta = (): void => {
    if (gone || count > 0) return;
    const d = video.duration;
    const n = Math.round(d * fps);
    if (!(Number.isFinite(d) && n > 0 && video.videoWidth > 0 && video.videoHeight > 0)) return fail();
    count = n;
    images = new Array<ImageBitmap | null>(n).fill(null);
    ({ width, height } = frameSize(video.videoWidth, video.videoHeight, n, deps.budget));
    canvas.width = width;
    canvas.height = height;
  };
  const onSeeked = (): void => {
    if (gone || !busy) return;
    const i = next;
    try {
      ctx.drawImage(video, 0, 0, width, height);
    } catch {
      return fail();
    }
    bitmap(canvas).then(
      (b) => {
        if (gone) return void b.close();
        images[i] = b;
        decoded++;
        next = i + 1;
        busy = false;
      },
      () => {
        if (!gone) fail();
      },
    );
  };
  const onError = (): void => fail();
  video.addEventListener("loadedmetadata", onMeta);
  video.addEventListener("seeked", onSeeked);
  video.addEventListener("error", onError);
  video.setAttribute("src", url);

  return {
    step() {
      if (gone || failed || busy || count === 0 || next >= count) return;
      busy = true;
      video.currentTime = (next + 0.5) / fps;
    },
    image: (i) => (gone ? null : (images[i] ?? null)),
    get count() {
      return count;
    },
    get decoded() {
      return decoded;
    },
    get width() {
      return width;
    },
    get height() {
      return height;
    },
    get failed() {
      return failed;
    },
    dispose() {
      if (gone) return;
      gone = true;
      video.removeEventListener("loadedmetadata", onMeta);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
      for (const b of images) b?.close();
      images = [];
      decoded = 0;
      video.removeAttribute("src");
      try {
        video.load();
      } catch {
        // The element's own refusal: nothing depends on it.
      }
      canvas.width = 0;
      canvas.height = 0;
    },
  };
}
