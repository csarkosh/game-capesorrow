import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { asHtml, installStandInDom } from "@csarkosh/engine/testing/standInDom";
import type { PointerHold } from "../../src/game/opening/opening.js";
import { CATCH_BLACK_MS, CATCH_STRIKE_MS, createCatch, prefersReducedMotion } from "../../src/game/coldOpen/coldCatch.js";
import { createColdOpen, type ColdOpenHooks } from "../../src/game/coldOpen/coldOpen.js";
import { EMPTY_GAME } from "../../src/game.js";
import { COLD_LOOK_NAMES, COLD_OPEN_COMMANDS, answerColdOpen, coldSkipAsked, sayColdOpen } from "../../src/game/coldOpen/coldOpenCommand.js";
import { READY_MAX_MS } from "@csarkosh/engine/game/startReady";
import { createHandOff, READY_BOUND_S, WAIT_LINE_MS, type HandOffOpening } from "../../src/game/coldOpen/handOff.js";
import { SEEN_NAME, createSeenFlag, seenKey } from "../../src/game/coldOpen/seenFlag.js";
import { CARD_BLACK_MS, CARD_MS, CARD_STYLE, createTitleCard, type TitleCard } from "../../src/game/coldOpen/titleCard.js";
import { TITLE_CREAM } from "../../src/game/titleColours.js";
import { LANDING_STYLE } from "../../src/game/landing.js";
import { CLICK_TO_BEGIN, COLD_OPEN_BAD_LOOK, COLD_OPEN_DEV_ONLY, COLD_OPEN_NOT_IN_PARTY, COLD_SKIP_ON_ADDRESS, STILL_LOADING, TITLE_LEAD, TITLE_NAME } from "../../src/game/words.js";

/**
 * The cold open's page side: the flag that says it has been seen, the getter's choice of game, the catch, and the hand-off to
 * the detective's session behind black and the title card, each with fakes.
 */

/** A storage in memory, as `localStorage` is read. */
function memoryStorage(): Storage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    key: () => null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

describe("the flag that the cold open has been seen", () => {
  it("is kept under the game's prefix, as coldOpen.seen", () => {
    expect(SEEN_NAME).toBe("coldOpen.seen");
    // The prefix keeps the game's former name on purpose: the browser's keys are stored under it (`identity.ts`).
    expect(seenKey()).toBe("capesorrow.coldOpen.seen");
  });

  it("reads unset, is marked and cleared in the page's storage", () => {
    const storage = memoryStorage();
    const flag = createSeenFlag(storage);
    expect(flag.seen()).toBe(false);
    flag.mark();
    expect(flag.seen()).toBe(true);
    expect(storage.map.get("capesorrow.coldOpen.seen")).toBe("1");
    // Another page on the same browser reads it.
    expect(createSeenFlag(storage).seen()).toBe(true);
    flag.clear();
    expect(flag.seen()).toBe(false);
    expect(storage.map.has("capesorrow.coldOpen.seen")).toBe(false);
  });

  it("is kept in memory for the page's life where there is no storage, or where it throws", () => {
    const none = createSeenFlag(null);
    expect(none.seen()).toBe(false);
    none.mark();
    expect(none.seen()).toBe(true);
    const throwing = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } };
    const flag = createSeenFlag(throwing);
    expect(flag.seen()).toBe(false);
    expect(() => flag.mark()).not.toThrow();
    expect(flag.seen()).toBe(true);
    flag.clear();
    expect(flag.seen()).toBe(false);
  });
});

/** A clock of timers run by hand. */
function handTimers() {
  const due: { ms: number; fn: () => void; off: boolean }[] = [];
  return {
    later: (ms: number, fn: () => void) => {
      const t = { ms, fn, off: false };
      due.push(t);
      return () => void (t.off = true);
    },
    run: () => {
      for (const t of due.splice(0)) if (!t.off) t.fn();
    },
    pending: () => due.filter((t) => !t.off).map((t) => t.ms),
  };
}

describe("the catch (black and a sound, until the clip)", () => {
  it("writes the flag first and holds the player; on the sting, after the motif's strike, goes black with a short sound; ends after a second of black", () => {
    const log: string[] = [];
    const timers = handTimers();
    const c = createCatch({
      markSeen: () => log.push("seen"),
      hold: () => log.push("hold"),
      dark: () => log.push("dark"),
      sting: () => log.push("sting"),
      later: timers.later,
      end: () => log.push("end"),
    });
    expect(c.begun).toBe(false);
    c.begin();
    expect(c.begun).toBe(true);
    expect(c.dark).toBe(false);
    expect(log).toEqual(["seen", "hold"]);
    expect(CATCH_STRIKE_MS).toBe(320 + 450);
    expect(timers.pending()).toEqual([CATCH_STRIKE_MS]);
    // Once begun, it is not begun again.
    c.begin();
    expect(log).toEqual(["seen", "hold"]);
    timers.run();
    expect(log).toEqual(["seen", "hold", "dark", "sting"]);
    expect(c.dark).toBe(true);
    expect(CATCH_BLACK_MS).toBe(1600);
    expect(timers.pending()).toEqual([CATCH_BLACK_MS]);
    timers.run();
    expect(log).toEqual(["seen", "hold", "dark", "sting", "end"]);
  });

  it("never ends a session that has gone", () => {
    const log: string[] = [];
    const timers = handTimers();
    const c = createCatch({ markSeen: () => undefined, hold: () => undefined, dark: () => undefined, sting: () => undefined, later: timers.later, end: () => log.push("end") });
    c.begin();
    c.dispose();
    timers.run();
    expect(log).toEqual([]);
    // Nor one that goes after the sting.
    const d = createCatch({ markSeen: () => undefined, hold: () => undefined, dark: () => undefined, sting: () => undefined, later: timers.later, end: () => log.push("end") });
    d.begin();
    timers.run();
    d.dispose();
    timers.run();
    expect(log).toEqual([]);
  });
});

describe("reduced motion at the catch", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** The catch run through to its end under a preference, with everything it did written down in order. */
  function run(reduced: boolean | undefined) {
    const log: string[] = [];
    const timers = handTimers();
    const c = createCatch({
      markSeen: () => log.push("seen"),
      hold: () => log.push("hold"),
      dark: () => log.push("dark"),
      sting: () => log.push("sting"),
      later: timers.later,
      end: () => log.push("end"),
      ...(reduced === undefined ? {} : { reducedMotion: () => reduced }),
    });
    const before = c.reducedMotion;
    c.begin();
    const at = [c.reducedMotion];
    const waits = [timers.pending()];
    timers.run();
    at.push(c.reducedMotion);
    waits.push(timers.pending());
    timers.run();
    return { log, before, at, waits };
  }

  it("is told, as the catch begins, whether the player prefers it, and says so to whatever draws the cut", () => {
    expect(run(true).at).toEqual([true, true]);
    expect(run(false).at).toEqual([false, false]);
    // Nothing is told where nothing is injected: the cut is drawn as it is.
    expect(run(undefined).at).toEqual([false, false]);
  });

  it("is read at the catch, not before: a preference changed during the scene is the one the cut sees", () => {
    let reduced = false;
    const timers = handTimers();
    const c = createCatch({ markSeen: () => undefined, hold: () => undefined, dark: () => undefined, sting: () => undefined, later: timers.later, end: () => undefined, reducedMotion: () => reduced });
    reduced = true;
    expect(c.reducedMotion).toBe(false);
    c.begin();
    expect(c.reducedMotion).toBe(true);
    reduced = false;
    expect(c.reducedMotion).toBe(true);
  });

  it("changes nothing else of the scene: the same steps in the same order at the same times", () => {
    const on = run(true);
    const off = run(false);
    expect(on.log).toEqual(off.log);
    expect(on.log).toEqual(["seen", "hold", "dark", "sting", "end"]);
    expect(on.waits).toEqual(off.waits);
    expect(on.waits).toEqual([[CATCH_STRIKE_MS], [CATCH_BLACK_MS]]);
  });

  it("reads the browser's preference through matchMedia, and none where there is no matchMedia or it throws", () => {
    const asked: string[] = [];
    vi.stubGlobal("matchMedia", (query: string) => {
      asked.push(query);
      return { matches: true };
    });
    expect(prefersReducedMotion()).toBe(true);
    expect(asked).toEqual(["(prefers-reduced-motion: reduce)"]);
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    expect(prefersReducedMotion()).toBe(false);
    vi.stubGlobal("matchMedia", () => {
      throw new Error("no");
    });
    expect(prefersReducedMotion()).toBe(false);
    vi.stubGlobal("matchMedia", undefined);
    expect(prefersReducedMotion()).toBe(false);
  });
});

