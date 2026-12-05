/**
 * The empty game as the page that runs a session is handed it
 * (`sessionGame.ts`): one definition of a game of nothing. Its world is the
 * engine's coast with the town's ground, its rules are walking and the town's
 * buildings are walls, its renderer is the engine's with the town drawn into it
 * (`game/town/townParts.ts`), its sound's bus is the engine's with the game's voices on it, made at Play (`game/playSound.ts`), and its own half of a session does nothing at every point the page
 * calls it but one: before each frame's sync it moves the hour of day (`game/dayClock.ts`). A new game starts from a copy of this and fills in
 * what is its own.
 */
import type { AmbientAudio } from "@csarkosh/engine/game/ambientAudio";
import { playSound } from "./game/playSound.js";
import type { GameSoundApi } from "./game/sound.js";
import type { NoPartsApi } from "@csarkosh/engine/game/lite/noParts";
import { createLiteRenderer } from "@csarkosh/engine/game/lite/renderer";
import { registerCommands } from "@csarkosh/engine/game/commands";
import type { RenderGame, RenderPlayer, RenderState } from "@csarkosh/engine/game/lite/renderGame";
import type { ModeList } from "@csarkosh/engine/game/modeList";
import type { WorldRenderer } from "@csarkosh/engine/game/rendererTypes";
import type { SessionGame, SessionHost, SessionSide } from "@csarkosh/engine/game/sessionGame";
import { createClientSession, type ClientSession } from "@csarkosh/engine/net/client";
import { createHostSession, type HostSession } from "@csarkosh/engine/net/host";
import yard from "../levels/yard.json" with { type: "json" };
import { CAR_COMMANDS, createCapeSide } from "./game/car/side.js";
import { CARAT_COMMANDS } from "./game/car/carPlaces.js";
import { createNeedsSide } from "./game/needs/needsSide.js";
import { createCheckInSide } from "./game/checkIn/checkInSide.js";
import { INSIDE_COMMANDS } from "./game/doors.js";
import { CLOCK_ASK, clockAt, startClock, stepClock } from "./game/dayClock.js";
import { createSaveSide } from "./game/save/saveSide.js";
import { createIndoorWeather } from "./game/insideWeather.js";
import { playerPush, shapeCommand } from "./game/town/playerPush.js";
import { townParts } from "./game/town/townParts.js";
import { createWalkHud, type WalkHud } from "./hud.js";
import { HAND_COMMANDS } from "./game/hand/handSwitch.js";
import { WATCH_COMMANDS } from "./game/hand/watchCommand.js";
import { MAP_COMMANDS } from "./game/map/mapCommand.js";
import { COLD_NEXT_COMMAND, COLD_OPEN_COMMAND, COLD_OPEN_COMMANDS, COLD_SKIP_COMMAND, COLD_STATE_COMMAND, sayColdOpen } from "./game/coldOpen/coldOpenCommand.js";
import { COLD_DEBUG_DEV_ONLY, COLD_OPEN_NOT_PLAYING, COLD_SKIP_ON_ADDRESS } from "./game/words.js";
import { tr } from "./i18n/tr.js";
import { PORTASHTON_LOOK } from "./look.js";
import { WALK, type WalkSnapshot } from "./net.js";
import { INTERACT_BIT, LAMP_BIT } from "./sim/car/tuning.js";
import { FOOT } from "./sim/car/types.js";
import { townStart } from "./sim/town/start.js";
import { holdStops } from "./worldStops.js";
import { createFarSide } from "./farSide.js";
import { savedStarts } from "./farStart.js";
import { createWalkWorld, WALK_RULES, type WalkState, type WalkWorld, type Walker } from "./sim.js";

// The console's own commands, `carhome`, `carat`, `goin`, `hand` and `coldopen`, are the game's: known to the bar and to an address before any world stands.
registerCommands([...CAR_COMMANDS, ...CARAT_COMMANDS, ...INSIDE_COMMANDS, ...HAND_COMMANDS, ...WATCH_COMMANDS, ...MAP_COMMANDS, ...COLD_OPEN_COMMANDS]);

