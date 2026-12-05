/**
 * The scene's half of a session, over the real session (its world, its rules, its car) and the detective's real side: what is heard, said
 * and shown from the title card to the hand-over, every way of losing the controls meanwhile, and every way out.
 */
import "../../src/terrain.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { FixedStepAccumulator } from "@csarkosh/engine/game/loop";
import { createHostSession, type HostSession } from "@csarkosh/engine/net/host";
import { TICK_DT } from "@csarkosh/engine/sim/constants";
import { MoveButton, type InputCommand } from "@csarkosh/engine/sim/core";
import { createForest, type Forest } from "@csarkosh/engine/sim/forest";
import { addPlayer } from "@csarkosh/engine/sim/tick";
import { walkSide, WALK_SIDE, type WalkSessionHost } from "../../src/game.js";
import { SPORT, setDriving, toggleSport } from "../../src/game/car/sportMode.js";
import { CAR_HELD } from "../../src/game/car/carHeld.js";
import { createCarParts } from "../../src/game/car/carParts.js";
import { HORN_HELD } from "../../src/game/car/hornKey.js";
import { createCapeSide } from "../../src/game/car/side.js";
import { BEHIND_KEY, CINE_KEY, createViewKeys, VIEW_SCRIPT, VIEW_SEEN, type KeyPress } from "../../src/game/car/viewKeys.js";
import { createDriveInSide, DRIVE_HINT_MS, GAP_S, MODELS_AFTER_S, SELF_BEGIN_S, type DriveInDeps } from "../../src/game/driveIn/driveInSide.js";
import { MUSIC_AFTER_S, MUSIC_OUT_S, MUSIC_STOP_S } from "../../src/game/driveIn/driveMusic.js";
import { driveShots, ORDINARY_VIEW } from "../../src/game/driveIn/driveShots.js";
import { createDriveWorld, driveRules, driveWalk } from "../../src/game/driveIn/driveWorld.js";
import { AWAY } from "../../src/game/town/away.js";
import { modelsAhead } from "../../src/game/town/modelsAhead.js";
import { DRIVE_LINES, HANDOVER_S, REPLAY_BUDGET_S } from "../../src/game/driveIn/lines.js";
import { CARRY_S, steerFor } from "../../src/game/driveIn/selfDrive.js";
import { REVEAL_MS, revealAt, type HudReveal } from "../../src/game/driveIn/reveal.js";
import { WATCH_SEEN, resetWatch } from "../../src/game/hand/watchSeen.js";
import { mapAsk } from "../../src/game/map/mapCommand.js";
import { chooseDestination, nav, resetNav, routeSeen } from "../../src/game/map/mapNav.js";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { ARRIVE, SAID_LINES, WAIT } from "../../src/game/driveIn/arrivalLines.js";
import { ARRIVAL_SAID, DRIVE_HINT, DRIVE_HINT_TOUCH, WAIT_SAID } from "../../src/game/words.js";
import { createPlaySound } from "../../src/game/playSound.js";
import { returnCar } from "../../src/sim/car/rules.js";
import { DRIVE_CLEAR_PAST_M, driveRun, type DriveRun } from "../../src/sim/car/driveRun.js";
import { HORN_BIT, INTERACT_BIT } from "../../src/sim/car/tuning.js";
import { FOOT, type Car } from "../../src/sim/car/types.js";
import type { WalkWorld, Walker } from "../../src/sim.js";

const SEED = 20261121;
const forest = createForest(SEED);
const run = driveRun(SEED, HANDOVER_S) as DriveRun;
const FRAME = 1 / 60;
const at = (i: number): number => DRIVE_LINES[i]!.at;
const buffers = DRIVE_LINES.map((_, i) => ({ line: i }) as unknown as AudioBuffer);
/** The arrival's and the wait's voices, heard as lines 100 and 101. */
const saidBuffers = SAID_LINES.map((_, i) => ({ line: 100 + i }) as unknown as AudioBuffer);

type Options = {
  touch?: boolean; reduced?: boolean; load?: DriveInDeps["load"]; loadSaid?: DriveInDeps["loadSaid"]; sound?: DriveInDeps["sound"] | null; seconds?: number; on?: Forest; frameS?: number; joined?: boolean; defaults?: boolean; bed?: DriveInDeps["bed"];
};

function scene(o: Options = {}) {
  const log: string[] = [];
  const t = { now: 100 };
  const said = {
    heard: null as string | null, heards: [] as (string | null)[], drive: [] as unknown[], horn: [] as boolean[], sport: [] as boolean[], lamp: [] as (string | null)[], prompt: [] as (string | null)[],
    flash: [] as [string, number][], spoken: [] as number[], cuts: 0, voice: [] as unknown[], thuds: 0, maps: 0,
    music: [] as string[], live: true, reveal: [] as (HudReveal | null)[],
  };
  const input = { engaged: true, suppressed: false, setSuppressed: () => undefined, setLook: () => undefined };
  const hud = {
    setHorn: (shown: boolean) => void said.horn.push(shown),
    setSport: (shown: boolean) => void said.sport.push(shown),
    setDrive: (feed: unknown) => void said.drive.push(feed === null ? null : { ...(feed as object) }),
    setLampKind: (k: string | null) => void said.lamp.push(k),
    setPrompt: (line: string | null) => void said.prompt.push(line),
    setHeard: (line: string | null) => { said.heard = line; said.heards.push(line); },
    setMap: () => void said.maps++, setDark: () => undefined, setSpeech: () => undefined,
    flash: (line: string, ms: number) => void said.flash.push([line, ms]),
    setReveal: (r: HudReveal | null) => void said.reveal.push(r === null ? null : { ...r }),
  };
  const originals = { ...hud };
  const undos: (() => void)[] = [];
  const host = {
    made: (fn: () => void) => void undos.push(fn),
    seed: SEED, base: { hour: 12, weather: {} }, appliedHour: 12, appliedWeather: {}, renderer: { setView: () => undefined }, touchStart: o.touch ?? false, debugOn: false,
    touchModel: { interactDown: () => undefined, interactUp: () => undefined }, input, hud, activeWorld: null,
    ambient: {
      speak: (b: unknown, level: number) => { said.spoken.push((b as { line: number }).line); log.push(`speak ${(b as { line: number }).line} ${level > 0}`); },
      cutSpeech: () => { said.cuts++; log.push("cut"); }, unlock: () => log.push("unlock"), decode: () => Promise.resolve(null),
      voice: () => ({ hz: 0, engine: 0, tyres: 0 }), car: (s: unknown) => void said.voice.push(s === null ? null : { ...(s as object) }), thud: () => void said.thuds++, door: () => undefined, horn: () => undefined, indoor: () => undefined,
      driveMusic: (b: unknown) => {
        said.music.push(`play ${String(b)}`);
        log.push("music");
        return { hold: (on: boolean) => void said.music.push(`hold ${on}`), end: (after: number, over: number) => void said.music.push(`end ${after} ${over}`), live: () => said.live };
      },
    },
  } as unknown as WalkSessionHost;
  const holders = new Set<unknown>();
  const sound: DriveInDeps["sound"] = o.sound ?? {
    hold: (w = "card") => { holders.add(w); log.push("hold"); },
    free: (w = "card") => { holders.delete(w); log.push("free"); },
    on: (w = "card") => { holders.delete(w); log.push("on"); },
    holding: (w = "card") => holders.has(w), running: () => true,
  };
  const page = Object.assign(new EventTarget(), { hidden: false });
  const party = { on: false };
  let begin = (): void => undefined;
  const inner = createCapeSide(host, walkSide(host), () => t.now);
  const innerCommand = vi.spyOn(inner, "command");
  const load = o.load ?? (() => Promise.resolve(buffers));
  const seconds = o.seconds ?? HANDOVER_S;
  const side = createDriveInSide(
    host, inner, { onCut: (fn) => (begin = fn), reducedMotion: () => o.reduced ?? false, party: () => party.on }, VIEW_SCRIPT, seconds,
    { ...(o.defaults ? {} : { load, loadSaid: o.loadSaid ?? (() => Promise.resolve(saidBuffers)) }), now: () => t.now, page: page as never, sound, bed: o.bed ?? { step: () => false, take: () => null, drop: () => undefined } },
  );
  const world: WalkWorld = createDriveWorld(o.on ?? forest, true, seconds);
  const session: HostSession<WalkWorld, never> = createHostSession(driveWalk(seconds), world, () => 0, { levelId: (o.on ?? forest).levelId });
  const me = (): Walker => world.state.players.get(session.localEntityId) as Walker;
  const car = world.state.cars[0] as Car;
  if (!o.joined) side.hostStarted(session as never);
  side.atRest();
  side.worldIn(world);
  const sample = { moveX: 0, moveZ: 0, buttons: 0 };
  const sent: InputCommand[] = [];
  let seq = 0;
  const accumulator = new FixedStepAccumulator();
  /** A frame as the engine runs one: the ticks whatever the controls, the input's nothing while they are not the player's. */
  const frame = (dt = o.frameS ?? FRAME): void => {
    t.now += dt;
    side.beforeTicks();
    for (let n = accumulator.advance(dt); n > 0; n--) {
      const away = !input.engaged || input.suppressed;
      const raw = { seq: ++seq, yaw: 0, pitch: 0, moveX: away ? 0 : sample.moveX, moveZ: away ? 0 : sample.moveZ, buttons: away ? 0 : sample.buttons };
      const cmd = side.command(raw, me(), world);
      sent.push({ ...cmd });
      session.tick(cmd);
    }
    side.beforeSync(world, world.state, session.localEntityId, dt);
    side.afterSync(world, world.state, session.localEntityId, me(), sent.at(-1) ?? null);
  };
  const go = (s: number): void => { for (let i = 0; i < Math.round(s / (o.frameS ?? FRAME)); i++) frame(); };
  const alpha = (): number => accumulator.alpha;
  return { alpha, undo: () => { for (const fn of undos.splice(0).reverse()) fn(); }, side, inner, innerCommand, host, hud, originals, said, log, input, page, party, world, session, me, car, sample, sent, frame, go, t, holders, begin: () => begin(), hide: (on: boolean) => { page.hidden = on; page.dispatchEvent(new Event("visibilitychange")); } };
}
type Scene = ReturnType<typeof scene>;