/** A card that writes what is done to it. */
function fakeCard(log: string[]): TitleCard & { click(): void; asked: boolean; waiting: boolean; waits: boolean[] } {
  let onClick: (() => void) | null = null;
  const card = {
    root: {} as HTMLElement,
    asked: false,
    waiting: false,
    waits: [] as boolean[],
    wait: (on: boolean) => {
      card.waiting = on;
      card.waits.push(on);
    },
    show: () => void log.push("card"),
    askClick: (on: boolean) => {
      card.asked = on;
      log.push(on ? "ask" : "unask");
    },
    cut: () => void log.push("cut"),
    remove: () => void log.push("removed"),
    onClick: (fn: () => void) => {
      onClick = fn;
      return () => void (onClick = null);
    },
    click: () => onClick?.(),
  };
  return card;
}

/** A pointer whose lock is held or not as a test says. */
function fakePointer(held: boolean): PointerHold & { set(on: boolean): void; requests: number; released: number } {
  let on = held;
  const fns: (() => void)[] = [];
  return {
    requests: 0,
    released: 0,
    request(this: { requests: number }) {
      this.requests++;
    },
    held: () => on,
    release(this: { released: number }) {
      this.released++;
      on = false;
    },
    onChange: (fn) => {
      fns.push(fn);
      return () => undefined;
    },
    set(next: boolean) {
      on = next;
      for (const fn of fns) fn();
    },
  };
}

/** The handle the shell launches the session with, run by hand: ready when the test says, engaged as the test says. */
function fakeHandle(log: string[], engaged: () => boolean) {
  let ready!: () => void;
  const handle = {
    ready: new Promise<void>((resolve) => (ready = resolve)),
    cover: () => {
      log.push("cover");
      return () => void log.push("uncover");
    },
    engage: () => {
      log.push("engage");
      return Promise.resolve(engaged());
    },
  };
  return { handle, ready: () => ready() };
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};

/** Timers by the clock: `advance(ms)` runs those due, in order. */
function clockTimers() {
  let now = 0;
  const due: { at: number; fn: () => void; off: boolean }[] = [];
  return {
    later: (ms: number, fn: () => void) => {
      const t = { at: now + ms, fn, off: false };
      due.push(t);
      return () => void (t.off = true);
    },
    advance(ms: number): void {
      const until = now + ms;
      for (;;) {
        const next = due.filter((d) => !d.off && d.at <= until).sort((a, b) => a.at - b.at)[0];
        if (next === undefined) break;
        now = next.at;
        next.off = true;
        next.fn();
      }
      now = until;
    },
    pending: () => due.filter((d) => !d.off).map((d) => d.at - now),
    now: () => now,
  };
}

/** The card's music, as the hand-off tells it, written down. */
const fakeMusic = (log: string[]) => ({ play: () => void log.push("music"), stop: () => void log.push("music stop") });

