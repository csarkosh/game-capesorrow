import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { WALK_SIDE } from "../../src/game.js";
import { LINE_AT, OUT, STEPS, ZOOM, barExitAt, barExitScript, barExitStop, openingZoom, zoomLensAt, type BarExitKey } from "../../src/game/coldOpen/barExit.js";
import { coldSoundCues, type ColdBeat, type SceneBeat } from "../../src/game/coldOpen/coldCues.js";
import { CATCH_SWELL_MS } from "../../src/game/coldOpen/coldCatch.js";
import {
  BREATH_FRIGHTENED_PEAK, BREATH_HELD_DB, BREATH_SETTLED_PEAK, COLD_MIX, RATTLE_GAIN, RATTLE_SUM, SUM_CEILING_DB, SUM_MARGIN_DB, SWELL_PEAK, dbGain, snapDb, swellLevel, visitHitDb, visitMotifLevel,
} from "../../src/game/coldOpen/coldMix.js";
import { VISIT_HIT, VISIT_HITS } from "../../src/game/coldOpen/coldRenders.js";
import { whole } from "../../src/game/coldOpen/sound/dsp.js";
import type { Stereo } from "../../src/game/coldOpen/sound/dsp.js";
import { DOOR_LEAF_HEIGHT, FRAME_MAX, MURMUR_LEVEL, MURMUR_VOICES, RATTLE_AFTER_HIT, RATTLE_LEAD, createColdOpenSide, type SceneDirector } from "../../src/game/coldOpen/coldSide.js";
import { RATTLES_A_SPAN, RATTLE_SPAN, TICK } from "../../src/game/coldOpen/twitch.js";
import { herParts, openingEnds } from "../../src/game/coldOpen/herVoice.js";
import type { ColdDoor, ColdOpening } from "../../src/game/coldOpen/coldWorld.js";
import { DIRECTOR, emptyStage, pinholeView, type Stage } from "../../src/game/coldOpen/director.js";
import { HER_LINES, HER_MANIFEST } from "../../src/game/coldOpen/herLines.js";
import { aimAt, type LookTarget } from "../../src/game/coldOpen/lookSteer.js";
import { VISITS, createVisits, type VisitBeat } from "../../src/game/coldOpen/visits.js";
import { newRide } from "../../src/sim/car/rules.js";
import { newInside } from "../../src/sim/inside/rooms.js";
import type { WalkState, Walker } from "../../src/sim.js";
import { TITLE_LOOK } from "../../src/titleLook.js";
import { fixtureTown } from "./fixtureTown.js";

/**
 * The scene wired, through its side: she steps out of the bar and looks about as she speaks, the controls hers only once her line ends;
 * each visit turns the view to the creature's head and stops her feet, the hit as the turn reaches it, the line under way cut first and
 * her reaction after; the last holds the view on it into the catch; under the calm choice nothing turns the view. The engine is stood in
 * for as it behaves: the input's sampler keeps a look the side may set (`setLook`), and a command is the side's filter of a sample.
 */

const FPS = 60;
const DT = 1 / FPS;
const EYE = 1.6;
const ASPECT = 16 / 9;

/** A bar on the north side of an east-west street: its door faces south (-z). Home lies down the street to the east. */
const DOOR: ColdDoor = { x: 0, z: 0, nx: 0, nz: -1, y: 0, tx: -1, tz: 0, width: 1.2 };
const HOME = { x: 200, z: -12 };

type Log = string[];

/** One of her files as the engine's decoder gives it: `seconds` long, peaking at `peak`. */
function voiceBuffer(seconds: number, peak: number): AudioBuffer {
  const data = new Float32Array(Math.round(seconds * 100));
  data[Math.floor(data.length / 2)] = peak;
  return { numberOfChannels: 1, length: data.length, sampleRate: 100, duration: seconds, getChannelData: () => data } as unknown as AudioBuffer;
}

/**
 * The side on a host that stands in for the engine's: the input's sampler (its look, set by `setLook`, moved by the mouse), the HUD, the
 * scene's sound (its beats, her voice and the bar's), and a camera at her eye facing her look. `scene` is what steps the scene.
 */
function sideOn(director: SceneDirector, opts: { opening?: ColdOpening | null; peak?: number; start?: { x: number; z: number; yaw: number }; hitAfter?: number | ((seconds: number) => number); scare?: () => unknown; party?: () => boolean } = {}) {
  const log: Log = [];
  /** The visits whose hit's tail the side asked for (`coldHitAfter`). */
  const hitAfterAsked: (number | undefined)[] = [];
  /** The joints' snaps as the side asks the scene's sound for them: their level, where they are heard, how long after now, and the frame. */
  const snaps: { level: number; pan: number; after: number; frame: number }[] = [];
  const live = { engaged: true, suppressed: false };
  /** The input's own look, as the engine's sampler keeps it: what a sample reads, and what the mouse moves. */
  const sampler = { yaw: opts.start?.yaw ?? 0, pitch: 0 };
  const start = opts.start ?? { x: 0, z: 0, yaw: 0 };
  const me: Walker = { id: 1, pos: { x: start.x, y: 0.9, z: start.z }, vel: { x: 0, y: 0, z: 0 }, yaw: start.yaw, pitch: 0, grounded: true, lastProcessedInput: 0, ride: newRide(), inside: newInside() };
  const eye = (): { x: number; y: number; z: number } => ({ x: me.pos.x, y: EYE, z: me.pos.z });
  const looks: LookTarget[] = [];
  const no = (): void => undefined;
  const host = {
    base: { hour: 18, weather: TITLE_LOOK.weather }, appliedHour: 18, appliedWeather: TITLE_LOOK.weather, debugOn: false, seed: 1,
    canvas: { clientWidth: 1280, clientHeight: 720, width: 1280, height: 720 },
    renderer: {
      setView: no,
      cameraPosition: eye,
      // The camera's projection, as a pinhole at her eye facing her look (the engine's pitch, positive down).
      project: (p: { x: number; y: number; z: number }) => {
        const view = pinholeView(eye(), me.yaw, -me.pitch, GAME_FOV, ASPECT);
        const e = eye();
        for (const m of [0]) if (!view.inFrame(p.x, p.y, p.z, m)) {
          const dx = p.x - e.x;
          const dz = p.z - e.z;
          if (dx * Math.sin(me.yaw) + dz * Math.cos(me.yaw) <= 0) return null;
          return { x: -1e6, y: -1e6 };
        }
        return { x: 640, y: 360 };
      },
    },
    hud: { setPrompt: no, setMap: no, setLampKind: no, setSpeech: no, setHeard: (w: string | null) => void log.push(`caption ${w === null ? "none" : w.slice(0, 12)}`), setDark: no, flash: no },
    input: {
      get engaged() {
        return live.engaged;
      },
      get suppressed() {
        return live.suppressed;
      },
      setSuppressed: (on: boolean) => {
        live.suppressed = on;
        log.push(`suppressed ${on}`);
      },
      setLook: (yaw: number, pitch: number) => {
        sampler.yaw = yaw;
        sampler.pitch = pitch;
        looks.push({ yaw, pitch });
      },
    },
    ambient: {
      thud: no, car: no, horn: no, setHush: no, prepareMotif: no, motif: no, cutMotif: no, unlock: no, fadeWorld: no,
      indoor: (level: number, voices: number) => void log.push(`indoor ${level.toFixed(3)} ${voices}`),
      door: () => void log.push("door"),
      speak: (b: AudioBuffer, level: number) => void log.push(`speak ${b.duration} ${level}`),
      cutSpeech: () => void log.push("cutSpeech"),
      // The scene's sound, as far as the side and its cues reach it.
      coldStart: no, coldUnlocked: () => false, coldPrepare: () => false, coldReady: () => false, coldGutterAt: no, coldFrame: no,
      coldBeat: (b: ColdBeat) => void log.push(b.kind === "hit" ? `hit ${b.n}` : `beat ${b.kind}`),
      coldMix: () => ({ ...COLD_MIX }), coldMaster: () => null, coldEnd: no, coldZip: no, coldVisitHit: no,
      coldSwell: () => void log.push("swell"),
      coldHoldBreath: (seconds: number) => void log.push(`holdBreath ${seconds.toFixed(3)}`),
      coldHitAfter: (seconds: number, n?: number) => (hitAfterAsked.push(n), typeof opts.hitAfter === "function" ? opts.hitAfter(seconds) : (opts.hitAfter ?? 1)),
      coldSnap: (level: number, pan: number, after = 0) => void snaps.push({ level, pan, after, frame: tick }),
    },
  };
  const heard: ColdBeat[] = [];
  const buffers = HER_LINES.map((l, i) => voiceBuffer(i === 0 ? 12 : 2, i === 7 ? (opts.peak ?? 1) : (opts.peak ?? 0.9)));
  // The opening cut at its parts, as `loadHerLines` cuts it.
  const parts = (herParts() ?? []).map((p) => voiceBuffer(p.seconds, 0.9));
  const hooks = { catchBegun: no, end: no, endBare: no, party: opts.party ?? (() => false), started: no, stopped: no };
  const side = createColdOpenSide(host as never, WALK_SIDE, hooks, {
    director: () => director,
    listeners: [(b) => void heard.push(b), coldSoundCues(host.ambient as never, null)],
    ...(opts.opening === undefined ? {} : { opening: () => opts.opening ?? null }),
    voice: () => Promise.resolve({ lines: buffers, parts }),
    ...(opts.scare === undefined ? {} : { scare: opts.scare as never }),
  }, () => () => undefined);
  let tick = 0;
  const state = (): WalkState => ({ tick, players: new Map([[1, me]]), nextEntityId: 2, rngSeed: 1, cars: [] });
  /** What the engine's sample says this frame: the sampler's look and the player's keys. */
  const keys = { moveX: 0, moveZ: 1, buttons: 8 | 2 };
  let lastCmd: InputCommand | null = null;
  /**
   * A frame of `dt` seconds: the mouse moved by `mouse` radians (as the engine's, whenever the pointer is locked, held or not), one tick's
   * command through the side (her look and, where `walk`, her place following it), the sync's two halves.
   */
  const frame = (mouse = 0, walk: ((cmd: InputCommand) => void) | null = null, dt = DT): InputCommand => {
    tick++;
    if (live.engaged) sampler.yaw += mouse;
    const sample: InputCommand = live.suppressed ? { seq: tick, moveX: 0, moveZ: 0, yaw: sampler.yaw, pitch: sampler.pitch, buttons: 0 } : { seq: tick, ...keys, yaw: sampler.yaw, pitch: sampler.pitch };
    const cmd = side.command(sample, me, undefined as never);
    me.yaw = cmd.yaw;
    me.pitch = cmd.pitch;
    walk?.(cmd);
    lastCmd = cmd;
    log.push(`frame ${tick}`);
    side.beforeSync(undefined as never, state(), 1, dt);
    side.afterSync(undefined as never, state(), 1, me, cmd);
    return cmd;
  };
  side.atRest();
  return { side, log, live, sampler, me, eye, looks, heard, frame, last: () => lastCmd, stageOf: () => director.stage, hitAfterAsked, snaps };
}

