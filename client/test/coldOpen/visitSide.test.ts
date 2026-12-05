import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { WALK_SIDE } from "../../src/game.js";
import { LINE_AT, OUT, STEPS, ZOOM, barExitAt, barExitScript, barExitStop, openingZoom, widenLensAt, zoomLensAt, type BarExitKey } from "../../src/game/coldOpen/barExit.js";
import { coldSoundCues, type ColdBeat, type SceneBeat } from "../../src/game/coldOpen/coldCues.js";
import { CATCH_SWELL_MS } from "../../src/game/coldOpen/coldCatch.js";
import {
  BREATH_FRIGHTENED_PEAK, BREATH_HELD_DB, BREATH_SETTLED_PEAK, COLD_MIX, CRACKLE_PEAK, EASE_MOST_DB, LEAVE_TICK, RATTLE_GAIN, RATTLE_SUM, SUM_CEILING_DB, SUM_MARGIN_DB, SWELL_PEAK, dbGain, snapDb, swellLevel, visitVoiceDb, visitMotifLevel,
} from "../../src/game/coldOpen/coldMix.js";
import { CREATURE_LINES } from "../../src/game/coldOpen/creatureLines.js";
import { visitLines } from "../../src/game/coldOpen/herVoice.js";
import { DOOR_LEAF_HEIGHT, FRAME_MAX, MURMUR_LEVEL, MURMUR_VOICES, RATTLE_LEAD, SEEN_LINGER, createColdOpenSide, type SceneDirector } from "../../src/game/coldOpen/coldSide.js";
import { RATTLES_A_SPAN, RATTLE_SPAN, TICK } from "../../src/game/coldOpen/twitch.js";
import { OVER_AT, OVER_FROM, WORDS_FROM, creatureTable, creatureVoiced, herParts, openingEnds, visitSeconds } from "../../src/game/coldOpen/herVoice.js";
import type { ColdDoor, ColdOpening } from "../../src/game/coldOpen/coldWorld.js";
import { DIRECTOR, emptyStage, pinholeView, type Stage } from "../../src/game/coldOpen/director.js";
import { HER_LINES, HER_MANIFEST } from "../../src/game/coldOpen/herLines.js";
import { aimAt, type LookTarget } from "../../src/game/coldOpen/lookSteer.js";
import { CALM_TURN, SCREAM_HEARD, VISITS, createVisits, type VisitBeat } from "../../src/game/coldOpen/visits.js";
import { skylineOf } from "../../src/game/coldOpen/skyline.js";
import { newRide } from "../../src/sim/car/rules.js";
import { newNeeds } from "../../src/sim/needs/needs.js";
import { newInside } from "../../src/sim/inside/rooms.js";
import type { WalkState, Walker } from "../../src/sim.js";
import { TITLE_LOOK } from "../../src/titleLook.js";
import { flashChoice } from "../../src/game/flashing.js";
import { fixtureTown } from "./fixtureTown.js";

/**
 * The scene wired, through its side: she steps out of the bar and looks about as she speaks, the controls hers only once her line ends;
 * each visit turns the view to the creature's head and stops her feet, the creature's voice as the turn reaches it, what was under way cut
 * first and her reaction as its line ends; the picture's distortion's gate held open while it is in the frame; the last holds the view on
 * it into the catch; under the calm choice the view is turned only to a visit that can stand nowhere in the frame. The engine is stood in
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
/** The creature's files ring on after their peak at this share of it, as its room does. */
const RING = 0.3;

function voiceBuffer(seconds: number, peak: number, ring = 0): AudioBuffer {
  const data = new Float32Array(Math.round(seconds * 100));
  data[Math.floor(data.length / 2)] = peak;
  for (let i = Math.floor(data.length / 2) + 1; i < data.length; i++) data[i] = peak * ring;
  return { numberOfChannels: 1, length: data.length, sampleRate: 100, duration: seconds, getChannelData: () => data } as unknown as AudioBuffer;
}

/**
 * The side on a host that stands in for the engine's: the input's sampler (its look, set by `setLook`, moved by the mouse), the HUD, the
 * scene's sound (its beats, her voice and the bar's), and a camera at her eye facing her look. `scene` is what steps the scene.
 */