describe("the hand-off: black, the title card, then the detective's session", () => {
  it("is a card of a fixed length: up at once with its music, its title cut 6.3 s on, black 0.75 s, then the game cut to at once once ready and the controls have the mouse", async () => {
    expect([CARD_MS, CARD_BLACK_MS]).toEqual([6300, 750]);
    const log: string[] = [];
    const card = fakeCard(log);
    const pointer = fakePointer(true);
    const ended = vi.fn();
    const time = clockTimers();
    const handOff = createHandOff({ card, pointer, ended, music: fakeMusic(log), later: time.later });
    handOff.begin();
    // The card and its music on the same first frame.
    expect(log).toEqual(["card", "music"]);
    expect(handOff.live()).toBe(true);
    // The lock is still held across the swap: the card takes it so the old canvas's going does not lose it.
    expect(pointer.requests).toBe(1);
    expect(handOff.deferClipmap).toBe(false);
    const { handle, ready } = fakeHandle(log, () => true);
    handOff.launched(handle);
    ready();
    await settle();
    // Ready long before: nothing until the card's time is up.
    expect(log).toEqual(["card", "music", "cover"]);
    time.advance(CARD_MS - 1);
    expect(log).toEqual(["card", "music", "cover"]);
    time.advance(1);
    expect(log).toEqual(["card", "music", "cover", "cut"]);
    time.advance(750 - 1);
    await settle();
    expect(log).toEqual(["card", "music", "cover", "cut"]);
    time.advance(1);
    await settle();
    // The cut to the game: the controls take the mouse, then at once the cover lifts and the card leaves the page, its music with it.
    expect(log).toEqual(["card", "music", "cover", "cut", "engage", "music stop", "uncover", "removed"]);
    expect(card.asked).toBe(false);
    expect(ended).toHaveBeenCalledTimes(1);
    expect(handOff.live()).toBe(false);
  });

  it("holds the session's sound from the card's first frame, and has it on once at the cut, after the cover lifts, and by no other way out", async () => {
    const sound = (log: string[]) => ({ hold: () => void log.push("hold"), on: () => void log.push("on"), free: () => void log.push("free") });
    const log: string[] = [];
    const time = clockTimers();
    const handOff = createHandOff({ card: fakeCard(log), pointer: fakePointer(true), music: fakeMusic(log), sound: sound(log), later: time.later });
    handOff.begin();
    expect(log).toEqual(["card", "hold", "music"]);
    const { handle, ready } = fakeHandle(log, () => true);
    handOff.launched(handle);
    ready();
    time.advance(CARD_MS + CARD_BLACK_MS - 1);
    await settle();
    expect(log).not.toContain("on");
    time.advance(1);
    await settle();
    expect(log.slice(log.indexOf("engage"))).toEqual(["engage", "music stop", "uncover", "removed", "free", "on"]);
    handOff.end();
    expect(log.filter((l) => l === "on")).toHaveLength(1);
    for (const how of ["failed", "end", "connectPanel"] as const) {
      const other: string[] = [];
      const out = createHandOff({ card: fakeCard(other), pointer: fakePointer(true), sound: sound(other), later: clockTimers().later });
      out.begin();
      out[how]();
      expect(other.slice(-1)).toEqual(["free"]);
      expect(other).not.toContain("on");
    }
  });

  it("tells the cut once, in the same call, after the card has gone and the session's sound is on, and by no other way out", async () => {
    const sound = (log: string[]) => ({ hold: () => void log.push("hold"), on: () => void log.push("on"), free: () => void log.push("free") });
    const log: string[] = [];
    const time = clockTimers();
    const pointer = fakePointer(true);
    const card = fakeCard(log);
    let took = false;
    const handOff = createHandOff({ card, pointer, music: fakeMusic(log), sound: sound(log), later: time.later, cut: () => log.push(`cut to, ${handOff.live()}`) });
    handOff.begin();
    const { handle, ready } = fakeHandle(log, () => took);
    handOff.launched(handle);
    ready();
    await settle();
    time.advance(CARD_MS + CARD_BLACK_MS);
    await settle();
    // The lock was refused: the black waits for a click, and nothing begins under it.
    expect(card.asked).toBe(true);
    expect(log.some((l) => l.startsWith("cut to"))).toBe(false);
    took = true;
    card.click();
    await settle();
    expect(log.slice(-6)).toEqual(["music stop", "uncover", "removed", "free", "on", "cut to, false"]);
    handOff.end();
    expect(log.filter((l) => l.startsWith("cut to"))).toHaveLength(1);
    for (const how of ["failed", "end", "connectPanel"] as const) {
      const cut = vi.fn();
      const out = createHandOff({ card: fakeCard([]), pointer: fakePointer(true), later: clockTimers().later, cut });
      out.begin();
      out[how]();
      expect(cut).not.toHaveBeenCalled();
    }
  });

  it("holds the black, silent, where the game is not ready when its time is up, and cuts to it when it is", async () => {
    const log: string[] = [];
    const time = clockTimers();
    const handOff = createHandOff({ card: fakeCard(log), pointer: fakePointer(true), music: fakeMusic(log), later: time.later });
    handOff.begin();
    const { handle, ready } = fakeHandle(log, () => true);
    handOff.launched(handle);
    time.advance(CARD_MS + CARD_BLACK_MS + 20_000);
    await settle();
    expect(log).toEqual(["card", "music", "cover", "cut"]);
    expect(handOff.live()).toBe(true);
    ready();
    await settle();
    expect(log).toEqual(["card", "music", "cover", "cut", "engage", "music stop", "uncover", "removed"]);
  });

  it("never asks for a click as the session's controls take the lock from it", async () => {
    const log: string[] = [];
    const card = fakeCard(log);
    const pointer = fakePointer(true);
    const time = clockTimers();
    const handOff = createHandOff({ card, pointer, later: time.later });
    handOff.begin();
    let ready!: () => void;
    handOff.launched({
      ready: new Promise<void>((resolve) => (ready = resolve)),
      cover: () => () => undefined,
      engage: () => {
        // The lock moves from the card to the new canvas: the card hears it leave before the controls say they have it.
        pointer.set(false);
        return new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 50));
      },
    });
    ready();
    time.advance(CARD_MS + CARD_BLACK_MS);
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 60));
    await settle();
    expect(log).not.toContain("ask");
    expect(log).toContain("removed");
  });

  it("asks for a click when the lock was lost, on the card and on the black after its title is cut, and the cut to the game waits for it", async () => {
    const log: string[] = [];
    const card = fakeCard(log);
    const pointer = fakePointer(true);
    const time = clockTimers();
    const handOff = createHandOff({ card, pointer, later: time.later });
    handOff.begin();
    // Escape (or the swap) lets the lock go while the card is up.
    pointer.set(false);
    expect(card.asked).toBe(true);
    let lockedNow = false;
    const { handle, ready } = fakeHandle(log, () => lockedNow);
    handOff.launched(handle);
    ready();
    time.advance(CARD_MS);
    // The title cut, the line still there on the black.
    expect(log.at(-1)).toBe("cut");
    expect(card.asked).toBe(true);
    time.advance(CARD_BLACK_MS);
    await settle();
    // Due and ready, but the controls could not take the mouse: the black stays, asking.
    expect(log.includes("removed")).toBe(false);
    expect(card.asked).toBe(true);
    time.advance(10_000);
    await settle();
    expect(log.includes("removed")).toBe(false);
    lockedNow = true;
    card.click();
    await settle();
    expect(log.slice(-3)).toEqual(["engage", "uncover", "removed"]);
  });

  it("a click before the cut is due takes the mouse for the card, and the game is cut to when it is due", async () => {
    const log: string[] = [];
    const card = fakeCard(log);
    const pointer = fakePointer(false);
    const time = clockTimers();
    const handOff = createHandOff({ card, pointer, later: time.later });
    handOff.begin();
    // The card asks for the lock as it goes up; a lock that was not held to move is refused, and only then is the click asked for.
    expect(card.asked).toBe(false);
    pointer.set(false);
    expect(card.asked).toBe(true);
    const { handle, ready } = fakeHandle(log, () => true);
    handOff.launched(handle);
    ready();
    await settle();
    const before = pointer.requests;
    card.click();
    expect(pointer.requests).toBe(before + 1);
    expect(log).not.toContain("engage");
    pointer.set(true);
    expect(card.asked).toBe(false);
    time.advance(CARD_MS + CARD_BLACK_MS);
    await settle();
    expect(log.slice(-3)).toEqual(["engage", "uncover", "removed"]);
  });

  it("goes at once by every way out, before or after the title's cut, its music stopped at once and its timers with it, and is told once", () => {
    for (const how of ["failed", "end", "connectPanel"] as const) {
      for (const at of [1000, CARD_MS + 200]) {
        const log: string[] = [];
        const ended = vi.fn();
        const time = clockTimers();
        const handOff = createHandOff({ card: fakeCard(log), pointer: fakePointer(true), ended, music: fakeMusic(log), later: time.later });
        handOff.begin();
        time.advance(at);
        handOff[how]();
        expect(handOff.live()).toBe(false);
        expect(log.includes("removed")).toBe(true);
        expect(log.filter((l) => l === "music stop")).toEqual(["music stop"]);
        expect(time.pending()).toEqual([]);
        handOff.end();
        expect(ended).toHaveBeenCalledTimes(1);
        expect(log.filter((l) => l === "music stop").length).toBe(1);
      }
    }
  });
});

describe("the wait on the black", () => {
  /** A hand-off whose session starts on the highway, run by a clock: what its town says of itself, and whether the page is hidden. */
  function waiting(drive = true) {
    const log: string[] = [];
    const card = fakeCard(log);
    const time = clockTimers();
    const page = { hidden: false };
    const away = { models: "load" as const, bound: false, stands: false, failed: false, renderers: 1 };
    const relaunched = vi.fn(() => true);
    const cut = vi.fn();
    const timeUp = vi.fn();
    const state = { away: drive ? away : null, took: true };
    const handOff = createHandOff({ card, pointer: fakePointer(true), later: time.later, now: time.now, hidden: () => page.hidden, away: () => state.away, townFailed: relaunched, timeUp, cut });
    handOff.begin();
    const launch = () => {
      const made = fakeHandle(log, () => state.took);
      handOff.launched(made.handle);
      return made;
    };
    const first = launch();
    const go = async (ms: number) => { time.advance(ms); await settle(); };
    return { timeUp, log, card, time, page, away, state, relaunched, cut, handOff, launch, ready: first.ready, go };
  }
  const BLACK = CARD_MS + CARD_BLACK_MS;

  it("is bare for three seconds past the card's own, and then has the quiet line, which goes with it at the cut", async () => {
    expect([WAIT_LINE_MS, READY_BOUND_S, STILL_LOADING]).toEqual([3000, 25, "Almost there..."]);
    for (const drive of [true, false]) {
      const w = waiting(drive);
      await w.go(BLACK + WAIT_LINE_MS - 100);
      expect(w.card.waits).toEqual([]);
      await w.go(200);
      expect(w.card.waits).toEqual([true]);
      w.away.stands = true;
      w.ready();
      await settle();
      await w.go(200);
      expect([w.handOff.live(), w.cut.mock.calls.length, w.time.pending()]).toEqual([false, 1, []]);
    }
  });

  it("says when the card's own time is up, with a session on the highway under it and no other", async () => {
    for (const drive of [true, false]) {
      const w = waiting(drive);
      await w.go(BLACK - 50);
      expect(w.timeUp).not.toHaveBeenCalled();
      await w.go(200);
      expect(w.timeUp.mock.calls.length > 0).toBe(drive);
    }
  });

  it("never has the line where the session is ready in time, nor where it waits for the click alone", async () => {
    const w = waiting();
    w.away.stands = true;
    w.state.took = false;
    w.ready();
    await settle();
    await w.go(BLACK + WAIT_LINE_MS + 5000);
    expect([w.card.asked, w.card.waits, w.handOff.live()]).toEqual([true, [], true]);
    // Refused once, the mouse is asked for again by a click and by nothing else.
    expect(w.log.filter((l) => l === "engage")).toHaveLength(1);
    w.state.took = true;
    w.card.click();
    await settle();
    expect(w.handOff.live()).toBe(false);
  });

  it("is ended at the bound where the road and the car stand, though the rest is not ready, and not before it", async () => {
    const w = waiting();
    await w.go(CARD_MS + READY_BOUND_S * 1000 - 200);
    expect(w.away.bound).toBe(false);
    await w.go(400);
    expect([w.away.bound, w.handOff.live()]).toEqual([true, true]);
    // The town's part answers the bound once its road and its car stand and no model is being read.
    w.away.stands = true;
    await w.go(200);
    expect([w.handOff.live(), w.cut.mock.calls.length]).toEqual([false, 1]);
  });

  it("goes on past the bound, with the line, where the road or the car does not stand, to the engine's own bound", async () => {
    const w = waiting();
    w.ready();
    await settle();
    await w.go(CARD_MS + READY_MAX_MS - 200);
    expect([w.handOff.live(), w.card.waiting, w.away.bound]).toEqual([true, true, true]);
    await w.go(400);
    expect(w.handOff.live()).toBe(false);
  });

  it("does not count the time the page is hidden, and keeps its line and its bound for the return, though the engine's own time is up", async () => {
    const w = waiting();
    await w.go(BLACK + 4000);
    w.page.hidden = true;
    await w.go(200);
    w.ready();
    await settle();
    await w.go(90_000);
    expect([w.handOff.live(), w.card.waiting, w.away.bound]).toEqual([true, true, false]);
    w.page.hidden = false;
    await w.go((READY_BOUND_S - 4 - CARD_BLACK_MS / 1000) * 1000 + 400);
    expect([w.away.bound, w.handOff.live()]).toEqual([true, true]);
    w.away.stands = true;
    await w.go(200);
    expect(w.handOff.live()).toBe(false);
  });

  it("goes by the renderer that stands, where the first was lost or another tier's took its place: the first one's word is never told", async () => {
    const w = waiting();
    await w.go(BLACK + 4000);
    w.away.stands = false;
    w.away.renderers = 2;
    await w.go(1000);
    expect([w.handOff.live(), w.card.waiting]).toEqual([true, true]);
    w.away.stands = true;
    await w.go(200);
    expect(w.handOff.live()).toBe(false);
    // The first renderer's own needs the session's word as well: the forest is the engine's.
    const one = waiting();
    one.away.stands = true;
    await one.go(BLACK + 4000);
    expect(one.handOff.live()).toBe(true);
    one.ready();
    await settle();
    expect(one.handOff.live()).toBe(false);
  });

  it("starts the session again as the detective's, under the same black, where the town's making failed; the first one's word counts no more", async () => {
    const w = waiting();
    await w.go(BLACK + 4000);
    w.away.failed = true;
    await w.go(300);
    expect([w.relaunched.mock.calls.length, w.handOff.live(), w.card.waiting]).toEqual([1, true, true]);
    w.ready();
    await settle();
    expect(w.handOff.live()).toBe(true);
    w.state.away = null;
    const again = w.launch();
    await w.go(500);
    expect([w.handOff.live(), w.relaunched.mock.calls.length]).toEqual([true, 1]);
    again.ready();
    await settle();
    expect([w.handOff.live(), w.log.filter((l) => l === "uncover").length]).toEqual([false, 1]);
  });
});