/** A scene that brings the beats it is given at the frames asked (counted from 1), on a stage of its own. */
function scripted(at: Record<number, SceneBeat[]>): SceneDirector {
  let frame = 0;
  const stage = emptyStage();
  return {
    stage,
    step: () => at[++frame] ?? [],
    state: () => ({ phase: "wait", played: 0, visits: 0, on: null, distance: null, fade: 0, searching: null, how: null, record: [], calm: false }),
    next: () => undefined,
  };
}

const visitBeat = (n: number, head: { x: number; y: number; z: number }, turn: number): VisitBeat => ({ kind: "visit", n, x: head.x, y: 0, z: head.z, head, distance: Math.hypot(head.x, head.z), turn });
const angle = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
/** The frames from `log`'s entries, each with what was logged in it. */
const frames = (log: Log): string[][] => {
  const out: string[][] = [];
  for (const l of log) {
    if (l.startsWith("frame ")) out.push([]);
    else out.at(-1)?.push(l);
  }
  return out;
};
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
/** A render's largest magnitude from `from` seconds into it on (48 kHz). */
const peakOfStereo = (s: Stereo, from = 0): number => {
  let p = 0;
  for (const ch of [s.left, s.right]) for (let i = Math.round(from * 48_000); i < ch.length; i++) p = Math.max(p, Math.abs(ch[i] as number));
  return p;
};