function sideOn(director: SceneDirector, opts: { opening?: ColdOpening | null; peak?: number; start?: { x: number; z: number; yaw: number }; scare?: (deps: unknown) => unknown; party?: () => boolean; tier?: string } = {}) {
  const log: Log = [];
  /** The joints' snaps as the side asks the scene's sound for them: their level, where they are heard, how long after now, and the frame. */
  const snaps: { level: number; pan: number; after: number; frame: number }[] = [];
  const live = { engaged: true, suppressed: false };
  /** The input's own look, as the engine's sampler keeps it: what a sample reads, and what the mouse moves. */
  const sampler = { yaw: opts.start?.yaw ?? 0, pitch: 0 };
  const start = opts.start ?? { x: 0, z: 0, yaw: 0 };
  const me: Walker = { id: 1, pos: { x: start.x, y: 0.9, z: start.z }, vel: { x: 0, y: 0, z: 0 }, yaw: start.yaw, pitch: 0, grounded: true, lastProcessedInput: 0, ride: newRide(), needs: newNeeds(), inside: newInside(), order: { item: -1, ticks: 0 }, key: false };
  const eye = (): { x: number; y: number; z: number } => ({ x: me.pos.x, y: EYE, z: me.pos.z });
  const looks: LookTarget[] = [];
  const no = (): void => undefined;
  const host = {
    base: { hour: 18, weather: TITLE_LOOK.weather }, appliedHour: 18, appliedWeather: TITLE_LOOK.weather, debugOn: false, seed: 1, tier: opts.tier ?? "medium",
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
    hud: {
      setPrompt: no, setMap: no, setLampKind: no, setReveal: no, setSpeech: no, setDark: no, flash: no,
      setHeard: (w: string | null) => void log.push(`caption ${w === null ? "none" : w.slice(0, 12)}`),
      setHeardThey: (w: string | null) => void log.push(`theirs ${w === null ? "none" : w.slice(0, 12)}`),
    },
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
      coldBeat: (b: ColdBeat) => void log.push(b.kind === "voice" ? `voice ${b.n}` : `beat ${b.kind}`),
      coldMix: () => ({ ...COLD_MIX }), coldMaster: () => null, coldEnd: no, coldZip: no,
      coldSwell: () => void log.push("swell"),
      coldHoldBreath: (seconds: number) => void log.push(`holdBreath ${seconds.toFixed(3)}`),
      coldSnap: (level: number, pan: number, after = 0) => void snaps.push({ level, pan, after, frame: tick }),
      // The creature's own voice, on the scene's bus: logged as speech is (its buffers three seconds long tell it from hers).
      coldVoice: (b: AudioBuffer, level: number) => void log.push(`speak ${b.duration} ${level}`),
      coldVoiceTo: (level: number) => void log.push(`voiceTo ${level}`),
      coldVoiceCut: () => void log.push("cutVoice"),
    },
  };
  const heard: ColdBeat[] = [];
  const buffers = HER_LINES.map((l, i) => voiceBuffer(i === 0 ? 12 : 2, i === 7 ? (opts.peak ?? 1) : (opts.peak ?? 0.9)));
  /** The creature's, three seconds each (as speech they are told from hers by it), peaking as hers. */
  const creature = CREATURE_LINES.map(() => voiceBuffer(3, opts.peak ?? 0.9, RING));
  // The opening cut at its parts, as `loadHerLines` cuts it.
  const parts = (herParts() ?? []).map((p) => voiceBuffer(p.seconds, 0.9));
  const hooks = { catchBegun: no, end: no, endBare: no, party: opts.party ?? (() => false), started: no, stopped: no };
  const side = createColdOpenSide(host as never, WALK_SIDE, hooks, {
    director: () => director,
    listeners: [(b) => void heard.push(b), coldSoundCues(host.ambient as never, null)],
    ...(opts.opening === undefined ? {} : { opening: () => opts.opening ?? null }),
    voice: () => Promise.resolve({ lines: buffers, parts, creature }),
    ...(opts.scare === undefined ? {} : { scare: opts.scare as never }),
  }, () => () => undefined);
  let tick = 0;
  const state = (): WalkState => ({ tick, players: new Map([[1, me]]), nextEntityId: 2, rngSeed: 1, cars: [], clockShift: 0 });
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
  return { side, log, live, sampler, me, eye, looks, heard, frame, last: () => lastCmd, stageOf: () => director.stage, snaps };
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
  /** The frames the creature's line runs, from its beat to her reaction (its played length). */
  const voiceFrames = (n: number): number => creatureTable()[n - 1]!.seconds * FPS;

  it("turns the view to its head over its turn and stops her feet for it; the creature's voice on the frame that look is drawn, her reaction as its line ends", async () => {
    const r = sideOn(scripted({ 3: [visitBeat(1, head, 0.5)] }));
    await settle();
    r.frame();
    r.frame();
    // The visit's frame: the turn begins, her feet stop.
    let cmd = r.frame();
    expect([cmd.moveX, cmd.moveZ]).toEqual([0, 1]);
    const turnFrames = Math.round(0.5 * FPS);
    // The turn reaches the head in the look written on its last frame; that look is drawn on the next frame, with the voice.
    const reachFrame = 3 + turnFrames - 1;
    const voiceFrame = reachFrame + 1;
    let drawn: InputCommand | null = null;
    for (let i = 4; i <= voiceFrame; i++) {
      cmd = r.frame(0.3);
      if (i === voiceFrame) drawn = cmd;
      expect([cmd.moveX, cmd.moveZ], `frame ${i}`).toEqual([0, 0]);
    }
    const f = frames(r.log);
    const at = f.findIndex((x) => x.includes("voice 1"));
    expect(at + 1).toBe(voiceFrame);
    const aim = aimAt(r.eye(), head);
    // The command of the voice's frame, what the camera draws it with, is on the head.
    expect(angle(drawn!.yaw, aim.yaw)).toBeLessThan(1e-6);
    expect(drawn!.pitch).toBeCloseTo(aim.pitch, 6);
    // She holds her breath from the visit's coming, for its turn, a frame, the creature's line and hers.
    expect(f[2]!.find((l) => l.startsWith("holdBreath"))).toBe(`holdBreath ${(0.5 + 0.1 + visitSeconds(1)).toFixed(3)}`);
    // The creature's line in that frame, after the beat; hers not yet.
    const inVoice = f[at]!;
    expect(inVoice.indexOf("voice 1")).toBeLessThan(inVoice.findIndex((l) => l.startsWith("speak 3")));
    expect(inVoice.some((l) => l.startsWith("speak 2"))).toBe(false);
    // Then the controls: her feet hers, the look hers from where the turn left it, the mouse moved during the turn not kept.
    cmd = r.frame(0);
    expect(cmd.moveZ).toBe(1);
    expect(angle(cmd.yaw, aim.yaw)).toBeLessThan(1e-6);
    // Her reaction as the creature's line ends, and not before.
    for (let i = 0; i < voiceFrames(1) + 5; i++) r.frame(0);
    const g = frames(r.log);
    const hers = g.findIndex((x) => x.some((l) => l.startsWith("speak 2")));
    expect(Math.abs(hers - at - voiceFrames(1))).toBeLessThanOrEqual(2);
  });

  it("mouse movement during a turn is dropped, not banked", async () => {
    const r = sideOn(scripted({ 2: [visitBeat(2, head, 1)] }));
    await settle();
    r.frame();
    // The mouse pushed hard every frame of the turn (and on the frame the voice comes with: the look the turn left is still the scene's).
    for (let i = 0; i < FPS + 1; i++) r.frame(0.25);
    const aim = aimAt(r.eye(), head);
    // The turn is over: what the player now has is the head, not the head and a turn's worth of mouse.
    expect(angle(r.sampler.yaw, aim.yaw)).toBeLessThan(1e-6);
    // From here the mouse is the player's again.
    expect(angle(r.frame(0.1).yaw, aim.yaw + 0.1)).toBeLessThan(1e-6);
  });

  it("cuts what is still sounding, then the next visit's voice, in the same frame, and the cut line's caption goes with it (end to end through the side)", async () => {
    // Visit 5's voices still under way when visit 6's turn ends: its creature's line, then (later) hers.
    for (const late of [40, Math.round(voiceFrames(5)) + 40]) {
      const r = sideOn(scripted({ 2: [visitBeat(5, head, 0.6)], [late]: [visitBeat(6, { x: -20, y: 9.6, z: 30 }, 0.5)] }));
      await settle();
      for (let i = 0; i < late + 60; i++) r.frame();
      const f = frames(r.log);
      const second = f.findIndex((x) => x.includes("voice 6"));
      expect(second, `${late}`).toBeGreaterThan(0);
      const inFrame = f[second]!;
      const cut = inFrame.indexOf("cutSpeech");
      const gone = inFrame.findIndex((l) => l === "caption none" || l === "theirs none");
      const voice = inFrame.indexOf("voice 6");
      // In one frame: the line cut, its caption down, then the voice beat, then the creature's next line.
      expect(cut, `${late}`).toBeGreaterThanOrEqual(0);
      expect(gone, `${late}`).toBeGreaterThan(cut);
      expect(voice, `${late}`).toBeGreaterThan(gone);
      expect(inFrame.findIndex((l) => l.startsWith("speak 3")), `${late}`).toBeGreaterThan(voice);
      // Visit 5's line was under way, its caption up, until then.
      expect(f.slice(0, second).flat().filter((l) => (l.startsWith("caption ") || l.startsWith("theirs ")) && l !== "caption none" && l !== "theirs none").length, `${late}`).toBeGreaterThan(0);
    }
  });

  it("speaks the creature's line and her reaction so that each, with what sounds with it (her held breath, the motif at visits 1 to 4, the rattle, the tick of a figure leaving, the build from visit 6 and under the last's hold the swell, and from visit 5 the other voice), sums under -1 dBFS at their peaks, with room", async () => {
    // The breaths' and the swell's renders, at 48 and 44.1 kHz.
    const pins = JSON.parse(readFileSync(new URL("./pins/scene.json", import.meta.url), "utf8")) as Record<string, { left: { peak: number }; right: { peak: number } }>;
    const pinned = (name: string): number => Math.max(...[48_000, 44_100].map((rate) => Math.max(pins[`${name} ${rate}`]!.left.peak, pins[`${name} ${rate}`]!.right.peak)));
    expect(BREATH_FRIGHTENED_PEAK).toBeGreaterThanOrEqual(pinned("breathFrightened"));
    expect(BREATH_SETTLED_PEAK).toBeGreaterThanOrEqual(pinned("breathSettled"));
    expect(SWELL_PEAK).toBeGreaterThanOrEqual(pinned("swell"));
    const ceiling = dbGain(SUM_CEILING_DB - SUM_MARGIN_DB);
    const scream: number[] = [];
    for (let n = 1; n <= 7; n++) {
      // Files that peak at full scale: the worst there could be. The last with its hold, the swell rising under it.
      const turn = n === 7 ? VISITS[6]!.turn : 0;
      const beats: SceneBeat[] = n === 7 ? [visitBeat(n, head, turn), { kind: "hold", head }] : [visitBeat(n, head, 0)];
      const r = sideOn(scripted({ 2: beats }), { peak: 1 });
      await settle();
      for (let i = 0; i < 10 * FPS && !r.log.some((l) => l.startsWith("speak 2")); i++) r.frame();
      const held = r.log.find((l) => l.startsWith("holdBreath"))!;
      const theirs = r.log.find((l) => l.startsWith("speak 3"))!;
      const hers = r.log.find((l) => l.startsWith("speak 2"))!;
      const ducked = r.log.find((l) => l.startsWith("voiceTo"));
      const voiceLevelSaid = Number(theirs.split(" ")[2]);
      const herLevelSaid = Number(hers.split(" ")[2]);
      // From the hold's start (frame 2): when each begins.
      const f = frames(r.log);
      const voiceAt = (f.findIndex((x) => x.includes(theirs)) + 1 - 2) * DT;
      const herAt = (f.findIndex((x) => x.includes(hers)) + 1 - 2) * DT;
      const voiceEnd = voiceAt + creatureTable()[n - 1]!.seconds;
      // Hers as the creature's line ends at visits 1 to 4; at 5 and 6, `OVER_AT` after the beat, over its line; at the last, as its
      // spoken words end.
      if (n < OVER_FROM) expect(herAt, `visit ${n}`).toBeGreaterThanOrEqual(voiceEnd - DT - 1e-9);
      else if (n < WORDS_FROM) expect(Math.abs(herAt - voiceAt - OVER_AT), `visit ${n}`).toBeLessThanOrEqual(2 * DT);
      else expect(Math.abs(herAt - voiceAt - creatureVoiced()[n - 1]!), `visit ${n}`).toBeLessThanOrEqual(2 * DT);
      // The creature's line never brought more than 10 dB under its own level.
      if (ducked !== undefined) expect(Number(ducked.split(" ")[1]), `visit ${n}`).toBeGreaterThanOrEqual(voiceLevelSaid * dbGain(EASE_MOST_DB) - 1e-12);
      const motif = n <= 4 ? visitMotifLevel(n, COLD_MIX) * dbGain([-8.11, -7.05, -5.31, -3.57][n - 1]!) : 0;
      // Her breath held through it all (from the visit's coming past both ends), at its loudest: its sprint's lift, both loops.
      expect(Number(held.split(" ")[1]), `visit ${n}`).toBeGreaterThanOrEqual(voiceAt + visitSeconds(n) - 1e-9);
      const breath = (pinned("breathFrightened") * dbGain(COLD_MIX.breathFrightened) + pinned("breathSettled") * dbGain(COLD_MIX.breathSettled)) * dbGain(COLD_MIX.breathSprint + BREATH_HELD_DB);
      // The swell at its loudest over each, from the hold's start; nothing of either sounds past the catch.
      const end = (t: number): number => Math.min(t, VISITS[6]!.seen);
      const swellBy = (t: number): number => (n === 7 ? pinned("swell") * swellLevel(end(t), null, COLD_MIX) : 0);
      // The build's frames under the last's hold (from visit 6, whose voices may still sound as the hold begins).
      const build = n >= 6 ? dbGain(COLD_MIX.burst) : 0;
      // The creature's rattle at its loudest, and the tick of static a figure leaves with.
      const rattle = RATTLE_SUM * dbGain(snapDb(n, COLD_MIX));
      const tick = LEAVE_TICK * dbGain(COLD_MIX.crackle) * CRACKLE_PEAK;
      // Over her, the creature's line as brought down for her, from her first sound to its own played end: these files' loudest is 1.5 s
      // in, then their ring (`RING` of it); at 7 its line ends with its words, before her first sound.
      const theirNow = ducked === undefined ? voiceLevelSaid : Number(ducked.split(" ")[1]);
      const herSound = herAt + HER_MANIFEST[n]!.lead - voiceAt;
      const theirEnd = creatureTable()[n - 1]!.seconds;
      const share = n < OVER_FROM || herSound >= theirEnd ? 0 : herSound < 1.5 ? 1 : RING;
      const under = theirNow * share;
      if (n === 7) expect(share, "the last's line ends before her first sound").toBe(0);
      const voiceSum = voiceLevelSaid * 1 + motif + breath + swellBy(voiceEnd) + build + rattle + tick;
      const herSum = herLevelSaid * 1 + under + motif + breath + swellBy(herAt + HER_MANIFEST[n]!.seconds) + build + rattle + tick;
      expect(voiceSum, `visit ${n}: the creature's`).toBeLessThanOrEqual(ceiling + 1e-9);
      expect(herSum, `visit ${n}: hers`).toBeLessThanOrEqual(ceiling + 1e-9);
      // The creature's at its visit's peak, or under it where the sum asks.
      expect(voiceLevelSaid, `visit ${n}`).toBeLessThanOrEqual(dbGain(visitVoiceDb(n, COLD_MIX)) + 1e-9);
      expect(voiceLevelSaid, `visit ${n}`).toBeGreaterThanOrEqual(dbGain(visitVoiceDb(n, COLD_MIX) - 6));
      expect(herLevelSaid, `visit ${n}`).toBeGreaterThan(0.2);
      if (n === 7) scream.push(herLevelSaid);
    }
    expect([SUM_CEILING_DB, SUM_MARGIN_DB]).toEqual([-1, 0.5]);
    expect(visitVoiceDb(7, COLD_MIX)).toBe(-5);
    // Visit 7: both heard: its words at its level, and her scream after them, before the catch.
    for (const l of scream) expect(l).toBeGreaterThan(0.3);
    expect(VISITS[6]!.turn + creatureVoiced()[6]! + 0.9).toBeLessThan(VISITS[6]!.seen);
  });
});