/** The controller over two fake games, with its hand-off, its restart and its timers run by hand. */
function controller(opts: { party?: boolean; storage?: Storage | null; skip?: { on: boolean }; driveIn?: string } = {}) {
  const log: string[] = [];
  const timers = handTimers();
  /** The card's own time (its length, its black). */
  const cardTime = clockTimers();
  let hooks: ColdOpenHooks | null = null;
  const made: HandOffOpening[] = [];
  const pointers: ReturnType<typeof fakePointer>[] = [];
  const party = { on: opts.party ?? false };
  /** The look each made game was asked for (undefined: none). */
  const made_: (string | undefined)[] = [];
  /** Whether the scene's bare chrome (the corner buttons hidden) is on, and every change of it. */
  const bare = { on: false, changes: [] as boolean[] };
  const cold = createColdOpen<string>({
    chrome: {
      on: () => {
        bare.on = true;
        bare.changes.push(true);
      },
      off: () => {
        bare.on = false;
        bare.changes.push(false);
      },
    },
    flag: createSeenFlag(opts.storage ?? null),
    cold: (h, look) => {
      hooks = h;
      made_.push(look);
      return look === undefined ? "cold" : `cold:${look}`;
    },
    detective: "detective",
    // A world with no run up the highway, unless a test says otherwise: the session after the card is the detective's own.
    driveIn: opts.driveIn ?? "detective",
    party: () => party.on,
    skip: () => opts.skip?.on ?? false,
    handOff: (ended) => {
      const pointer = fakePointer(true);
      pointers.push(pointer);
      const handOff = createHandOff({ card: fakeCard(log), pointer, ended, later: cardTime.later });
      made.push(handOff);
      return handOff;
    },
    restart: () => log.push("restart"),
    later: (fn) => void timers.later(0, fn),
  });
  return { cold, log, timers, cardTime, party, made, madeLooks: made_, pointers, bare, hooks: () => hooks as ColdOpenHooks };
}

describe("the getter's choice of game", () => {
  it("is the detective's before any Play", () => {
    expect(controller().cold.game()).toBe("detective");
  });

  it("is the cold open on a device's first Play, alone", () => {
    const { cold } = controller();
    cold.played();
    expect(cold.game()).toBe("cold");
    // Read again (the shell reads it for the tier check and again at the launch): the same.
    expect(cold.game()).toBe("cold");
  });

  it("is the detective's in a party", () => {
    const { cold } = controller({ party: true });
    cold.played();
    expect(cold.game()).toBe("detective");
  });

  it("is the detective's on the second Play, once the catch has begun", () => {
    const storage = memoryStorage();
    const { cold, hooks, timers } = controller({ storage });
    cold.played();
    expect(cold.game()).toBe("cold");
    hooks().catchBegun();
    expect(storage.map.get("capesorrow.coldOpen.seen")).toBe("1");
    hooks().end();
    timers.run();
    expect(cold.game()).toBe("detective");
    cold.left();
    cold.played();
    expect(cold.game()).toBe("detective");
    // And on a later visit to the page.
    const again = controller({ storage }).cold;
    again.played();
    expect(again.game()).toBe("detective");
  });

  it("plays again on the next Play when the player left mid-scene, before the catch", () => {
    const { cold } = controller();
    cold.played();
    cold.left();
    expect(cold.game()).toBe("detective");
    cold.played();
    expect(cold.game()).toBe("cold");
  });
});

describe("the hand-off's order", () => {
  it("is the catch, then black, then the card, then the new session through the router, which gets the detective's game under the card", async () => {
    const { cold, log, timers, cardTime, hooks, made } = controller();
    cold.played();
    expect(cold.game()).toBe("cold");
    const catchTimers = handTimers();
    const c = createCatch({
      markSeen: () => {
        log.push("seen");
        hooks().catchBegun();
      },
      hold: () => log.push("hold"),
      dark: () => log.push("dark"),
      sting: () => log.push("sting"),
      later: catchTimers.later,
      end: () => hooks().end(),
    });
    c.begin();
    expect(log).toEqual(["seen", "hold"]);
    // The sting, a second of black, then the end: the card goes up first, and the session is started again behind it.
    catchTimers.run();
    expect(log).toEqual(["seen", "hold", "dark", "sting"]);
    catchTimers.run();
    expect(log).toEqual(["seen", "hold", "dark", "sting", "card"]);
    expect(cold.game()).toBe("detective");
    timers.run();
    expect(log).toEqual(["seen", "hold", "dark", "sting", "card", "restart"]);
    // The shell asks for the new session's opening: the hand-off. (A second launch would let it go: "the card after it is handed over".)
    const opening = cold.opening();
    expect(opening).toBe(made[0]);
    let ready!: () => void;
    opening?.launched({
      ready: new Promise<void>((resolve) => (ready = resolve)),
      cover: () => {
        log.push("cover");
        return () => void log.push("uncover");
      },
      engage: () => {
        log.push("engage");
        return Promise.resolve(true);
      },
    });
    ready();
    await settle();
    // The card's title stands its 6.3 s and the black its 0.75 s; then the game, cut to.
    expect(log).toEqual(["seen", "hold", "dark", "sting", "card", "restart", "cover"]);
    cardTime.advance(CARD_MS + CARD_BLACK_MS);
    await settle();
    expect(log).toEqual(["seen", "hold", "dark", "sting", "card", "restart", "cover", "cut", "engage", "uncover", "removed"]);
  });

  it("ends once, whatever calls it again", () => {
    const { cold, log, timers, hooks } = controller();
    cold.played();
    hooks().end();
    hooks().end();
    timers.run();
    expect(log.filter((l) => l === "card")).toHaveLength(1);
    expect(log.filter((l) => l === "restart")).toHaveLength(1);
  });

  it("lets a hand-off go when the page goes back to the title", () => {
    const { cold, hooks, made } = controller();
    cold.played();
    hooks().end();
    cold.left();
    expect(made[0]?.live()).toBe(false);
    expect(cold.opening()).toBeNull();
  });
});

