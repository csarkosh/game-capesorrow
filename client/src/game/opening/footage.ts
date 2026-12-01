/**
 * The opening's footage: the move (from the title film's harbour pan into the street), the drift down the street (a
 * loop whose end is blended into its start, as the title film's is) and the street's still, for reduced motion and for
 * a move not loaded at Play. No move ships now: the street film is one shot, and the title crossfades straight into the
 * drift (`openingModel.ts`); a move's file, if one is recorded again, is played as before.
 *
 * The files are found through Vite's glob, as the title film is (`titleAssets.ts`): each is null until it is recorded
 * and committed, and a piece that is null is never drawn or fetched. They are fetched on the title page once it has
 * loaded (the title film's own fetch starts then too), so Play can start the move at once; never the moving ones for
 * a visitor who gets the still (reduced motion, save-data, a slow connection).
 *
 * The drift loops on two `<video>` elements: the next is started from its start a moment before the current one's end
 * (`LOOP_HANDOFF_S`) and faded in over that moment, which the recording's own loop blend makes the same picture, so the
 * loop never shows the hitch a single element's seek back to the start does.
 */
import { watchFilmFrames, type FilmFrames, type FilmFramesProbe, type FilmWatch, type WatchedFilm } from "@csarkosh/engine/game/filmFrames";
import type { OpeningFootage } from "./openingModel.js";

const MOVE = import.meta.glob("../../../assets/video/opening.move.mp4", { query: "?url", import: "default", eager: true }) as Record<string, string>;
const DRIFT = import.meta.glob("../../../assets/video/opening.drift.mp4", { query: "?url", import: "default", eager: true }) as Record<string, string>;
const STILL = import.meta.glob("../../../assets/video/opening.still.webp", { query: "?url", import: "default", eager: true }) as Record<string, string>;

const only = (glob: Record<string, string>): string | null => Object.values(glob)[0] ?? null;

/** The footage's addresses, each null until it ships. */
export type FootageUrls = { move: string | null; drift: string | null; still: string | null };

export function openingFootageUrls(): FootageUrls {
  return { move: only(MOVE), drift: only(DRIFT), still: only(STILL) };
}

/**
 * A film that does not play, its time and misses where `last` left them: what the cover reads while no video is followed,
 * so the engine's pace climbs rather than holding the hidden load at its floor (`loadPace.ts`).
 */
export function notPlaying(last: FilmFrames | null = null): FilmFrames {
  return { playing: false, missed: last?.missed ?? 0, clock: last?.clock ?? 0, fed: true };
}

/** How long before the current drift's end the next is started and faded in (s). */
export const LOOP_HANDOFF_S = 0.5;

/** A video with its current frame in (`HTMLMediaElement.HAVE_CURRENT_DATA`). */
const HAVE_CURRENT_DATA = 2;

export type Footage = {
  readonly move: HTMLVideoElement | null;
  /** The drift's two elements, the same file, taking turns. */
  readonly drift: readonly [HTMLVideoElement, HTMLVideoElement] | null;
  readonly still: HTMLImageElement | null;
  /** What can show now: the move and the drift once their first frame is in, the still once it exists. */
  ready(): OpeningFootage;
  /** Plays the move from where it stands (its start); `ended` is called at its end. */
  playMove(ended: () => void): void;
  /** Plays the drift, looping on its two elements until `stop`. */
  playDrift(): void;
  /** Calls `fn` once the move's first frame is in (at once where it already is); returns what stops it. */
  onMoveLoaded(fn: () => void): () => void;
  /** Calls `fn` if the move's file fails (missing, or it will not decode); returns what stops it. A stall with no error says nothing. */
  onMoveFailed(fn: () => void): () => void;
  /** Calls `fn` once the drift's first frame is in (at once where it already is); returns what stops it. */
  onDriftLoaded(fn: () => void): () => void;
  /** The title's video, handed over at Play, read for `probe` until the opening's own footage plays. */
  watchTitle(video: HTMLVideoElement | null): void;
  /**
   * The film over the covered session, for the engine's pace (`filmFrames.ts`): whichever video plays now, read as
   * one film whose time runs on across the hand-offs, so a cut from one element to the next never reads as a picture
   * that stood or a frame missed. With no video followed (a still, or nothing), a film that does not play; null while
   * a video followed has told nothing of its frames yet.
   */
  readonly probe: FilmFramesProbe;
  /** Stops every piece and drops what it was still fetching. */
  stop(): void;
};