describe("the two captions, through the side", () => {
  it("shows the creature's caption on its own line over hers at visits 5 to 7, each up for its own line's length", async () => {
    for (let n = 5; n <= 7; n++) {
      const r = sideOn(scripted({ 2: [visitBeat(n, { x: 30, y: 9.6, z: 40 }, 0)] }));
      await settle();
      const on: { theirs: number[]; hers: number[] } = { theirs: [], hers: [] };
      for (let i = 1; i <= 8 * FPS; i++) {
        const before = r.log.length;
        r.frame();
        for (const l of r.log.slice(before)) {
          if (l.startsWith("theirs ")) on.theirs.push(l === "theirs none" ? -i : i);
          if (l.startsWith("caption ")) on.hers.push(l === "caption none" ? -i : i);
        }
      }
      const [theirs, hers] = visitLines(n);
      const span = (k: number[]): number => (Math.abs(k.find((x) => x < 0) ?? 0) - (k.find((x) => x > 0) ?? 0)) * DT;
      expect(Math.abs(span(on.theirs) - (theirs!.seconds - theirs!.lead)), `visit ${n}`).toBeLessThanOrEqual(3 * DT);
      expect(Math.abs(span(on.hers) - (hers!.seconds - hers!.lead - hers!.tail)), `visit ${n}`).toBeLessThanOrEqual(3 * DT);
    }
  }, 60_000);
});

