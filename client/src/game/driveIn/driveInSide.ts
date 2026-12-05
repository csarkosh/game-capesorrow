/**
 * The drive in's half of a session: the detective's ordinary side (`inner`, the car's and the day's clock's) with the scene round it. It is the
 * host's own session's alone, made where the world has a run; a joined session, or a world with none, is `inner`'s.
 *
 * - **Before the cut** the car waits at the run's start, whatever is pressed. The lines are fetched and decoded as the side is made (on an
 *   offline context: the session's own bus is locked, and a locked bus decodes nothing), and the session's sound is held silent
 *   (`../playSound.ts`), the scene's hold beside the title card's, so that the card going does not open it.
 * - **The cut** (`hooks.onCut`'s `begin`): the sound is on, the self-drive rides, the view is scripted, the voice's clock runs. A cut that
 *   never comes is made by the side itself once the player has had the controls for `SELF_BEGIN_S` with no card up.
 * - **One clock** (`cues.ts`) rules it, stepped once a frame in `beforeTicks` and kept within a tick of the car's own ticks (`stepOf`). The view is sought to it before
 *   the renderer draws, and the script set again where a renderer's going cleared it (a tier changed mid-scene).
 * - **A pause** is every way the controls are not the player's (a lost lock, a menu, the command bar, a cover over a renderer's rebuild, a
 *   hidden tab, a gap of over `GAP_S` with no frame). The engine's world goes on through one, so the scene holds its own car: `run` is the
 *   one switch, and the clock, the view and the car (`holdCar`, `CAR_HELD`) stand and go on by it together. A sentence cut is heard again.
 * - **A stall** (a frame of `STEP_MOST` to `GAP_S`) is no pause: the clock and the car go on by `STEP_MOST` and no more, while the voice, which
 *   no frame holds, goes on by all of it. So what follows comes later by the rest, nothing is cut or heard again, and the caption of the
 *   sentence stands until the next one's first word.
 * - **The hand-over**, at `seconds` on that clock: the wheel, the view and the HUD are the player's, with a hint for `DRIVE_HINT_MS` or until
 *   the first driving input. The car keeps itself going a little (`selfDrive.ts`); a pause is an ordinary one from here.
 * - **The HUD's fade** (`reveal.ts`): the HUD is given back at nought and comes in over `REVEAL_MS` by the clock of the frames, the car's map
 *   first and the hint last, by opacity alone, so the same with reduced motion. A pause, a party, or any other way out finishes it at once. The
 *   map button and the Pause button stand through the drive and are no part of it.
 * - **The way to the lodging**: the hand-over makes the lodging the map's destination (`mapAsk.to`, as the console's `map to lodging` does; the
 *   large map is not opened) and puts the watch on (`WATCH_SEEN.on`), whose unit the car's map is; on foot the watch is the map, so it stays on
 *   until the player puts it away (G, the map button or the console's `watch`).
 * - **The detective's lines after it** (`arrival.ts`, `arrivalLines.ts`): the hand-over makes the watch over the way to the lodging and fetches the
 *   two lines' voices. Stepped in `afterSync`, after the detective's side has set its caption, it says the arrival at the town's edge and the wait on
 *   heading away, each once, each cutting what speech is under way, its caption set each frame until its last word ends by the time of play; a
 *   line due in a pause waits for play, a wait for the arrival's caption to go, and a party cuts a line under way. Captions alone where no file is
 *   committed.
 * - **A party**, or a second player in the world, ends it at once, with the hint. The car is let go only to a player at the controls: until
 *   then it stays held, and where a second player is in the world it is brought to rest where it stands.
 * - **The view's keys** (V, C) do nothing until the hand-over, with reduced motion too, where the script is the ordinary view's alone (`ORDINARY_VIEW`).
 * - **The models** (`../town/away.ts`): the people's and the parked vehicles' are read under the card, and from the cut until `MODELS_AFTER_S` after the
 *   hand-over, or after any other end of the scene, none is.
 * - **The music** (`driveMusic.ts`): its loop is made a slice a frame until the cut, going on with what the session before this one began; the cut
 *   takes it and it comes in there, or the scene has none. `run` holds it with the voice. The hand-over lets it go on for `MUSIC_AFTER_S` and then
 *   go, on the audio's own clock, through any pause of ordinary play; every other way out, and a party or the session's going in that time too, takes it
 *   away over `MUSIC_STOP_S`. (The session's bus closes with the session, and ends with it whatever is left of those.)
 * - **The HUD.** The detective's side sets its own captions, gauges, hints, Drive and Sport's switch and door's line each frame: until the hand-over the
 *   scene stands between it and the HUD for those (`cover`), so that a caption's fade is never begun again by a null set first. Shift changes nothing until
 *   then: the player does not drive, so the wheel is theirs in Drive.
 * - **Every way out** gives back the HUD, the view, the car and the sound, and stops the voice. What `inner` is, the side then is.
 *
 * An ordinary frame from the cut on allocates nothing. Before it the music's slices allocate what they work in, a pause's two ends stop and make
 * the music's nodes, and the HUD's fade allocates its levels in the frames it runs.
 */