describe("the one launch after the card", () => {
  const DRIVE = "driveIn";
  /** The scene ended with its card, and the page's restart run: the next launch is the one the card was made for. */
  function carded(opts: Parameters<typeof controller>[0] = {}) {
    const c = controller({ driveIn: DRIVE, ...opts });
    c.cold.played();
    c.hooks().catchBegun();
    c.hooks().end();
    c.timers.run();
    return c;
  }
  /** What the shell reads for one launch: the opening first, then the game, for the tier's check and again at the start. */
  const launch = (c: ReturnType<typeof controller>): string[] => {
    c.cold.opening();
    return [c.cold.game(), c.cold.game(), c.cold.game()];
  };

  it("is the drive in's, however often the shell reads it, and the one after is the detective's", () => {
    const c = carded();
    expect(c.cold.game()).toBe(DRIVE);
    expect(launch(c)).toEqual([DRIVE, DRIVE, DRIVE]);
    // The same address rendered again (a reload of the route, another seed typed): a launch no card was made for.
    expect(launch(c)).toEqual(["detective", "detective", "detective"]);
    expect(launch(c)).toEqual(["detective", "detective", "detective"]);
  });

  it("is the drive in's still once the card has gone by its own cut, and not at the launch after", async () => {
    const c = carded();
    const opening = c.cold.opening();
    let ready!: () => void;
    opening?.launched({ ready: new Promise<void>((resolve) => (ready = resolve)), cover: () => () => undefined, engage: () => Promise.resolve(true) });
    ready();
    await settle();
    c.cardTime.advance(CARD_MS + CARD_BLACK_MS);
    await settle();
    expect(c.made[0]!.live()).toBe(false);
    expect(c.cold.game()).toBe(DRIVE);
    expect(launch(c)[0]).toBe("detective");
  });

  it("is the detective's where the card had gone before the session was started", () => {
    const c = carded();
    c.made[0]!.end();
    expect(c.cold.opening()).toBeNull();
    expect(c.cold.game()).toBe("detective");
  });

  it("is the detective's with no card, in a party, and at a Play that skips the scene", () => {
    const bare = controller({ driveIn: DRIVE });
    bare.cold.played();
    bare.hooks().endBare();
    bare.timers.run();
    expect(launch(bare)).toEqual(["detective", "detective", "detective"]);
    // A party there at the scene's end, though it is left before the launch.
    const party = controller({ driveIn: DRIVE });
    party.cold.played();
    party.party.on = true;
    party.hooks().end();
    party.party.on = false;
    party.timers.run();
    expect(launch(party)).toEqual(["detective", "detective", "detective"]);
    // And one that comes between the end and the launch, for good.
    const late = carded();
    late.party.on = true;
    expect(launch(late)).toEqual(["detective", "detective", "detective"]);
    late.party.on = false;
    expect(late.cold.game()).toBe("detective");
    const skipped = controller({ driveIn: DRIVE, skip: { on: true } });
    skipped.cold.played();
    expect(launch(skipped)).toEqual(["detective", "detective", "detective"]);
  });

  it("is left behind by the title page and by the next Play, with the flag written as before", () => {
    const storage = memoryStorage();
    const c = carded({ storage });
    expect(storage.map.get("capesorrow.coldOpen.seen")).toBe("1");
    expect(launch(c)[0]).toBe(DRIVE);
    c.cold.left();
    expect(c.cold.game()).toBe("detective");
    c.cold.played();
    expect(launch(c)).toEqual(["detective", "detective", "detective"]);
    expect([...storage.map]).toEqual([["capesorrow.coldOpen.seen", "1"]]);
    // Another page on this device, or this one loaded again at the game's address: no Play, no scene.
    expect(launch(controller({ storage, driveIn: DRIVE }))[0]).toBe("detective");
  });

  it("comes again after \"Play the opening again\" and a whole scene, and after the console's coldopen", () => {
    const storage = memoryStorage();
    const c = carded({ storage });
    launch(c);
    c.cold.left();
    c.cold.again();
    c.cold.played();
    expect(c.cold.game()).toBe("cold");
    c.hooks().catchBegun();
    c.hooks().end();
    c.timers.run();
    expect(launch(c)).toEqual([DRIVE, DRIVE, DRIVE]);
    // Typed in the drive itself: the cold open, then the drive again.
    expect(c.cold.replay()).toBeNull();
    c.timers.run();
    expect(launch(c)[0]).toBe("cold");
    c.hooks().end();
    c.timers.run();
    expect(launch(c)[0]).toBe(DRIVE);
  });

  it("is started again as the detective's under the same card where its town could not be made, once", () => {
    const c = carded();
    expect(launch(c)[0]).toBe(DRIVE);
    const restarts = () => c.log.filter((l) => l === "restart").length;
    const before = restarts();
    expect(c.cold.ordinary()).toBe(true);
    expect(c.cold.ordinary()).toBe(false);
    c.timers.run();
    expect([restarts() - before, c.bare.on, c.made[0]!.live()]).toEqual([1, true, true]);
    expect(c.cold.opening()).toBe(c.made[0]);
    expect(c.cold.game()).toBe("detective");
    // Nothing to start again in any other session.
    c.cold.left();
    expect(c.cold.ordinary()).toBe(false);
  });

  it("is the detective's in a world with no run", () => {
    const c = carded({ driveIn: "detective" });
    expect(launch(c)).toEqual(["detective", "detective", "detective"]);
  });
});

describe("the card after it is handed over", () => {
  /** The scene ended, the session restarted, and the card handed to the detective's session as its opening. */
  function handedOver() {
    const c = controller();
    c.cold.played();
    c.hooks().end();
    c.timers.run();
    const opening = c.cold.opening();
    expect(opening).toBe(c.made[0]);
    expect(opening?.live()).toBe(true);
    return c;
  }

  it("goes, with the lock let go, when the page goes back to the title while the detective's session loads under it", () => {
    const { cold, made, log, pointers } = handedOver();
    cold.left();
    expect(made[0]?.live()).toBe(false);
    expect(log).toContain("removed");
    expect(pointers[0]?.released).toBe(1);
  });

  it("goes when coldopen plays the scene again under it", () => {
    const { cold, made, log } = handedOver();
    expect(cold.replay()).toBeNull();
    expect(made[0]?.live()).toBe(false);
    expect(log).toContain("removed");
  });

  it("goes when another session is started instead of the one it was handed to", () => {
    const { cold, made } = handedOver();
    expect(cold.opening()).toBeNull();
    expect(made[0]?.live()).toBe(false);
  });

  it("is let go by the page once it has ended by its own road, and a later Back ends nothing twice", () => {
    const { cold, made, log } = handedOver();
    made[0]?.failed();
    expect(log.filter((l) => l === "removed")).toHaveLength(1);
    cold.left();
    expect(log.filter((l) => l === "removed")).toHaveLength(1);
  });

  it("coldopen in the paint between the end and the restart: one restart, the card gone, the cold open next", () => {
    const { cold, hooks, timers, made, log } = controller();
    cold.played();
    hooks().end();
    expect(cold.replay()).toBeNull();
    timers.run();
    expect(log.filter((l) => l === "restart")).toHaveLength(1);
    expect(made[0]?.live()).toBe(false);
    expect(cold.opening()).toBeNull();
    expect(cold.game()).toBe("cold");
  });
});