const record = (car: Car): string => JSON.stringify([car.x, car.y, car.z, car.hx, car.hz, car.speed, car.slip, car.yaw, car.gear, car.rpm, car.steer]);
/** The HUD's own calls are its own again, the view is nobody's, and nothing holds the car or the words on the screen. */
function nothingLeft(s: Scene): void {
  for (const k of ["setHeard", "setDrive", "setPrompt", "setHorn", "setSport", "setLampKind"] as const) expect(s.hud[k], k).toBe(s.originals[k]);
  expect([VIEW_SCRIPT.active(), VIEW_SEEN.cine, CAR_HELD.on, s.said.heard, s.holders.size]).toEqual([false, false, false, null, 0]);
}

/** A begun scene, its lines in, run to `s` seconds. */
async function begun(s: number, o: Options = {}): Promise<Scene> {
  const made = scene(o);
  await new Promise((r) => setTimeout(r, 0));
  made.go(0.5);
  made.begin();
  made.go(s);
  return made;
}

const open: Scene[] = [];
beforeEach(() => {
  VIEW_SCRIPT.set(null);
  CAR_HELD.on = false;
});
afterEach(() => {
  for (const s of open.splice(0)) s.side.dispose();
  VIEW_SCRIPT.set(null);
  CAR_HELD.on = false;
  HORN_HELD.button = false;
  setDriving(false);
  mapAsk.to = null;
  mapAsk.open = false;
  resetWatch();
  resetNav();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("before the cut", () => {
  it("stands still and bare, whatever the player holds: no throttle, no gauges, no door's line, no horn and no headlights' hint", () => {
    const s = scene();
    Object.assign(s.sample, { moveZ: 1, moveX: 1, buttons: 0xff });
    s.go(1);
    expect(s.sent.every((c) => c.moveZ === 0 && c.moveX === 0 && c.buttons === 0)).toBe(true);
    expect([s.car.x, s.car.z, s.car.speed]).toEqual([run.x, run.z, 0]);
    expect(s.said.drive.at(-1)).toBeNull();
    expect(s.said.drive.length).toBeGreaterThan(0);
    expect([s.said.horn.includes(true), s.said.lamp.includes("headlights"), s.said.prompt.some((l) => l !== null)]).toEqual([false, false, false]);
    expect([s.said.heard, VIEW_SCRIPT.active(), s.said.maps > 0]).toEqual([null, false, true]);
  }, timeLimit(60_000));

  it("holds the session's sound from its making, and opens it on the cut, once, before the first word", async () => {
    const s = scene();
    await Promise.resolve();
    s.go(1);
    expect(s.log).toEqual(["hold"]);
    s.begin();
    expect(s.log).toEqual(["hold", "on"]);
    s.go(3);
    expect(s.log.filter((l) => l === "on")).toHaveLength(1);
    expect(s.log.filter((l) => l.startsWith("speak"))).toEqual(["speak 0 true"]);
    s.begin();
    expect(s.log.filter((l) => l === "on")).toHaveLength(1);
  }, timeLimit(60_000));

  it("keeps the real bus shut when the title card goes and asks for it, until its own cut", () => {
    let made = 0;
    const play = createPlaySound({ createCtx: () => { made++; throw new Error("none here"); }, page: () => null });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    play.hold();
    play.session();
    const s = scene({ sound: play });
    s.go(0.2);
    play.free();
    play.on();
    expect(made).toBe(0);
    s.begin();
    expect(made).toBe(1);
  }, timeLimit(60_000));

  it("fetches and decodes the lines as it is made, with no context a press must open, and never on the cut", async () => {
    const asked: string[] = [];
    let decoded = 0;
    vi.stubGlobal("fetch", (url: string) => { asked.push(String(url)); return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }); });
    vi.stubGlobal("OfflineAudioContext", class { decodeAudioData() { return Promise.resolve({ line: decoded++ }); } });
    const s = scene({ defaults: true });
    expect(asked).toHaveLength(DRIVE_LINES.length);
    await new Promise((r) => setTimeout(r, 5));
    expect(decoded).toBe(DRIVE_LINES.length);
    s.begin();
    s.go(2.2);
    expect(asked).toHaveLength(DRIVE_LINES.length);
    expect(s.said.spoken).toEqual([0]);
  }, timeLimit(60_000));
});

describe("Drive and Sport", () => {
  it("are the player's from the hand-over: no switch on the screen before it, and a press then changes nothing", async () => {
    const s = scene();
    s.go(0.5);
    toggleSport();
    s.begin();
    for (const t of [1, HANDOVER_S - 2]) {
      s.go(t);
      toggleSport();
      expect([SPORT.on, SPORT.driving, s.said.sport.length > 0, s.said.sport.includes(true)]).toEqual([false, false, true, false]);
    }
    s.go(1.5);
    expect([SPORT.on, s.said.sport.at(-1)]).toEqual([false, true]);
    toggleSport();
    s.frame();
    expect(SPORT.on).toBe(true);
    expect(s.sent.at(-1)!.buttons & MoveButton.Sprint).toBe(MoveButton.Sprint);
  }, timeLimit(60_000));
});