describe("the opening, through the side", () => {
  const keys: BarExitKey[] = barExitScript(DOOR, HOME, [{ x: 12, y: 6, z: -17, seen: true }], (HER_LINES[0]!.marks ?? []).map((m) => LINE_AT + m));
  const handOver = LINE_AT + openingEnds()!;
  const opening: ColdOpening = { keys, handOver, lineAt: LINE_AT, door: DOOR };
  /** Her place, as a walker given that command would move. */
  const walker = (r: ReturnType<typeof sideOn>) => (c: InputCommand): void => {
    r.me.pos.x += (c.moveX * Math.cos(c.yaw) + c.moveZ * Math.sin(c.yaw)) * 5.25 * DT;
    r.me.pos.z += (-c.moveX * Math.sin(c.yaw) + c.moveZ * Math.cos(c.yaw)) * 5.25 * DT;
  };

  it("the keys and mouse do nothing until the opening's line ends: she is walked out and looked about by the script, then the controls are hers", async () => {
    const r = sideOn(scripted({}), { opening, start: { x: 0, z: -0.45, yaw: Math.PI } });
    await settle();
    // Her first frame, as the engine's (under the loading cover in play): the opening begins with it.
    r.frame(0);
    let t = DT;
    let farthest = 0;
    for (; t < handOver - 2 * DT; t += DT) {
      // The mouse pushed hard every frame, the keys held forward with sprint and jump: none of it reaches her. Her look is the one the
      // scene wrote last.
      const written = r.looks.at(-1)!;
      const cmd = r.frame(0.2, walker(r));
      expect(angle(cmd.yaw, written.yaw), `${t}`).toBeLessThan(1e-12);
      expect(cmd.pitch, `${t}`).toBe(written.pitch);
      expect(cmd.buttons & (8 | 2)).toBe(0);
      expect(Math.hypot(cmd.moveX, cmd.moveZ)).toBeLessThanOrEqual(1 + 1e-9);
      if (t > STEPS + 0.5) expect(Math.hypot(cmd.moveX, cmd.moveZ), `${t}`).toBeLessThan(0.05);
      farthest = Math.max(farthest, -r.me.pos.z);
    }
    // Walked out onto the sidewalk, about 2 m out of the wall, and no further.
    expect(farthest).toBeGreaterThan(OUT - 0.2);
    expect(farthest).toBeLessThan(OUT + 0.3);
    // Her look as the script ends: home.
    expect(angle(r.looks.at(-1)!.yaw, Math.atan2(HOME.x - 0, HOME.z + OUT))).toBeLessThan(0.02);
    // Her line came at its time.
    const said = frames(r.log).findIndex((f) => f.some((l) => l.startsWith("speak ")));
    expect(said * DT).toBeGreaterThanOrEqual(LINE_AT - DT);
    expect(said * DT).toBeLessThan(LINE_AT + 2 * DT);
    // Then the controls, as her line ends: the keys walk her, the mouse turns her, from the look the script left (no snap).
    r.frame(0);
    r.frame(0);
    r.frame(0);
    const handed = r.looks.length;
    const lastLook = r.looks.at(-1)!;
    expect(angle(lastLook.yaw, Math.atan2(HOME.x - 0, HOME.z + OUT))).toBeLessThan(0.02);
    const free = r.frame(0.1);
    expect(r.looks.length).toBe(handed);
    expect(free.moveZ).toBe(1);
    expect(free.buttons & 8).toBe(8);
    expect(free.yaw).toBeCloseTo(lastLook.yaw + 0.1, 9);
  });

  it("shuts the bar's door behind her once she is clear of it, never through her or her eye; heard to shut, the murmur cut with it, the leaves gone once she walks on", async () => {
    for (const width of [1.05, 1.8]) {
      const door: ColdDoor = { ...DOOR, width };
      const r = sideOn(scripted({}), { opening: { ...opening, door }, start: { x: 0, z: -0.45, yaw: Math.PI } });
      await settle();
      const leaves: (readonly NonNullable<Stage["doors"]>[number][] | null)[] = [];
      const place: { x: number; z: number }[] = [];
      for (let t = 0; t < handOver + 0.5; t += DT) {
        r.frame(0, walker(r));
        leaves.push(r.stageOf().doors ? r.stageOf().doors!.map((l) => ({ ...l })) : null);
        place.push({ x: r.me.pos.x, z: r.me.pos.z });
      }
      const first = leaves[0]!;
      expect(first.length, `${width}`).toBe(width > 1.4 ? 2 : 1);
      for (const l of first) {
        expect(l.width).toBeCloseTo(width / first.length, 12);
        expect(l.height).toBe(DOOR_LEAF_HEIGHT);
      }
      /** How far a leaf stands out of the wall, as the share of a quarter turn: its run's part along the way out. */
      const out = (l: NonNullable<Stage["doors"]>[number]): number => Math.cos(l.yaw) * DOOR.nx - Math.sin(l.yaw) * DOOR.nz;
      expect(out(first[0]!)).toBeGreaterThan(0.9);
      // No point of a leaf, at any frame, within her half-width of where she stands (nor so of her eye, over her place).
      for (let i = 0; i < leaves.length; i++) {
        for (const l of leaves[i] ?? []) {
          for (let k = 0; k <= 10; k++) {
            const px = l.x + Math.cos(l.yaw) * l.width * (k / 10);
            const pz = l.z - Math.sin(l.yaw) * l.width * (k / 10);
            expect(Math.hypot(px - place[i]!.x, pz - place[i]!.z), `${width}: frame ${i + 1}`).toBeGreaterThan(0.4);
          }
        }
      }
      // It shuts: along the wall's line by the time she stands at her stop, heard once as it does, the murmur through it cut then.
      const f = frames(r.log);
      const shutAt = f.findIndex((x) => x.includes("door"));
      expect(shutAt, `${width}`).toBeGreaterThan(0);
      expect(shutAt * DT, `${width}`).toBeLessThan(LINE_AT);
      for (const l of leaves[shutAt]!) expect(Math.abs(out(l))).toBeLessThan(1e-9);
      expect(f.flat().filter((l) => l === "door")).toHaveLength(1);
      const murmur = f.map((x) => x.find((l) => l.startsWith("indoor")));
      expect(murmur[0]).toBe(`indoor ${MURMUR_LEVEL.toFixed(3)} ${MURMUR_VOICES}`);
      // Falling as it shuts, to nothing as it is shut, and nothing after.
      const levels = murmur.slice(0, shutAt).map((m) => Number(m!.split(" ")[1]));
      for (let i = 1; i < levels.length; i++) expect(levels[i]).toBeLessThanOrEqual(levels[i - 1]! + 1e-12);
      expect(murmur[shutAt]).toBe("indoor 0.000 0");
      expect(murmur.slice(shutAt + 1).filter((m) => m !== undefined)).toEqual([]);
      // Gone once she walks on.
      expect(leaves.at(-1)).toBeNull();
    }
  });

  /** Her opening, with a pause of two seconds at `at` (scene seconds) and the frames after it, each with the look written and the speech. */
  async function pausedAt(at: number) {
    const r = sideOn(scripted({}), { opening, start: { x: 0, z: -0.45, yaw: Math.PI } });
    await settle();
    let t = 0;
    let lineStart = -1;
    const run = (until: number): void => {
      for (; t < until - 1e-9; t += DT) {
        const before = r.log.length;
        r.frame(0.2, walker(r));
        if (lineStart < 0 && r.log.slice(before).some((l) => l.startsWith("speak "))) lineStart = t + DT;
      }
    };
    run(at);
    r.live.engaged = false;
    for (let i = 0; i < 2 * FPS; i++) r.frame(0.2);
    r.live.engaged = true;
    const resumed = r.log.length;
    const looks = r.looks.length;
    return { r, lineStart: () => lineStart, resumed, looks, run, now: () => t };
  }

  for (const at of [4, 9, 12]) {
    it(`after a pause at 0:${String(at).padStart(2, "0")}, the part it cut is spoken again, the looks keep to her words, and the controls come back as her line ends`, async () => {
      const p = await pausedAt(at);
      const parts = herParts()!;
      // Where in her line the pause fell, and the part it cut: spoken again from its start, and nothing before it.
      const clock = at - p.lineStart();
      let part = 0;
      while (part + 1 < parts.length && parts[part + 1]!.at <= clock + 1e-9) part++;
      const back = clock - parts[part]!.at;
      // The resume frame, then frames on: the look eases back onto her words within half a second, and keeps to them.
      p.run(at + 1.5);
      const spoken = p.r.log.slice(p.resumed).filter((l) => l.startsWith("speak "));
      expect(spoken[0], `${at}`).toBe(`speak ${parts[part]!.seconds} 1`);
      for (let i = p.looks + 1; i < p.r.looks.length; i++) {
        // Never a jump: at most a soft turn's step a frame.
        expect(angle(p.r.looks[i]!.yaw, p.r.looks[i - 1]!.yaw) + Math.abs(p.r.looks[i]!.pitch - p.r.looks[i - 1]!.pitch), `${at}: look ${i}`).toBeLessThan(0.08);
      }
      // A second after play came back, the look is her words' (the script at her line's start, the part's, and the second since).
      const words = barExitAt(keys, p.lineStart() + parts[part]!.at + (p.now() - at) - DT).look;
      expect(angle(p.r.looks.at(-1)!.yaw, words.yaw), `${at}`).toBeLessThan(0.02);
      expect(Math.abs(p.r.looks.at(-1)!.pitch - words.pitch), `${at}`).toBeLessThan(0.02);
      // The controls come back as her line ends: played time stood still in the pause, and the part spoken again is its own time more.
      let handedAt = -1;
      for (let i = 0; handedAt < 0 && i < 20 * FPS; i++) {
        const n = p.r.looks.length;
        p.r.frame(0);
        if (p.r.looks.length === n) handedAt = p.now() + (i + 1) * DT;
      }
      expect(handedAt - (handOver + back), `${at}`).toBeGreaterThan(-3 * DT);
      expect(handedAt - (handOver + back), `${at}`).toBeLessThan(4 * DT);
    });
  }

  it("keeps the looks to her words through a stall: her line's clock goes on by the frame's whole time, as her voice does", async () => {
    const r = sideOn(scripted({}), { opening, start: { x: 0, z: -0.45, yaw: Math.PI } });
    await settle();
    let t = 0;
    let lineStart = -1;
    for (; t < 6 - 1e-9; t += DT) {
      const before = r.log.length;
      r.frame(0, walker(r));
      if (lineStart < 0 && r.log.slice(before).some((l) => l.startsWith("speak "))) lineStart = t + DT;
    }
    // A stall of half a second (a shader's compile): one frame, her voice playing on all through it.
    r.frame(0, walker(r), 0.5);
    r.frame(0, walker(r));
    const words = barExitAt(keys, t + 0.5 + DT).look;
    expect(angle(r.looks.at(-1)!.yaw, words.yaw)).toBeLessThan(0.01);
    expect(Math.abs(r.looks.at(-1)!.pitch - words.pitch)).toBeLessThan(0.01);
    // Nothing spoken again: a stall is no pause.
    expect(r.log.filter((l) => l.startsWith("speak "))).toHaveLength(2);
    void lineStart;
  });
});