import { TICK_DT } from "@csarkosh/engine/sim/constants";
import type { WALK_SIDE, WalkSessionHost } from "../../game.js";
import { driveRun } from "../../sim/car/driveRun.js";
import { SEATED, type Car } from "../../sim/car/types.js";
import type { WalkWorld, Walker } from "../../sim.js";
import { CAR_HELD } from "../car/carHeld.js";
import { setDriving } from "../car/sportMode.js";
import { WATCH_SEEN } from "../hand/watchSeen.js";
import { mapAsk } from "../map/mapCommand.js";
import { mapDataFor } from "../map/mapData.js";
import { nav, routeSeen } from "../map/mapNav.js";
import type { ViewScript } from "../car/viewKeys.js";
import { playSound, type PlaySound } from "../playSound.js";
import { AWAY, resetAway } from "../town/away.js";
import { modelsAhead } from "../town/modelsAhead.js";
import { DRIVE_HINT, DRIVE_HINT_TOUCH } from "../words.js";
import { tr } from "../../i18n/tr.js";
import { newArrival, stepArrival, type Arrival, type ArrivalSeen } from "./arrival.js";
import { ARRIVE, SAID_LINES, saidUrl, WAIT } from "./arrivalLines.js";
import { createCues } from "./cues.js";
import { driveBed, MUSIC_AFTER_S, MUSIC_OUT_S, MUSIC_STOP_S, type DriveBed, type DriveMusic } from "./driveMusic.js";
import { driveShots, ORDINARY_VIEW } from "./driveShots.js";
import { endStart, holdCar, restCar } from "./driveWorld.js";
import { DRIVE_LINES, lineUrl, loadLines, type Line } from "./lines.js";
import { REVEAL_MS, revealAt } from "./reveal.js";
import { CARRY_S, createSelfDrive } from "./selfDrive.js";

/** How long the controls' hint stands, ms. */
export const DRIVE_HINT_MS = 5000;
/** How long a player has the controls, with no card up and no cut, before the scene begins by itself, seconds. */
export const SELF_BEGIN_S = 10;
/** How long after the hand-over the people's and the vehicles' models wait, seconds. */
export const MODELS_AFTER_S = 3;
/** A gap between two frames longer than this is a pause that nobody saw: the voice was not the clock's any more, seconds. */
export const GAP_S = 1;
/** The most one frame moves the scene's clock, seconds: what the engine's accumulator lets the car's ticks go on by in one (15 of them). */
const STEP_MOST = 15 * TICK_DT;
/** How loud the voice is, of the page's volume. */
const VOICE_LEVEL = 1;
/** How long after the cut the music's context may take to run, seconds: one held back for longer has no music, which would begin in the middle. */
const MUSIC_LATE_S = 1;
/** The ticks for a held car to be drawn as it stands, before its speed is taken from it and after: its stop is then no jolt to what follows it. */
const SETTLE_TICKS = 3;