describe("from the cut to the hand-over", () => {
  it("rolls on the first tick, writes the self-drive's commands and nothing of the player's, the handbrake (Space or a double tap on the screen), Sport and the horn with them", async () => {
    const s = await begun(0, { touch: true });
    HORN_HELD.button = true;
    Object.assign(s.sample, { moveZ: -1, moveX: 1, buttons: 0xff });
    for (let i = 0; i < 120; i++) {
      const want = steerFor(s.car, SEED, run);
      SPORT.on = true;
      s.frame();
      expect([s.sent.at(-1)!.moveX, s.sent.at(-1)!.moveZ, s.sent.at(-1)!.buttons]).toEqual([want.moveX, want.moveZ, 0]);
      if (i === 0) expect(Math.abs(s.car.speed - run.speed)).toBeLessThan(0.05);
    }
    // What the detective's side asked for did hold them: it is the scene's that is last.
    expect((s.innerCommand.mock.results.at(-1)!.value as InputCommand).buttons & (MoveButton.Sprint | MoveButton.Jump | HORN_BIT)).toBe(MoveButton.Sprint | MoveButton.Jump | HORN_BIT);
    expect([s.said.drive.some((f) => f !== null), s.said.horn.includes(true), s.said.lamp.includes("headlights")]).toEqual([false, false, false]);
  }, timeLimit(60_000));

  it("speaks each line once at its time with its caption, which the rooms' own caption never takes away, and shows each shot by the voice's clock", async () => {
    const s = await begun(0);
    const shots = driveShots(DRIVE_LINES);
    const seen = new Set<string | null>();
    for (let i = 1; i < Math.round(HANDOVER_S / FRAME) - 2; i++) {
      s.frame();
      const now = i * FRAME;
      const want = DRIVE_LINES.filter((l) => l.at <= now).length;
      expect(Math.abs(s.said.spoken.length - want)).toBeLessThanOrEqual(1);
      if (now > 1.9 && now < HANDOVER_S - 0.6) seen.add(s.said.heard);
      expect(VIEW_SCRIPT.active()).toBe(true);
      const shot = shots.filter((e) => e.at <= now + 1e-9).at(-1)!;
      if (shots.every((e) => Math.abs(e.at - now) > 2 * FRAME)) expect(VIEW_SCRIPT.read()?.shot, `${now}`).toBe(shot.shot);
    }
    expect(s.said.spoken).toEqual(DRIVE_LINES.map((_, i) => i));
    // Set once for each sentence, so that its fade is never begun again.
    expect(s.said.heards.filter((h) => h !== null)).toEqual(DRIVE_LINES.map((l) => l.words));
    expect([...seen].filter((h) => h !== null)).toEqual(DRIVE_LINES.map((l) => l.words));
  }, timeLimit(60_000));

  it("keeps the captions on time where no line loaded, and plays no line that arrives after its time", async () => {
    let arrive: (b: readonly (AudioBuffer | null)[]) => void = () => undefined;
    const s = await begun(at(1) + 0.5, { load: () => new Promise((r) => (arrive = r)) });
    expect([s.said.spoken.length, s.said.heard]).toEqual([0, DRIVE_LINES[1]!.words]);
    arrive([...buffers.slice(0, 2), null, ...buffers.slice(3)]);
    await Promise.resolve();
    s.go(at(2) + DRIVE_LINES[2]!.lead + 0.2 - at(1) - 0.5);
    expect([s.said.spoken, s.said.heard]).toEqual([[], DRIVE_LINES[2]!.words]);
    s.go(at(3) + 0.2 - at(2) - 0.2);
    expect(s.said.spoken).toEqual([3]);
  }, timeLimit(60_000));

  it("says nothing on a context the browser holds back, where every line would be heard at once when it is let go", async () => {
    const sound = { hold: () => undefined, free: () => undefined, on: () => undefined, holding: () => false, running: () => false };
    const s = await begun(at(1) + 1, { sound });
    expect([s.said.spoken, s.said.heard]).toEqual([[], DRIVE_LINES[1]!.words]);
  }, timeLimit(60_000));

  it("cuts a voice still playing before the next is spoken", async () => {
    const s = await begun(at(1) + 0.1);
    expect(s.log.filter((l) => l.startsWith("speak") || l === "cut")).toEqual(["speak 0 true", "cut", "speak 1 true"]);
  }, timeLimit(60_000));

  it("scripts the ordinary view alone with reduced motion, at the run's speed and with no cut to the hand-over, and is the same scene otherwise", async () => {
    const set = vi.spyOn(VIEW_SCRIPT, "set");
    const keys = createViewKeys(null, () => true);
    const s = await begun(0, { reduced: true });
    expect(ORDINARY_VIEW).toEqual([{ at: 0, shot: "chase" }]);
    expect(set.mock.calls).toEqual([[ORDINARY_VIEW, run.speed]]);
    for (let i = 0; i < Math.round(5 / FRAME); i++) {
      s.frame();
      // The ordinary view, all the way in: nothing eased, nothing shown of the cinematic one.
      expect([VIEW_SCRIPT.active(), VIEW_SCRIPT.read(), keys.cine(), VIEW_SCRIPT.takeRewind()]).toEqual([true, { shot: "chase", from: 0, ease: 1, span: 0 }, false, false]);
    }
    expect([s.said.spoken, s.said.drive.some((f) => f !== null)]).toEqual([[0, 1], false]);
    // Put back as it was, where a renderer's going cleared it.
    VIEW_SCRIPT.set(null);
    s.frame();
    expect(set.mock.calls.slice(1)).toEqual([[null], [ORDINARY_VIEW, run.speed]]);
    expect(VIEW_SCRIPT.takeSettle()).toBe(run.speed);
    s.go(HANDOVER_S - 5.1);
    expect([s.said.flash.length, VIEW_SCRIPT.active(), keys.cine()]).toEqual([0, true, false]);
    s.go(0.3);
    expect(s.said.flash).toHaveLength(1);
    expect(set.mock.calls.slice(3)).toEqual([[null]]);
    nothingLeft(s);
    keys.dispose();
  }, timeLimit(60_000));

  it("puts the script back, at its time, where a renderer's going cleared it", async () => {
    const s = await begun(at(3) + DRIVE_LINES[3]!.lead + 0.5);
    const was = VIEW_SCRIPT.read()?.shot;
    expect(was).toBeDefined();
    VIEW_SCRIPT.set(null);
    s.frame();
    expect(VIEW_SCRIPT.active()).toBe(true);
    expect(VIEW_SCRIPT.read()?.shot).toBe(was);
    expect(VIEW_SCRIPT.takeSettle()).toBe(run.speed);
  }, timeLimit(60_000));
});

describe("the view's keys", () => {
  for (const reduced of [true, false]) {
    it(`do nothing from the side's making to the hand-over, and are the player's after${reduced ? ", with reduced motion, where the ordinary view stays" : ""}`, async () => {
      const heard = new Map<string, (e: KeyPress) => void>();
      const keys = createViewKeys({ addEventListener: (type, fn) => void heard.set(type, fn), removeEventListener: () => undefined }, () => true);
      const press = (code: string, type = "keydown"): void => heard.get(type)!({ code });
      const s = scene({ reduced });
      await Promise.resolve();
      press(CINE_KEY);
      s.go(0.5);
      expect([keys.cine(), keys.behind(), VIEW_SEEN.cine]).toEqual([false, false, false]);
      s.begin();
      for (const after of [1, 6, HANDOVER_S - 7.1]) {
        s.go(after);
        press(CINE_KEY);
        press(BEHIND_KEY);
        if (reduced) expect([keys.cine(), VIEW_SCRIPT.read(), VIEW_SCRIPT.active(), VIEW_SEEN.cine]).toEqual([false, { shot: "chase", from: 0, ease: 1, span: 0 }, true, true]);
        expect(keys.behind()).toBe(false);
        press(BEHIND_KEY, "keyup");
      }
      s.go(0.3);
      expect([s.said.flash.length, keys.cine(), keys.behind(), VIEW_SEEN.cine]).toEqual([1, false, false, false]);
      expect(s.said.drive.at(-1)).not.toBeNull();
      press(CINE_KEY);
      press(BEHIND_KEY);
      expect([keys.cine(), keys.behind()]).toEqual([true, true]);
      keys.dispose();
    }, timeLimit(60_000));
  }

  it("are the player's again after every other way out", async () => {
    const outs: readonly ((s: Scene) => void)[] = [(s) => s.side.dispose(), (s) => s.undo(), (s) => { s.party.on = true; s.frame(); }, (s) => { returnCar(s.world, 1); s.frame(); }];
    for (const out of outs) {
      const s = await begun(3, { reduced: true });
      const heard = new Map<string, (e: KeyPress) => void>();
      const keys = createViewKeys({ addEventListener: (type, fn) => void heard.set(type, fn), removeEventListener: () => undefined }, () => true);
      heard.get("keydown")!({ code: BEHIND_KEY });
      expect(keys.behind()).toBe(false);
      out(s);
      heard.get("keydown")!({ code: BEHIND_KEY });
      expect(keys.behind()).toBe(true);
      keys.dispose();
    }
  }, timeLimit(60_000));
});

describe("a stall", () => {
  /** The clock as the view is sought to it, a tick's worth of the car for each command, and the real time, from the cut. */
  async function timed(frameS = FRAME) {
    const sought = vi.spyOn(VIEW_SCRIPT, "seek");
    const s = await begun(0, { frameS });
    const from = { now: s.t.now, sent: s.sent.length };
    const spokenAt: number[] = [];
    const frame = (dt = frameS): void => {
      const n = s.said.spoken.length;
      s.frame(dt);
      if (s.said.spoken.length > n) spokenAt.push(s.t.now - from.now);
    };
    return { s, frame, spokenAt, clock: () => sought.mock.calls.at(-1)![0], driven: () => (s.sent.length - from.sent) * TICK_DT, real: () => s.t.now - from.now };
  }

  for (const stall of [0.5, 1]) {
    for (const i of [1, 2, DRIVE_LINES.length - 1]) {
      it(`of ${stall} s across the start of line ${i} loses no words, and what follows comes late by what it is over a quarter second`, async () => {
        const r = await timed();
        while (r.real() < at(i) - 0.02) r.frame();
        r.frame(stall);
        expect(r.s.said.spoken.at(-1)).toBe(i);
        const began = r.real();
        const line = DRIVE_LINES[i]!;
        const next = DRIVE_LINES[i + 1];
        for (let n = 0; n < 1200 && (next === undefined ? r.s.said.flash.length === 0 : r.s.said.spoken.at(-1) === i); n++) {
          // Its caption from its first word, and no other's while it is spoken.
          if (r.real() - began > line.lead + 0.02 && r.real() - began < line.seconds - line.tail - 0.02) expect(r.s.said.heard).toBe(line.words);
          r.frame();
        }
        // The last word is out before the next voice, or the hand-over, cuts this one.
        expect(r.real() - began).toBeGreaterThanOrEqual(line.seconds - line.tail - FRAME);
        expect(Math.abs(r.real() - ((next?.at ?? HANDOVER_S) + stall - 0.25))).toBeLessThan(2.5 * FRAME);
      }, timeLimit(60_000));
    }
  }

  for (const [count, stall, between] of [[10, 0.6, 7], [10, 0.6, 1], [100, 0.26, 1], [60, 0.2549, 2]] as const) {
    for (const fps of [60, 144]) {
      it(`${count} of ${stall} s at ${fps} a second leave the voice's clock and the car within a tick of each other`, async () => {
        const r = await timed(1 / fps);
        for (let i = 0; i < count; i++) {
          r.frame(stall);
          expect(r.clock()).toBeLessThan(HANDOVER_S);
          for (let k = 0; k < between; k++) r.frame();
          expect(Math.abs(r.clock() - r.driven()), `stall ${i}`).toBeLessThan(TICK_DT + 1e-6);
        }
        // The car is where an unbroken ride has it at that time, to a tick's way.
        const clock = r.clock();
        const smooth = await begun(0);
        const n = smooth.sent.length;
        while ((smooth.sent.length - n) * TICK_DT < clock) smooth.frame();
        expect(Math.abs(smooth.car.z - r.s.car.z)).toBeLessThan(2 * run.speed * TICK_DT + 0.05);
      }, timeLimit(60_000));
    }
  }

  it("moves the clock by no more than a quarter second in any one frame", async () => {
    const r = await timed();
    let was = 0;
    for (let i = 0; i < 60; i++) {
      r.frame([0.9, 0.3, FRAME, 0.26, 0.05][i % 5]);
      expect(r.clock() - was).toBeLessThanOrEqual(0.25 + 1e-9);
      was = r.clock();
    }
  }, timeLimit(60_000));

  it("leaves the lead-in two seconds at the least, and the lines' own quiet longer than a quarter second, so a late voice is never cut short", () => {
    expect(at(0) + DRIVE_LINES[0]!.lead).toBeCloseTo(2, 9);
    for (let i = 0; i < DRIVE_LINES.length; i++) {
      const l = DRIVE_LINES[i]!;
      expect((DRIVE_LINES[i + 1]?.at ?? HANDOVER_S) - (l.at + l.seconds - l.tail), `line ${i}`).toBeGreaterThan(0.25);
    }
  });
});