export type WalkRenderer = WorldRenderer<WalkState> & NoPartsApi;
export type WalkHost = HostSession<WalkWorld, never>;
export type WalkClient = ClientSession<WalkWorld, Walker, WalkState, never>;

/** The one mode the empty game is played in. */
export const WALK_MODES: ModeList = {
  modes: [{ id: "walk", label: "Walk", line: "The world, and whoever is in it with you." }],
  initial: "walk",
  key: "capesorrow.mode", // keeps the game's former name on purpose: the saved mode is stored in the browser under it
  restarts: "Picking another mode starts the world again.",
};

/** The session's own half as the page hands it the host (`SessionHost`): the day's clock needs the hour the console set and the one last pushed. */
export type WalkSessionHost = SessionHost<WalkWorld, WalkRenderer, AmbientAudio & GameSoundApi, WalkHud>;

/** The game's own half of a session before it has a clock: nothing, at every point the page calls. */
export const WALK_SIDE: SessionSide<WalkWorld, WalkState, Walker, WalkRenderer, WalkHost, WalkClient> = {
  atRest: () => undefined,
  hostStarted: () => undefined,
  worldIn: () => undefined,
  hears: () => undefined,
  matchStarted: () => undefined,
  dispose: () => undefined,
  beforeTicks: () => undefined,
  command: (sample) => sample,
  beforeSync: () => undefined,
  sound: () => undefined,
  lampOn: () => false,
  afterSync: () => undefined,
  report: () => undefined,
  decided: () => false,
  over: () => false,
  holdsFrame: () => false,
  progress: () => 0,
  matchEnd: () => ({}),
  entities: (state) => state.players.size,
  applyOwnView: () => false,
  buildExtras: () => undefined,
  disposeExtras: () => undefined,
  extrasStand: () => false,
};

/** How long the console's `coldopen` line stands when it does nothing (ms). */
export const COLD_OPEN_FLASH_MS = 2500;

/**
 * The game's half of a session: `WALK_SIDE`'s nothing at every point but two. Before each frame's sync it works out the hour of
 * day (`dayClock.ts`: the console's hour plus the world's ticks since it was set) and, when it has moved past the gate from the hour
 * last pushed, pushes it to the renderer (which recomputes the sky). A new world starts the clock again from the console's hour.
 * With `held` the clock does not run: the hour stays what the renderer was last given (the title film's, a take drawn at one hour).
 * The console's `coldopen` is answered here, in every session (`game/coldOpen/coldOpenCommand.ts`): in a development build or under
 * `?cmd=debug` the page plays the cold open again, and otherwise the line says why not; read from the address as the session starts,
 * before its first frame, it is ignored.
 */
export function walkSide(host: WalkSessionHost, held = false): SessionSide<WalkWorld, WalkState, Walker, WalkRenderer, WalkHost, WalkClient> {
  // Every session's half is built on this one, so every session keeps the highway's far windows for its bodies (`farSide.ts`).
  return createFarSide(walkSideOf(host, held));
}