/** Never rejects: a play refused or interrupted leaves the frame where it is. */
function play(video: HTMLVideoElement): void {
  try {
    void video.play().catch(() => undefined);
  } catch {
    // A play that throws rather than rejects is the same.
  }
}

function makeVideo(doc: Document, className: string): HTMLVideoElement {
  const el = doc.createElement("video");
  for (const a of ["muted", "playsinline", "disablepictureinpicture", "disableremoteplayback"]) el.setAttribute(a, "");
  el.muted = true;
  el.setAttribute("preload", "none");
  el.setAttribute("aria-hidden", "true");
  el.className = className;
  return el;
}

/**
 * The footage at `urls`. `stillOnly` is a visitor who gets the still: no moving footage is made or fetched. Nothing
 * is fetched until the page has loaded.
 */
export function createFootage(urls: FootageUrls, stillOnly: boolean, doc: Document = document, win: Pick<Window, "addEventListener" | "removeEventListener"> = window): Footage {
  const move = !stillOnly && urls.move !== null ? makeVideo(doc, "opening-move") : null;
  const drift = !stillOnly && urls.drift !== null ? ([makeVideo(doc, "opening-drift"), makeVideo(doc, "opening-drift")] as const) : null;
  const still = urls.still === null ? null : doc.createElement("img");
  if (still !== null) {
    still.className = "opening-still";
    still.setAttribute("alt", "");
    still.setAttribute("decoding", "async");
  }

  // Fetched once the page has loaded: the move and the drift's first element (its second takes the file at its first turn).
  const fetchNow = (): void => {
    if (move !== null && urls.move !== null && move.getAttribute("src") === null) {
      move.setAttribute("src", urls.move);
      move.setAttribute("preload", "auto");
    }
    if (drift !== null && urls.drift !== null && drift[0].getAttribute("src") === null) {
      drift[0].setAttribute("src", urls.drift);
      drift[0].setAttribute("preload", "auto");
    }
    if (still !== null && urls.still !== null && still.getAttribute("src") === null) still.setAttribute("src", urls.still);
  };
  if (doc.readyState === "complete") fetchNow();
  else win.addEventListener("load", fetchNow);

  // The film the engine reads: one watch at a time, joined across hand-offs.
  let watch: FilmWatch | null = null;
  let fresh = false;
  let joined = { clock: 0, missed: 0 };
  let last: FilmFrames | null = null;
  const follow = (video: HTMLVideoElement | null): void => {
    watch?.stop();
    watch = video === null ? null : watchFilmFrames(video as unknown as WatchedFilm);
    fresh = true;
  };
  const probe: FilmFramesProbe = () => {
    // No video followed (a still stands in, or nothing does): a film that does not play, which lets the load climb to
    // its top pace, where a film nothing is read of would hold it at its floor. Its time and misses stand where they were.
    if (watch === null) return notPlaying(last);
    const read = watch.read();
    // A video followed that has not yet called back its first frame: nothing is known of it.
    if (read === null) return null;
    if (fresh) {
      joined = { clock: (last?.clock ?? 0) - read.clock, missed: (last?.missed ?? 0) - read.missed };
      fresh = false;
    }
    last = { playing: read.playing, fed: read.fed, clock: read.clock + joined.clock, missed: Math.max(last?.missed ?? 0, read.missed + joined.missed) };
    return last;
  };

  // The drift's loop: which element plays, and whether the next is already fading in over it.
  let current = 0;
  let handing = false;
  let drifting = false;
  let stopped = false;
  const handOff = (remain: number): void => {
    if (drift === null) return;
    handing = true;
    const playing = drift[current] as HTMLVideoElement;
    const next = drift[1 - current] as HTMLVideoElement;
    next.currentTime = 0;
    play(next);
    playing.style.zIndex = "0";
    next.style.zIndex = "1";
    next.style.transition = `opacity ${Math.max(0, Math.round(remain * 1000))}ms linear`;
    next.style.opacity = "1";
    follow(next);
  };
  const onTime = (i: number) => (): void => {
    if (drift === null || stopped || !drifting || i !== current || handing) return;
    const v = drift[i] as HTMLVideoElement;
    const remain = v.duration - v.currentTime;
    if (Number.isFinite(remain) && remain <= LOOP_HANDOFF_S) handOff(Math.max(0, remain));
  };
  const onEnd = (i: number) => (): void => {
    if (drift === null || stopped || !drifting || i !== current) return;
    // An end with no hand-off before it (the time's last report came too late): the next takes over now.
    if (!handing) handOff(0);
    const done = drift[i] as HTMLVideoElement;
    done.style.transition = "none";
    done.style.opacity = "0";
    done.pause();
    done.currentTime = 0;
    current = 1 - current;
    handing = false;
  };
  /** `fn` once `video`'s first frame is in. */
  const onLoaded = (video: HTMLVideoElement | null, fn: () => void): (() => void) => {
    if (video === null) return () => undefined;
    if (video.readyState >= HAVE_CURRENT_DATA) {
      fn();
      return () => undefined;
    }
    const heard = (): void => {
      video.removeEventListener("loadeddata", heard);
      if (!stopped) fn();
    };
    video.addEventListener("loadeddata", heard);
    return () => video.removeEventListener("loadeddata", heard);
  };
  drift?.forEach((v, i) => {
    v.addEventListener("timeupdate", onTime(i));
    v.addEventListener("ended", onEnd(i));
  });

  return {
    move,
    drift,
    still,
    ready: () => ({
      move: move !== null && move.readyState >= HAVE_CURRENT_DATA,
      moveFile: move !== null,
      drift: drift !== null && drift[0].readyState >= HAVE_CURRENT_DATA,
      still: still !== null,
    }),
    playMove(ended) {
      if (move === null || stopped) return;
      move.addEventListener("ended", () => {
        if (!stopped) ended();
      });
      play(move);
      follow(move);
    },
    playDrift() {
      if (drift === null || stopped || drifting) return;
      drifting = true;
      const [a, b] = drift;
      if (urls.drift !== null && b.getAttribute("src") === null) {
        b.setAttribute("src", urls.drift);
        b.setAttribute("preload", "auto");
      }
      current = 0;
      a.style.opacity = "1";
      b.style.opacity = "0";
      play(a);
      follow(a);
    },
    onMoveLoaded: (fn) => onLoaded(move, fn),
    onMoveFailed(fn) {
      if (move === null) return () => undefined;
      const heard = (): void => {
        // A src dropped by `stop` is no failure of the file.
        if (!stopped && move.getAttribute("src") !== null) fn();
      };
      move.addEventListener("error", heard);
      return () => move.removeEventListener("error", heard);
    },
    onDriftLoaded: (fn) => onLoaded(drift?.[0] ?? null, fn),
    watchTitle(video) {
      if (video !== null && watch === null) follow(video);
    },
    probe,
    stop() {
      if (stopped) return;
      stopped = true;
      win.removeEventListener("load", fetchNow);
      watch?.stop();
      watch = null;
      for (const v of [move, ...(drift ?? [])]) {
        if (v === null) continue;
        v.pause();
        if (v.getAttribute("src") !== null) {
          v.removeAttribute("src");
          v.load(); // drops a download in flight
        }
      }
    },
  };
}