describe("the calm last out of the frame, through the side", () => {
  it("holds it until its words and a second of her scream are heard: its turn, its line, then her scream, then the catch", async () => {
    // Facing a tall wall 3 m off: under calm the last can only stand out of the frame, and the view is turned to it over 2 s. The scene
    // starts a second before the last (visits 1 to 6 past), so no turn to an earlier visit has carried the view off the wall.
    const town = fixtureTown(skylineOf([{ x: 320, z: 100 + 3 + 5, ux: 1, uz: 0, hu: 60, hv: 5, top: 60 }]));
    const stage = emptyStage();
    const visits = createVisits(town, { calm: true, stage, lastWords: creatureVoiced()[6]!, startAt: VISITS[6]!.at - 1 });
    const r = sideOn(visits, { start: { x: 320, z: 100, yaw: 0 } });
    await settle();
    let turn = -1;
    let theirs = -1;
    let hers = -1;
    let caughtAt = -1;
    for (let i = 1; i <= 100 * FPS && caughtAt < 0; i++) {
      const before = r.log.length;
      const seen = r.heard.length;
      r.frame(0);
      for (const b of r.heard.slice(seen)) {
        if (b.kind === "visit" && b.n === 7) turn = b.turn;
        if (b.kind === "voice" && b.n === 7) theirs = i * DT;
        if (b.kind === "catch") caughtAt = i * DT;
      }
      if (theirs > 0 && hers < 0 && r.log.slice(before).some((l) => l.startsWith("speak 2 "))) hers = i * DT;
    }
    expect(turn).toBe(CALM_TURN);
    expect(theirs).toBeGreaterThan(0);
    expect(hers).toBeGreaterThan(theirs);
    // Its words heard to their end before hers, and a second of her scream before the catch.
    expect(hers - theirs).toBeGreaterThanOrEqual(creatureVoiced()[6]! - 2 * DT);
    expect(caughtAt - hers).toBeGreaterThanOrEqual(SCREAM_HEARD - 1e-9);
  }, 120_000);
});