describe("a party that appears during the cold open", () => {
  it("is never played in: the getter reads the party at each read", () => {
    const { cold, party } = controller();
    cold.played();
    expect(cold.game()).toBe("cold");
    party.on = true;
    expect(cold.game()).toBe("detective");
  });

  it("ends the scene without writing the flag, so the next Play alone plays it", () => {
    const storage = memoryStorage();
    const { cold, party, hooks, timers, log } = controller({ storage });
    cold.played();
    party.on = true;
    expect(hooks().party()).toBe(true);
    hooks().end();
    timers.run();
    expect(log).toEqual(["card", "restart"]);
    expect(storage.map.has("capesorrow.coldOpen.seen")).toBe(false);
    cold.left();
    party.on = false;
    cold.played();
    expect(cold.game()).toBe("cold");
  });
});

describe("the Settings row that plays the opening again", () => {
  /** A device that has seen the opening: its catch has begun and the page is back at the title. */
  function seenDevice(opts: { party?: boolean } = {}) {
    const storage = memoryStorage();
    const first = controller({ storage });
    first.cold.played();
    first.hooks().catchBegun();
    first.cold.left();
    return { ...controller({ storage, party: opts.party }), storage };
  }

  it("is not offered to a first-timer, who cannot skip it", () => {
    const { cold } = controller();
    expect(cold.offer()).toBeNull();
  });

  it("is offered once it has been seen, and a press clears the flag so the next Play is the cold open", () => {
    const { cold, storage } = seenDevice();
    expect(cold.offer()).toBe("seen");
    cold.played();
    expect(cold.game()).toBe("detective");
    cold.again();
    expect(storage.map.has("capesorrow.coldOpen.seen")).toBe(false);
    cold.played();
    expect(cold.game()).toBe("cold");
  });

  it("says it is set once pressed, and a second press changes nothing", () => {
    const { cold, storage } = seenDevice();
    cold.again();
    expect(cold.offer()).toBe("queued");
    cold.again();
    expect(cold.offer()).toBe("queued");
    expect(storage.map.has("capesorrow.coldOpen.seen")).toBe(false);
    cold.played();
    expect(cold.game()).toBe("cold");
  });

  it("is spent by the Play that plays it: the catch writes the flag, and the row offers it again, not as set", () => {
    const { cold, hooks } = seenDevice();
    cold.again();
    cold.played();
    hooks().catchBegun();
    expect(cold.offer()).toBe("seen");
    cold.left();
    cold.played();
    expect(cold.game()).toBe("detective");
  });

  it("is not offered in a party, host or follower, set or not", () => {
    const { cold, party } = seenDevice();
    party.on = true;
    expect(cold.offer()).toBeNull();
    party.on = false;
    cold.again();
    party.on = true;
    expect(cold.offer()).toBeNull();
  });

  it("goes through the seen flag and never the storage itself", () => {
    expect(readFileSync(fileURLToPath(new URL("../../src/game/coldOpen/coldOpen.ts", import.meta.url)), "utf8")).not.toMatch(/localStorage|sessionStorage/);
  });
});

describe("a party never plays the opening, and never spends it", () => {
  /** The scene played to its catch and back to the title: seen. */
  const play = (c: ReturnType<typeof controller>) => {
    c.cold.played();
    expect(c.cold.game()).toBe("cold");
    c.hooks().catchBegun();
    c.hooks().end();
    c.timers.run();
    c.cold.left();
  };

  it("alone, a first Play is the cold open, once", () => {
    const storage = memoryStorage();
    const c = controller({ storage });
    play(c);
    c.cold.played();
    expect(c.cold.game()).toBe("detective");
  });

  it("a party's host gets the detective's game, writes no flag, and leaves the opening for the next Play alone", () => {
    const storage = memoryStorage();
    const c = controller({ storage, party: true });
    c.cold.played();
    expect(c.cold.game()).toBe("detective");
    expect(storage.map.has("capesorrow.coldOpen.seen")).toBe(false);
    c.cold.left();
    c.party.on = false;
    play(c);
    c.cold.played();
    expect(c.cold.game()).toBe("detective");
  });

  it("a party's follower gets the detective's game: the host's navigation carries it, and the opening is for no follower", () => {
    const c = controller({ party: true });
    // A follower presses nothing; the shell launches it on the host's address, which asks for the game with no Play of its own.
    expect(c.cold.game()).toBe("detective");
    c.cold.played();
    expect(c.cold.game()).toBe("detective");
    expect(c.cold.offer()).toBeNull();
  });

  it("a lobby after a Play alone is answered with the detective's game and leaves the cold open owed to no one", () => {
    const c = controller();
    c.cold.played();
    c.party.on = true;
    expect(c.cold.game()).toBe("detective");
    // The host leaves the party and the same route is rendered again (a mode change, a world command): still the detective's.
    c.party.on = false;
    expect(c.cold.game()).toBe("detective");
    // Only a Play alone makes the opening due again.
    c.cold.played();
    expect(c.cold.game()).toBe("cold");
  });

  it("alone again after a party: the opening, once", () => {
    const storage = memoryStorage();
    const c = controller({ storage, party: true });
    c.cold.played();
    expect(c.cold.game()).toBe("detective");
    c.cold.left();
    c.party.on = false;
    c.cold.played();
    expect(c.cold.game()).toBe("cold");
    c.hooks().catchBegun();
    c.hooks().end();
    c.timers.run();
    c.cold.left();
    c.cold.played();
    expect(c.cold.game()).toBe("detective");
  });

  it("the Settings replay, then a party, then alone: the party neither plays nor spends it, and the Play alone does", () => {
    const storage = memoryStorage();
    const first = controller({ storage });
    first.cold.played();
    first.hooks().catchBegun();
    first.cold.left();
    const c = controller({ storage });
    c.cold.again();
    expect(c.cold.offer()).toBe("queued");
    c.party.on = true;
    c.cold.played();
    expect(c.cold.game()).toBe("detective");
    expect(storage.map.has("capesorrow.coldOpen.seen")).toBe(false);
    c.cold.left();
    c.party.on = false;
    expect(c.cold.offer()).toBe("queued");
    c.cold.played();
    expect(c.cold.game()).toBe("cold");
    c.hooks().catchBegun();
    c.hooks().end();
    c.timers.run();
    c.cold.left();
    c.cold.played();
    expect(c.cold.game()).toBe("detective");
  });
});