describe("a visit, through the side", () => {
  const head = { x: 30, y: 9.6, z: 40 };

  it("turns the view to its head over its turn and stops her feet for it; the hit on the frame that look is drawn, her reaction right after", async () => {
    const r = sideOn(scripted({ 3: [visitBeat(1, head, 0.5)] }));
    await settle();
    r.frame();
    r.frame();
    // The visit's frame: the turn begins, her feet stop.
    let cmd = r.frame();
    expect([cmd.moveX, cmd.moveZ]).toEqual([0, 1]);
    const turnFrames = Math.round(0.5 * FPS);
    // The turn reaches the head in the look written on its last frame; that look is drawn on the next frame, with the hit.
    const reachFrame = 3 + turnFrames - 1;
    const hitFrame = reachFrame + 1;
    let drawn: InputCommand | null = null;
    for (let i = 4; i <= hitFrame; i++) {
      cmd = r.frame(0.3);
      if (i === hitFrame) drawn = cmd;
      expect([cmd.moveX, cmd.moveZ], `frame ${i}`).toEqual([0, 0]);
    }
    const f = frames(r.log);
    const hitAt = f.findIndex((x) => x.includes("hit 1"));
    expect(hitAt + 1).toBe(hitFrame);
    const aim = aimAt(r.eye(), head);
    // The command of the hit's frame, what the camera draws it with, is on the head.
    expect(angle(drawn!.yaw, aim.yaw)).toBeLessThan(1e-6);
    expect(drawn!.pitch).toBeCloseTo(aim.pitch, 6);
    // She holds her breath from the visit's coming, for its turn, a frame, and her line.
    expect(f[2]!.find((l) => l.startsWith("holdBreath"))).toBe(`holdBreath ${(0.5 + 0.1 + HER_MANIFEST[1]!.seconds).toFixed(3)}`);
    // Her reaction right after the hit, in that frame.
    const inHit = f[hitAt]!;
    expect(inHit.indexOf("hit 1")).toBeLessThan(inHit.findIndex((l) => l.startsWith("speak 2")));
    // Then the controls: her feet hers, the look hers from where the turn left it, the mouse moved during the turn not kept.
    cmd = r.frame(0);
    expect(cmd.moveZ).toBe(1);
    expect(angle(cmd.yaw, aim.yaw)).toBeLessThan(1e-6);
  });

  it("mouse movement during a turn is dropped, not banked", async () => {
    const r = sideOn(scripted({ 2: [visitBeat(2, head, 1)] }));
    await settle();
    r.frame();
    // The mouse pushed hard every frame of the turn (and on the frame the hit comes with: the look the turn left is still the scene's).
    for (let i = 0; i < FPS + 1; i++) r.frame(0.25);
    const aim = aimAt(r.eye(), head);
    // The turn is over: what the player now has is the head, not the head and a turn's worth of mouse.
    expect(angle(r.sampler.yaw, aim.yaw)).toBeLessThan(1e-6);
    // From here the mouse is the player's again.
    expect(angle(r.frame(0.1).yaw, aim.yaw + 0.1)).toBeLessThan(1e-6);
  });

  it("cuts the line under way, then plays the hit, in the same frame, and the cut line's caption goes with it (end to end through the side)", async () => {
    // Visit 5's reaction still under way when visit 6's turn ends.
    const r = sideOn(scripted({ 2: [visitBeat(5, head, 0.6)], 60: [visitBeat(6, { x: -20, y: 9.6, z: 30 }, 0.5)] }));
    await settle();
    for (let i = 0; i < 100; i++) r.frame();
    const f = frames(r.log);
    const second = f.findIndex((x) => x.includes("hit 6"));
    expect(second).toBeGreaterThan(0);
    const inFrame = f[second]!;
    const cut = inFrame.indexOf("cutSpeech");
    const gone = inFrame.indexOf("caption none");
    const hit = inFrame.indexOf("hit 6");
    // In one frame: the line cut, its caption down, then the hit, then her next line.
    expect(cut).toBeGreaterThanOrEqual(0);
    expect(gone).toBeGreaterThan(cut);
    expect(hit).toBeGreaterThan(gone);
    expect(inFrame.findIndex((l) => l.startsWith("speak 2"))).toBeGreaterThan(hit);
    // Visit 5's line was under way, its caption up, until then.
    expect(f.slice(0, second).flat().filter((l) => l.startsWith("caption ") && l !== "caption none").length).toBeGreaterThan(0);
  });

  it("speaks her reaction so that it, the hit (F or G), her held breath, the motif (visits 1 to 4), and under the last's build its tear and crackle and the swell, sum under -1 dBFS at their peaks, with room", async () => {
    // The hit's own render, and what is left of it from her reaction's lead on; the breaths' and the swell's renders, at 48 and 44.1 kHz.
    const pins = JSON.parse(readFileSync(new URL("./pins/scene.json", import.meta.url), "utf8")) as Record<string, { left: { peak: number }; right: { peak: number } }>;
    const pinned = (name: string): number => Math.max(...[48_000, 44_100].map((rate) => Math.max(pins[`${name} ${rate}`]!.left.peak, pins[`${name} ${rate}`]!.right.peak)));
    expect(BREATH_FRIGHTENED_PEAK).toBeGreaterThanOrEqual(pinned("breathFrightened"));
    expect(BREATH_SETTLED_PEAK).toBeGreaterThanOrEqual(pinned("breathSettled"));
    expect(SWELL_PEAK).toBeGreaterThanOrEqual(pinned("swell"));
    expect(Object.keys(VISIT_HITS).sort()).toEqual(["F", "G"]);
    expect(Object.keys(VISIT_HITS)).toContain(VISIT_HIT);
    const levels: string[] = [];
    for (const choice of ["F", "G"] as const)
    for (let n = 1; n <= 7; n++) {
      const lead = HER_MANIFEST[n]!.lead;
      // Each hit's own variant for this visit, whichever is chosen.
      const hit = whole(VISIT_HITS[choice](n, 48_000));
      const share = peakOfStereo(hit, lead) / peakOfStereo(hit);
      // A file that peaks at full scale: the worst there could be. The last with its hold, the swell rising under it.
      const turn = n === 7 ? VISITS[6]!.turn : 0;
      const beats: SceneBeat[] = n === 7 ? [visitBeat(n, head, turn), { kind: "hold", head }] : [visitBeat(n, head, 0)];
      // The hit's tail as asked: from her lead on, and from the rattle's earliest on.
      const r = sideOn(scripted({ 2: beats }), { peak: 1, hitAfter: (seconds) => peakOfStereo(hit, seconds) / peakOfStereo(hit) });
      await settle();
      let held = "";
      for (let i = 0; i < 60 && !r.log.some((l) => l.startsWith("speak 2")); i++) r.frame();
      held = r.log.find((l) => l.startsWith("holdBreath"))!;
      // Its tail is asked of the visit's own variant of the hit.
      expect(r.hitAfterAsked, `visit ${n}`).toContain(n);
      expect(r.hitAfterAsked.every((m) => m === n), `visit ${n}`).toBe(true);
      const spoken = r.log.find((l) => l.startsWith("speak 2"))!;
      const level = Number(spoken.split(" ")[2]);
      const at = frames(r.log).findIndex((x) => x.includes(spoken)) + 1 - 2;
      const motif = n <= 4 ? visitMotifLevel(n, COLD_MIX) * dbGain([-8.11, -7.05, -5.31, -3.57][n - 1]!) : 0;
      // Her breath held through it all (from the visit's coming past her line's end), at its loudest: its sprint's lift, both loops.
      expect(Number(held.split(" ")[1]), `visit ${n}`).toBeGreaterThanOrEqual(at * DT + HER_MANIFEST[n]!.seconds - 1e-9);
      const breath = (pinned("breathFrightened") * dbGain(COLD_MIX.breathFrightened) + pinned("breathSettled") * dbGain(COLD_MIX.breathSettled)) * dbGain(COLD_MIX.breathSprint + BREATH_HELD_DB);
      // The swell at its loudest over her line: the last's, from the hold's start.
      const swell = n === 7 ? pinned("swell") * swellLevel(at * DT + HER_MANIFEST[n]!.seconds, null, COLD_MIX) : 0;
      // The build's frames under the last's hold: a frame's tear and crackle together, levelled up to the burst's ceiling.
      const build = n === 7 ? dbGain(COLD_MIX.burst) : 0;
      // The creature's rattle at its loudest: as many dry snaps at once as the cap and their tails allow, each at the visit's level.
      const rattle = RATTLE_SUM * dbGain(snapDb(n, COLD_MIX));
      // No rattle sounds in the hit's first `RATTLE_AFTER_HIT`: until then the hit whole, from then its tail and the rattle.
      const shareR = peakOfStereo(hit, RATTLE_AFTER_HIT) / peakOfStereo(hit);
      const hitDb = dbGain(visitHitDb(n, COLD_MIX));
      const after = hitDb * share + motif + breath + swell + build + rattle + level * 1;
      const before = Math.max(hitDb, hitDb * shareR + rattle) + motif + breath + swell + build + 0.05 * level;
      expect(after, `${choice} visit ${n}`).toBeLessThanOrEqual(dbGain(SUM_CEILING_DB - SUM_MARGIN_DB) + 1e-9);
      expect(before, `${choice} visit ${n}`).toBeLessThanOrEqual(dbGain(SUM_CEILING_DB - SUM_MARGIN_DB) + 1e-9);
      expect(after, `${choice} visit ${n}`).toBeLessThan(dbGain(SUM_CEILING_DB));
      if (n === 7) levels.push(`${choice} ${level.toFixed(3)}`);
      expect(level, `${choice} visit ${n}`).toBeGreaterThan(0.2);
    }
    expect([SUM_CEILING_DB, SUM_MARGIN_DB]).toEqual([-1, 0.5]);
    expect(visitHitDb(7, COLD_MIX)).toBe(-5);
    // Visit 7's scream still heard, whichever hit plays.
    for (const l of levels) expect(Number(l.split(" ")[1]), l).toBeGreaterThan(0.3);
  });
});