describe("the hand-over", () => {
  for (const touch of [false, true]) {
    it(`gives the wheel, the view, the gauges and the controls' hints back, and the hint once, for ${touch ? "a touch player" : "a keyboard"}`, async () => {
      const s = await begun(HANDOVER_S - 0.1, { touch });
      expect([VIEW_SCRIPT.active(), s.said.flash]).toEqual([true, []]);
      s.go(0.2);
      expect(s.said.flash).toEqual([[touch ? DRIVE_HINT_TOUCH : DRIVE_HINT, 5000]]);
      expect(DRIVE_HINT_MS).toBe(5000);
      expect((s.said.drive.at(-1) as { speed: number }).speed).toBeGreaterThan(20);
      expect([s.said.horn.at(-1), s.said.lamp.at(-1)]).toEqual([true, "headlights"]);
      nothingLeft(s);
      expect(Math.abs(s.car.z - run.handoverZ)).toBeLessThan(run.speed);
      // Carried, and then over: the sample goes through as the detective's side left it.
      s.go(CARRY_S + 0.2);
      expect(s.car.speed).toBeGreaterThan(run.speed - 1.5);
      const raw = { seq: 9, yaw: 0, pitch: 0, moveX: 0.2, moveZ: 0.1, buttons: 0 };
      expect(s.side.command(raw, s.me(), s.world)).toBe(s.innerCommand.mock.results.at(-1)!.value);
      expect(s.said.flash).toHaveLength(1);
    }, timeLimit(60_000));
  }

  it("takes the hint away at the first driving input, and leaves the wheel with them", async () => {
    const s = await begun(HANDOVER_S + 1);
    expect(s.said.flash).toHaveLength(1);
    s.sample.moveZ = -1;
    s.go(0.1);
    expect(s.said.flash.slice(1)).toEqual([["", 0]]);
    expect(s.sent.at(-1)!.moveZ).toBe(-1);
    s.go(1);
    expect(s.said.flash).toHaveLength(2);
  }, timeLimit(60_000));

  it("is ordinary play in a pause after it: the car is not held", async () => {
    for (const after of [1, CARRY_S + 1]) {
      const s = await begun(HANDOVER_S + after);
      s.input.engaged = false;
      const z = s.car.z;
      s.go(1);
      expect(s.car.z - z).toBeGreaterThan(15);
      expect(CAR_HELD.on).toBe(false);
    }
  }, timeLimit(60_000));

  it("is the same at 15, 30 and 144 frames a second, within a frame", async () => {
    for (const fps of [15, 30, 144]) {
      const s = await begun(HANDOVER_S + 0.15, { frameS: 1 / fps });
      expect(s.said.flash, `${fps}`).toHaveLength(1);
      expect(s.said.spoken, `${fps}`).toEqual(DRIVE_LINES.map((_, i) => i));
      expect(Math.abs(s.car.z - run.handoverZ), `${fps}`).toBeLessThan(run.speed);
    }
  }, timeLimit(120_000));
});

/** Runs frames until `done`, at most `s` seconds of them: the frames run. */
function until(s: Scene, done: () => boolean, most: number): number {
  let n = 0;
  while (!done() && n < Math.round(most / FRAME)) {
    s.frame();
    n++;
  }
  return n;
}

describe("the HUD's fade at the hand-over", () => {
  it("fades the HUD in over 1.2 s from the hand-over, the map first, and leaves it whole", async () => {
    const s = await begun(HANDOVER_S - 0.3);
    expect(s.said.reveal).toEqual([]);
    until(s, () => s.said.flash.length > 0, 1);
    // The HUD is given back on the hand-over's frame at nought, before the first of it is drawn.
    expect(s.said.reveal).toEqual([revealAt(0)]);
    const frames = until(s, () => s.said.reveal.at(-1) === null, 3);
    expect(Math.abs(frames * FRAME * 1000 - REVEAL_MS)).toBeLessThanOrEqual(1000 * FRAME + 1e-6);
    const levels = s.said.reveal.slice(0, -1) as HudReveal[];
    for (let i = 1; i < levels.length; i++) {
      const [a, b] = [levels[i - 1]!, levels[i]!];
      expect(b.map >= a.map && b.gauges >= a.gauges && b.buttons >= a.buttons && b.hint >= a.hint, `${i}`).toBe(true);
      expect(b.map >= b.gauges && b.gauges >= b.buttons && b.buttons >= b.hint, `${i}`).toBe(true);
    }
    expect(levels.some((r) => r.map > 0.5 && r.gauges === 0)).toBe(true);
    expect(levels.at(-1)!.hint).toBeGreaterThan(0.9);
    // Whole, and left so.
    const set = s.said.reveal.length;
    s.go(2);
    expect(s.said.reveal).toHaveLength(set);
  }, timeLimit(60_000));

  it("is the same with reduced motion: a fade is not motion", async () => {
    const s = await begun(HANDOVER_S + 0.5, { reduced: true });
    expect(s.said.reveal[0]).toEqual(revealAt(0));
    expect(s.said.reveal.at(-1)).not.toBeNull();
    s.go(1);
    expect(s.said.reveal.at(-1)).toBeNull();
  }, timeLimit(60_000));

  it("finishes the fade at once in a pause", async () => {
    for (const [, lose, regain] of WAYS) {
      const s = await begun(HANDOVER_S + 0.4);
      expect(s.said.reveal.at(-1)).not.toBeNull();
      lose(s);
      s.frame();
      expect(s.said.reveal.at(-1)).toBeNull();
      const set = s.said.reveal.length;
      s.go(1);
      regain(s);
      s.go(1);
      // Whole from the pause on: no fade begun again.
      expect(s.said.reveal).toHaveLength(set);
    }
  }, timeLimit(120_000));

  it("gives the HUD back with no fade when a party ends the scene", async () => {
    const before = await begun(12);
    addPlayer(before.world, driveRules(HANDOVER_S));
    before.frame();
    before.go(HANDOVER_S);
    expect(before.said.flash).toHaveLength(1);
    expect(before.said.reveal).toEqual([]);
    // A party in the fade itself: whole at once.
    const during = await begun(HANDOVER_S + 0.3);
    addPlayer(during.world, driveRules(HANDOVER_S));
    during.frame();
    expect(during.said.reveal.at(-1)).toBeNull();
    const set = during.said.reveal.length;
    during.go(2);
    expect(during.said.reveal).toHaveLength(set);
  }, timeLimit(60_000));

  it("is whole again when the session goes in the middle of it", async () => {
    const s = await begun(HANDOVER_S + 0.3);
    expect(s.said.reveal.at(-1)).not.toBeNull();
    s.side.dispose();
    expect(s.said.reveal.at(-1)).toBeNull();
  }, timeLimit(60_000));
});