describe("a calm visit 1 to 6 out of the frame, through the side", () => {
  it("is turned to over 2 s with her feet stopped, its voice as the turn reaches its head, her reaction as its line ends, and stays while in the frame", async () => {
    // Facing a tall wall 3 m off: under calm the first visit can only stand out of the frame.
    const town = fixtureTown(skylineOf([{ x: 320, z: 100 + 3 + 5, ux: 1, uz: 0, hu: 60, hv: 5, top: 60 }]));
    const stage = emptyStage();
    const visits = createVisits(town, { calm: true, stage });
    const r = sideOn(visits, { start: { x: 320, z: 100, yaw: 0 } });
    await settle();
    let beat: Extract<VisitBeat, { kind: "visit" }> | null = null;
    let cameAt = -1;
    let theirs = -1;
    let hers = -1;
    for (let i = 1; i <= 40 * FPS && hers < 0; i++) {
      const before = r.log.length;
      const seen = r.heard.length;
      const cmd = r.frame(0);
      for (const b of r.heard.slice(seen)) {
        if (b.kind === "visit" && b.n === 1) {
          beat = b as Extract<VisitBeat, { kind: "visit" }>;
          cameAt = i * DT;
        }
        if (b.kind === "voice" && b.n === 1) theirs = i * DT;
      }
      // Her feet stopped from its coming until its voice.
      if (cameAt > 0 && theirs < 0 && i * DT > cameAt) expect([cmd.moveX, cmd.moveZ], `${(i * DT).toFixed(2)} s`).toEqual([0, 0]);
      if (theirs > 0 && hers < 0 && r.log.slice(before).some((l) => l.startsWith("speak 2 "))) hers = i * DT;
    }
    expect(beat).not.toBeNull();
    expect(beat!.turn).toBe(CALM_TURN);
    // Out of the frame she had as it came.
    expect(pinholeView({ x: 320, y: EYE, z: 100 }, 0, 0, GAME_FOV, ASPECT).inFrame(beat!.head.x, beat!.head.y, beat!.head.z, 0)).toBe(false);
    // Its voice on the frame after the turn's last.
    expect(theirs - cameAt).toBeGreaterThanOrEqual(CALM_TURN - 1e-9);
    expect(theirs - cameAt).toBeLessThanOrEqual(CALM_TURN + 3 * DT + 1e-9);
    // The view on its head as its voice comes: the look written is the aim at it.
    const aim = aimAt({ x: 320, y: EYE, z: 100 }, beat!.head);
    expect(angle(r.me.yaw, aim.yaw)).toBeLessThan(0.02);
    // Her reaction once its line has ended, and the figure still on the stage, in the frame.
    expect(hers).toBeGreaterThan(theirs);
    expect(r.stageOf().figure).toBe(1);
    expect(r.stageOf().inView).toBe(true);
  }, 120_000);
});