/** What the scene is told by the page. */
export type DriveInHooks = {
  /** Called once, as the side is made: the page calls `begin` on the cut from the title card's black. */
  onCut(begin: () => void): void;
  /** Whether the player prefers reduced motion: the ordinary view is kept throughout. */
  reducedMotion(): boolean;
  /** Whether the page is in a party. */
  party(): boolean;
};

/** What the side reads of the page it is on: whether it is hidden, and when that changes. */
export type ScenePage = Pick<Document, "hidden" | "addEventListener" | "removeEventListener">;

export type DriveInDeps = {
  /** The lines' voices, a null for one that did not load; never a throw. */
  load(lines: readonly Line[], signal: AbortSignal): Promise<readonly (AudioBuffer | null)[]>;
  /** The arrival's and the wait's voices (`SAID_LINES`), fetched at the hand-over; the same contract. */
  loadSaid(lines: readonly Line[], signal: AbortSignal): Promise<readonly (AudioBuffer | null)[]>;
  /** The time, seconds. */
  now(): number;
  page: ScenePage | null;
  /** The session's sound, to hold and to open. */
  sound: Pick<PlaySound, "hold" | "free" | "on" | "holding" | "running">;
  /** The music's loop, made ready. */
  bed: DriveBed;
};

type Side = typeof WALK_SIDE;
type HostSessionOf = Parameters<Side["hostStarted"]>[0];

/** The lines fetched (each file's address found by `urlOf`) and decoded on a context that needs no person's action. */
function fetchLines(lines: readonly Line[], signal: AbortSignal, urlOf: (file: string) => string | null = lineUrl): Promise<readonly (AudioBuffer | null)[]> {
  let ctx: OfflineAudioContext | null = null;
  return loadLines(
    lines,
    async (file) => {
      const url = urlOf(file);
      if (url === null) throw new Error(`${file} is not in the build`);
      const got = await fetch(url, { signal });
      if (!got.ok) throw new Error(`${file}: ${got.status}`);
      return got.arrayBuffer();
    },
    (bytes) => (ctx ??= new OfflineAudioContext(1, 1, 48_000)).decodeAudioData(bytes),
  );
}

/** `waiting` for the cut; `riding` to the hand-over; `handed`, the wheel given; `leaving`, ended for a party with the car or the hint still owed; `done`. */
type Stage = "waiting" | "riding" | "handed" | "leaving" | "done";