describe("the way to the lodging and the car's map", () => {
  it("asks for the lodging as the destination and puts the car's map on at the hand-over, and never opens the large map", async () => {
    const s = await begun(HANDOVER_S - 0.1);
    expect([mapAsk.to, WATCH_SEEN.on]).toEqual([null, false]);
    s.go(0.2);
    expect([mapAsk.to, WATCH_SEEN.on, mapAsk.open]).toEqual(["lodging", true, false]);
    s.go(2);
    expect(mapAsk.open).toBe(false);
  }, timeLimit(60_000));

  it("leaves no way to the lodging behind when the session goes before the map has taken it up", async () => {
    const s = await begun(HANDOVER_S + 0.1);
    expect(mapAsk.to).toBe("lodging");
    s.side.dispose();
    expect(mapAsk.to).toBeNull();
  }, timeLimit(60_000));

  it("asks for no destination and leaves the watch off before the hand-over", async () => {
    const s = await begun(HANDOVER_S - 0.5);
    expect([mapAsk.to, WATCH_SEEN.on, mapAsk.open, s.said.flash]).toEqual([null, false, false, []]);
    // Nor by any other way out.
    const party = await begun(12);
    addPlayer(party.world, driveRules(HANDOVER_S));
    party.go(2);
    const gone = await begun(12);
    gone.side.dispose();
    const home = await begun(5);
    returnCar(home.world, 1);
    home.go(1);
    expect([mapAsk.to, WATCH_SEEN.on, mapAsk.open]).toEqual([null, false, false]);
  }, timeLimit(60_000));
});

describe("the detective's lines after the hand-over", () => {
  const places = mapDataFor(SEED).places;
  const lodging = places.find((p) => p.kind === "lodging")!.id;
  const elsewhere = places.find((p) => p.kind !== "lodging")!.id;
  /** The lodging the destination, as the map makes it from the hand-over's ask, with a route of `metres` driving. */
  const toLodging = (metres = 600): void => {
    resetNav(SEED);
    chooseDestination("place", lodging);
    routeSeen.metres = metres;
    routeSeen.profile = "drive";
  };
  /** A scene past its hand-over and the car's carry, the lodging the destination, the voices in. */
  const handed = async (o: Options = {}): Promise<Scene> => {
    const s = await begun(HANDOVER_S + CARRY_S + 0.5, o);
    toLodging();
    s.go(0.5);
    await new Promise((r) => setTimeout(r, 0));
    return s;
  };
  const heardFor = (i: number): number => SAID_LINES[i]!.seconds - SAID_LINES[i]!.tail;
  const said = (s: Scene): string[] => s.log.filter((l) => l === "speak 100 true" || l === "speak 101 true");

  it("says the arrival as the car passes the town's edge, its caption shown for its time, once", async () => {
    const s = await handed();
    expect(s.car.z).toBeLessThan(run.townZ);
    expect([said(s), s.said.heards.includes(ARRIVAL_SAID)]).toEqual([[], false]);
    s.car.z = run.townZ + 2;
    s.frame();
    expect(said(s)).toEqual(["speak 100 true"]);
    // The speech before it is cut first.
    expect(s.log.slice(-2)).toEqual(["cut", "speak 100 true"]);
    expect(s.said.heard).toBe(ARRIVAL_SAID);
    const frames = until(s, () => s.said.heard !== ARRIVAL_SAID, heardFor(ARRIVE) + 1);
    expect(Math.abs(frames * FRAME - heardFor(ARRIVE))).toBeLessThanOrEqual(FRAME + 1e-6);
    s.go(3);
    expect(said(s)).toEqual(["speak 100 true"]);
    expect(s.said.heard).toBeNull();
  }, timeLimit(60_000));

  it("holds the wait until the arrival's caption has gone", async () => {
    const s = await handed();
    s.car.z = run.townZ + 2;
    s.frame();
    s.go(0.5);
    chooseDestination("place", elsewhere);
    s.frame();
    expect([said(s), s.said.heard]).toEqual([["speak 100 true"], ARRIVAL_SAID]);
    until(s, () => s.said.heard !== ARRIVAL_SAID, heardFor(ARRIVE));
    expect(s.said.heard).toBe(WAIT_SAID);
    expect(said(s)).toEqual(["speak 100 true", "speak 101 true"]);
    expect(s.log.slice(-2)).toEqual(["cut", "speak 101 true"]);
    const frames = until(s, () => s.said.heard !== WAIT_SAID, heardFor(WAIT) + 1);
    expect(Math.abs(frames * FRAME - heardFor(WAIT))).toBeLessThanOrEqual(FRAME + 1e-6);
    s.go(2);
    expect(said(s)).toEqual(["speak 100 true", "speak 101 true"]);
  }, timeLimit(60_000));

  it("holds a line due in a pause until play resumes, and gives its caption its whole time from there", async () => {
    const s = await handed();
    s.car.z = run.townZ + 2;
    s.frame();
    until(s, () => s.said.heard !== ARRIVAL_SAID, heardFor(ARRIVE) + 1);
    // The large map is the pause screen: another place is chosen there.
    s.input.engaged = false;
    s.input.suppressed = true;
    s.frame();
    chooseDestination("place", elsewhere);
    s.go(heardFor(WAIT) + 1);
    expect([said(s), s.said.heards.includes(WAIT_SAID)]).toEqual([["speak 100 true"], false]);
    s.input.engaged = true;
    s.input.suppressed = false;
    s.frame();
    expect(said(s)).toEqual(["speak 100 true", "speak 101 true"]);
    expect(s.said.heard).toBe(WAIT_SAID);
    const frames = until(s, () => s.said.heard !== WAIT_SAID, heardFor(WAIT) + 1);
    expect(Math.abs(frames * FRAME - heardFor(WAIT))).toBeLessThanOrEqual(FRAME + 1e-6);
    // A pause in the middle of a caption stops its time with the game.
    const p = await handed();
    p.car.z = run.townZ + 2;
    p.frame();
    p.go(1);
    p.input.engaged = false;
    p.go(heardFor(ARRIVE) + 1);
    expect(p.said.heard).toBe(ARRIVAL_SAID);
    p.input.engaged = true;
    const rest = until(p, () => p.said.heard !== ARRIVAL_SAID, heardFor(ARRIVE));
    expect(Math.abs((rest + Math.round(1 / FRAME)) * FRAME - heardFor(ARRIVE))).toBeLessThanOrEqual(2 * FRAME + 1e-6);
  }, timeLimit(60_000));

  it("cuts a line under way when a party comes, and owes nothing after", async () => {
    const s = await handed();
    s.car.z = run.townZ + 2;
    s.frame();
    chooseDestination("place", elsewhere);
    s.frame();
    expect(s.said.heard).toBe(ARRIVAL_SAID);
    s.party.on = true;
    s.frame();
    expect(s.log.at(-1)).toBe("cut");
    expect(s.said.heard).not.toBe(ARRIVAL_SAID);
    s.go(heardFor(ARRIVE) + heardFor(WAIT) + 1);
    expect(said(s)).toEqual(["speak 100 true"]);
    expect(s.said.heards.includes(WAIT_SAID)).toBe(false);
  }, timeLimit(60_000));

  it("says neither once the scene ended for a party", async () => {
    // Before the hand-over: the scene never hands over, and nothing watches the way in.
    const before = await begun(12);
    addPlayer(before.world, driveRules(HANDOVER_S));
    before.go(HANDOVER_S);
    toLodging();
    before.car.z = run.townZ + 2;
    before.go(2);
    // After it: the party ends the watch.
    const after = await handed();
    after.party.on = true;
    after.frame();
    after.car.z = run.townZ + 2;
    after.go(1);
    chooseDestination("place", elsewhere);
    after.go(4);
    for (const s of [before, after]) {
      expect(said(s)).toEqual([]);
      expect(s.said.heards.some((l) => l === ARRIVAL_SAID || l === WAIT_SAID)).toBe(false);
    }
    expect(nav.dest).toEqual({ kind: "place", id: elsewhere });
  }, timeLimit(60_000));

  it("fetches the two lines at the hand-over and not before", async () => {
    const asked: (readonly unknown[])[] = [];
    const loadSaid: DriveInDeps["loadSaid"] = (lines) => {
      asked.push(lines);
      return Promise.resolve(saidBuffers);
    };
    const s = await begun(HANDOVER_S - 0.1, { loadSaid });
    expect(asked).toEqual([]);
    s.go(0.2);
    expect(asked).toEqual([SAID_LINES]);
    s.go(2);
    expect(asked).toHaveLength(1);
    // A scene ended before its hand-over fetches neither.
    const party = await begun(12, { loadSaid });
    addPlayer(party.world, driveRules(HANDOVER_S));
    party.go(HANDOVER_S);
    expect(asked).toHaveLength(1);
  }, timeLimit(60_000));
});

/** Every way of losing the controls, and of getting them back. */
const WAYS: readonly (readonly [string, (s: Scene) => void, (s: Scene) => void])[] = [
  ["the pause screen or a lost lock", (s) => { s.input.engaged = false; s.input.suppressed = true; }, (s) => { s.input.engaged = true; s.input.suppressed = false; }],
  ["a lock lost with no menu", (s) => { s.input.engaged = false; }, (s) => { s.input.engaged = true; }],
  ["the command bar, or a renderer rebuilt under a cover", (s) => { s.input.suppressed = true; }, (s) => { s.input.suppressed = false; }],
  ["a hidden tab", (s) => { s.hide(true); s.input.engaged = false; }, (s) => { s.hide(false); s.input.engaged = true; }],
  ["a hidden tab that let go of nothing", (s) => s.hide(true), (s) => s.hide(false)],
];