describe("her reactions through the walk, through the side", () => {
  it("each of her reactions is heard for at least a second before anything cuts it, and the last's scream before the catch, with the visits as the scene makes them", async () => {
    const stage = emptyStage();
    const visits = createVisits(fixtureTown(), { stage });
    const r = sideOn(visits, { start: { x: 320, z: 100, yaw: 0 } });
    await settle();
    /** Each of her reactions (2 s files in the harness, hers by length), and when the next cut or the catch came. */
    const hers: number[] = [];
    const cuts: number[] = [];
    let caughtAt = -1;
    for (let i = 1; i <= 100 * FPS && caughtAt < 0; i++) {
      const before = r.log.length;
      const seen = r.heard.length;
      r.frame(0);
      for (const l of r.log.slice(before)) {
        if (l.startsWith("speak 2 ")) hers.push(i * DT);
        if (l === "cutSpeech") cuts.push(i * DT);
      }
      if (r.heard.slice(seen).some((b) => b.kind === "catch")) caughtAt = i * DT;
    }
    expect(caughtAt).toBeGreaterThan(0);
    expect(hers).toHaveLength(7);
    for (const [k, at] of hers.entries()) {
      const cut = Math.min(...cuts.filter((c) => c > at + 1e-9), caughtAt);
      // The last's scream waits for the creature's words, and the catch cuts it about a second on.
      expect(cut - at, `her reaction to visit ${k + 1}`).toBeGreaterThanOrEqual(k === 6 ? 0.9 : 1 - 1e-9);
    }
  }, 60_000);
});