describe("a party, through the side", () => {
  it("ends her line and its caption with the scene, at once", async () => {
    let party = false;
    const r = sideOn(scripted({ 2: [visitBeat(1, { x: 30, y: 9.6, z: 40 }, 0)] }), { party: () => party });
    await settle();
    for (let i = 0; i < 30; i++) r.frame();
    expect(r.log.some((l) => l.startsWith("speak 2"))).toBe(true);
    const at = r.log.length;
    party = true;
    r.frame();
    const after = r.log.slice(at);
    expect(after).toContain("cutSpeech");
    expect(after).toContain("caption none");
  });
});

describe("the last visit, through the side", () => {
  const head = { x: 0, y: 9.6, z: 6 };

  it("follows the head from its turn's end until the catch, her feet held, and keeps following after a pause; the mouse does nothing after the catch either", async () => {
    const turn = VISITS[6]!.turn;
    const holdFrames = Math.round(VISITS[6]!.seen * FPS);
    const r = sideOn(scripted({ 2: [visitBeat(7, head, turn), { kind: "hold", head }], [2 + holdFrames]: [{ kind: "catch", x: head.x, z: head.z }] }), { start: { x: 0, z: 0, yaw: Math.PI / 2 } });
    await settle();
    r.frame();
    for (let i = 0; i < Math.round(turn * FPS) + 5; i++) r.frame(0.2);
    const aimed = (): number => angle(r.looks.at(-1)!.yaw, aimAt(r.eye(), head).yaw);
    expect(aimed()).toBeLessThan(1e-3);
    // She cannot look away or move: the mouse and the keys do nothing.
    let cmd = r.frame(0.5);
    expect([cmd.moveX, cmd.moveZ]).toEqual([0, 0]);
    expect(aimed()).toBeLessThan(1e-3);
    // A pause: the look held where it is, and the hold goes on after it.
    r.live.engaged = false;
    for (let i = 0; i < 30; i++) r.frame(0.5);
    expect(aimed()).toBeLessThan(1e-3);
    r.live.engaged = true;
    // Her eye moves (a sway): the look follows the head.
    r.me.pos.x += 0.8;
    for (let i = 0; i < 30; i++) r.frame(0.5);
    expect(aimed()).toBeLessThan(0.01);
    cmd = r.frame(0.5);
    expect([cmd.moveX, cmd.moveZ]).toEqual([0, 0]);
    // To the catch: then the player is held by the catch, still facing it.
    for (let i = 0; i < holdFrames + 40; i++) r.frame(0.5);
    expect(r.heard.map((b) => b.kind)).toEqual(["visit", "hold", "lull", "hit", "catch"]);
    expect(r.log).toContain("suppressed true");
    expect(angle(r.last()!.yaw, aimAt(r.eye(), head).yaw)).toBeLessThan(0.01);
    // Held by the catch, the pointer still locked: the mouse moves the input's look, and none of it reaches her.
    for (let i = 0; i < 20; i++) expect(angle(r.frame(0.5).yaw, aimAt(r.eye(), head).yaw)).toBeLessThan(0.01);
    // Her scream ends by the finale: nothing of her spoken or captioned after the catch.
    const f = frames(r.log);
    const caughtAt = f.findIndex((x) => x.includes("suppressed true"));
    expect(f.slice(caughtAt).flat().filter((l) => l.startsWith("speak ") || (l.startsWith("caption ") && l !== "caption none"))).toEqual([]);
  });

  it("with no turn before its hold, holds the look the player has: no snap to the head", async () => {
    const r = sideOn(scripted({ 2: [visitBeat(7, { x: 3, y: 9.6, z: 9 }, 0), { kind: "hold", head: { x: 3, y: 9.6, z: 9 } }] }), { start: { x: 0, z: 0, yaw: 0.4 } });
    await settle();
    r.frame();
    for (let i = 0; i < 30; i++) r.frame(i === 0 ? 0 : 0.3);
    for (const look of r.looks) {
      expect(look.yaw).toBeCloseTo(0.4, 9);
      expect(look.pitch).toBe(0);
    }
    expect(r.looks.length).toBeGreaterThan(20);
  });
});