describe("a pause, by every way of losing the controls", () => {
  for (const [name, lose, regain] of WAYS) {
    it(`${name}: the voice, the caption, the car, its sound and the view stand together, and go on together`, async () => {
      // Line 1 runs through 5 s.
      const s = await begun(at(1) + 1.5);
      const before = record(s.car);
      const speaks = s.said.spoken.length;
      const cuts = s.said.cuts;
      const step = vi.spyOn(VIEW_SCRIPT, "pause");
      lose(s);
      s.frame();
      const shot = VIEW_SCRIPT.read()?.shot;
      s.go(30);
      expect(record(s.car)).toBe(before);
      expect(s.car.speed).toBeGreaterThan(20);
      expect([s.said.cuts - cuts, s.said.spoken.length - speaks, s.said.heard, CAR_HELD.on, s.said.voice.at(-1)]).toEqual([1, 0, DRIVE_LINES[1]!.words, true, null]);
      expect([VIEW_SCRIPT.active(), VIEW_SCRIPT.read()?.shot, step.mock.calls.at(-1)]).toEqual([true, shot, [true]]);
      regain(s);
      s.frame();
      expect(s.said.spoken.slice(speaks)).toEqual([1]);
      expect([CAR_HELD.on, step.mock.calls.at(-1), s.said.thuds]).toEqual([false, [false], 0]);
      expect(Math.abs(s.car.speed - run.speed)).toBeLessThan(1);
      expect(s.said.voice.at(-1)).not.toBeNull();
      s.go(DRIVE_LINES[1]!.seconds + 1);
      expect(s.said.spoken.slice(speaks)).toEqual([1, 2]);
    }, timeLimit(60_000));
  }

  it("cuts the voice at the moment the tab is hidden, with no frame to do it in, and holds the car by then", async () => {
    const s = await begun(at(1) + 1.5);
    const cuts = s.said.cuts;
    s.hide(true);
    expect([s.said.cuts - cuts, CAR_HELD.on]).toEqual([1, true]);
    const before = record(s.car);
    s.hide(false);
    // The frame that ends a long gap is no frame of the scene's.
    s.frame(60);
    expect(record(s.car)).toBe(before);
    s.frame();
    expect(s.said.spoken.at(-1)).toBe(1);
  }, timeLimit(60_000));

  it("takes a gap no pause was seen for as one: the car and the clock stand for that frame and the sentence is heard again", async () => {
    const s = await begun(at(1) + 1.5);
    const before = record(s.car);
    const spoken = s.said.spoken.length;
    s.frame(GAP_S + 0.5);
    expect([record(s.car), s.said.spoken.length, CAR_HELD.on]).toEqual([before, spoken, true]);
    s.frame();
    expect([s.said.spoken.at(-1), CAR_HELD.on]).toEqual([1, false]);
    // A shorter stall is time passed: the voice went on through it.
    s.frame(GAP_S - 0.2);
    expect(s.said.spoken).toHaveLength(spoken + 1);
  }, timeLimit(60_000));

  it("holds the car exactly while the voice's clock stands, at every frame of a drive paused again and again", async () => {
    const s = await begun(0.5);
    let z = s.car.z;
    for (let i = 0; i < 2400; i++) {
      const away = i % 97 < 13;
      s.input.engaged = !away;
      s.frame();
      expect(s.car.z === z, `frame ${i}`).toBe(away);
      expect(CAR_HELD.on, `frame ${i}`).toBe(away);
      z = s.car.z;
    }
    expect(s.said.flash).toEqual([]);
  }, timeLimit(60_000));

  it("puts the hand-over off by no more than the replays' budget, with the car still on the clear lane after its carry", async () => {
    const s = await begun(0);
    for (const i of [1, 3, 5, 6, 7]) {
      for (let n = 0; n < 1200 && s.said.spoken.at(-1) !== i; n++) s.frame();
      expect(s.said.spoken.at(-1)).toBe(i);
      s.go(2.5);
      s.input.engaged = false;
      s.go(0.5);
      s.input.engaged = true;
    }
    for (let i = 0; i < 3000 && s.said.flash.length === 0; i++) s.frame();
    expect(s.said.flash).toHaveLength(1);
    expect((s.car.z - run.handoverZ) / run.hz).toBeGreaterThan(run.speed * 4);
    expect(s.car.z - run.handoverZ).toBeLessThan(run.speed * (REPLAY_BUDGET_S + 1));
    s.go(CARRY_S);
    expect(s.car.z - run.handoverZ).toBeLessThan(DRIVE_CLEAR_PAST_M + run.speed);
  }, timeLimit(60_000));

  it("begins with the car held where the cut comes while the controls are not the player's", async () => {
    const s = scene();
    s.input.engaged = false;
    s.go(0.2);
    s.begin();
    s.go(3);
    expect([s.car.z, s.said.spoken, VIEW_SCRIPT.active()]).toEqual([run.z, [], true]);
    s.input.engaged = true;
    s.frame();
    expect(Math.abs(s.car.speed - run.speed)).toBeLessThan(0.05);
  }, timeLimit(60_000));
});

describe("the drawn car", () => {
  it("stands in a pause and goes on after it, or is brought to rest in one, with no jerk of its place, its wheels or its springs", async () => {
    for (const fps of [30, 60, 144]) {
      for (const rest of [false, true]) {
        const s = await begun(5, { frameS: 1 / fps });
        const parts = createCarParts({ groundAt: () => 0 } as unknown as Parameters<typeof createCarParts>[0]);
        let was: { z: number; x: number; wheels: number; pitch: number; heave: number } | null = null;
        let pitch = 0, back = 0, leap = 0, turned = 0;
        const draw = (n: number): void => {
          for (let i = 0; i < n; i++) {
            s.frame();
            parts.frame(s.world.state.cars, s.world.state.tick, s.alpha(), 1 / fps, s.car.id);
            const p = parts.pose(s.car.id)!;
            const m = parts.motion(s.car.id)!;
            if (was !== null) {
              const along = (p.x - was.x) * p.hx + (p.z - was.z) * p.hz;
              back = Math.min(back, along);
              leap = Math.max(leap, along);
              turned = Math.max(turned, Math.abs(((m.wheels - was.wheels + 3 * Math.PI) % (2 * Math.PI)) - Math.PI));
              pitch = Math.max(pitch, Math.abs(m.pitch - was.pitch));
            }
            was = { z: p.z, x: p.x, wheels: m.wheels, pitch: m.pitch, heave: m.heave };
          }
        };
        draw(fps);
        const calm = { pitch, turned, leap };
        s.input.engaged = false;
        if (rest) addPlayer(s.world, driveRules(HANDOVER_S));
        draw(fps);
        const stood = { ...was! };
        draw(fps);
        const where = `${fps} a second, ${rest ? "at rest" : "held"}`;
        expect(was, where).toEqual(rest ? expect.objectContaining({ x: stood.x, z: stood.z, wheels: stood.wheels }) : stood);
        s.input.engaged = true;
        draw(fps);
        expect(back, where).toBeGreaterThan(-1e-9);
        expect(leap, where).toBeLessThan(calm.leap + 0.05);
        expect(turned, where).toBeLessThan(calm.turned + 0.05);
        expect(pitch, where).toBeLessThan(Math.max(calm.pitch, 1e-3) * 2);
      }
    }
  }, timeLimit(120_000));
});