describe("the picture's distortion's gate, through the side", () => {
  /** A scene whose figure stands on the stage from frame 2 (visit `n`), in the frame while `inView.now`. */
  const visitOn = (n: number, inView: { now: boolean }): SceneDirector => {
    const stage = emptyStage();
    let frame = 0;
    const figure = { x: 3, y: 0, z: 30, yaw: Math.PI };
    return {
      stage,
      step: () => {
        frame++;
        if (frame < 2) return [];
        stage.creature = figure;
        stage.figure = n;
        stage.inView = inView.now;
        return frame === 2 ? [visitBeat(n, { x: 3, y: 9.6, z: 30 }, 0)] : [];
      },
      state: () => ({ phase: "shown", played: 0, visits: n, on: n, distance: 30, fade: 1, searching: null, how: "rule", record: [], calm: false }),
      next: () => undefined,
    };
  };
  const scareThat = (told: string[]) => () => ({
    calm: false,
    anchor: (name: string) => void told.push(`anchor ${name}`),
    expect: () => undefined,
    gate: (name: string, open: boolean) => void told.push(`gate ${name} ${open}`),
    prime: () => void told.push("prime"),
    step: () => undefined, dispose: () => undefined, trace: () => undefined, picture: () => null, endsIn: () => null,
    readout: () => ({ section: null, frame: null, ready: true, decoded: 0, frames: 0, pictureLit: null }),
    whenOver: () => () => undefined, afterEnd: () => null,
  });

  it("anchors each of visits 1 to 6's distortion as it comes (the last's comes with its hold), and holds the gate open while the figure is in the frame, shut a moment after it leaves", async () => {
    const told: string[] = [];
    const inView = { now: true };
    const r = sideOn(visitOn(3, inView), { scare: scareThat(told) });
    await settle();
    r.frame();
    r.frame();
    expect(told).toContain("anchor visit3");
    expect(told.filter((t) => t.startsWith("gate"))).toEqual(["gate seen true"]);
    for (let i = 0; i < FPS; i++) r.frame();
    expect(told.filter((t) => t.startsWith("gate"))).toEqual(["gate seen true"]);
    // Out of the frame: shut once `SEEN_LINGER` of play has passed, not before.
    inView.now = false;
    let shutAt = -1;
    for (let i = 0; i < 2 * FPS && shutAt < 0; i++) {
      r.frame();
      if (told.at(-1) === "gate seen false") shutAt = (i + 1) * DT;
    }
    expect(SEEN_LINGER).toBeGreaterThanOrEqual(0.3);
    expect(Math.abs(shutAt - SEEN_LINGER)).toBeLessThanOrEqual(DT + 1e-9);
    // Back in the frame: open again at once.
    inView.now = true;
    r.frame();
    expect(told.at(-1)).toBe("gate seen true");
    // Never more than three opens in any second, however the figure crosses the frame's edge.
    const flick = { now: true };
    const said: string[] = [];
    const s = sideOn(visitOn(4, flick), { scare: scareThat(said) });
    await settle();
    for (let i = 0; i < 4 * FPS; i++) {
      flick.now = i % 4 < 2;
      s.frame();
    }
    expect(said.filter((t) => t === "gate seen true").length).toBe(1);
    expect(told.filter((t) => t.startsWith("anchor visit7"))).toEqual([]);
  });

  it("asks the scare for the picture's frames from each visit's coming (its turn's start), before its figure is in the frame", async () => {
    const told: string[] = [];
    const inView = { now: false };
    const r = sideOn(visitOn(2, inView), { scare: scareThat(told) });
    await settle();
    r.frame();
    expect(told).not.toContain("prime");
    r.frame();
    // The visit's frame: primed, and the gate not yet open (the figure out of the frame).
    expect(told).toContain("prime");
    expect(told.filter((t) => t.startsWith("gate"))).toEqual([]);
  });

  it("shuts the gate as the catch begins: from the catch on, nothing of the distortion", async () => {
    const told: string[] = [];
    const stage = emptyStage();
    let frame = 0;
    const figure = { x: 3, y: 0, z: 8, yaw: Math.PI };
    const head = { x: 3, y: 9.6, z: 8 };
    const director: SceneDirector = {
      stage,
      step: () => {
        frame++;
        stage.creature = figure;
        stage.figure = 7;
        stage.inView = true;
        if (frame === 1) return [visitBeat(7, head, 0), { kind: "hold", head }];
        if (frame === 30) return [{ kind: "catch", x: head.x, z: head.z }];
        return [];
      },
      state: () => ({ phase: "hold", played: 0, visits: 7, on: 7, distance: 8, fade: 1, searching: null, how: "rule", record: [], calm: false }),
      next: () => undefined,
    };
    const r = sideOn(director, { scare: scareThat(told) });
    await settle();
    for (let i = 0; i < 29; i++) r.frame();
    expect(told.filter((t) => t.startsWith("gate"))).toEqual(["gate seen true"]);
    r.frame();
    expect(told.filter((t) => t.startsWith("gate"))).toEqual(["gate seen true", "gate seen false"]);
    for (let i = 0; i < 30; i++) r.frame();
    expect(told.filter((t) => t.startsWith("gate"))).toEqual(["gate seen true", "gate seen false"]);
  });

  it("stops the picture's frames being asked for at the catch, where the last's gate never opened (its figure out of the frame from its coming to the catch)", async () => {
    const told: string[] = [];
    const stage = emptyStage();
    let frame = 0;
    const head = { x: 3, y: 9.6, z: -8 };
    const director: SceneDirector = {
      stage,
      step: () => {
        frame++;
        stage.creature = { x: 3, y: 0, z: -8, yaw: 0 };
        stage.figure = 7;
        stage.inView = false;
        if (frame === 1) return [visitBeat(7, head, 0), { kind: "hold", head }];
        if (frame === 30) return [{ kind: "catch", x: head.x, z: head.z }];
        return [];
      },
      state: () => ({ phase: "hold", played: 0, visits: 7, on: 7, distance: 8, fade: 1, searching: null, how: "rule", record: [], calm: false }),
      next: () => undefined,
    };
    // The scare's asking as the side drives it: from a visit's coming (`prime`) until its gate is shut.
    let asking = false;
    const scare = () => ({
      ...scareThat(told)(),
      prime: () => void (asking = true),
      gate: (name: string, open: boolean) => {
        told.push(`gate ${name} ${open}`);
        if (!open) asking = false;
      },
    });
    const r = sideOn(director, { scare });
    await settle();
    for (let i = 0; i < 29; i++) r.frame();
    expect(asking).toBe(true);
    expect(told.filter((t) => t.startsWith("gate"))).toEqual([]);
    r.frame();
    expect(asking).toBe(false);
    for (let i = 0; i < 30; i++) r.frame();
    expect(asking).toBe(false);
    expect(told.filter((t) => t === "gate seen true")).toEqual([]);
  });

  it("anchors a visit's distortion as its figure is stood, not as it comes while the one before still stands", async () => {
    const told: string[] = [];
    const stage = emptyStage();
    let frame = 0;
    const director: SceneDirector = {
      stage,
      step: () => {
        frame++;
        if (frame === 1) {
          stage.creature = { x: 3, y: 0, z: 30, yaw: Math.PI };
          stage.figure = 3;
          stage.inView = true;
          return [visitBeat(3, { x: 3, y: 9.6, z: 30 }, 0)];
        }
        // Visit 4 comes while 3 still stands; it is stood ten frames on.
        if (frame === 20) return [visitBeat(4, { x: -6, y: 9.6, z: 20 }, 0.6)];
        if (frame === 30) {
          stage.creature = { x: -6, y: 0, z: 20, yaw: Math.PI };
          stage.figure = 4;
          return [{ kind: "leave", n: 3, how: "cut" }];
        }
        return [];
      },
      state: () => ({ phase: "shown", played: 0, visits: 4, on: 3, distance: 30, fade: 1, searching: null, how: "rule", record: [], calm: false }),
      next: () => undefined,
    };
    const r = sideOn(director, { scare: scareThat(told) });
    await settle();
    const at = (): number[] => told.flatMap((t, k) => (t.startsWith("anchor visit") ? [k] : []));
    for (let i = 0; i < 25; i++) r.frame();
    expect(told.filter((t) => t.startsWith("anchor visit"))).toEqual(["anchor visit3"]);
    for (let i = 0; i < 10; i++) r.frame();
    expect(told.filter((t) => t.startsWith("anchor visit"))).toEqual(["anchor visit3", "anchor visit4"]);
    void at;
  });

  it("asks the scare to split the picture only on a Chromium-based browser above the low tier", async () => {
    const asked = async (nav: unknown, tier?: string): Promise<boolean> => {
      vi.stubGlobal("navigator", nav);
      try {
        let split: boolean | undefined;
        const r = sideOn(scripted({}), { scare: (deps) => ((split = (deps as { split: boolean }).split), scareThat([])()), ...(tier === undefined ? {} : { tier }) });
        await settle();
        r.frame();
        return split === true;
      } finally {
        vi.unstubAllGlobals();
      }
    };
    const chromium = { userAgentData: { brands: [{ brand: "Chromium", version: "130" }] } };
    expect(await asked(chromium)).toBe(true);
    expect(await asked(chromium, "low")).toBe(false);
    expect(await asked({ userAgent: "Safari" })).toBe(false);
    expect(await asked({ userAgent: "Firefox" })).toBe(false);
  });

  it("reads calm once, as the scene starts, for the scare it makes: a change during the walk is not taken", async () => {
    flashChoice.choose(true);
    let calm: (() => boolean) | null = null;
    const r = sideOn(scripted({}), { scare: (deps) => ((calm = (deps as { calm: () => boolean }).calm), scareThat([])()) });
    try {
      await settle();
      flashChoice.choose(false);
      r.frame();
      expect(calm).not.toBeNull();
      expect(calm!()).toBe(true);
    } finally {
      flashChoice.choose(false);
    }
  });

  it("keeps the old figure's shake and smoke until it goes: a next visit's turn neither stills it nor grows its smoke", async () => {
    const stage = emptyStage();
    let frame = 0;
    let swapAt = Infinity;
    const old = { x: 3, y: 0, z: 30, yaw: Math.PI };
    const next = { x: -6, y: 0, z: 20, yaw: Math.PI };
    const director: SceneDirector = {
      stage,
      step: () => {
        frame++;
        if (frame === 1) {
          stage.creature = old;
          stage.figure = 4;
          return [visitBeat(4, { x: 3, y: 9.6, z: 30 }, 0)];
        }
        if (frame === 3 * FPS) return [visitBeat(5, { x: -6, y: 9.6, z: 20 }, 0.6)];
        if (frame === swapAt) {
          stage.creature = next;
          stage.figure = 5;
          return [{ kind: "leave", n: 4, how: "cut" }];
        }
        return [];
      },
      state: () => ({ phase: "shown", played: 0, visits: 5, on: 4, distance: 30, fade: 1, searching: null, how: "rule", record: [], calm: false }),
      next: () => undefined,
    };
    const r = sideOn(director, {});
    await settle();
    for (let i = 0; i < 3 * FPS; i++) r.frame();
    const before = r.snaps.length;
    // Visit 5's turn: the old one still on the stage, still shaking, its smoke its own.
    for (let i = 0; i < 0.5 * FPS; i++) r.frame();
    expect(r.snaps.length).toBeGreaterThan(before);
    expect(r.stageOf().smoke!.visit).toBe(4);
    // It goes, the new one stood: at rest until its own voice, its smoke the new visit's.
    swapAt = frame + 1;
    r.frame();
    expect(r.stageOf().smoke!.visit).toBe(5);
    expect(Object.values(r.stageOf().joints ?? {}).every((j) => Math.hypot(j.yaw, j.pitch, j.roll) === 0)).toBe(true);
  });
});