function walkSideOf(host: WalkSessionHost, held: boolean): SessionSide<WalkWorld, WalkState, Walker, WalkRenderer, WalkHost, WalkClient> {
  let clock = startClock(host.base.hour);
  // Whether the session has had a frame: `coldopen` is answered only then, so an address that carries it (applied as a session starts) does not play it again at every start.
  let framed = false;
  // The local player in a room has the weather with no rain (`insideWeather.ts`).
  const rain = createIndoorWeather(host);
  const restart = (): void => {
    clock = startClock(host.base.hour);
  };
  return {
    ...WALK_SIDE,
    atRest: restart,
    worldIn: restart,
    /** A player on foot is held out of the town's people and thrown back by them (`game/town/playerPush.ts`); one in the car is not. */
    command: (sample, me) => (me === undefined || me.ride.phase !== FOOT ? sample : shapeCommand(sample, playerPush())),
    beforeSync: (world, state, localId) => {
      // After a cold open that ended with no card, the session's sound comes on here (`game/playSound.ts`).
      if (!framed) playSound.framed();
      framed = true;
      rain.step(state.players.get(localId)?.inside);
      if (held) return;
      // A resumed game's hour (`game/save/saveSide.ts`), taken once.
      if (CLOCK_ASK.hour !== null) {
        clock = clockAt(host.base.hour, CLOCK_ASK.hour, state.tick, state.clockShift);
        CLOCK_ASK.hour = null;
      }
      const step = stepClock(clock, host.base.hour, state.tick, host.appliedHour, state.clockShift);
      clock = step.clock;
      // The title film steps the clock with no world.
      if (world !== undefined) world.clockBase = { hour: clock.baseHour, tick: clock.baseTick, shift: clock.baseShift };
      if (step.push === null) return;
      host.appliedHour = step.push;
      host.renderer.setView(step.push, rain.weather());
    },
    applyOwnView: (name, args) => {
      // The cold open's own console words, outside it: they say so (the cold open's side answers them itself).
      if (name === COLD_STATE_COMMAND || name === COLD_NEXT_COMMAND) {
        if (framed) host.hud.flash(tr(import.meta.env.DEV || host.debugOn ? COLD_OPEN_NOT_PLAYING : COLD_DEBUG_DEV_ONLY), COLD_OPEN_FLASH_MS);
        return true;
      }
      // `coldskip` is read from the title page's address at Play (`coldOpen.ts`); typed here the session is already running.
      if (name === COLD_SKIP_COMMAND) {
        if (framed) host.hud.flash(tr(COLD_SKIP_ON_ADDRESS), COLD_OPEN_FLASH_MS);
        return true;
      }
      if (name !== COLD_OPEN_COMMAND) return false;
      if (!framed) return true;
      const line = sayColdOpen(import.meta.env.DEV || host.debugOn, args);
      if (line !== null) host.hud.flash(tr(line), COLD_OPEN_FLASH_MS);
      return true;
    },
  };
}

/** The session game's renderer, made with `town` as its one game part (play's `townParts`; the title film's has its own windows). */
export function walkRenderer(town: RenderGame<RenderState<RenderPlayer>, RenderPlayer, NoPartsApi>): EmptyGame["renderer"] {
  return (canvas, level, forest, options) => (holdStops(forest), createLiteRenderer<WalkState, Walker, NoPartsApi>(canvas, level, forest, { ...options, floatsInWater: WALK_RULES.floatsInWater }, town));
}

type EmptyGame = SessionGame<WalkWorld, WalkState, Walker, WalkRenderer, AmbientAudio & GameSoundApi, WalkHud, WalkHost, WalkClient>;

export const EMPTY_GAME: EmptyGame = {
  /** A forest world carries a level of its own with no brushes; this is the least the parser takes. */
  level: yard as unknown,
  modes: WALK_MODES,
  actions: { interact: INTERACT_BIT, lamp: LAMP_BIT },
  /** The town's start, on the made ground at the cove (the rules' spawn searches out from the same place). */
  startOf: townStart,
  weatherIsOwn: () => false,
  /** The game's look in the place of the engine's: no strokes, its own palette, weather and exposure (`look.ts`). */
  look: PORTASHTON_LOOK,
  renderer: walkRenderer(townParts),
  // Play's own bus where Play made one (`game/playSound.ts`), else a new one.
  audio: () => playSound.session(),
  hud: createWalkHud,
  // The saved game is kept and put back by the outermost half (`game/save/saveSide.ts`): the host's own player only.
  // The front desk's talk is played over the needs' half (`game/checkIn/checkInSide.ts`): its detective's line stands over a thought's.
  side: (host) => createSaveSide(host, createCheckInSide(host, createNeedsSide(host, createCapeSide(host, walkSide(host))))),
  host: (_level, _seed, clock, o) => createHostSession(WALK, (holdStops(o.forest, savedStarts(o.forest.seed)), createWalkWorld(o.forest, true)), clock, { levelId: o.forest.levelId, hostPeerId: o.hostPeerId }),
  join: (_level, _seed, transport, clock, o) => createClientSession(WALK, (holdStops(o.forest), createWalkWorld(o.forest, false)), transport, clock, { expectedLevelId: o.expectedLevelId }),
};

export type { WalkSnapshot };