describe("a party", () => {
  it("a second player while the host drives along: everything ends at once, the wheel is theirs at the car's speed, with the hint", async () => {
    const s = await begun(12);
    addPlayer(s.world, driveRules(HANDOVER_S));
    const { cuts } = s.said;
    s.frame();
    expect(s.said.cuts).toBe(cuts + 1);
    expect(s.said.flash).toEqual([[DRIVE_HINT, DRIVE_HINT_MS]]);
    nothingLeft(s);
    expect(s.said.drive.at(-1)).not.toBeNull();
    s.sample.moveZ = 0.5;
    s.sample.moveX = -0.25;
    s.frame();
    expect([s.sent.at(-1)!.moveZ, s.sent.at(-1)!.moveX]).toEqual([0.5, -0.25]);
    const spoken = s.said.spoken.length;
    s.sample.moveX = 0;
    s.go(5);
    expect([s.said.spoken.length, s.said.heard, s.said.flash.length, VIEW_SCRIPT.active()]).toEqual([spoken, null, 1, false]);
  }, timeLimit(60_000));

  it("an invite from the pause screen: the scene ends, the car stays held until the host plays again, and the hint comes then", async () => {
    const s = await begun(12);
    s.input.engaged = false;
    s.go(1);
    const before = record(s.car);
    s.party.on = true;
    s.frame();
    expect([VIEW_SCRIPT.active(), s.said.heard, s.said.flash, s.hud.setDrive === s.originals.setDrive]).toEqual([false, null, [], true]);
    s.go(20);
    expect([record(s.car), CAR_HELD.on]).toEqual([before, true]);
    s.input.engaged = true;
    s.frame();
    expect(s.said.flash).toEqual([[DRIVE_HINT, DRIVE_HINT_MS]]);
    expect(Math.abs(s.car.speed - run.speed)).toBeLessThan(1);
    nothingLeft(s);
  }, timeLimit(60_000));

  it("a second player while the host is away: the car is brought to rest where it stands, unheard, and never runs driverless", async () => {
    const s = await begun(12);
    s.input.engaged = false;
    s.party.on = true;
    s.frame();
    addPlayer(s.world, driveRules(HANDOVER_S));
    const place = [s.car.x, s.car.z];
    s.go(10);
    expect([s.car.x, s.car.z, s.car.speed, CAR_HELD.on, s.said.thuds, s.said.flash.length]).toEqual([...place, 0, false, 0, 0]);
    s.input.engaged = true;
    s.sample.moveZ = 1;
    s.frame();
    expect(s.car.speed).toBeLessThan(1);
    expect(s.said.flash).toHaveLength(1);
    s.go(1);
    expect(s.car.speed).toBeGreaterThan(1);
  }, timeLimit(60_000));

  it("a second player in the very frame the host goes away is the same", async () => {
    const s = await begun(12);
    s.input.engaged = false;
    addPlayer(s.world, driveRules(HANDOVER_S));
    const z = s.car.z;
    s.go(5);
    expect([s.car.z, s.car.speed, s.said.thuds]).toEqual([z, 0, 0]);
  }, timeLimit(60_000));

  it("under the title card: no scene, no roll, the sound let on, and the hint once the player plays", () => {
    const s = scene();
    s.input.suppressed = true;
    s.go(0.5);
    s.party.on = true;
    s.frame();
    expect([s.log, s.holders.size]).toEqual([["hold", "cut", "on"], 0]);
    s.begin();
    s.go(1);
    expect([s.car.speed, VIEW_SCRIPT.active(), s.said.flash.length]).toEqual([0, false, 0]);
    s.input.suppressed = false;
    s.sample.moveZ = 1;
    s.frame();
    expect(s.car.speed).toBeLessThan(1);
    expect(s.said.flash).toEqual([[DRIVE_HINT, DRIVE_HINT_MS]]);
  }, timeLimit(60_000));

  it("in the seconds the car still carries itself: the wheel is the player's, with no second hint", async () => {
    const s = await begun(HANDOVER_S + 1);
    addPlayer(s.world, driveRules(HANDOVER_S));
    s.frame();
    expect([s.sent.at(-1)!.moveZ, s.said.flash.length]).toEqual([0, 1]);
  }, timeLimit(60_000));
});

describe("the other ways out", () => {
  it("the session going leaves nothing on the page, at any time of it, and the detective's side goes once", async () => {
    for (const when of [-1, 0, 5, 15, HANDOVER_S + 1]) {
      for (const away of [false, true]) {
        const gone = vi.fn();
        const s = when < 0 ? scene() : await begun(when);
        vi.spyOn(s.inner, "dispose").mockImplementation(gone);
        if (away) s.input.engaged = false;
        s.frame();
        const { cuts } = s.said;
        s.said.flash.length = 0;
        const prompts = s.said.prompt.length;
        s.side.dispose();
        nothingLeft(s);
        if (when < HANDOVER_S) expect(s.said.cuts, `${when}`).toBeGreaterThan(cuts);
        expect([s.said.flash, s.said.prompt.length]).toEqual([[], prompts]);
        s.begin();
        s.hide(true);
        nothingLeft(s);
        expect(s.log.filter((l) => l === "on")).toHaveLength(when < 0 ? 0 : 1);
      }
    }
  }, timeLimit(120_000));

  it("the old session's going after a new scene began leaves the new one its script from its next frame, and after its own hand-over touches no one's", async () => {
    const old = await begun(5);
    const next = await begun(5);
    old.side.dispose();
    next.frame();
    expect(VIEW_SCRIPT.active()).toBe(true);
    const over = await begun(HANDOVER_S + 1);
    VIEW_SCRIPT.set(driveShots(DRIVE_LINES), 22);
    over.side.dispose();
    expect(VIEW_SCRIPT.active()).toBe(true);
    next.side.dispose();
    expect(VIEW_SCRIPT.active()).toBe(false);
  }, timeLimit(60_000));

  it("a car put home, or a driver put out of it, by a console's word ends it quietly", async () => {
    const s = await begun(5);
    returnCar(s.world, 1);
    s.frame();
    s.go(1);
    expect(s.me().ride.phase).toBe(FOOT);
    expect(s.said.flash).toEqual([]);
    nothingLeft(s);
  }, timeLimit(60_000));

  it("is the detective's side itself in a world with no run, and lets a joined session be", () => {
    const s = scene({ joined: true });
    s.go(0.5);
    nothingLeft(s);
    // Its sound is left as a joined session's is: for its own first press.
    expect(s.log.filter((l) => l !== "cut")).toEqual(["hold", "free"]);
    s.sample.buttons = INTERACT_BIT;
    s.frame();
    expect(s.sent.at(-1)!.buttons).toBe(INTERACT_BIT);
    const load = vi.fn(() => Promise.resolve([]));
    const hold = vi.fn();
    const onCut = vi.fn();
    const inner = { ...WALK_SIDE };
    const hooks = { onCut, reducedMotion: () => false, party: () => false };
    const got = createDriveInSide(s.host, inner, hooks, VIEW_SCRIPT, 0, { load, sound: { hold } as never });
    expect(got).toBe(inner);
    expect([load.mock.calls.length, hold.mock.calls.length, onCut.mock.calls.length]).toEqual([0, 0, 0]);
  }, timeLimit(60_000));
});

describe("the people's and the vehicles' models", () => {
  it("are read under the card, held from the cut itself, and free three seconds after the hand-over", async () => {
    expect(MODELS_AFTER_S).toBe(3);
    Object.assign(AWAY, { bound: true, stands: true, failed: true, renderers: 4 });
    const s = scene();
    expect(AWAY).toEqual({ models: "load", bound: false, stands: false, failed: false, renderers: 0 });
    s.go(1);
    expect(AWAY.models).toBe("load");
    s.begin();
    expect(AWAY.models).toBe("held");
    s.go(HANDOVER_S + MODELS_AFTER_S - 0.1);
    expect([s.said.flash.length, AWAY.models]).toEqual([1, "held"]);
    s.go(0.3);
    expect(AWAY.models).toBe("free");
  }, timeLimit(60_000));

  it("are free three seconds after any other end of the scene, and at once as the session goes", async () => {
    const s = await begun(5);
    s.party.on = true;
    s.frame();
    s.go(2.8);
    expect(AWAY.models).toBe("held");
    s.go(0.4);
    expect(AWAY.models).toBe("free");
    const left = await begun(5);
    const stop = vi.spyOn(modelsAhead, "stop");
    left.side.dispose();
    // Nothing of the models is fetched for a session that has gone; a second letting go stops nothing of the next one's.
    left.side.dispose();
    expect(stop).toHaveBeenCalledTimes(1);
    expect(AWAY).toEqual({ models: "free", bound: false, stands: false, failed: false, renderers: 0 });
    // A second letting go is no word on the session after it.
    AWAY.models = "load";
    left.side.dispose();
    expect(AWAY.models).toBe("load");
    AWAY.models = "free";
  }, timeLimit(60_000));
});

describe("a start that fails after the side is made", () => {
  it("leaves no holder of the sound, no listener, no load and nothing on the HUD, and a later session sounds", () => {
    let made = 0;
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const play = createPlaySound({ createCtx: () => { made++; throw new Error("none here"); }, page: () => null });
    let signal: AbortSignal | null = null;
    play.hold();
    play.session();
    const s = scene({ sound: play, load: (_lines, on) => { signal = on; return new Promise(() => undefined); } });
    const removed = vi.spyOn(s.page, "removeEventListener");
    // The engine lets go of what was made, newest first; `dispose` is never called.
    s.undo();
    play.free();
    nothingLeft(s);
    expect([signal!.aborted, removed.mock.calls.map((c) => c[0])]).toEqual([true, ["visibilitychange"]]);
    s.begin();
    expect(made).toBe(0);
    play.session();
    play.on();
    expect(made).toBe(1);
    expect(() => s.side.dispose()).not.toThrow();
  }, timeLimit(60_000));
});