describe("a party, through the side", () => {
  it("ends the voices and their caption with the scene, at once", async () => {
    let party = false;
    const r = sideOn(scripted({ 2: [visitBeat(1, { x: 30, y: 9.6, z: 40 }, 0)] }), { party: () => party });
    await settle();
    for (let i = 0; i < 30; i++) r.frame();
    expect(r.log.some((l) => l.startsWith("speak 3"))).toBe(true);
    const at = r.log.length;
    party = true;
    r.frame();
    const after = r.log.slice(at);
    expect(after).toContain("cutSpeech");
    expect(after.some((l) => l === "caption none" || l === "theirs none")).toBe(true);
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
    expect(r.heard.map((b) => b.kind)).toEqual(["visit", "hold", "lull", "voice", "catch"]);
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
      gate: () => undefined,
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
    expect(told.filter((t) => t.startsWith("anchor lull"))).toEqual([`anchor lull ${holdAt}`]);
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
          // Stood within the frame of the look she has: no turn asked (only a visit that can stand nowhere in it is turned to, over 2 s;
          // in this street every visit but the last has a place in it).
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
    for (const k of kinds) expect(["visit", "leave", "hold", "lull", "catch", "voice"]).toContain(k);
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
        if (hitStart < 0 && r.heard.slice(heard).some((b) => b.kind === "voice")) hitStart = played;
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
        if (hitAt < 0 && r.heard.slice(heard).some((b) => b.kind === "voice")) hitAt = i;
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
        if (r.heard.slice(heard).some((b) => b.kind === "voice")) hit = true;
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
        const hitNow = r.heard.slice(heard).some((b) => b.kind === "voice");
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
    // Full at her line's end, which is the hand-over here.
    expect(zoom.full).toBe(handOver);
    // Widened back after the controls are hers: over `ZOOM.widen` (2.8 s), eased in the picture's scale, then the game's own again.
    const half = handOver + ZOOM.widen / 2;
    // Halfway, its lens within three frames' step (0.6 rad a second there) of the widening's own: the hand-over lands within a frame or two.
    expect(Math.abs(at(half)! - widenLensAt(zoom.lens, ZOOM.widen / 2))).toBeLessThan(0.035);
    expect(at(half)!).toBeGreaterThan(zoom.lens + 0.2);
    expect(at(half)!).toBeLessThan(GAME_FOV - 0.2);
    expect(lens.slice(Math.round((handOver + ZOOM.widen + 0.1) / DT))).toEqual(lens.slice(Math.round((handOver + ZOOM.widen + 0.1) / DT)).map(() => null));
    // Never a jump: softly in and softly out.
    const drawn = lens.map((l) => l ?? GAME_FOV);
    for (let i = 1; i < drawn.length; i++) expect(Math.abs(drawn[i]! - drawn[i - 1]!), `frame ${i}`).toBeLessThan(0.02);
  });

  it("holds at its narrowest from the push's end to the hand-over, where her looks end after her line", async () => {
    // The push full a second before the controls are hers, as where the script's looks outlast her words.
    const early = { ...zoom, full: handOver - 1 };
    const { lens } = await run({ ...opening, zoom: early });
    const at = (s: number): number | null => lens[Math.round(s / DT) - 1] ?? null;
    let held = 0;
    for (let s = early.full + 0.1; s < handOver - 0.1; s += 0.1) {
      expect(at(s), `${s.toFixed(2)}`).toBe(zoom.lens);
      held++;
    }
    expect(held).toBeGreaterThanOrEqual(7);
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