describe("the finale's build under the last hold, through the side", () => {
  it("brings the lull with the last's hold (the scare's build, the swell under it), and the catch the old lull's length later, through the visits as the scene makes them", async () => {
    // A scare that writes down what it is told.
    const told: string[] = [];
    let frameNow = 0;
    const scare = {
      calm: false,
      anchor: (name: string) => void told.push(`anchor ${name} ${frameNow}`),
      expect: (name: string) => void told.push(`expect ${name} ${frameNow}`),
      step: () => undefined, dispose: () => undefined, trace: () => undefined, picture: () => null, endsIn: () => null,
      readout: () => ({ section: null, frame: null, ready: true, decoded: 0, frames: 0, pictureLit: null }),
      whenOver: () => () => undefined, afterEnd: () => null,
    };
    const stage = emptyStage();
    const visits = createVisits(fixtureTown(), { stage });
    const r = sideOn(visits, { start: { x: 320, z: 100, yaw: 0 }, scare: () => scare });
    await settle();
    let holdAt = -1;
    let catchAt = -1;
    for (let i = 1; i <= 100 * FPS && catchAt < 0; i++) {
      frameNow = i;
      const before = r.heard.length;
      r.frame(0);
      for (const b of r.heard.slice(before)) {
        if (b.kind === "hold") holdAt = i;
        if (b.kind === "catch") catchAt = i;
      }
    }
    expect(holdAt).toBeGreaterThan(0);
    // The lull heard with the hold, in its frame; the scare's build anchored there and the swell asked for under it.
    const kinds = r.heard.map((b) => b.kind);
    expect(kinds.slice(kinds.indexOf("hold"), kinds.indexOf("hold") + 2)).toEqual(["hold", "lull"]);
    expect(told[0]).toBe(`anchor lull ${holdAt}`);
    const f = frames(r.log);
    expect(f[holdAt - 1]).toContain("swell");
    expect(f[holdAt - 1]).toContain("beat lull");
    // The catch the old lull's length later (the hold's whole span), then the sting expected of the scare.
    expect(VISITS[6]!.seen).toBe(DIRECTOR.catchWait);
    expect(Math.abs((catchAt - holdAt) * DT - DIRECTOR.catchWait)).toBeLessThanOrEqual(DT + 1e-9);
    expect(told).toContain(`expect sting ${catchAt}`);
    // The swell, from the lull's start, reaches its peak at the end of the catch's swell, as it did after a full lull.
    expect(swellLevel(DIRECTOR.catchWait + CATCH_SWELL_MS / 1000, DIRECTOR.catchWait, COLD_MIX)).toBeCloseTo(dbGain(COLD_MIX.swellPeak), 9);
  }, 60_000);
});

describe("calm, through the side", () => {
  it("calm: no view turn, the creature stood within the frame, the last holds", async () => {
    // The fixture town, a walker standing in a street facing along it; the visits as the scene makes them, calm.
    const stage = emptyStage();
    const visits = createVisits(fixtureTown(), { calm: true, stage });
    const r = sideOn(visits, { start: { x: 320, z: 100, yaw: 0 } });
    await settle();
    const framed: boolean[] = [];
    const kinds = new Set<string>();
    let caught = false;
    let holdFrom = -1;
    let turned = false;
    for (let i = 0; i < 100 * FPS && !caught; i++) {
      const before = r.heard.length;
      const cmd = r.frame(0);
      for (const b of r.heard.slice(before)) {
        kinds.add(b.kind);
        if (b.kind === "visit") {
          // Stood within the frame of the look she has: no turn asked (only a last that can stand nowhere in it is turned to, over 2 s).
          if (b.turn > 0) {
            expect(b.n).toBe(7);
            turned = true;
          } else framed.push(pinholeView(r.eye(), r.me.yaw, -r.me.pitch, GAME_FOV, ASPECT).inFrame(b.head.x, b.head.y, b.head.z, 0));
        }
        if (b.kind === "hold") holdFrom = i;
        if (b.kind === "catch") caught = true;
      }
      if (holdFrom >= 0 && i > holdFrom) expect([cmd.moveX, cmd.moveZ]).toEqual([0, 0]);
    }
    expect(caught).toBe(true);
    expect(framed.length).toBeGreaterThanOrEqual(6);
    expect(framed.every((x) => x)).toBe(true);
    // No view turned: every look written is the one she already had.
    if (!turned) for (const look of r.looks) expect(look.yaw).toBeCloseTo(0, 9);
    expect(turned).toBe(false);
    // The old ladder's beats are none of these.
    for (const k of kinds) expect(["visit", "leave", "hold", "lull", "catch", "hit"]).toContain(k);
    // The last held to the catch: written each frame of its hold.
    expect(r.looks.length).toBeGreaterThan(VISITS[6]!.seen * FPS - 2);
  }, 60_000);
});

