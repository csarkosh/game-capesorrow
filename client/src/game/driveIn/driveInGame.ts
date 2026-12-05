/**
 * The opening's second scene as a game: the detective's own (`EMPTY_GAME`) with six things of its own, for the one session the page starts
 * under the cold open's title card (`../coldOpen/coldOpen.ts`). It is the detective's session from its first frame to its last: what is not
 * here is his, the level, the HUD and the sound with it, and once the wheel is handed over nothing here acts any more but the day.
 *
 * - **The start** is the run's (`driveInStart`): what is sampled, built and looked at first is round the car, for the engine's first
 *   renderer (`startOf`), for the world's worker (`../../worldStart.ts`) and for the town's drawing (`from`, `../town/townParts.ts`).
 * - **The world and the rules** are the run's (`driveWorld.ts`), on play's wire.
 * - **The side** is the scene round the detective's (`driveInSide.ts`).
 * - **The day** is a clear late morning (`DRIVE_LOOK`), behind a switch of its own (`BRIGHT_FIRST_SESSION`). It is the whole session's, its
 *   clock running as in play: later sessions have play's.
 *
 * **A world with no run** has no drive in, and the rule is in one place: `driveInFor` gives the page the detective's game itself there,
 * so nothing of this one is in that session.
 */
import { createClientSession } from "@csarkosh/engine/net/client";
import { createHostSession } from "@csarkosh/engine/net/host";
import { gameLook, type GameLook } from "@csarkosh/engine/game/gameLook";
import { WEATHER_PRESETS } from "@csarkosh/engine/game/weather";
import { EMPTY_GAME, walkRenderer, walkSide } from "../../game.js";
import { PORTASHTON_LOOK } from "../../look.js";
import { driveRun } from "../../sim/car/driveRun.js";
import { roadCentreX } from "../../sim/town/roadCentre.js";
import { townStart } from "../../sim/town/start.js";
import { createCapeSide } from "../car/side.js";
import { createSaveSide } from "../save/saveSide.js";
import { createNeedsSide } from "../needs/needsSide.js";
import { createCheckInSide } from "../checkIn/checkInSide.js";
import { VIEW_SCRIPT } from "../car/viewKeys.js";
import { townPartsWith } from "../town/townParts.js";
import { createDriveInSide, type DriveInHooks } from "./driveInSide.js";
import { createDriveWorld, driveInStart, driveWalk } from "./driveWorld.js";
import { HANDOVER_S } from "./lines.js";

/** Whether the first session is on a bright day: false gives it play's own look and hour. */
export const BRIGHT_FIRST_SESSION = true;

/** A clear, dry late morning, in play's look for all the rest. */
export const DRIVE_LOOK: GameLook = gameLook({ ...PORTASHTON_LOOK, hour: 11, weather: WEATHER_PRESETS.clear, weatherName: "clear" });

/** How far up the run the town's making is nearest to: the cells the car sees first (m). */
const NEAR_M = 400;

/** The drive in's game, with what the page tells its scene; `bright` is the switch, for a test. */
export function driveInGame(hooks: DriveInHooks, bright: boolean = BRIGHT_FIRST_SESSION): typeof EMPTY_GAME {
  const look = bright ? DRIVE_LOOK : PORTASHTON_LOOK;
  const startOf = (seed: number): { x: number; z: number; yaw: number } => driveInStart(seed, HANDOVER_S) ?? townStart(seed);
  const near = (seed: number): { x: number; z: number } => {
    const run = driveRun(seed, HANDOVER_S);
    if (run === null) return townStart(seed);
    const z = run.z + NEAR_M;
    return { x: run.x + roadCentreX(seed, z) - roadCentreX(seed, run.z), z };
  };
  const walk = driveWalk(HANDOVER_S);
  return {
    ...EMPTY_GAME,
    look,
    startOf,
    renderer: walkRenderer(townPartsWith({ look, from: startOf, near })),
    // The needs' half and the front desk's are the detective's, as in play's: the scene wraps them (their captions held until the wheel is handed over).
    // Kept and put back as the detective's game is (`../save/saveSide.ts`): a new game that began with the cold open is saved from the drive in on.
    side: (host) => createSaveSide(host, createDriveInSide(host, createCheckInSide(host, createNeedsSide(host, createCapeSide(host, walkSide(host)))), hooks, VIEW_SCRIPT, HANDOVER_S)),
    host: (_level, _seed, clock, o) => createHostSession(walk, createDriveWorld(o.forest, true, HANDOVER_S), clock, { levelId: o.forest.levelId, hostPeerId: o.hostPeerId }),
    join: (_level, _seed, transport, clock, o) => createClientSession(walk, createDriveWorld(o.forest, false, HANDOVER_S), transport, clock, { expectedLevelId: o.expectedLevelId }),
  };
}

/** The game of the session after the card in the world of `seed` (null: no world to ask of): `drive` where the world has a run of `seconds`, else `play`, whole. */
export function driveInFor<G>(seed: number | null, drive: G, play: G, seconds: number = HANDOVER_S): G {
  return seed === null || driveRun(seed, seconds) === null ? play : drive;
}