describe("no interface in the scene: the corner buttons are hidden for the cold open's session and its card, and for nothing else", () => {
  /** The cold open's session up: due, and started. */
  function running(opts: { party?: boolean } = {}) {
    const c = controller(opts);
    c.cold.played();
    expect(c.cold.game()).toBe("cold");
    expect(c.bare.on).toBe(false);
    c.hooks().started();
    return c;
  }

  it("is on once the cold open's session has started, and not before Play or in the detective's game", () => {
    const c = controller();
    expect(c.bare.on).toBe(false);
    // A session that starts with the opening not due (a second Play) hides nothing.
    c.hooks().started();
    expect(c.bare.on).toBe(false);
    const d = running();
    expect(d.bare.on).toBe(true);
  });

  it("stays on through the scene's end and the card, and goes when the card is let go once the detective's session has the screen", async () => {
    const c = running();
    c.hooks().catchBegun();
    c.hooks().end();
    // The cold session is disposed as the shell launches the detective's: the card is still up.
    c.hooks().stopped();
    c.timers.run();
    expect(c.bare.on).toBe(true);
    const opening = c.cold.opening();
    expect(c.bare.on).toBe(true);
    let ready!: () => void;
    opening?.launched({ ready: new Promise<void>((resolve) => (ready = resolve)), cover: () => () => undefined, engage: () => Promise.resolve(true) });
    ready();
    await settle();
    // Ready: the card stands its time, then the game is cut to and the card leaves the page.
    expect(c.bare.on).toBe(true);
    c.cardTime.advance(6300 + 750 - 1);
    await settle();
    expect(c.bare.on).toBe(true);
    c.cardTime.advance(1);
    await settle();
    expect(c.bare.on).toBe(false);
  });

  it("goes on each way out: the title page, a turned-away visitor, a start that failed, the panel, another session's start, and coldopen", () => {
    const ways: [string, (c: ReturnType<typeof running>) => void][] = [
      ["Back to the title (before the catch)", (c) => c.cold.left()],
      ["Back to the title (under the card)", (c) => { c.hooks().end(); c.hooks().stopped(); c.timers.run(); c.cold.opening(); c.cold.left(); }],
      ["the card's start failed", (c) => { c.hooks().end(); c.timers.run(); c.cold.opening(); c.made[0]!.failed(); }],
      ["the card's panel connected", (c) => { c.hooks().end(); c.timers.run(); c.cold.opening(); c.made[0]!.connectPanel(); }],
      ["the card ended by its own hand", (c) => { c.hooks().end(); c.made[0]!.end(); }],
      ["another session started in the card's place", (c) => { c.hooks().end(); c.timers.run(); c.cold.opening(); c.cold.opening(); }],
      ["the session went with no scene's end", (c) => c.hooks().stopped()],
      ["a party ended the scene, and the card was let go", (c) => { c.party.on = true; c.hooks().end(); c.timers.run(); c.cold.opening(); c.made[0]!.end(); }],
    ];
    for (const [way, go] of ways) {
      const c = running();
      expect(c.bare.on, way).toBe(true);
      go(c);
      expect(c.bare.on, way).toBe(false);
    }
  });

  it("is on again for coldopen's scene, and off while its card is let go in between", () => {
    const c = running();
    c.hooks().end();
    c.timers.run();
    c.cold.opening();
    expect(c.cold.replay()).toBeNull();
    // The card is gone and the cold open is due: the new session turns it on as it starts.
    expect(c.bare.on).toBe(false);
    c.hooks().started();
    expect(c.bare.on).toBe(true);
  });

  it("is never on in the detective's session, however the page reached it", () => {
    const c = controller({ party: true });
    c.cold.played();
    c.hooks().started();
    expect(c.cold.game()).toBe("detective");
    expect(c.bare.on).toBe(false);
  });
});

describe("the scene's bare end for a party", () => {
  it("goes straight to the detective's session: no card, one restart, the flag unwritten, the buttons back, and once", () => {
    const storage = memoryStorage();
    const c = controller({ storage });
    c.cold.played();
    c.hooks().started();
    expect(c.bare.on).toBe(true);
    c.party.on = true;
    c.hooks().endBare();
    c.hooks().endBare();
    c.hooks().end();
    expect(c.made).toHaveLength(0);
    expect(c.bare.on).toBe(false);
    c.timers.run();
    expect(c.log).toEqual(["restart"]);
    expect(storage.map.has("capesorrow.coldOpen.seen")).toBe(false);
    expect(c.cold.game()).toBe("detective");
    expect(c.cold.opening()).toBeNull();
    // The next Play alone, once the party is left, is the opening.
    c.cold.left();
    c.party.on = false;
    c.cold.played();
    expect(c.cold.game()).toBe("cold");
  });
});

describe("coldskip, read from the title page's address at Play", () => {
  it("makes a first Play alone the detective's, writes no flag, and leaves the next Play without it the scene", () => {
    const storage = memoryStorage();
    const skip = { on: true };
    const { cold } = controller({ storage, skip });
    cold.played();
    expect(cold.game()).toBe("detective");
    expect(createSeenFlag(storage).seen()).toBe(false);
    cold.left();
    skip.on = false;
    cold.played();
    expect(cold.game()).toBe("cold");
  });

  it("changes nothing for a party, which never plays the scene", () => {
    const { cold } = controller({ party: true, skip: { on: true } });
    cold.played();
    expect(cold.game()).toBe("detective");
    expect(cold.offer()).toBeNull();
  });

  it("wins over the Settings row's queued replay, which stays queued", () => {
    const storage = memoryStorage();
    createSeenFlag(storage).mark();
    const skip = { on: true };
    const { cold } = controller({ storage, skip });
    cold.again();
    cold.played();
    expect(cold.game()).toBe("detective");
    expect(cold.offer()).toBe("queued");
    cold.left();
    skip.on = false;
    cold.played();
    expect(cold.game()).toBe("cold");
  });

  it("does not stop the console's coldopen", () => {
    const { cold } = controller({ skip: { on: true } });
    cold.played();
    cold.replay();
    expect(cold.game()).toBe("cold");
  });

  it("is honoured under debug on any build, and in a development build without it; ignored in a production build without debug", () => {
    expect(coldSkipAsked("?cmd=debug;coldskip", false)).toBe(true);
    expect(coldSkipAsked("?cmd=coldskip;debug", false)).toBe(true);
    expect(coldSkipAsked("?cmd=debug;seed%20x;coldskip", false)).toBe(true);
    expect(coldSkipAsked("?cmd=debug;seed x;coldskip", false)).toBe(true);
    expect(coldSkipAsked("?cmd=coldskip", true)).toBe(true);
    expect(coldSkipAsked("?cmd=coldskip", false)).toBe(false);
    expect(coldSkipAsked("?cmd=debug", false)).toBe(false);
    expect(coldSkipAsked("?tier=low", true)).toBe(false);
    expect(coldSkipAsked("", true)).toBe(false);
  });

  it("is answered in a session, once it has had a frame, with the line that says it belongs on the address", () => {
    const flashed: string[] = [];
    const host = { base: { hour: 12 }, appliedHour: 12, appliedWeather: {}, debugOn: false, renderer: { setView: () => undefined }, hud: { flash: (t: string) => flashed.push(t) } };
    const side = EMPTY_GAME.side(host as never);
    // Before its first frame (an address applied as the session starts) it says nothing.
    expect(side.applyOwnView("coldskip", [])).toBe(true);
    expect(flashed).toEqual([]);
    side.beforeSync(undefined as never, { tick: 0, players: new Map(), nextEntityId: 1, rngSeed: 1, cars: [], clockShift: 0 }, 0, 0);
    expect(side.applyOwnView("coldskip", [])).toBe(true);
    expect(flashed).toEqual([COLD_SKIP_ON_ADDRESS]);
  });
});