describe("the creature's twitching, through the side", () => {
  /**
   * A scene with the creature stood at `at` from the first frame, its visit `on` coming then (the view turned to it over `turn`: half a
   * second, or under calm not at all), calm or not; `gone` puts it off the stage.
   */
  const standing = (at: { x: number; z: number }, on: number, calm: boolean, gone: { now: boolean } = { now: false }, turn = calm ? 0 : 0.5): SceneDirector => {
    const stage = emptyStage();
    let first = true;
    // One figure, kept while it stands, as the visits keep theirs.
    const figure = { x: at.x, y: 0, z: at.z, yaw: Math.atan2(-at.x, -at.z) };
    return {
      stage,
      step: () => {
        stage.creature = gone.now ? null : figure;
        if (!first) return [];
        first = false;
        return [visitBeat(on, { x: at.x, y: 9.6, z: at.z }, turn)];
      },
      state: () => ({ phase: "shown", played: 0, visits: on, on, distance: Math.hypot(at.x, at.z), fade: 1, searching: null, how: "rule", record: [], calm }),
      next: () => undefined,
    };
  };

  it("shakes the joints on the stage by played time, a rattle heard where its part is a few at most a frame, the swings of the last 50 ms on the stage; under calm still and silent", async () => {
    // Off to her right (she faces +z; her right is +x), and the view not turned to it.
    const r = sideOn(standing({ x: 20, z: 10 }, 6, false, { now: false }, 0), {});
    await settle();
    const seen: string[] = [];
    let smeared = 0;
    for (let i = 0; i < 10 * FPS; i++) {
      r.frame(0);
      seen.push(JSON.stringify(r.stageOf().joints));
      const shake = r.stageOf().shake!;
      expect(shake.past).toHaveLength(3);
      if (Object.values(shake.shaking).some((on) => on)) smeared++;
    }
    expect(r.stageOf().joints).toBeTruthy();
    expect(new Set(seen).size).toBeGreaterThan(20);
    expect(smeared).toBeGreaterThan(FPS);
    expect(r.snaps.length).toBeGreaterThan(10);
    for (const s of r.snaps) {
      expect(s.level).toBeGreaterThan(0);
      // Each about 9.5 dB under a snap's own level, so three at once are one snap's.
      expect(s.level).toBeLessThanOrEqual(RATTLE_GAIN + 1e-12);
      expect(s.pan).toBeGreaterThan(0.7);
      // A short way ahead of now, at its own step of the clock.
      expect(s.after).toBeGreaterThanOrEqual(0);
      expect(s.after).toBeLessThanOrEqual(RATTLE_LEAD);
    }
    // At most 3 in any 33 ms, as they will sound (each frame's end, its count of frames, and how long after it).
    const when = r.snaps.map((s) => s.frame * DT + s.after).sort((a, b) => a - b);
    for (let i = 0; i + RATTLES_A_SPAN < when.length; i++) expect(when[i + RATTLES_A_SPAN]! - when[i]!).toBeGreaterThanOrEqual(RATTLE_SPAN * TICK - 1e-6);
    // Never two within 8 ms.
    for (let i = 0; i + 1 < when.length; i++) expect(when[i + 1]! - when[i]!).toBeGreaterThanOrEqual(0.008 - 1e-9);
    // Paused: the joints stand still and nothing is heard.
    r.live.engaged = false;
    const held = JSON.stringify(r.stageOf().joints);
    const heardBefore = r.snaps.length;
    for (let i = 0; i < 3 * FPS; i++) r.frame(0);
    expect(JSON.stringify(r.stageOf().joints)).toBe(held);
    expect(r.snaps.length).toBe(heardBefore);
    // Under calm: not a part moves, nothing is smeared, nothing is heard.
    const calm = sideOn(standing({ x: -20, z: 10 }, 6, true), {});
    await settle();
    for (let i = 0; i < 20 * FPS; i++) {
      calm.frame(0);
      const st = calm.stageOf();
      for (const j of Object.values(st.joints ?? {})) expect(Math.hypot(j.yaw, j.pitch, j.roll)).toBe(0);
      expect(Object.values(st.shake?.shaking ?? {}).some((on) => on)).toBe(false);
    }
    expect(calm.snaps).toEqual([]);
  }, 60_000);

  it("hears each rattle at its own step of the clock: the same times and the same count at 30 and at 144 frames a second", async () => {
    const heardAt = async (fps: number): Promise<string[]> => {
      const r = sideOn(standing({ x: 20, z: 10 }, 7, false, { now: false }, 0), {});
      await settle();
      let hitStart = -1;
      const out: string[] = [];
      let played = 0;
      for (let i = 0; played < 4 - 1e-9; i++) {
        const heard = r.heard.length;
        const before = r.snaps.length;
        r.frame(0, null, 1 / fps);
        if (hitStart < 0 && r.heard.slice(heard).some((b) => b.kind === "hit")) hitStart = played;
        played += 1 / fps;
        // The rattle's played time from the hit's frame: the frame's end, how long after it, less the lead.
        for (const s of r.snaps.slice(before)) out.push(`${(played + s.after - RATTLE_LEAD - hitStart).toFixed(6)} ${s.pan.toFixed(6)}`);
      }
      expect(hitStart).toBeGreaterThanOrEqual(0);
      return out.filter((x) => Number(x.split(" ")[0]) <= 3.9);
    };
    const a = await heardAt(30);
    const b = await heardAt(144);
    expect(a.length).toBeGreaterThan(40);
    expect(a).toEqual(b);
  }, 60_000);

  it("lands no two rattles within 8 ms of each other, a 250 ms frame dropping those it would bunch", async () => {
    const r = sideOn(standing({ x: 20, z: 10 }, 7, false, { now: false }, 0), {});
    await settle();
    let played = 0;
    const when: number[] = [];
    let inStall = 0;
    for (let i = 0; i < 4 * FPS; i++) {
      const before = r.snaps.length;
      // A stall a second into the hold: the side counts at most `FRAME_MAX` of it.
      const dt = i === FPS ? 0.25 : DT;
      r.frame(0, null, dt);
      played += Math.min(dt, FRAME_MAX);
      for (const s of r.snaps.slice(before)) when.push(played + s.after);
      if (i === FPS) inStall = r.snaps.length - before;
    }
    expect(inStall).toBeGreaterThan(0);
    // At most 3 in its counted 100 ms by the cap, and those it would bunch at once dropped: never two within 8 ms.
    const sorted = [...when].sort((a, b) => a - b);
    for (let i = 0; i + 1 < sorted.length; i++) expect(sorted[i + 1]! - sorted[i]!, `rattle ${i}`).toBeGreaterThanOrEqual(0.008 - 1e-9);
    expect(sorted.length).toBeGreaterThan(40);
  }, 60_000);

  it("sounds no rattle in the hit's first 20 ms, even where the hit's frame is long", async () => {
    expect(RATTLE_AFTER_HIT).toBeCloseTo(0.02, 9);
    for (const first of [1 / 144, 1 / 30, 0.1]) {
      const r = sideOn(standing({ x: 20, z: 10 }, 7, false, { now: false }, 0), {});
      await settle();
      let played = 0;
      let hitEnd = -1;
      const after: number[] = [];
      for (let i = 0; played < 1 - 1e-9; i++) {
        const heard = r.heard.length;
        const before = r.snaps.length;
        // Every frame its own length until the hit's, which is `first` long.
        const dt = hitEnd < 0 ? first : 1 / 60;
        r.frame(0, null, dt);
        played += dt;
        if (hitEnd < 0 && r.heard.slice(heard).some((b) => b.kind === "hit")) hitEnd = played;
        // How long after the hit each sounds: the hit at its frame's end, each rattle at its own frame's end and its delay.
        if (hitEnd >= 0) for (const s of r.snaps.slice(before)) after.push(played + s.after - hitEnd);
      }
      expect(after.length, `hit frame ${first}`).toBeGreaterThan(0);
      for (const t of after) expect(t, `hit frame ${first}`).toBeGreaterThanOrEqual(RATTLE_AFTER_HIT - 1e-9);
    }
  }, 60_000);

  it("settles the shake at the catch: every part at rest and nothing kept for the smear, through the catch's frames", async () => {
    const stage = emptyStage();
    let frame = 0;
    let catchAt = Infinity;
    const figure = { x: 3, y: 0, z: 8, yaw: Math.PI };
    const head = { x: 3, y: 9.6, z: 8 };
    const director: SceneDirector = {
      stage,
      step: () => {
        frame++;
        stage.creature = figure;
        if (frame === 1) return [visitBeat(7, head, 0), { kind: "hold", head }];
        if (frame === catchAt) return [{ kind: "catch", x: head.x, z: head.z }];
        return [];
      },
      state: () => ({ phase: "shown", played: 0, visits: 7, on: 7, distance: 8, fade: 1, searching: null, how: "rule", record: [], calm: false }),
      next: () => undefined,
    };
    const r = sideOn(director, {});
    await settle();
    const moving = (): boolean => Object.values(r.stageOf().joints ?? {}).some((j) => Math.hypot(j.yaw, j.pitch, j.roll) > 0);
    // Shaking when the catch comes.
    for (let i = 0; i < 10 * FPS && (i < 2 * FPS || !moving()); i++) r.frame(0);
    expect(moving()).toBe(true);
    catchAt = frame + 1;
    r.frame(0);
    expect(r.heard.some((b) => b.kind === "catch")).toBe(true);
    const snaps = r.snaps.length;
    for (let i = 0; i < FPS; i++) {
      const st = r.stageOf();
      for (const j of Object.values(st.joints!)) expect(Math.hypot(j.yaw, j.pitch, j.roll), `frame ${i}`).toBe(0);
      expect(Object.values(st.shake!.shaking).some((on) => on), `frame ${i}`).toBe(false);
      for (const p of st.shake!.past) for (const j of Object.values(p.angles)) expect(Math.hypot(j.yaw, j.pitch, j.roll)).toBe(0);
      expect([st.shake!.head.x, st.shake!.head.y, st.shake!.head.z]).toEqual([0, 0, 0]);
      r.frame(0);
    }
    expect(r.snaps.length).toBe(snaps);
  }, 60_000);

  it("keeps the smoke on the stage at the visit on it, its clock run by played time: still in a pause, and under a fifth as fast under calm", async () => {
    const full = sideOn(standing({ x: 3, z: 30 }, 5, false), {});
    await settle();
    for (let i = 0; i < 2 * FPS; i++) full.frame(0);
    const smoke = full.stageOf().smoke!;
    expect(smoke.visit).toBe(5);
    expect(smoke.clock).toBeGreaterThan(1);
    full.live.engaged = false;
    const held = smoke.clock;
    for (let i = 0; i < FPS; i++) full.frame(0);
    expect(full.stageOf().smoke!.clock).toBe(held);
    const calm = sideOn(standing({ x: -3, z: 30 }, 2, true), {});
    await settle();
    for (let i = 0; i < 2 * FPS; i++) calm.frame(0);
    expect(calm.stageOf().smoke!.visit).toBe(2);
    expect(calm.stageOf().smoke!.clock).toBeGreaterThan(0);
    expect(calm.stageOf().smoke!.clock / held).toBeLessThan(1 / 5);
  }, 60_000);

  it("begins nothing before its visit's beat, its first rattle within 0.3 s after it (none under calm), and stands at rest once it has left", async () => {
    for (const calm of [false, true]) {
      const gone = { now: false };
      const r = sideOn(standing({ x: 3, z: 30 }, 4, calm, gone), {});
      await settle();
      let hitAt = -1;
      let firstSnap = -1;
      for (let i = 0; i < 3 * FPS; i++) {
        const heard = r.heard.length;
        const snaps = r.snaps.length;
        r.frame(0);
        if (hitAt < 0 && r.heard.slice(heard).some((b) => b.kind === "hit")) hitAt = i;
        if (firstSnap < 0 && r.snaps.length > snaps) firstSnap = i;
      }
      expect(hitAt, calm ? "calm" : "full").toBeGreaterThan(0);
      if (calm) expect(firstSnap, "calm").toBe(-1);
      else {
        expect(firstSnap, "full").toBeGreaterThanOrEqual(hitAt);
        expect((firstSnap - hitAt) / FPS, "full").toBeLessThanOrEqual(0.3);
      }
      // Gone from the stage: every joint at rest, and nothing heard.
      gone.now = true;
      const heardBefore = r.snaps.length;
      for (let i = 0; i < FPS; i++) r.frame(0);
      expect(r.snaps.length).toBe(heardBefore);
      const joints = r.stageOf().joints!;
      for (const j of Object.values(joints)) expect(Math.hypot(j.yaw, j.pitch, j.roll)).toBe(0);
    }
  }, 60_000);

  it("a visit cut and the next stood in the same frame: the new figure drawn at rest and nothing heard of the old one's shake", async () => {
    for (const calm of [false]) {
      const stage = emptyStage();
      let frame = 0;
      let cutAt = -1;
      const director: SceneDirector = {
        stage,
        step: () => {
          frame++;
          if (frame === 1) {
            stage.creature = { x: 2, y: 0, z: 30, yaw: Math.PI };
            return [visitBeat(5, { x: 2, y: 9.6, z: 30 }, calm ? 0 : 0.5)];
          }
          if (frame === cutAt) {
            // Visit 5 cut, and visit 6 stood at once, elsewhere.
            stage.creature = { x: -4, y: 0, z: 18, yaw: Math.PI };
            return [{ kind: "leave", n: 5, how: "cut" }, visitBeat(6, { x: -4, y: 9.6, z: 18 }, calm ? 0 : 0.5)];
          }
          return [];
        },
        state: () => ({ phase: "shown", played: 0, visits: 5, on: 5, distance: 30, fade: 1, searching: null, how: "rule", record: [], calm }),
        next: () => undefined,
      };
      const r = sideOn(director, {});
      await settle();
      const off = (): boolean => Object.values(r.stageOf().joints ?? {}).some((j) => Math.hypot(j.yaw, j.pitch, j.roll) > 0);
      // Until visit 5's hit has come and it is shaking.
      let hit = false;
      for (let i = 0; i < 3 * FPS && !(hit && off()); i++) {
        const heard = r.heard.length;
        r.frame(0);
        if (r.heard.slice(heard).some((b) => b.kind === "hit")) hit = true;
      }
      expect(hit && off(), calm ? "calm" : "full").toBe(true);
      cutAt = frame + 1;
      const snaps = r.snaps.length;
      r.frame(0);
      expect(frame).toBe(cutAt);
      expect(off(), calm ? "calm" : "full").toBe(false);
      expect(r.snaps.length, calm ? "calm" : "full").toBe(snaps);
      // Nothing of either visit is heard until visit 6's own hit.
      for (let i = 0; i < 3 * FPS; i++) {
        const heard = r.heard.length;
        const before = r.snaps.length;
        r.frame(0);
        const hitNow = r.heard.slice(heard).some((b) => b.kind === "hit");
        if (hitNow) break;
        expect(r.snaps.length, calm ? "calm" : "full").toBe(before);
        expect(off(), calm ? "calm" : "full").toBe(false);
      }
    }
  }, 60_000);

  it("hears no snap with nothing on the stage", async () => {
    const r = sideOn(scripted({}), {});
    await settle();
    for (let i = 0; i < 10 * FPS; i++) r.frame(0);
    expect(r.snaps).toEqual([]);
  }, 60_000);
});