describe("a cut that never comes", () => {
  it("begins by itself after ten seconds of a session the player has, and not before", () => {
    const s = scene();
    s.go(SELF_BEGIN_S - 0.2);
    expect([s.car.speed, s.log]).toEqual([0, ["hold"]]);
    s.go(0.5);
    expect(s.car.speed).toBeGreaterThan(20);
    expect(s.log).toEqual(["hold", "on"]);
    s.begin();
    expect(s.log).toEqual(["hold", "on"]);
    expect(SELF_BEGIN_S).toBe(10);
  }, timeLimit(60_000));

  it("never counts a title card's time, a cover's, a pause's or a hidden tab's", () => {
    const s = scene();
    const card = "card";
    s.holders.add(card);
    s.go(30);
    s.holders.delete(card);
    for (const [, lose, regain] of WAYS) {
      lose(s);
      s.go(15);
      regain(s);
    }
    s.frame(60);
    expect([s.car.speed, VIEW_SCRIPT.active()]).toEqual([0, false]);
    s.go(SELF_BEGIN_S + 0.2);
    expect(s.car.speed).toBeGreaterThan(20);
  }, timeLimit(60_000));
});

describe("the music", () => {
  const STOP = `end 0 ${MUSIC_STOP_S}`, TAIL = `end ${MUSIC_AFTER_S} ${MUSIC_OUT_S}`;
  /** A loop `slices` steps from whole, and what was asked of it. */
  function bedOf(slices: number) {
    const asked = { steps: 0, takes: 0, drops: 0 };
    let left = slices;
    const bed: DriveInDeps["bed"] = {
      step: () => (asked.steps++, left > 0 && left-- > 0),
      take: () => (asked.takes++, left > 0 ? null : ("loop" as unknown as AudioBuffer)),
      drop: () => void asked.drops++,
    };
    return { bed, asked };
  }
  const ready = (): Options => ({ bed: bedOf(0).bed });

  it("is made a slice a frame before the cut, and no more from the cut on", async () => {
    const { bed, asked } = bedOf(1000);
    const s = scene({ bed });
    s.go(1);
    expect(asked).toEqual({ steps: 60, takes: 0, drops: 0 });
    s.begin();
    s.go(3);
    expect([asked.steps, asked.takes]).toEqual([60, 1]);
  }, timeLimit(60_000));

  it("comes in on the cut itself, with the sound, and a second call of the cut brings no other", async () => {
    const s = await begun(0, ready());
    expect(s.log).toEqual(["hold", "on", "music"]);
    s.begin();
    s.go(5);
    expect(s.said.music).toEqual(["play loop"]);
  }, timeLimit(60_000));

  it("is silent for the scene where it is not whole on the cut: never late", async () => {
    const { bed, asked } = bedOf(31);
    const s = await begun(HANDOVER_S + 1, { bed });
    expect([asked.steps, asked.takes, s.said.music]).toEqual([30, 1, []]);
  }, timeLimit(60_000));

  it("is the same with no session before this one to begin it: made here, and in on a cut the side makes by itself", async () => {
    const { bed, asked } = bedOf(300);
    const s = scene({ bed });
    s.go(SELF_BEGIN_S + 0.2);
    expect(asked.steps).toBeGreaterThan(300);
    expect(s.said.music).toEqual(["play loop"]);
  }, timeLimit(60_000));

  it("is touched by nothing in the lines or between them: one level", async () => {
    const s = await begun(HANDOVER_S - 0.2, ready());
    expect(s.said.music).toEqual(["play loop"]);
  }, timeLimit(60_000));

  it("goes on after the hand-over for its time, through a pause of ordinary play", async () => {
    const s = await begun(HANDOVER_S + 0.2, ready());
    expect([MUSIC_AFTER_S, MUSIC_OUT_S, s.said.music]).toEqual([8, 4, ["play loop", TAIL]]);
    s.input.engaged = false;
    s.go(CARRY_S + 1);
    expect(s.said.music).toEqual(["play loop", TAIL]);
  }, timeLimit(60_000));

  for (const [name, lose, regain] of WAYS) {
    it(`is held and let go with the voice and the car: ${name}`, async () => {
      const s = await begun(at(1) + 1.5, ready());
      lose(s);
      s.go(5);
      expect(s.said.music).toEqual(["play loop", "hold true"]);
      regain(s);
      s.go(2);
      expect(s.said.music).toEqual(["play loop", "hold true", "hold false"]);
    }, timeLimit(60_000));
  }

  it("is held by a cut that comes with the tab already hidden, and begins with the voice, the clock, the view and the car when it is shown", async () => {
    const s = scene(ready());
    await new Promise((r) => setTimeout(r, 0));
    s.go(0.5);
    const sought = vi.spyOn(VIEW_SCRIPT, "seek");
    s.hide(true);
    s.begin();
    // No frame comes while it is hidden.
    expect([s.said.music, CAR_HELD.on, s.said.spoken, s.said.cuts, VIEW_SCRIPT.active()]).toEqual([["play loop", "hold true"], true, [], 0, true]);
    s.hide(false);
    s.frame(60);
    expect([s.said.music, s.car.x, s.car.z, s.car.speed, sought.mock.calls.at(-1)]).toEqual([["play loop", "hold true"], run.x, run.z, 0, [0]]);
    s.frame();
    expect([s.said.music, CAR_HELD.on]).toEqual([["play loop", "hold true", "hold false"], false]);
    expect(Math.abs(s.car.speed - run.speed)).toBeLessThan(0.05);
    expect(sought.mock.calls.at(-1)![0]).toBeCloseTo(FRAME, 9);
    // From the beginning: the first voice at its own time from here, and the car where a cut seen has it.
    s.go(at(0) - 0.1);
    expect(s.said.spoken).toEqual([]);
    s.go(0.1);
    expect([s.said.spoken, s.said.cuts]).toEqual([[0], 0]);
    const seen = await begun(0, ready());
    for (let i = 0; i < 1 + Math.round((at(0) - 0.1) * 60) + 6; i++) seen.frame();
    expect(Math.abs(seen.car.z - s.car.z)).toBeLessThan(2 * run.speed * TICK_DT + 0.05);
  }, timeLimit(60_000));

  it("is held at the moment the tab is hidden, with no frame to do it in", async () => {
    const s = await begun(at(1) + 1.5, ready());
    s.hide(true);
    expect(s.said.music).toEqual(["play loop", "hold true"]);
  }, timeLimit(60_000));

  it("goes within 0.3 s by every other way out", async () => {
    const outs: readonly ((s: Scene) => void)[] = [(s) => s.side.dispose(), (s) => s.undo(), (s) => { s.party.on = true; s.frame(); }, (s) => { addPlayer(s.world, driveRules(HANDOVER_S)); s.frame(); }, (s) => { returnCar(s.world, 1); s.frame(); }];
    expect(MUSIC_STOP_S).toBe(0.3);
    for (const out of outs) {
      const s = await begun(3, ready());
      out(s);
      expect(s.said.music[1]).toBe(STOP);
      expect(s.said.music.includes(TAIL)).toBe(false);
    }
  }, timeLimit(60_000));

  it("goes so too in its last seconds after the hand-over: the session left, or a party, until it is over", async () => {
    for (const after of [1, CARRY_S + 2]) {
      for (const out of [(s: Scene) => s.side.dispose(), (s: Scene) => { s.party.on = true; s.frame(); }]) {
        const s = await begun(HANDOVER_S + after, ready());
        out(s);
        expect(s.said.music.slice(0, 3)).toEqual(["play loop", TAIL, STOP]);
      }
    }
    const s = await begun(HANDOVER_S + CARRY_S + 1, ready());
    s.said.live = false;
    s.go(0.1);
    s.party.on = true;
    s.go(0.1);
    s.side.dispose();
    expect(s.said.music).toEqual(["play loop", TAIL]);
  }, timeLimit(120_000));

  it("is let go, whole or begun, by a scene that never came to its cut", () => {
    for (const out of [(s: Scene) => s.side.dispose(), (s: Scene) => s.undo(), (s: Scene) => { s.party.on = true; s.frame(); }]) {
      const { bed, asked } = bedOf(1000);
      const s = scene({ bed });
      s.go(0.5);
      const { steps } = asked;
      out(s);
      expect(asked.drops).toBeGreaterThan(0);
      if (s.party.on) s.go(0.2);
      expect([asked.steps, asked.takes, s.said.music]).toEqual([steps, 0, []]);
    }
  }, timeLimit(60_000));

  it("is let go where the browser holds the context back past its coming in, and not for the moment a context takes to run", async () => {
    const runs = { on: false };
    const sound = { hold: () => undefined, free: () => undefined, on: () => undefined, holding: () => false, running: () => runs.on };
    const s = await begun(0.5, { sound, ...ready() });
    expect(s.said.music).toEqual(["play loop"]);
    s.go(1);
    expect(s.said.music[1]).toBe(STOP);
    const quick = await begun(0.5, { sound, ...ready() });
    runs.on = true;
    quick.go(3);
    expect(quick.said.music).toEqual(["play loop"]);
    // Once it has run, a stop of it (a phone's, round a hidden tab) is a hold, and no end.
    quick.hide(true);
    runs.on = false;
    quick.go(1);
    quick.hide(false);
    quick.go(0.5);
    runs.on = true;
    quick.go(1);
    expect(quick.said.music).toEqual(["play loop", "hold true", "hold false"]);
  }, timeLimit(60_000));
});