export function createDriveInSide(host: WalkSessionHost, inner: Side, hooks: DriveInHooks, view: ViewScript, seconds: number, own: Partial<DriveInDeps> = {}): Side {
  const way = driveRun(host.seed, seconds);
  if (way === null) return inner;
  const sound = own.sound ?? playSound;
  const now = own.now ?? (() => performance.now() / 1000);
  const bed = own.bed ?? driveBed;
  const page = own.page !== undefined ? own.page : typeof document === "undefined" ? null : document;
  /** Whose the scene's hold on the sound is. */
  const me = {};
  const drive = createSelfDrive(host.seed, way);
  let shots = driveShots(DRIVE_LINES);
  const loading = new AbortController();
  let stage: Stage = "waiting";
  let session: HostSessionOf | null = null;
  let world: WalkWorld | null = null;
  /** Whether the scene's clock, its view and its car go on (`run`). */
  let running = true;
  let last = now();
  /** The player has had the controls this long with no cut and no card up, and the session has had a frame. */
  let had = 0;
  let framed = false;
  /** The script is this side's. */
  let scripted = false;
  /** The world's tick the car was held at, and the one it was brought to rest at (-1 for not). */
  let heldAt = -1;
  let restedAt = -1;
  let carried = 0;
  /** The seconds the clock has been stepped by in all, replays not taken off, and the seconds of ticks the car has ridden. */
  let stepped = 0;
  let ridden = 0;
  let hintUp = false;
  /** The seconds since the scene was over, until the models are let go on. */
  let since = 0;
  /** The HUD's fade since the hand-over, ms, or -1 while none is under way. */
  let revealMs = -1;

  // The voice.
  let voices: readonly (AudioBuffer | null)[] = [];
  let spoke = false;
  const cues = createCues(DRIVE_LINES, {
    speak(i) {
      if (spoke) host.ambient.cutSpeech();
      spoke = true;
      const voice = voices[i] ?? null;
      if (voice !== null && sound.running()) host.ambient.speak(voice, VOICE_LEVEL);
    },
    cut: () => host.ambient.cutSpeech(),
    caption: (words) => real.setHeard(words),
  });
  void (own.load ?? fetchLines)(DRIVE_LINES, loading.signal).then(
    (got) => {
      voices = got;
    },
    () => undefined,
  );

  // The detective's lines after the hand-over: the watch over the way to the lodging, made at the hand-over.
  let arrival: Arrival | null = null;
  let saidVoices: readonly (AudioBuffer | null)[] = [];
  /**
   * The line whose caption stands (-1 none) and the seconds of play it has stood; the lines due and not yet said, by index (held through a
   * pause and behind a caption that stands); the time of the last `afterSync` and whether the player had the controls then.
   */
  let saying = -1;
  let sayingFor = 0;
  const owed = [false, false];
  let syncAt = 0;
  let syncPlayed = false;
  let lodgingId = -1;
  const route = { metres: 0, profile: "foot" as "foot" | "drive" };
  const seen: ArrivalSeen = { z: 0, keyed: false, party: false, dest: null, route: null };
  const say = (i: number): void => {
    host.ambient.cutSpeech();
    const voice = saidVoices[i] ?? null;
    if (voice !== null && sound.running()) host.ambient.speak(voice, VOICE_LEVEL);
    saying = i;
    sayingFor = 0;
  };

  let music: DriveMusic | null = null;
  /** The bus's context has run since the cut. */
  let musicRan = false;

  // The HUD, kept from the detective's side until the hand-over.
  const hud = host.hud;
  const real = { setHeard: hud.setHeard, setDrive: hud.setDrive, setPrompt: hud.setPrompt, setHorn: hud.setHorn, setSport: hud.setSport, setLampKind: hud.setLampKind };
  let covered = true;
  let line: string | null = null;
  let press: Parameters<typeof hud.setPrompt>[1];
  hud.setHeard = () => undefined;
  hud.setDrive = (_feed, away, touch) => real.setDrive(null, away, touch);
  hud.setHorn = (_shown, touch) => real.setHorn(false, touch, false);
  hud.setSport = (_shown, touch) => real.setSport(false, touch, false);
  hud.setLampKind = () => real.setLampKind(null);
  // Set only when it changes, so it is kept for when the HUD is given back.
  hud.setPrompt = (next, with_) => {
    line = next;
    press = with_;
  };
  const uncover = (alive: boolean): void => {
    if (!covered) return;
    covered = false;
    Object.assign(hud, real);
    if (alive && line !== null) hud.setPrompt(line, press);
  };

  /** The HUD whole at once, where its fade is under way. */
  const finishReveal = (): void => {
    if (revealMs < 0) return;
    revealMs = -1;
    hud.setReveal(null);
  };

  const hidden = (): boolean => page?.hidden === true;
  const played = (): boolean => host.input.engaged && !host.input.suppressed && !hidden();

  /** Holds the car, or lets it go, with all that is drawn and heard of it. */
  const hold = (on: boolean): void => {
    if (on && !CAR_HELD.on) heldAt = world?.state.tick ?? 0;
    CAR_HELD.on = on;
    if (world !== null) holdCar(world, on);
  };
  /** The one switch of the ride: the voice and its clock, the view and the car go on or stand together. */
  const run = (on: boolean): void => {
    if (on === running) return;
    running = on;
    if (on) cues.resume();
    else cues.pause();
    music?.hold(!on);
    if (scripted) view.pause(!on);
    hold(!on);
  };

  /**
   * What a frame of `dt` seconds steps the clock by, at most `STEP_MOST`: its own time, set right by what the clock is ahead of the car's
   * ticks outside the one tick a frame may leave owed. A stall runs the engine's 15 ticks and no more, with what it owed before mostly
   * dropped, which would else add up: the clock is put where those ticks put the car.
   */
  const stepOf = (dt: number): number => {
    const ahead = stepped - ridden;
    if (dt > STEP_MOST) return Math.min(STEP_MOST, Math.max(0, STEP_MOST - ahead));
    const off = ahead > TICK_DT ? ahead - TICK_DT : ahead < 0 ? ahead : 0;
    return Math.min(STEP_MOST, Math.max(0, dt - off));
  };

  const unscript = (): void => {
    if (!scripted) return;
    scripted = false;
    view.set(null);
  };
  const hint = (): void => {
    hintUp = true;
    host.hud.flash(tr(host.touchStart ? DRIVE_HINT_TOUCH : DRIVE_HINT), DRIVE_HINT_MS);
  };
  /** What every way out leaves of the scene on the page: nothing. The car is the caller's. */
  const strike = (alive: boolean): void => {
    loading.abort();
    bed.drop();
    music?.end(0, MUSIC_STOP_S);
    cues.end();
    unscript();
    drive.end();
    finishReveal();
    uncover(alive);
    view.lockKeys(false);
  };

  /** Ended by something that is not the hand-over, the session going on: for a party (`owed`: the hint, and the car once there is someone to have it), or for what is no scene any more. */
  const end = (owed: boolean): void => {
    strike(true);
    if (world !== null) endStart(world);
    // A joined session's sound is left for its own first press, as it is today.
    if (session === null) sound.free(me);
    else if (stage === "waiting") sound.on(me);
    stage = owed ? "leaving" : "done";
    if (!owed) hold(false);
  };

  const begin = (): void => {
    if (stage !== "waiting") return;
    stage = "riding";
    AWAY.models = "held";
    last = now();
    drive.begin();
    // The ordinary view is set as a script too, for the run's speed: the camera then starts behind a car that goes at it already.
    if (hooks.reducedMotion()) shots = ORDINARY_VIEW;
    scripted = true;
    view.set(shots, way.speed);
    sound.on(me);
    const loop = bed.take();
    if (loop !== null) music = host.ambient.driveMusic(loop);
    // A tab hidden already has no frame to pause in, and its event has been: all of it waits at its start.
    if (hidden()) run(false);
  };

  const handOver = (): void => {
    stage = "handed";
    music?.end(MUSIC_AFTER_S, MUSIC_OUT_S);
    cues.end();
    unscript();
    // The HUD comes back at nought and fades in from here; the car's map is on, with the way to the lodging, and the large map stays shut.
    hud.setReveal(revealAt(0));
    revealMs = 0;
    WATCH_SEEN.on = true;
    mapAsk.to = "lodging";
    // The watch over the way there, for the detective's two lines, and their voices.
    arrival = newArrival();
    lodgingId = mapDataFor(host.seed).places.find((p) => p.kind === "lodging")?.id ?? -1;
    void (own.loadSaid ?? ((lines, signal) => fetchLines(lines, signal, saidUrl)))(SAID_LINES, loading.signal).then(
      (got) => {
        saidVoices = got;
      },
      () => undefined,
    );
    uncover(true);
    view.lockKeys(false);
    drive.handOver();
    hint();
  };

  /** Ended for a party: the car let go to a player at the controls, with the hint; until then held, and at rest once another player is here. */
  const leave = (): void => {
    const tick = world?.state.tick ?? 0;
    if (played()) {
      hold(false);
      stage = "done";
      hint();
    } else if (restedAt < 0) {
      hold(true);
      if (world !== null && world.state.players.size > 1 && tick - heldAt >= SETTLE_TICKS) {
        restCar(world);
        restedAt = tick;
      }
    } else if (tick - restedAt >= SETTLE_TICKS) hold(false);
  };

  const onVisibility = (): void => {
    // A hidden tab has no frame to pause in.
    if (hidden() && stage === "riding") run(false);
  };

  /** Whether the local player drives the scene's car: a console's word may have put them out of it. */
  const driving = (): boolean => {
    const ride = session === null || world === null ? undefined : world.state.players.get(session.localEntityId)?.ride;
    return ride !== undefined && ride.phase === SEATED && ride.seat === 0;
  };

  const inParty = (on: WalkWorld): boolean => hooks.party() || on.state.players.size > 1;

  const carOf = (p: Walker | undefined, on: WalkWorld): Car | null => {
    if (p === undefined || p.ride.phase !== SEATED || p.ride.seat !== 0) return null;
    const cars = on.state.cars;
    for (let i = 0; i < cars.length; i++) if ((cars[i] as Car).id === p.ride.car) return cars[i] as Car;
    return null;
  };

  /**
   * The detective's lines after the hand-over, after the detective's side has set its own caption for the frame: the watch is told where the
   * local player is (the driven car's place while they drive it), the key, a party, the destination against the lodging (a waypoint is
   * another place) and the map's route, and a line due is said, its caption set each frame until its last word ends by the time the player has
   * had the controls. A line due in a pause (the large map, where another destination is chosen, is the pause screen) is said as play
   * resumes, and a wait due while the arrival's caption stands once it has gone; a party or the key drops what is owed, and a party cuts a
   * line under way.
   */
  const sayInTown = (on: WalkWorld | undefined, self: Walker | undefined): void => {
    // The caption's time is the player's time: a frame counts only after one the player had too, and a gap no pause was seen for counts none.
    const at = now();
    const isPlayed = played();
    const dt = isPlayed && syncPlayed && at - syncAt <= GAP_S ? Math.max(0, at - syncAt) : 0;
    syncAt = at;
    syncPlayed = isPlayed;
    if (on !== undefined && self !== undefined && arrival !== null) {
      const car = carOf(self, on);
      seen.z = car === null ? self.pos.z : car.z;
      seen.keyed = self.key;
      seen.party = inParty(on);
      const dest = nav.seed === host.seed ? nav.dest : null;
      seen.dest = dest === null ? null : dest.kind === "place" && dest.id === lodgingId ? "lodging" : "other";
      if (routeSeen.metres === null) seen.route = null;
      else {
        route.metres = routeSeen.metres;
        route.profile = routeSeen.profile;
        seen.route = route;
      }
      const due = stepArrival(arrival, seen, way.townZ);
      if (due === "arrive") owed[ARRIVE] = true;
      else if (due === "wait") owed[WAIT] = true;
      if (seen.party || seen.keyed) owed[ARRIVE] = owed[WAIT] = false;
      // Nothing is said in a party: a line under way is cut, and its caption is not set again (the detective's side has set its own this frame).
      if (seen.party && saying >= 0) {
        host.ambient.cutSpeech();
        saying = -1;
      }
    }
    // This caption is set over whatever the sides within set at the foot of the view this frame, until the line's last word ends.
    if (saying >= 0) {
      const line = SAID_LINES[saying]!;
      sayingFor += dt;
      if (sayingFor < line.seconds - line.tail) hud.setHeard(line.words);
      else saying = -1;
    }
    // A line due is said only while the player has the controls (the large map is the pause screen) and no caption stands: the arrival first.
    if (saying < 0 && isPlayed) {
      const next = owed[ARRIVE] ? ARRIVE : owed[WAIT] ? WAIT : -1;
      if (next >= 0) {
        owed[next] = false;
        say(next);
        hud.setHeard(SAID_LINES[next]!.words);
      }
    }
  };

  /** This side has gone: what it had of the page may be another's now. */
  let gone = false;
  /** Lets go of all the scene has of the page, once, and leaves the detective's side alone. */
  const letGo = (): void => {
    if (!gone) {
      resetAway("free");
      modelsAhead.stop();
    }
    gone = true;
    // The way to the lodging, asked at the hand-over and not yet taken up by the map, goes with the session.
    if (arrival !== null && mapAsk.to === "lodging") mapAsk.to = null;
    arrival = null;
    saying = -1;
    owed[ARRIVE] = owed[WAIT] = false;
    finishReveal();
    const was = stage;
    stage = "done";
    page?.removeEventListener("visibilitychange", onVisibility);
    music?.end(0, MUSIC_STOP_S);
    music = null;
    if (was !== "done" && was !== "handed") strike(false);
    else loading.abort();
    if (was !== "done") hold(false);
    sound.free(me);
    world = null;
    session = null;
  };

  // A start that fails after this has no `dispose`: the engine undoes what was made.
  host.made(letGo);
  resetAway("load");
  view.lockKeys(true);
  sound.hold(me);
  page?.addEventListener("visibilitychange", onVisibility);
  hooks.onCut(begin);

  return {
    ...inner,
    hostStarted(h) {
      inner.hostStarted(h);
      session = h;
      world = (h as { world: WalkWorld }).world;
    },
    worldIn(next) {
      inner.worldIn(next);
      // A joined session: its car is the host's.
      if (session === null && stage === "waiting") end(false);
    },
    beforeTicks() {
      inner.beforeTicks();
      const at = now();
      const dt = Math.max(0, at - last);
      last = at;
      if (AWAY.models !== "free" && stage !== "waiting" && stage !== "riding" && (since += dt) >= MODELS_AFTER_S) AWAY.models = "free";
      // What is left of the music after the scene; nothing of it is kept once it is over.
      if (music !== null && world !== null && (stage === "handed" || stage === "done")) {
        if (!music.live()) music = null;
        else if (inParty(world)) music.end(0, MUSIC_STOP_S);
      }
      // The HUD's fade: finished at once by a pause or a party, else on by the frame.
      if (revealMs >= 0) {
        if (!played() || (world !== null && inParty(world))) finishReveal();
        else if ((revealMs += dt * 1000) >= REVEAL_MS) finishReveal();
        else hud.setReveal(revealAt(revealMs));
      }
      if (stage === "done" || world === null) return;
      if (stage === "waiting" || stage === "riding" || stage === "handed") {
        const party = inParty(world);
        if (stage === "handed") {
          if (party) drive.end();
          if (drive.phase() === "over") stage = "done";
          return;
        }
        if (party) end(true);
        else if (!driving()) return end(false);
      }
      if (stage === "leaving") return leave();
      // Each frame: another session's going may have given the page's keys back.
      view.lockKeys(true);
      if (stage === "waiting") {
        bed.step();
        if (framed && dt <= GAP_S && played() && !sound.holding()) had += dt;
        if (had < SELF_BEGIN_S) return;
        begin();
      }
      run(played() && dt <= GAP_S + 1e-6);
      if (running) {
        const step = stepOf(dt);
        stepped += step;
        cues.step(step);
        musicRan ||= sound.running();
        if (!musicRan && cues.time() > MUSIC_LATE_S) music?.end(0, MUSIC_STOP_S);
      }
      if (cues.time() >= seconds) return handOver();
      if (!scripted) return;
      if (!view.active()) {
        view.set(shots, way.speed);
        view.pause(!running);
      }
      view.seek(cues.time());
    },
    command(sample, p, on) {
      const out = inner.command(sample, p, on);
      const phase = drive.phase();
      if (phase === "over") return out;
      // The last word on a command: nothing the detective's side adds (the handbrake, Sport, the horn) is after it.
      const shaped = drive.shape(out, carOf(p, on), TICK_DT);
      if (phase === "riding" && running) ridden += TICK_DT;
      if (phase !== "carried") return shaped;
      carried += TICK_DT;
      // The first driving input takes the hint away; the car's own time running out does not.
      if (hintUp && drive.phase() !== "carried" && carried < CARRY_S) host.hud.flash("", 0);
      return shaped;
    },
    afterSync(...args) {
      inner.afterSync(...args);
      if (covered) setDriving(false);
      framed = true;
      if (arrival !== null) sayInTown(args[0] as WalkWorld | undefined, args[3] as Walker | undefined);
    },
    dispose() {
      letGo();
      inner.dispose();
    },
  };
}