describe("the opening's zoom on home, through the side", () => {
  const marks = (HER_LINES[0]!.marks ?? []).map((m) => LINE_AT + m);
  const keys: BarExitKey[] = barExitScript(DOOR, HOME, [{ x: 12, y: 6, z: -17, seen: true }], marks);
  const handOver = LINE_AT + openingEnds()!;
  const zoom = openingZoom(marks, barExitStop(DOOR, HOME).pos, HOME, LINE_AT + openingEnds()!);
  const opening: ColdOpening = { keys, handOver, lineAt: LINE_AT, door: DOOR, zoom };
  /** The lens the stage asks for in each frame of a run (null: the game's own), with the run's scene time at the frame's end. */
  async function run(o: ColdOpening, pause: { at: number; frames: number } | null = null) {
    const r = sideOn(scripted({}), { opening: o, start: { x: 0, z: -0.45, yaw: Math.PI } });
    await settle();
    const lens: (number | null)[] = [];
    const paused: boolean[] = [];
    let t = 0;
    for (let i = 0; t < handOver + 4; i++) {
      const hold = pause !== null && t >= pause.at && i < Math.round(pause.at / DT) + pause.frames;
      r.live.engaged = !hold;
      r.frame(0);
      if (!hold) t += DT;
      lens.push(r.stageOf().lens ?? null);
      paused.push(hold);
    }
    return { r, lens, paused };
  }

  it("narrows from the game's lens as the look turns to home, by her line's clock, holds to the line's end, and widens back as the controls are hers", async () => {
    const { lens } = await run(opening);
    const at = (s: number): number | null => lens[Math.round(s / DT) - 1] ?? null;
    // The game's own lens before the turn to home.
    expect(lens.slice(0, Math.round(zoom.at / DT) - 2).every((l) => l === null)).toBe(true);
    // The push in, on the line's clock: the zoom's own lens at that time (within a frame's step).
    for (const s of [zoom.at + 1, (zoom.at + zoom.full) / 2, zoom.full - 0.5]) expect(Math.abs(at(s)! - zoomLensAt(zoom, s))).toBeLessThan(0.02);
    // Held at its narrowest to the line's end.
    for (let s = zoom.full + 0.1; s < handOver - 0.1; s += 0.1) expect(at(s)).toBe(ZOOM.lens);
    // Widened back after the controls are hers: over 1.5 s, then the game's own again.
    expect(at(handOver + 0.75)!).toBeGreaterThan(ZOOM.lens + 0.2);
    expect(at(handOver + 0.75)!).toBeLessThan(GAME_FOV - 0.2);
    expect(lens.slice(Math.round((handOver + ZOOM.widen + 0.1) / DT))).toEqual(lens.slice(Math.round((handOver + ZOOM.widen + 0.1) / DT)).map(() => null));
    // Never a jump: softly in and softly out.
    const drawn = lens.map((l) => l ?? GAME_FOV);
    for (let i = 1; i < drawn.length; i++) expect(Math.abs(drawn[i]! - drawn[i - 1]!), `frame ${i}`).toBeLessThan(0.02);
  });

  it("stands still through a pause, on the push and as it widens back", async () => {
    for (const s of [zoom.at + 1.5, zoom.full + 0.5]) {
      const { lens, paused } = await run(opening, { at: s, frames: 2 * FPS });
      // Every paused frame the same lens as the first.
      const held = lens.filter((_, i) => paused[i]);
      expect(held.length, `${s}`).toBeGreaterThan(FPS);
      expect(held.every((l) => l === held[0]), `${s}`).toBe(true);
      expect(held[0], `${s}`).not.toBeNull();
      // And on again from there with no jump.
      const drawn = lens.map((l) => l ?? GAME_FOV);
      for (let i = 1; i < drawn.length; i++) expect(Math.abs(drawn[i]! - drawn[i - 1]!), `${s}: frame ${i}`).toBeLessThan(0.02);
    }
  });

  it("asks for no lens of its own with no zoom: calm, or home out of sight", async () => {
    const { lens } = await run({ ...opening, zoom: null });
    expect(lens.every((l) => l === null)).toBe(true);
  });
});
