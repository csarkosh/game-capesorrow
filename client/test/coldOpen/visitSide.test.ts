import { describe, expect, it } from "vitest";
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { WALK_SIDE } from "../../src/game.js";
import { DOOR_FROM, DOOR_SHUT, LINE_AT, OUT, STEPS, barExitScript, type BarExitKey } from "../../src/game/coldOpen/barExit.js";
import { coldSoundCues, type ColdBeat, type SceneBeat } from "../../src/game/coldOpen/coldCues.js";
import { COLD_MIX, SUM_CEILING_DB, dbGain, visitHitDb, visitMotifLevel } from "../../src/game/coldOpen/coldMix.js";
import { DOOR_LEAF_HEIGHT, createColdOpenSide, type SceneDirector } from "../../src/game/coldOpen/coldSide.js";
import type { ColdDoor, ColdOpening } from "../../src/game/coldOpen/coldWorld.js";
import { emptyStage, pinholeView, type Stage } from "../../src/game/coldOpen/director.js";
import { HER_LINES } from "../../src/game/coldOpen/herLines.js";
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
function sideOn(director: SceneDirector, opts: { opening?: ColdOpening | null; peak?: number; start?: { x: number; z: number; yaw: number } } = {}) {
  const log: Log = [];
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
      coldMix: () => ({ ...COLD_MIX }), coldMaster: () => null, coldEnd: no, coldZip: no, coldSwell: no, coldVisitHit: no,
    },
  };
  const heard: ColdBeat[] = [];
  const buffers = HER_LINES.map((l, i) => voiceBuffer(i === 0 ? 12 : 2, i === 7 ? (opts.peak ?? 1) : (opts.peak ?? 0.9)));
  const hooks = { catchBegun: no, end: no, endBare: no, party: () => false, started: no, stopped: no };
  const side = createColdOpenSide(host as never, WALK_SIDE, hooks, {
    director: () => director,
    listeners: [(b) => void heard.push(b), coldSoundCues(host.ambient as never, null)],
    ...(opts.opening === undefined ? {} : { opening: () => opts.opening ?? null }),
    voice: () => Promise.resolve(buffers),
  }, () => () => undefined);
  let tick = 0;
  const state = (): WalkState => ({ tick, players: new Map([[1, me]]), nextEntityId: 2, rngSeed: 1, cars: [] });
  /** What the engine's sample says this frame: the sampler's look and the player's keys. */
  const keys = { moveX: 0, moveZ: 1, buttons: 8 | 2 };
  let lastCmd: InputCommand | null = null;
  /** A frame: the mouse moved by `mouse` radians, one tick's command through the side (her look and, where `walk`, her place following it), the sync's two halves. */
  const frame = (mouse = 0, walk: ((cmd: InputCommand) => void) | null = null): InputCommand => {
    tick++;
    if (live.engaged && !live.suppressed) sampler.yaw += mouse;
    const sample: InputCommand = live.suppressed ? { seq: tick, moveX: 0, moveZ: 0, yaw: sampler.yaw, pitch: sampler.pitch, buttons: 0 } : { seq: tick, ...keys, yaw: sampler.yaw, pitch: sampler.pitch };
    const cmd = side.command(sample, me, undefined as never);
    me.yaw = cmd.yaw;
    me.pitch = cmd.pitch;
    walk?.(cmd);
    lastCmd = cmd;
    log.push(`frame ${tick}`);
    side.beforeSync(undefined as never, state(), 1, DT);
    side.afterSync(undefined as never, state(), 1, me, cmd);
    return cmd;
  };
  side.atRest();
  return { side, log, live, sampler, me, eye, looks, heard, frame, last: () => lastCmd, stageOf: () => director.stage };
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
  const handOver = 15;
  const opening: ColdOpening = { keys, handOver, lineAt: LINE_AT, door: DOOR };

  it("the keys and mouse do nothing until the opening's line ends: she is walked out and looked about by the script, then the controls are hers", async () => {
    const r = sideOn(scripted({}), { opening, start: { x: 0, z: -0.45, yaw: Math.PI } });
    await settle();
    // Her first frame, as the engine's (under the loading cover in play): the opening begins with it.
    r.frame(0);
    let t = DT;
    let farthest = 0;
    for (; t < handOver - 1e-9; t += DT) {
      // The mouse pushed hard every frame, the keys held forward with sprint and jump: none of it reaches her. Her look is the one the
      // scene wrote last.
      const written = r.looks.at(-1)!;
      const cmd = r.frame(0.2, (c) => {
        // Her place, as a walker given that command would move.
        r.me.pos.x += (c.moveX * Math.cos(c.yaw) + c.moveZ * Math.sin(c.yaw)) * 5.25 * DT;
        r.me.pos.z += (-c.moveX * Math.sin(c.yaw) + c.moveZ * Math.cos(c.yaw)) * 5.25 * DT;
      });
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
    const said = frames(r.log).findIndex((f) => f.some((l) => l.startsWith("speak 12")));
    expect(said * DT).toBeGreaterThanOrEqual(LINE_AT - DT);
    expect(said * DT).toBeLessThan(LINE_AT + 2 * DT);
    // Then the controls: the keys walk her, the mouse turns her, from the look the script left (no snap).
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

  it("the bar's door is seen and heard to shut at 0:01: a leaf the doorway's size, swung shut over 0.8 s and gone once she walks on; the murmur cut with it", async () => {
    const r = sideOn(scripted({}), { opening, start: { x: 0, z: -0.45, yaw: Math.PI } });
    await settle();
    const leaves: (Stage["door"] | null)[] = [];
    for (let t = 0; t < handOver + 0.5; t += DT) {
      r.frame();
      leaves.push(r.stageOf().door ? { ...r.stageOf().door! } : null);
    }
    const first = leaves[0]!;
    expect(first).not.toBeNull();
    expect(first.width).toBe(DOOR.width);
    expect(first.height).toBe(DOOR_LEAF_HEIGHT);
    // Hinged at the doorway's jamb.
    expect(Math.hypot(first.x - (DOOR.x - DOOR.tx * (DOOR.width / 2)), first.z - (DOOR.z - DOOR.tz * (DOOR.width / 2)))).toBeLessThan(0.1);
    /** How far the leaf stands out of the wall, as the share of a quarter turn: its run's part along the way out. */
    const out = (l: NonNullable<Stage["door"]>): number => Math.cos(l.yaw) * DOOR.nx - Math.sin(l.yaw) * DOOR.nz;
    expect(out(first)).toBeGreaterThan(0.9);
    const at = (t: number): NonNullable<Stage["door"]> => leaves[Math.round(t * FPS) - 1]!;
    // Swung shut over 0.8 s from 0.2 s, shut at 0:01: along the wall.
    expect(out(at(DOOR_FROM + DOOR_SHUT / 2))).toBeGreaterThan(0.3);
    expect(out(at(DOOR_FROM + DOOR_SHUT / 2))).toBeLessThan(0.9);
    expect(Math.abs(out(at(1.05)))).toBeLessThan(1e-9);
    // Heard to shut, once, as it shuts: and the bar's murmur, through the open door, cut with it.
    const f = frames(r.log);
    const shutAt = f.findIndex((x) => x.includes("door"));
    expect(shutAt * DT).toBeGreaterThan(DOOR_FROM + DOOR_SHUT - 2 * DT);
    expect(shutAt * DT).toBeLessThan(DOOR_FROM + DOOR_SHUT + 2 * DT);
    expect(f.flat().filter((l) => l === "door")).toHaveLength(1);
    const murmur = f.map((x) => x.find((l) => l.startsWith("indoor")));
    expect(murmur[0]).toMatch(/^indoor 0\.[1-9]\d* 5$/);
    expect(murmur[shutAt]).toBe("indoor 0.000 0");
    expect(murmur.slice(shutAt + 1).filter((m) => m !== undefined)).toEqual([]);
    // Gone once she walks on.
    expect(leaves.at(-1)).toBeNull();
    expect(leaves[Math.round(handOver * FPS) - 3]).not.toBeNull();
  });
});

describe("a visit, through the side", () => {
  const head = { x: 30, y: 9.6, z: 40 };

  it("turns the view to its head over its turn and stops her feet for it; the hit as the turn reaches the head, her reaction right after", async () => {
    const r = sideOn(scripted({ 3: [visitBeat(1, head, 0.5)] }));
    await settle();
    r.frame();
    r.frame();
    // The visit's frame: the turn begins, her feet stop.
    let cmd = r.frame();
    expect([cmd.moveX, cmd.moveZ]).toEqual([0, 1]);
    const turnFrames = Math.round(0.5 * FPS);
    const hitFrame = 3 + turnFrames - 1;
    for (let i = 4; i <= hitFrame; i++) {
      cmd = r.frame(0.3);
      expect([cmd.moveX, cmd.moveZ], `frame ${i}`).toEqual([0, 0]);
    }
    const f = frames(r.log);
    // The hit in the frame the turn reaches the head, and not before.
    const hitAt = f.findIndex((x) => x.includes("hit 1"));
    expect(hitAt + 1).toBe(hitFrame);
    const look = r.looks.at(-1)!;
    const aim = aimAt(r.eye(), head);
    expect(angle(look.yaw, aim.yaw)).toBeLessThan(1e-6);
    expect(look.pitch).toBeCloseTo(aim.pitch, 6);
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
    // The mouse pushed hard every frame of the turn.
    for (let i = 0; i < FPS; i++) r.frame(0.25);
    const aim = aimAt(r.eye(), head);
    // The turn is over: what the player now has is the head, not the head and a turn's worth of mouse.
    expect(angle(r.sampler.yaw, aim.yaw)).toBeLessThan(1e-6);
    const cmd = r.frame(0);
    expect(angle(cmd.yaw, aim.yaw)).toBeLessThan(1e-6);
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

  it("speaks her reaction so that it and the hit (and the motif, at visits 1 to 4) sum under -1 dBFS at their peaks, at every visit", async () => {
    for (let n = 1; n <= 7; n++) {
      // A file that peaks at full scale: the worst there could be.
      const r = sideOn(scripted({ 2: [visitBeat(n, head, 0)] }), { peak: 1 });
      await settle();
      r.frame();
      r.frame();
      const spoken = r.log.find((l) => l.startsWith("speak 2"))!;
      const level = Number(spoken.split(" ")[2]);
      const motif = n <= 4 ? visitMotifLevel(n, COLD_MIX) * dbGain([-8.11, -7.05, -5.31, -3.57][n - 1]!) : 0;
      const sum = dbGain(visitHitDb(n, COLD_MIX)) + motif + level * 1;
      expect(sum, `visit ${n}`).toBeLessThanOrEqual(dbGain(SUM_CEILING_DB) + 1e-9);
      expect(level, `visit ${n}`).toBeGreaterThan(0);
    }
    expect(SUM_CEILING_DB).toBe(-1);
    // Visit 7's scream and its hit: under -1 dBFS summed.
    expect(visitHitDb(7, COLD_MIX)).toBe(-5);
  });
});

describe("the last visit, through the side", () => {
  const head = { x: 0, y: 9.6, z: 6 };

  it("follows the head from its turn's end until the catch, her feet held, and keeps following after a pause", async () => {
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
    expect(r.heard.map((b) => b.kind)).toEqual(["visit", "hold", "hit", "catch"]);
    expect(r.log).toContain("suppressed true");
    expect(angle(r.last()!.yaw, aimAt(r.eye(), head).yaw)).toBeLessThan(0.01);
    // Her scream is cut by the finale.
    const f = frames(r.log);
    const caughtAt = f.findIndex((x) => x.includes("suppressed true"));
    expect(f[caughtAt]!.indexOf("cutSpeech")).toBeGreaterThanOrEqual(0);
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
    for (const k of kinds) expect(["visit", "leave", "hold", "catch", "hit"]).toContain(k);
    // The last held to the catch: written each frame of its hold.
    expect(r.looks.length).toBeGreaterThan(VISITS[6]!.seen * FPS - 2);
  }, 60_000);
});