describe("the console's coldopen", () => {
  afterEach(() => answerColdOpen(null));

  it("is a view command with no argument, kept out of the address, as are coldstate and coldnext", () => {
    expect(COLD_OPEN_COMMANDS.map((c) => c.name)).toEqual(["coldopen", "coldstate", "coldnext", "coldskip"]);
    for (const spec of COLD_OPEN_COMMANDS) {
      expect(spec.kind).toBe("view");
      expect(spec.validate([])).toBeNull();
      expect(spec.validate(["now"])).not.toBeNull();
      // Its value is its default, so the address never carries it (a page loaded from the address would play it again).
      expect(spec.scriptValue?.([])).toBe(spec.defaultValue);
    }
  });

  it("plays the scene again, alone, in a development build or under ?cmd=debug", () => {
    const { cold, log, timers } = controller();
    answerColdOpen(() => cold.replay());
    expect(sayColdOpen(false)).toBe(COLD_OPEN_DEV_ONLY);
    expect(cold.game()).toBe("detective");
    expect(sayColdOpen(true)).toBeNull();
    expect(cold.game()).toBe("cold");
    timers.run();
    expect(log).toEqual(["restart"]);
  });

  it("plays it whether or not it was seen, and never in a party", () => {
    const seen = controller();
    seen.cold.played();
    seen.hooks().catchBegun();
    seen.cold.left();
    seen.cold.replay();
    expect(seen.cold.game()).toBe("cold");
    const party = controller({ party: true });
    expect(party.cold.replay()).toBe(COLD_OPEN_NOT_IN_PARTY);
    expect(party.cold.game()).toBe("detective");
  });

  it("takes one optional argument, a named look: refused with the line that lists them for any other, accepted for each", () => {
    const spec = COLD_OPEN_COMMANDS.find((c) => c.name === "coldopen")!;
    expect(spec.validate([])).toBeNull();
    for (const name of COLD_LOOK_NAMES) {
      expect(spec.validate([name])).toBeNull();
      expect(COLD_OPEN_BAD_LOOK).toContain(name);
    }
    expect(spec.validate(["wet"])).toBe(COLD_OPEN_BAD_LOOK);
    expect(spec.validate(["plain", "dry"])).toBe(COLD_OPEN_BAD_LOOK);
    expect(spec.scriptValue?.(["plain"])).toBe(spec.defaultValue);
    // The other three words take none.
    for (const name of ["coldstate", "coldnext", "coldskip"]) expect(COLD_OPEN_COMMANDS.find((c) => c.name === name)!.validate(["plain"])).not.toBeNull();
  });

  it("is answered with the look asked for, refused with the line for another, and never reaches the page's answer when not allowed", () => {
    const asked = vi.fn<(look?: string) => string | null>(() => null);
    answerColdOpen(asked);
    expect(sayColdOpen(true)).toBeNull();
    expect(asked).toHaveBeenLastCalledWith();
    expect(sayColdOpen(true, [])).toBeNull();
    expect(asked).toHaveBeenLastCalledWith();
    expect(sayColdOpen(true, ["plaindry"])).toBeNull();
    expect(asked).toHaveBeenLastCalledWith("plaindry");
    asked.mockClear();
    expect(sayColdOpen(true, ["wet"])).toBe(COLD_OPEN_BAD_LOOK);
    expect(sayColdOpen(false, ["plain"])).toBe(COLD_OPEN_DEV_ONLY);
    expect(asked).not.toHaveBeenCalled();
  });

  it("replays with the look asked for, and with none it is today's: a first Play passes none, and a replay's look does not outlast it", () => {
    const { cold, madeLooks, timers } = controller();
    // The built game is made once, at the start, with no look.
    expect(madeLooks).toEqual([undefined]);
    cold.played();
    expect(cold.game()).toBe("cold");
    expect(madeLooks).toEqual([undefined]);
    expect(cold.replay("plain")).toBeNull();
    expect(cold.game()).toBe("cold:plain");
    timers.run();
    // The same look asked for again is the game already made.
    expect(cold.replay("plain")).toBeNull();
    expect(cold.game()).toBe("cold:plain");
    expect(cold.replay("dry")).toBeNull();
    expect(cold.game()).toBe("cold:dry");
    expect(cold.replay()).toBeNull();
    expect(cold.game()).toBe("cold");
    expect(cold.replay("plaindry")).toBeNull();
    expect(cold.game()).toBe("cold:plaindry");
    // A Play after it is a first Play of its own: the built look.
    cold.left();
    cold.played();
    expect(cold.game()).toBe("cold");
    // Each look's game is made once, with no more asking than that.
    expect(madeLooks).toEqual([undefined, "plain", "dry", "plaindry"]);
  });

  it("says so where no page answers it", () => {
    answerColdOpen(null);
    expect(typeof sayColdOpen(true)).toBe("string");
  });
});

describe("the title card", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is black, over everything, at full at once, with the title in its two parts, cut from it at once, and asks for a click only when told", () => {
    const doc = installStandInDom();
    const card = createTitleCard(asHtml(doc.body), doc as unknown as Document);
    expect(doc.body.children.includes(card.root as never)).toBe(false);
    card.show();
    const root = card.root as unknown as { className: string; style: Record<string, string>; textContent: string };
    expect(doc.body.children.includes(card.root as never)).toBe(true);
    expect(root.className).toBe("cold-card");
    expect(root.style.opacity).toBe("1");
    expect(root.textContent).toContain(TITLE_LEAD);
    expect(root.textContent).toContain(TITLE_NAME);
    expect(root.textContent).not.toContain(CLICK_TO_BEGIN);
    card.askClick(true);
    expect(root.textContent).toContain(CLICK_TO_BEGIN);
    card.askClick(false);
    expect(root.textContent).not.toContain(CLICK_TO_BEGIN);
    // Up at once, at full: no fade in.
    expect(root.style.transition).toBe("none");
    // Its title cut at once, the black kept, no fade.
    const h1 = (card.root as unknown as { descendants(): { tag?: string; tagName?: string; style: Record<string, string> }[] }).descendants().find((el) => (el.tag ?? el.tagName ?? "").toLowerCase() === "h1")!;
    expect(h1.style.visibility).toBe("visible");
    card.cut();
    expect(h1.style.visibility).toBe("hidden");
    expect(root.style.opacity).toBe("1");
    expect(root.style.transition).toBe("none");
    card.remove();
    expect(doc.body.children.includes(card.root as never)).toBe(false);
  });

  it("shows its click line only while it asks: hidden by its opacity otherwise, not only empty", () => {
    const doc = installStandInDom();
    const card = createTitleCard(asHtml(doc.body), doc as unknown as Document);
    card.show();
    const line = (card.root as unknown as { descendants(): { className: string; style: Record<string, string> }[] }).descendants().find((el) => el.className === "cold-card-click");
    expect(line?.style.opacity).toBe("0");
    card.askClick(true);
    expect(line?.style.opacity).toBe("1");
    card.askClick(false);
    expect(line?.style.opacity).toBe("0");
    // On the black after the title's cut, the line as it was.
    card.askClick(true);
    card.cut();
    expect(line?.style.opacity).toBe("1");
  });

  it("has a small quiet line of its own in the middle of the black, in the title page's cream, shown only while it is told to", () => {
    const doc = installStandInDom();
    const card = createTitleCard(asHtml(doc.body), doc as unknown as Document);
    card.show();
    const line = doc.body.querySelector("p.cold-card-wait")!;
    expect([line.textContent, (line.style as unknown as CSSStyleDeclaration).opacity]).toEqual(["", "0"]);
    card.wait(true);
    expect([line.textContent, (line.style as unknown as CSSStyleDeclaration).opacity]).toEqual([STILL_LOADING, "1"]);
    card.wait(false);
    expect([line.textContent, (line.style as unknown as CSSStyleDeclaration).opacity]).toEqual(["", "0"]);
    const rule = /\.cold-card \.cold-card-wait \{([^}]*)\}/.exec(CARD_STYLE)![1]!;
    expect(rule).toContain(`color: ${TITLE_CREAM}`);
    expect(rule).toContain("place-items: center");
    expect(rule).toContain("font-size: 0.85rem");
    expect(rule).toContain("pointer-events: none");
  });

  it("says its words from the words module", () => {
    expect(CLICK_TO_BEGIN).toBe("Click to begin");
  });

  it("holds the name on one line on a phone, at the title page's size and with its home panel's sides", () => {
    /** The declarations of the first rule whose selector is exactly `selector`, within `css`. */
    const rule = (css: string, selector: string): string => {
      const at = css.indexOf(`${selector} {`);
      return at < 0 ? "" : css.slice(at, css.indexOf("}", at));
    };
    const phone = CARD_STYLE.slice(CARD_STYLE.indexOf("max-width: 480px"));
    const landingPhone = LANDING_STYLE.slice(LANDING_STYLE.indexOf("max-width: 480px"));
    expect(rule(phone, "    .cold-card h1 .cold-card-name")).toContain("font-size: clamp(2rem, 11.25vw, 3.6rem)");
    expect(rule(landingPhone, "    .landing h1 .title-name")).toContain("font-size: clamp(2rem, 11.25vw, 3.6rem)");
    expect(rule(phone, "    .cold-card h1 .cold-card-lead")).toContain("font-size: clamp(0.9rem, 5.3vw, 1.5rem)");
    expect(rule(phone, "    .cold-card")).toContain("padding-left: 0.5rem; padding-right: 0.5rem");
    expect(rule(landingPhone, "    .landing .panel.home")).toContain("padding-left: 0.5rem; padding-right: 0.5rem");
    // The name's width is about 8.4 of its size (the title page's measure): at 11.25vw, held to 2rem and 3.6rem, it fits between the sides.
    for (const width of [320, 375, 480]) {
      const size = Math.min(57.6, Math.max(32, 0.1125 * width));
      expect(8.4 * size).toBeLessThanOrEqual(width - 16);
    }
  });
});
