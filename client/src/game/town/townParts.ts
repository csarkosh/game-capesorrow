/**
 * Port Ashton's side of a renderer (`renderGame.ts`): the engine's own with no parts of a game's (`noParts`: its look, its
 * api, every point at rest) and, joined to the scene once it is registered, the town.
 *
 * - **The geometry is the pure builders'** (`townGeometry.ts`): batches of arrays by cell of 128 m, one for what lies
 *   flat on the ground and one for what stands. Here each batch is a Lite mesh (`createMeshFromData`, with vertex colours)
 *   under a matt PBR material that wears the air (fog), the weather's wet look at a prop's cap, and, for the flat
 *   layer, a depth step ahead of the terrain (`ahead`), as the engine's own props are.
 * - **Built over frames**: the geometry and then a mesh a slice are a job of the renderer's scheduler (`host.jobs`),
 *   the cells nearest the start first, so no frame stalls on the town. `waiting()` says how many are not yet made.
 * - **Culled here, since Lite culls no mesh**: each frame `seen` shows a cell's meshes while its bounding sphere is in
 *   the view's planes, and, for the standing layer, while it reaches into the rain's cover map's square (a hidden mesh is
 *   left out of that pass too).
 * - **Cover for the rain**: the standing layer's meshes (the buildings, the piers) and the ground layer's (the streets, the
 *   sidewalks, the paved ground) are registered with the rain's cover map (`hardCover`, which is there on the tiers above low):
 *   the rain lands on what it meets first. The ground had been left to the terrain under it, but the town cuts the terrain a
 *   few centimetres under its paving, so the splashes landed under the street and were hidden (`isRainCover`).
 * - **Tiers**: the low tier builds its buildings without the upper storeys' windows, the window frames and the sills
 *   (`Detail`); the geometry is otherwise the same on all three.
 */
import {
  addToScene, createPbrMaterial, createTexture2DArray, disposeMeshGpu, updateTexture2DArrayFromPixels, markMaterialUboDirty, removeFromScene, setMeshVisible, whenPbrPipelinesIdle,
  type Mesh, type PbrMaterialProps, type SceneContext,
} from "@babylonjs/lite";
import { DRAW_ORDER, SEE_THROUGH_ORDER, createDrawOrders } from "@csarkosh/engine/game/lite/drawOrder";
import { baseColourPlugin, surfaceSplitPlugin, surfaceWetPlugin } from "@csarkosh/engine/game/lite/forestPlugins";
import { noParts, type NoPartsApi } from "@csarkosh/engine/game/lite/noParts";
import { createLeaner } from "./leanMesh.js";
import { townBlurPlugin } from "./townBlur.js";
import { packSurface } from "./surfacePack.js";
import type { RenderGame, RenderHost, RenderPlayer, RenderSide, RenderState } from "@csarkosh/engine/game/lite/renderGame";
import type { ViewFrustumPlane } from "@csarkosh/engine/game/lite/cameraPose";
import { PROP_ROUGHNESS } from "@csarkosh/engine/game/propBoxes";
import { SLICE_READ_UNITS, SLICE_WAITS, sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import { WET_CAP } from "@csarkosh/engine/game/wetSurface";
import { townStart } from "../../sim/town/start.js";
import { AWAY, CARD, MODELS_WAIT_S } from "./away.js";
import { modelsAhead } from "./modelsAhead.js";
import { createBridgeStream, type BridgeStream } from "./bridgeParts.js";
import { nearestBridgeLamps } from "./bridgeLamps.js";
import { createJettyStream, type JettyStream } from "./jettyParts.js";
import { createRoadsideStream, type RoadsideStream } from "./roadsideParts.js";
import { createPadStream, type PadStream } from "./padParts.js";
import { createForestStream, type ForestStream } from "../forest/placeParts.js";
import { BUILD_REACH as ROAD_REACH, createHighwayStream, type HighwayStream } from "./highwayParts.js";
import { createInlandStream, type InlandStream } from "./inlandRoadParts.js";
import { createRailStream, type RailStream } from "./railParts.js";
import { SignAtlas } from "./signAtlas.js";
import { createPaintSurface, paintRequest } from "./signPaint.js";
import { townGeometry, townGround, type TownBatch } from "./townGeometry.js";
import { fleetOf } from "./props/vehicleFleet.js";
import { createVehicleParts, type VehicleParts } from "./props/vehicleParts.js";
import { drivenGround, spanOver } from "../car/drivenGround.js";
import { spanBlocks } from "../car/spanSolids.js";
import { createCarParts, type CarParts } from "../car/carParts.js";
import { carDebug, type CarDebug, type CarDebugSource, type LampSeen } from "../car/carDebug.js";
import { heldStep } from "../car/carHeld.js";
import { headlightsFor, litFor } from "../car/headlights.js";
import { writeRetro } from "./retroLamp.js";
import { promptShown, voiceShown } from "../car/side.js";
import { FOOT, SEATED, type Car, type Ride } from "../../sim/car/types.js";
import { townSolids } from "../../sim/town/solid.js";
import { propSolids } from "../../sim/town/propSolid.js";
import { BOX_MARGIN, PROP_THIN_HALF, PROP_TOP, boxBlocks, carBlocks, newChase, seatStep, seatTarget, settleChase, stepChase, underGround } from "../car/chaseCamera.js";
import { NO_SHOT, newCine, stepCine, stepScripted } from "../car/cineCamera.js";
import { VIEW_SCRIPT, createViewKeys, type KeyTarget } from "../car/viewKeys.js";
import { peopleFor, personWorld } from "./people.js";
import { openDowntownUnits, outdoorPeopleFor, outdoorWorld } from "./outdoorPeople.js";
import { createPeopleShade } from "./peopleShade.js";
import { emptyPeopleLamps, writePeopleLamps } from "./peopleLight.js";
import { loadHandParts, type HandHost, type HandParts } from "../hand/handParts.js";
import { loadWatchParts, type WatchParts } from "../hand/watchParts.js";
import { WATCH_SEEN } from "../hand/watchSeen.js";
import { SWAY_INPUT, createArmSway } from "../hand/armSway.js";
import { DRUNK_VIEW } from "../needs/drunkLook.js";
import { servedAt } from "../needs/served.js";
import { isDrink, sipAt, type Sip } from "../needs/sips.js";
import { drinksNow, levelOf, type Needs } from "../../sim/needs/needs.js";
import { after, createLateJoin, nextFrame, type LateJoin } from "./lateJoin.js";
import { HAND_SWITCH } from "../hand/handSwitch.js";
import { roomDrawn } from "../insideReady.js";
import { createInsideParts, hidesTown, insidePeople, whereOf, type InsideParts } from "./insideParts.js";
import { fitsInRoom, roomOf, SITTING, WASHING, type Inside } from "../../sim/inside/rooms.js";
import { WALKER_KEY, createPeopleParts, type PeopleParts, type PlacedPerson } from "./peopleParts.js";
import { newDazzle, shieldOf, stepDazzle, type DazzleSet } from "./peopleDazzle.js";
import { fenceHolds, newFence, stepFence } from "./peopleFence.js";
import { coverOf, hornHolds, newHorn, stepHorn } from "./peopleHorn.js";
import { createAhead, createArmLoad, whenJoined } from "../hand/armLoad.js";
import { TORCH_ANGLE, createWarmUp, lightTorch, newTorchState } from "../hand/handLight.js";
import { ACT_SPECS, DIVE, RUN, SHOVE_LANDS } from "./dive.js";
import { newReact, nudgeOf, pairUp, stepReact, venueOfReason, venueOfTrade, type Nudge, type ReactPlayer, type Seen } from "./peopleReact.js";
import { noseOf, stepNeeds, type NeedsPlayer } from "./peopleNeeds.js";
import { newWaiter, stepWaiter } from "./waiter.js";
import { SEATED_DROP, seatKindOf, seatedDrop, stepEyeDrop } from "../needs/seatedView.js";
import { newTemper, provoke as provokeTemper, stepTemper, temperState } from "./peopleTemper.js";
import { createSplashParts, type SplashParts } from "./splashParts.js";
import { newWalkerTimes, stepWalkerTimes, walkerDone, walkerHour, walkerStill } from "./walkerTime.js";
import { setPlayerPush } from "./playerPush.js";
import { indoorLife, noLife, setIndoorLife } from "./indoorLife.js";
import { captionsOf, showCaptions, SIDE_SAID, type Caption } from "./speech.js";
import { cameraAxes, restAxes } from "@csarkosh/engine/game/lite/cameraPose";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { heldBy, tradeAt } from "./handHeld.js";
import { alongAt, walkCapacity, walkerJob, walkerWorld, type Walker } from "./walkers.js";
import { doorsFor, hiddenByDoor, movingDoors, type DoorBook } from "./openDoors.js";
import { standInGeometry } from "./props/vehicleStandIn.js";
import { INTERIOR_SET, MAX_DOORS, RANK_UNITS, emptyTownReady, keepLightUniform, knockMatrix, lampsLitBy, otherLightUniform, windowLightUniform, townSurfacePlugin, writeDoors, writeKnocked, writeLamps, writeSceneKeep, writeWash, type HomeWash, type SceneKeep, type KnockMove, type TownReady, type WindowLight } from "./townMaterial.js";
import { fallenBy, knockMoves, newKnocked, stepKnocked, type Down } from "./knocked.js";
import { MARKS_MOST, markMatrices, newStruck, rockOf, shoveMove, stepStruck, struckMoves, struckSolids } from "./struck.js";
import { createDamageParts, type DamageParts } from "./damageParts.js";
import type { CarPose } from "../car/carPose.js";
import type { Vehicle } from "../../sim/town/types.js";
import { drawnKnockablesFor, fenceHeightsFor } from "./knockedDrawn.js";
import { MAX_LAMPS, emptyLampList, fillLamps, type Lamp } from "./lampLight.js";
import { lampSites } from "./props/lamps.js";
import { createWaterStreaks, type WaterStreaks } from "./waterStreaks.js";
import type { GameLook } from "@csarkosh/engine/game/gameLook";
import { PORTASHTON_LOOK, daylightAt, litGainAt } from "../../look.js";
import { createTownTextures, TOWN_IMAGES, type TownTextures } from "./townTextures.js";
import { createPackedMesh, packedBytes } from "./vertexPack.js";

/** A cell's mesh with what the view's test needs of it. */
type Made = { mesh: Mesh; layer: TownBatch["layer"]; x: number; y: number; z: number; radius: number; shown: boolean; /** The model this car stands in for, until the model's meshes are made. */ model?: string };

/**
 * How far toward the eye the flat layer is drawn, so that it lies over the terrain it is laid on: steps of a 24-bit depth buffer (the
 * engine's `ahead`). Positive: the renderer's depth runs from 1 at the near plane to 0 far away, so toward the eye is up. With it negative
 * the layer is drawn behind the terrain instead, and a surface with no cut under it (a yard's drive, a walk, a patch) is seen only from a
 * few metres (`depthLead.test.ts`).
 *
 * The slope's share of the engine's offset is not used (0). It is worked out at each vertex and drawn as the triangle's own run between
 * them, so two flat surfaces at one place get different shares of it wherever their triangles differ, by far more than a rank's step: a
 * patch of large triangles on a roadway of small ones was eaten by the roadway in a wedge that moved with the eye, and the ground was drawn
 * over the foot of a wall or a step near by. The steps alone are the same at every point of every surface, so the ranks hold.
 */

/** Whether a batch's layer is cover for the rain (`hardCover`): what stands (the buildings, the piers) and the ground the town lays (the streets, the sidewalks, the paved ground), which the rain lands on and splashes. */
export function isRainCover(layer: string): boolean {
  return layer === "solid" || layer === "flat";
}
export const FLAT_AHEAD_UNITS = 120;
export const FLAT_AHEAD_SLOPE = 0;
/** Where among the see-through draws a room's haze stands: after the cars' shadows and before the lettering and the glass, which are laid over it. */
export const HAZE_ORDER = SEE_THROUGH_ORDER.lettering - 1;
/** Where the lettering stands on a tier whose glass writes its whole pixel (`townBlur.ts`): after the glass. */
export const LETTERING_OVER_GLASS = SEE_THROUGH_ORDER.glass + 1;

/** The state of a game that has no cars. */
const NO_CARS: readonly Car[] = [];
const NO_POSES: readonly CarPose[] = [];
const NO_DOWNS: readonly Down[] = [];

/** What a measuring tool may read of the town's people (`globalThis.__portAshtonPeople`, while the town's part lives). */
export type PeopleDebug = {
  /** Everyone drawn at the last frame, where their schedule has them. */
  seen(): Seen[];
  /** The lines being said now. */
  said(): { key: number; text: string; x: number; y: number; z: number; age: number; life: number; kind: string }[];
  /** How far a person is moved off their schedule now (`peopleReact.ts`), or null for one who is not. */
  moved(key: number): { dx: number; dy: number; dz: number; yaw: number; lx: number; lz: number; lean: number } | null;
  /**
   * Makes a person react as if a car came at them from behind (`car`), someone walked into their back (`walker`), someone ran into them at a
   * sprint from in front, behind or their right (`tackle`, `tackle-back`, `tackle-side`: `peopleTemper.ts`; at the harbour's edge, into the water), or they had had enough (`angry`),
   * by the frame's own rules: for looking at a reaction without driving or running at anyone. Answers whether they did.
   */
  provoke(key: number, what: "car" | "walker" | "tackle" | "tackle-back" | "tackle-side" | "angry"): boolean;
  /** The state a person is in by `peopleTemper.ts`, and what holds and throws the local player now. */
  temper(key: number): string;
  push(): { holds: number; left: number };
  /** Slows what the people's records step by (1 as they are, 0 held still), for looking at a moment of a reaction: their clips play on at their own speed. */
  slow(scale: number): void;
  /** The splashes of people going into the harbour, with how old each is (s). */
  splashes(): { x: number; z: number; at: number; size: number; age: number }[];
};

/** How far the hour moves before the materials are written again (a hundredth of an hour). */
const HOUR_STEP = 0.01;
/** Where the dark at the walls' feet stands (`footShade.ts`): over the water, before the cars' shadows and everything laid over the ground after them. */
export const SHADE_ORDER = SEE_THROUGH_ORDER.carShadow - 1;
/** The dark at the walls' feet is drawn this many depth steps ahead of where it lies: past the flat ground's own (`FLAT_AHEAD_UNITS`) and its highest rank's, which it lies over. */
export const SHADE_AHEAD_UNITS = FLAT_AHEAD_UNITS + 16 * RANK_UNITS;
/** How far the eye moves before the lamp list is chosen again, metres. */
const NO_LAMPS: readonly Lamp[] = [];
const LAMP_EYE_STEP = 0.25;
/** The lamps the low tier is lit by (a loop of twelve in each fragment, not twenty-four). */
const LOW_LAMPS = 12;

/** Takes out of `list`, in place and keeping its order, each stand-in whose model `ready` says is made, and hands it to `drop` once. A stand-in of a model that is not ready (its file still loading, or failed) stays. */
export function retireStandIns<T extends { model?: string }>(list: T[], ready: (model: string) => boolean, drop: (m: T) => void): void {
  let kept = -1;
  for (let i = 0; i < list.length; i++) {
    const m = list[i] as T;
    if (m.model !== undefined && ready(m.model)) {
      if (kept < 0) kept = i;
      drop(m);
    } else if (kept >= 0) list[kept++] = m;
  }
  if (kept >= 0) list.length = kept;
}

/** The bounding sphere of a batch's positions: the middle of its box and half the box's diagonal. */
export function boundsOf(positions: Float32Array): { x: number; y: number; z: number; radius: number } {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let a = 0; a < 3; a++) {
      const p = positions[i + a] as number;
      if (p < (lo[a] as number)) lo[a] = p;
      if (p > (hi[a] as number)) hi[a] = p;
    }
  }
  const x = ((lo[0] as number) + (hi[0] as number)) / 2;
  const y = ((lo[1] as number) + (hi[1] as number)) / 2;
  const z = ((lo[2] as number) + (hi[2] as number)) / 2;
  const dx = (hi[0] as number) - (lo[0] as number);
  const dy = (hi[1] as number) - (lo[1] as number);
  const dz = (hi[2] as number) - (lo[2] as number);
  return { x, y, z, radius: Math.sqrt(dx * dx + dy * dy + dz * dz) / 2 };
}

function inView(planes: readonly ViewFrustumPlane[], m: Made): boolean {
  for (const plane of planes) {
    if (plane.normal.x * m.x + plane.normal.y * m.y + plane.normal.z * m.z + plane.d <= -m.radius) return false;
  }
  return true;
}

/**
 * What a session that starts on the highway asks of the town's parts (`../driveIn/driveInGame.ts`).
 *
 * `from`: the place it starts at, in the car; it is cut to as the car sets off. The town's cells are
 * made nearest `near` first (the place itself where none is given), after the highway's and the railroad's round it; the models (the car's, the people's, the parked
 * vehicles') are asked for at once and not after the town; and the world is not ready to be seen (`ready`) until the town, the road and the railroad
 * round the camera, the car and those models all stand: the road is under the car on the first frame, and the town's making, whose first slice
 * alone is a long frame, is not in the scene. What the session has of all this is on `AWAY` (`away.ts`), for the scene and the card: past the wait's
 * bound the road, the railroad and the car's meshes are enough (it is shown as its pipelines land), and from the bound or the cut to a little after the
 * hand-over no model is fetched, read, made or drawn: one in the scene whole by then stays, hidden.
 */
export type StartAway = { from?: (seed: number) => { x: number; z: number }; near?: (seed: number) => { x: number; z: number } };

/** How many frames together all that is waited for has stood before the renderer says so: what came last has been drawn. */
const STANDS_FRAMES = 3;
/** How many times the town's making may wait for the road's, frames: a road that cannot be made does not keep the town from being. */
const ROAD_FIRST_FRAMES = 600;

/**
 * The town's parts, with what a film or the cold open may ask of them: its windows' light, the look its glows' gain reads (play's by default), no people (`people: false`: none outside or in the rooms, and no walkers),
 * no arm loaded before it is wanted (`armsAhead: false`), what of its light a scene keeps where it is seen from (`sceneKeep`, read once the town's seed is known), and a house washed whole in a light of its own (`wash`: read each frame at the eye on the world's seed, with the lens the frame is drawn through, none where it answers null); `townParts` (play)
 * asks nothing. `StartAway` is the drive in's.
 */
export const townPartsWith = (
  opts: { windowLight?: WindowLight; look?: Partial<GameLook>; people?: boolean; armsAhead?: boolean } & { wash?: (seed: number, x: number, y: number, z: number, fov: number) => HomeWash | null; sceneKeep?: (seed: number) => SceneKeep | null } & StartAway,
): RenderGame<RenderState<RenderPlayer>, RenderPlayer, NoPartsApi> => (host: RenderHost) => {
  const look = opts.look ?? PORTASHTON_LOOK;
  // Told once the town, the road and the car stand, where the session starts on the road (`from`).
  let whole: Promise<void> | null = null;
  let tellWhole: (() => void) | null = null;
  let standFrames = 0;
  // The people's and the vehicles' loads are going (only where the session starts on the road; play's begin as the town stands).
  let modelsGoing = false;
  /** Whether the people and the parked vehicles may be drawn: always, but in a session on the highway that has not yet let them. */
  const modelsFree = (): boolean => opts.from === undefined || AWAY.models === "free";
  /**
   * Told once, as the cars and the people are let load for good (as the town stands in play; as `AWAY` frees them where the session starts on the
   * road): the scene's passes wait for their pipelines until the last has joined, and the arms join after them.
   */
  let joinsEnding = false;
  const endJoins = (): void => {
    if (joinsEnding || lateJoin === null) return;
    joinsEnding = true;
    const bodies = [vehicles?.settled, car?.settled, people?.settled];
    void Promise.all(bodies).then(() => {
      lateJoin?.done();
      lateJoin = null;
    });
    void whenJoined(bodies, after).then(() => {
      bodiesJoined = true;
    });
  };
  /** Their loads follow `AWAY`: held from the cut or the bound, and begun (or gone on with) at any other time. */
  const loadModels = (): void => {
    if (AWAY.bound && AWAY.models === "load") AWAY.models = "held";
    if (AWAY.models === "free") endJoins();
    const go = AWAY.models !== "held";
    if (go === modelsGoing) return;
    modelsGoing = go;
    // The network's part as well: what is under way finishes, and no more is begun.
    modelsAhead.hold(!go);
    if (go) {
      vehicles?.begin();
      people?.begin();
    } else {
      vehicles?.hold();
      people?.hold();
    }
  };
  /** How long everything but the models has been ready, seconds, and when that was last counted. */
  let restFor = 0;
  let restAt = NaN;
  /** The models are waited for alone, from the rest's meshes and not its pipelines, for `MODELS_WAIT_S` at the most, and on the card for as long as it stands anyway; then they are held. */
  const waitModels = (): void => {
    if (AWAY.models !== "load") return;
    const now = performance.now();
    const rest = highway?.stands() === true && rail?.stands(ROAD_REACH) === true && car?.made() === true && side.waiting() === 0;
    // A page that stood still was not waiting.
    if (rest && restAt === restAt) restFor += Math.min(1, (now - restAt) / 1000);
    restAt = rest ? now : NaN;
    if (CARD.up && restFor >= MODELS_WAIT_S) AWAY.models = "held";
  };
  /** Whether what the session waits for stands: the road, the railroad and the car always (the car by its meshes past the wait's bound, and before it with its own pipelines); the town, unless the wait's bound has come; the models while they load, and none half read while they are held. */
  const standsNow = (): boolean => {
    if (highway?.stands() !== true || rail?.stands(ROAD_REACH) !== true || (AWAY.bound ? car?.made() : car?.stands()) !== true) return false;
    if (AWAY.models === "held" && (vehicles?.busy() === true || people?.busy() === true)) return false;
    if (AWAY.bound) return true;
    return side.waiting() === 0 && (AWAY.models !== "load" || (vehicles?.waiting() ?? 0) + (people?.waiting() ?? 0) === 0);
  };
  // What the lamps' thrown light and the people's lamps are scaled by, with the film's dimming of the other night lights (1 in play).
  const otherGain = opts.windowLight?.others ?? 1;
  const base = noParts(host);
  const made: Made[] = [];
  // The meshes whose arrays the GPU has not yet all taken (`leanMesh.ts`).
  const leaner = createLeaner();
  const owner = {};
  const walkOwner = {};
  let disposed = false;
  let building = false;
  let left = 0;
  // What the town makes in all, for a loading screen's count (`RenderSide.parts`): null until its batches are known.
  let partsTotal: number | null = null;
  let hardCover: { add(mesh: Mesh): void; remove(mesh: Mesh): void } | undefined;
  let standing: SceneContext | null = null;
  let seed: Mesh | null = null;
  let seedScene: SceneContext | null = null;
  // The textures' arrays and the loads that fill them; the materials that read them.
  let textures: TownTextures | null = null;
  const loading = new AbortController();
  const textured: PbrMaterialProps[] = [];
  // The railroad and the power line, streamed along the coast by the camera's place (`railParts.ts`).
  let rail: RailStream | null = null;
  // The highway outside the town's strip, streamed the same way (`highwayParts.ts`).
  let highway: HighwayStream | null = null;
  // The road inland outside the town's own drawing, streamed the same way (`inlandRoadParts.ts`).
  let inland: InlandStream | null = null;
  // The highway's bridge over a river's mouth, streamed by the camera's place too (`bridgeParts.ts`).
  let bridge: BridgeStream | null = null;
  // The jetties at the river's mouth, streamed the same way (`jettyParts.ts`).
  let jetties: JettyStream | null = null;
  // The highway's roadside furniture (`roadsideParts.ts`).
  let roadside: RoadsideStream | null = null;
  // The highway's pull-offs (`padParts.ts`).
  let pads: PadStream | null = null;
  let forestPlaces: ForestStream | null = null;
  // The parked vehicles that stand as real models (`props/vehicleParts.ts`), on the tiers above low: loaded once the town's geometry is made.
  let vehicles: VehicleParts | null = null;
  // The car the players drive (`../car/carParts.ts`): made with the town, loaded once it stands, posed from the state's cars each frame.
  let car: CarParts | null = null;
  // The state the last frame was handed, for the console's reading of the car (`__portAshtonCar`).
  const held: NonNullable<ReturnType<CarDebugSource["state"]>> = { cars: NO_CARS, localId: 0, players: new Map() };
  let holding = false;
  // The chase camera (`../car/chaseCamera.ts`): its state, the eye it eases from, the shot it answers, and what the console reads. The chase is new
  // for each world (this part is made again) and starts over whenever the player is on foot or rides another car; a car that jumps is snapped to.
  const chase = newChase();
  const chaseEye = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 };
  /** Where the car the local player is in was drawn at the last frame. */
  const shotCar = { x: NaN, z: NaN };
  const chaseLook = { yaw: 0, pitch: 0, behind: false };
  const chaseShot = { fov: 0 as number | null, centre: { x: 0, z: 0 }, coverAtEye: false };
  const chaseSeen = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: 0, seated: 0, pulled: 0, shot: NO_SHOT };
  // The view's own keys (`../car/viewKeys.ts`): C looks behind, V is the cinematic view (`../car/cineCamera.ts`), which is cut to and from and
  // is the seated player's only: on foot it is off again. The chase is stepped under it all the while, so the view comes back to a camera
  // that is already behind the car.
  const viewKeys = createViewKeys(typeof window === "undefined" ? null : (window as unknown as KeyTarget), () => typeof document !== "undefined" && document.pointerLockElement !== null);
  const cine = newCine();
  let cineOn = false;
  const cinePose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 };
  // A scene's script holds the view (`VIEW_SCRIPT`): the ordinary view's pose as this frame stands it, and the shot being eased out of, while it comes in.
  const chasePoseNow = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 };
  const easedPose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 };
  let chasing = false;
  // The one lamp as the last frame wrote it, for the console's reading (`__portAshtonCar.lamp()`).
  const lampSeen: LampSeen = { on: false, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1, angle: 0, range: 0, intensity: 0, r: 0, g: 0, b: 0 };
  let lampWritten = false;
  // How far into the seat the camera is shown: the ride's own value followed at a bounded rate, so a refused leave eases back out.
  let shownSeat = 0;
  let chasedCar = 0;
  let lastSeconds = -1;
  let drawnGround: ((x: number, z: number) => number) | null = null;
  // The bridges' pylons, which stand in the cameras' way as the buildings do (`../car/spanSolids.ts`).
  let spanBlocked: ((x: number, y: number, z: number) => boolean) | null = null;
  let worldSeed = 0;
  // Whether a point stands in the way of the camera (`chaseCamera.ts`): the drawn ground, a building's footprint (the plan carries no height for it, so a column), a prop's
  // box that is not thin (smaller half-extent at least `PROP_THIN_HALF`) and lower than `PROP_TOP` over the ground there, or another car. One cell of each grid, nothing allocated.
  const blocked = (x: number, y: number, z: number): boolean => {
    if (boxBlocks(townSolids(worldSeed), x, y, z, 0, Infinity, BOX_MARGIN)) return true;
    if (spanBlocked !== null && spanBlocked(x, y, z)) return true;
    if (drawnGround !== null && underGround(drawnGround, x, y, z)) return true;
    if (drawnGround !== null && boxBlocks(propSolids(worldSeed), x, y, z, PROP_THIN_HALF, drawnGround(x, z) + PROP_TOP, BOX_MARGIN)) return true;
    return carBlocks(held.cars, chasedCar, x, y, z);
  };
  // The view's small answer to an arm rising or falling (`../hand/armSway.ts`), added to the eye in `shot`.
  const armSway = createArmSway();
  // How far the eye is down from standing while the local player sits (`../needs/seatedView.ts`), and the server who comes to the table (`waiter.ts`).
  let eyeDrop = 0;
  // The local sitter's drop, worked out once per seat (`../needs/seatedView.ts`).
  let dropKey = -1, dropSeed = 0, dropOf = 0;
  const dropFor = (place: number, spot: number): number => {
    const key = place * 65536 + spot;
    if (key !== dropKey || dropSeed !== worldSeed) {
      const room = roomOf(worldSeed, place);
      dropKey = key;
      dropSeed = worldSeed;
      dropOf = room === undefined ? SEATED_DROP : seatedDrop(seatKindOf(room, spot));
    }
    return dropOf;
  };
  // How far through what they were served the local player is (`../needs/sips.ts`), and whether it is drunk; the head goes back to SIP_PITCH for a sip, level for a bite.
  const sip: Sip = { lift: 0, left: 1, inHand: false };
  let sipDrink = false;
  const SIP_PITCH = -0.2, BITE_PITCH = 0.05;
  // The spot ids of the showers running in the built room this frame, the room, and the clock the water falls by.
  const washing: number[] = [];
  let washRoom = 0;
  let waterClock = 0;
  const addWashing = (p: unknown): void => {
    const ins = (p as { inside?: Inside }).inside;
    if (ins !== undefined && ins.place === washRoom && ins.phase === WASHING) washing.push(ins.spot);
  };
  const waiter = newWaiter();
  // The player's hand and torch (`../hand/handParts.ts`) and the left arm with the watch (`../hand/watchParts.ts`), each loaded from its file when it is first wanted, or ahead of
  // that once the world has stood a while (`../hand/armLoad.ts`); a file that does not load is said so once and its arm is not drawn. Then the materials that read the torch's beam
  // (`FLASH_CODE`: the rooms'); the frame's dt and camera axes.
  let handHost: HandHost | null = null;
  // Whether the cars and the people have joined the scene, each of which builds the scene's pipelines again: no arm joins before (`whenJoined`).
  let bodiesJoined = false;
  const armFailed = (what: string) => (error: unknown): void => {
    if (!armLoads.signal.aborted) console.warn(`${what} could not be loaded and is not drawn:`, error);
  };
  const handLoad = createArmLoad<HandParts>(() => loadHandParts(handHost as HandHost), armFailed("the hand's model"));
  const watchLoad = createArmLoad<WatchParts>(() => loadWatchParts(handHost as HandHost), armFailed("the watch arm's model"));
  const armsAhead = createAhead();
  const arms = [handLoad, watchLoad];
  // The torch's dim light while its arm is loading, and where it is held then.
  const warmUp = createWarmUp(() => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const warmState = newTorchState();
  const warmPlace = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1 };
  const armLoads = new AbortController();
  // The lamps the arms' materials read (as the people's are), and the materials, to be marked dirty when the lamps change.
  const armLamps = emptyPeopleLamps();
  const armMaterials: PbrMaterialProps[] = [];
  const flashReaders: PbrMaterialProps[] = [];
  let frameDt = 0;
  // The scene's passes wait for their pipelines while the cars and the people are still to join (`lateJoin.ts`).
  let lateJoin: LateJoin | null = null;
  let viewAspect = 1.6;
  const handAxes = restAxes();
  // The room a player walks into, built while the local player is in it (`insideParts.ts`), and where the local player is by the rooms as the last frame said.
  let inside: InsideParts | null = null;
  let whereNow = 0;
  let townHidden = false;
  // The people standing in the open shops (`peopleParts.ts`): loaded with the vehicles, once the town is made, and drawn when near.
  let people: PeopleParts | null = null;
  // The light of the lamps and the lit fronts on the water (`waterStreaks.ts`): one draw, laid each frame toward the eye.
  let streaks: WaterStreaks | null = null;
  // The people who walk are made a slice at a time, the scheduler's idle work (`planWalks`), and shown when they are done.
  let walkerList: readonly Walker[] | null = null;
  // The doors the walkers open (`openDoors.ts`), made with the walkers, and whether any was written moving last frame.
  let doors: DoorBook | null = null;
  let doorsMoving = false;
  /** Writes the doors that are open now, at the hour the people are drawn at, as the vertex stage's uniforms (the ten nearest the eye if more are moving). */
  const moveDoors = (): void => {
    if (doors === null || ready === null || people === null) return;
    const moving = movingDoors(doors, people.hourNow());
    if (moving.length === 0 && !doorsMoving) return;
    const eye = host.pose;
    const near = (m: (typeof moving)[number]): number => (m.hx - eye.x) * (m.hx - eye.x) + (m.hz - eye.z) * (m.hz - eye.z);
    const list = moving.length > MAX_DOORS ? [...moving].sort((p, q) => near(p) - near(q)).slice(0, MAX_DOORS) : moving;
    writeDoors(ready, list);
    doorsMoving = list.length > 0;
    for (const m of textured) markMaterialUboDirty(m);
  };
  // The hour of day last written to the materials (12 until a frame says otherwise), and their record.
  let shownHour = 12;
  // What the cars have knocked down and is not standing now (`knocked.ts`), what they have struck that does not give way (`struck.ts`: the marks left
  // and the things shoved), the cars both are worked out from, and whether anything was written moved last frame.
  const knocked = newKnocked();
  const struck = newStruck();
  const knockCars: CarPose[] = [];
  const knockList: KnockMove[] = [];
  let knockedDown = false;
  // The marks of damage, drawn (`damageParts.ts`), and the parked vehicles drawn moved as models last frame, to be put back when their shove is over.
  let damage: DamageParts | null = null;
  const markBuffer = new Float32Array(MARKS_MOST * 16);
  const shoveMatrix = new Float32Array(16);
  let movedModels: Vehicle[] = [];
  let movedNow: Vehicle[] = [];
  /** The things the frame's cars run into go down or are shoved and marked, the ones whose time is up are put back, and the vertex stage, the vehicles' models and the marks are told. */
  const layDown = (cars: readonly Car[], dt: number): void => {
    if (ready === null || drawnGround === null || car === null) return;
    knockCars.length = 0;
    for (const c of cars) {
      const p = car.pose(c.id);
      if (p !== null) knockCars.push(p);
    }
    const ground = drawnGround;
    const solids = struckSolids(worldSeed);
    stepKnocked(knocked, drawnKnockablesFor(worldSeed), knockCars, dt, (k) => ground(k.x, k.z));
    stepStruck(struck, solids, knockCars, dt);
    // A parked vehicle that is a model is moved by its own matrix; one that is part of the town's batches, and a dumpster, by the vertex stage.
    movedNow.length = 0;
    for (const s of struck.shoves) {
      const solid = solids[s.solid];
      if (solid === undefined || solid.vehicle === null || vehicles === null) continue;
      vehicles.moved(solid.vehicle, knockMatrix(shoveMove(s, solid), shoveMatrix));
      movedNow.push(solid.vehicle);
    }
    for (const v of movedModels) if (!movedNow.includes(v)) vehicles?.moved(v, null);
    const spare = movedModels;
    movedModels = movedNow;
    movedNow = spare;
    damage?.frame(markBuffer, markMatrices(struck, solids, markBuffer));
    const moving = knocked.list.length > 0 || struck.shoves.length > 0;
    if (!moving && !knockedDown) return;
    knockList.length = 0;
    writeKnocked(ready, struckMoves(struck, solids, knockMoves(knocked, knockList)));
    knockedDown = moving;
    for (const m of textured) markMaterialUboDirty(m);
  };
  // How the people answer the player (`peopleReact.ts`): who is drawn, the local player, what each says, and the view the captions are placed on.
  const react = newReact(DIVE, ACT_SPECS);
  const temper = newTemper();
  const heardLife = noLife();
  // Who has a torch in their face (`peopleDazzle.ts`).
  const dazzle: DazzleSet = newDazzle();
  // Who has a car's horn sounded at them (`peopleHorn.ts`).
  const horn = newHorn();
  // Who has seen a fence come down, or met one that lies (`peopleFence.ts`).
  const fence = newFence();
  const fenceHeight = (id: number): number => fenceHeightsFor(worldSeed).get(id) ?? NaN;
  // The walkers the player has stopped, each with a clock of their own (`walkerTime.ts`).
  const walkerTimes = newWalkerTimes();
  const heldWalkers: { id: number; held: boolean; still: boolean }[] = [];
  /** One who has had the torch in their face once too often: angry, as one walked into once too often (`peopleTemper.ts`), unless they already are, or are down or running. */
  const hadEnough = (p: Seen): void => {
    if (temperState(temper, p.key) === "calm") provokeTemper(temper, react, seen, p);
  };
  const seen: Seen[] = [];
  const captions: Caption[] = [];
  const speechAxes = restAxes();
  const reactPlayer = { x: 0, y: 0, z: 0, vx: 0, vz: 0, onFoot: true };
  /** Whether a place is in a building or a thing that stands: nobody jumps or is knocked into one. */
  const standBlocked = (x: number, z: number): boolean =>
    boxBlocks(townSolids(worldSeed), x, 0, z, 0, Infinity, 0.25) || boxBlocks(propSolids(worldSeed), x, 0, z, 0, Infinity, 0.25);
  /** The same in the room the local player is in: its walls and what its design holds (`fitsInRoom`), so nobody is knocked or falls through them. */
  const roomBlocked = (x: number, z: number): boolean => {
    const room = roomOf(worldSeed, whereNow);
    return room !== undefined && !fitsInRoom(room, { x, z });
  };
  const blockedNow = (): ((x: number, z: number) => boolean) => (whereNow === 0 ? standBlocked : roomBlocked);
  // What one outside stands on (the made ground, or a deck over it), once the town is made: where it is at the sea's level or under, it is the
  // harbour's water, and one knocked over the edge goes into it (`peopleOverboard.ts`). And the splashes drawn (`splashParts.ts`).
  let surfaceNow: ((x: number, z: number) => number) | null = null;
  let peopleSlow = 1;
  let splashes: SplashParts | null = null;
  const temperWorld: { blocked: (x: number, z: number) => boolean; run: number | null; contact: number | null; surface: ((x: number, z: number) => number) | null } = { blocked: standBlocked, run: RUN === null ? null : RUN.stride / RUN.cycle, contact: SHOVE_LANDS, surface: null };
  /** Every player's needs as the people answer them (`peopleNeeds.ts`): the records are reused, and `needsNow` holds this frame's. */
  const needsPool: NeedsPlayer[] = [];
  const needsNow: NeedsPlayer[] = [];
  const needsOf = (state: { readonly players: ReadonlyMap<number, unknown>; readonly tick?: number }): readonly NeedsPlayer[] => {
    needsNow.length = 0;
    const tick = state.tick ?? 0;
    for (const w of state.players.values()) {
      const q = w as { pos: { x: number; y: number; z: number }; needs?: Needs; inside?: Inside } | undefined;
      if (q === undefined || q.needs === undefined) continue;
      const smell = levelOf(q.needs, "smell", tick), hunger = levelOf(q.needs, "hunger", tick), thirst = levelOf(q.needs, "thirst", tick), sleep = levelOf(q.needs, "sleep", tick);
      const drinks = drinksNow(q.needs, tick);
      const drunk = drinks >= 6 ? 2 : drinks >= 4 ? 1 : 0;
      if (smell === 0 && drunk === 0 && hunger < 2 && thirst < 2 && sleep < 2) continue;
      let r = needsPool[needsNow.length];
      if (r === undefined) {
        r = { x: 0, y: 0, z: 0, smell: 0, drunk: 0, hunger: 0, thirst: 0, sleep: 0, place: 0 };
        needsPool.push(r);
      }
      r.x = q.pos.x;
      r.y = q.pos.y - PLAYER_HALF.y;
      r.z = q.pos.z;
      r.smell = smell;
      r.drunk = drunk;
      r.hunger = hunger;
      r.thirst = thirst;
      r.sleep = sleep;
      r.place = q.inside === undefined ? 0 : whereOf(q.inside);
      needsNow.push(r);
    }
    return needsNow;
  };
  /** Whether a person is left alone by the needs' answer: angry or standing their ground (`peopleTemper.ts`). */
  const leaveAlone = (key: number): boolean => temperState(temper, key) !== "calm";
  /** The people drawn answer the cars and the local player: a jump from a car, a step back from a shove, a greeting, a word between two. */
  const answer = (state: { readonly players: ReadonlyMap<number, unknown> }, localId: number, dt: number): void => {
    if (people === null) {
      // No one here (not yet made, or a town with none): nobody pushes the player and no room is heard, whatever a town before this one left.
      setPlayerPush(null);
      setIndoorLife(null);
      return;
    }
    seen.length = 0;
    people.each((p) => seen.push(p));
    const me = state.players.get(localId) as { pos: { x: number; y: number; z: number }; vel: { x: number; y: number; z: number }; ride?: Ride } | undefined;
    let player: ReactPlayer | null = null;
    if (me !== undefined) {
      reactPlayer.x = me.pos.x;
      reactPlayer.y = me.pos.y - PLAYER_HALF.y;
      reactPlayer.z = me.pos.z;
      reactPlayer.vx = me.vel.x;
      reactPlayer.vz = me.vel.z;
      reactPlayer.onFoot = me.ride === undefined || me.ride.phase === FOOT;
      player = reactPlayer;
    }
    // In a room the walls are the room's own, and what its design holds; and there is no water.
    temperWorld.blocked = blockedNow();
    temperWorld.surface = whereNow === 0 ? surfaceNow : null;
    // (A measuring tool may slow the people down: `__portAshtonPeople.slow`.)
    const peopleDt = dt * peopleSlow;
    stepTemper(temper, react, seen, player, peopleDt, temperWorld);
    splashes?.frame(temper.splashes, temper.clock);
    stepReact(react, seen, whereNow === 0 ? knockCars : NO_POSES, player, peopleDt, shownHour, blockedNow());
    // Whoever smells, is drunk or is very hungry, thirsty or tired, among all the players, is answered by the people near them (`peopleNeeds.ts`).
    stepNeeds(react, seen, needsOf(state as { readonly players: ReadonlyMap<number, unknown>; readonly tick?: number }), peopleDt, shownHour, whereNow, blockedNow(), leaveAlone);
    // The server of the local player's table, while they sit in a room that serves (`waiter.ts`).
    stepWaiter(waiter, react, seen, whereNow === 0 ? undefined : roomOf(worldSeed, whereNow), blockedNow(), leaveAlone);
    // What holds and throws the local player, for the commands the game sends (`playerPush.ts`).
    setPlayerPush(player !== null && player.onFoot ? temper.push : null);
    // What the street hears of the rooms (`indoorLife.ts`): only from the street, and only by a player on foot (a car's own noise is in the way).
    setIndoorLife(whereNow === 0 && player !== null && player.onFoot ? indoorLife(seen, player, heardLife) : null);
    // (One with the torch in their face once too often has had enough, as one walked into once too often has: `peopleTemper.ts`. One already angry, down or running is left as they are.)
    stepDazzle(dazzle, react, seen, handLoad.made()?.torch ?? null, TORCH_ANGLE / 2, player, dt, whereNow !== 0, blockedNow(), hadEnough);
    stepHorn(horn, react, temper, seen, whereNow === 0 ? knockCars : NO_POSES, player, peopleDt);
    stepFence(fence, react, temper, seen, whereNow === 0 ? knocked.list : NO_DOWNS, fenceHeight, whereNow === 0 ? knockCars : NO_POSES, held.localId, player, peopleDt, temperWorld);
    // The walkers' own clocks (`walkerTime.ts`): one who is off their path for any of the above (moved, down, angry, dazzled, on their way back) is
    // held, and their trip waits for them; one who is held and is not being moved stands.
    if (people !== null) {
      heldWalkers.length = 0;
      for (const p of seen) {
        if (!p.walking) continue;
        const m = react.minds.get(p.key);
        const lit = dazzle.people.get(p.key);
        const moving = m !== undefined && (m.dur > 0 || m.dive >= 0);
        const off = m !== undefined && (m.ox !== 0 || m.oz !== 0);
        const kept = temperState(temper, p.key) !== "calm" || (lit !== undefined && (lit.anchored || lit.weight > 0)) || hornHolds(horn, p.key) || fenceHolds(fence, p.key);
        heldWalkers.push({ id: p.key - WALKER_KEY, held: moving || off || kept, still: !moving && (off || kept) });
      }
      stepWalkerTimes(walkerTimes, heldWalkers, people.hourNow());
    }
  };
  let ready: TownReady | null = null;
  // Every lamp the town has (once the town's plan is known), the nearest lit ones to the eye as the materials were last written, and where the eye and the hour then were.
  let lamps: readonly Lamp[] = [];
  const lampList = emptyLampList();
  let lampEye = { x: Infinity, y: 0, z: 0 };
  let lampHour = -1;
  let lampsLit = false;
  let lampMax = MAX_LAMPS;

  const side: RenderSide<RenderState<RenderPlayer>, RenderPlayer> = {
    ...base.side,
    // The shops' glass reads the frame the opaque draws left, to show each room out of focus (`townBlur.ts`): the medium and low tiers keep it too (the low tier's scene pass is broken by the engine's renderer, `lite/renderer.ts`).
    keepsFrame: true,
    // The ground keeps the marks the cars' wheels leave off the road (`../car/wheelMarks.ts`).
    marksGround: true,

    // The renderer hands the hour of day with the view each frame (the console's `time`): the town's shaders and its people follow it.
    wildlife: {
      ...base.side.wildlife,
      look(state, x, y, z, yaw, pitch, fov, aspect, hour, mist) {
        base.side.wildlife.look(state, x, y, z, yaw, pitch, fov, aspect, hour, mist);
        viewAspect = aspect;
        // What the people are saying, and the lines a session's side put in the world (the front desk's clerk), placed on this frame's view for the HUD (`speech.ts`).
        showCaptions(captionsOf(react.said, x, y, z, cameraAxes(yaw, pitch, 0, speechAxes), fov, aspect, captions, SIDE_SAID));
        const moved = Math.abs(hour - shownHour) > HOUR_STEP;
        if (moved) {
          shownHour = hour;
          if (ready !== null) {
            ready.townHour[0] = hour;
            ready.townGlow[0] = litGainAt(hour, look);
            ready.townDay[0] = daylightAt(hour);
            for (const m of textured) markMaterialUboDirty(m);
          }
          people?.setHour(hour);
        }
        streaks?.frame(x, y, z, hour, litGainAt(hour, look) * otherGain, performance.now() / 1000);
        // The lamps' light: the lamps that reach the eye most, written when the eye or the hour has moved (and not at all through the day, when no lamp is lit).
        if (ready !== null && lamps.length > 0) {
          const near = (x - lampEye.x) * (x - lampEye.x) + (z - lampEye.z) * (z - lampEye.z) + (y - lampEye.y) * (y - lampEye.y) < LAMP_EYE_STEP * LAMP_EYE_STEP;
          if (!near || Math.abs(hour - lampHour) > HOUR_STEP) {
            lampEye = { x, y, z };
            lampHour = hour;
            // The bridge's lamps enter the list by the four nearest the eye (`bridgeLamps.ts`), and only in the dark.
            fillLamps(lamps, x, y, z, hour, lampList, lampMax, hour < 7 || hour > 17 ? nearestBridgeLamps(worldSeed, x, y, z) : NO_LAMPS);
            if (lampList.count > 0 || lampsLit) {
              lampsLit = lampList.count > 0;
              writeLamps(ready, lampList, otherGain);
              people?.setLamps(lampList, litGainAt(hour, look) * otherGain);
              writePeopleLamps(armLamps, lampList, litGainAt(hour, look) * otherGain);
              for (const m of armMaterials) markMaterialUboDirty(m);
              for (const m of textured) markMaterialUboDirty(m);
            }
          }
        }
        // A house washed in light (the cold open's home), at the eye's distance: the materials told only when it moves.
        if (ready !== null && opts.wash !== undefined && host.forest !== null && writeWash(ready, opts.wash(host.forest.seed, x, y, z, fov))) for (const m of textured) markMaterialUboDirty(m);
      },
    },

    early({ engine, scene }) {
      // Lite builds the PBR pipelines of a scene's meshes by the build made when the scene is registered, and that build knows
      // vertex colours only if a mesh of the scene had them then (the engine's lake panorama does the same): so one mesh that
      // is never shown stands in the scene from the start with a colour a vertex, a triangle of no size.
      seed = createPackedMesh(engine, "town_colour_seed", {
        positions: new Float32Array(9), normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), indices: new Uint32Array([0, 1, 2]), uvs: undefined, colors: new Float32Array(12).fill(1),
      });
      seed.material = createPbrMaterial({ baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: PROP_ROUGHNESS });
      setMeshVisible(seed, false);
      addToScene(scene, seed);
      seedScene = scene;
    },

    late({ engine, scene, shared, air, wetAt, ahead, skinClock, hardCover: cover, behind, marks }) {
      const forest = host.forest;
      if (forest === null) return;
      hardCover = cover;
      standing = scene;
      const wet = wetAt(WET_CAP.prop);
      const orders = createDrawOrders(DRAW_ORDER.scenery);
      const low = host.tier === "low";
      ready = emptyTownReady();
      ready.townWindowLight = windowLightUniform(opts.windowLight);
      ready.townOtherLight = otherLightUniform(opts.windowLight);
      ready.townKeep = keepLightUniform(opts.windowLight);
      const keep = opts.sceneKeep?.(forest.seed) ?? null;
      if (keep !== null) writeSceneKeep(ready, keep);
      ready.townHour[0] = shownHour;
      ready.townGlow[0] = litGainAt(shownHour, look);
      ready.townDay[0] = daylightAt(shownHour);
      const readied = ready;
      try {
        textures = createTownTextures(engine, low, loading.signal, (filled) => {
          if (!filled || disposed) return;
          readied.townReady[0] = 1;
          for (const m of textured) markMaterialUboDirty(m);
        });
      } catch (error) {
        // The arrays could not be made (no device to make them on): the town stays flat colour, as it was.
        console.warn("the town's texture arrays could not be made; the town stays flat colour:", error);
        textures = null;
      }
      const material = (flat: boolean, wearsTextures: boolean): PbrMaterialProps => {
        // The vertex colours carry the colour (or the paint the textures are multiplied by): the material's own is white.
        const m = createPbrMaterial({ baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: PROP_ROUGHNESS, usePhysicalLightFalloff: true });
        m.plugins = [
          baseColourPlugin(), ...(wearsTextures && textures !== null ? [townSurfacePlugin(textures, readied, low, undefined, flat)] : []),
          surfaceWetPlugin(wet, shared), ...(flat ? [ahead(FLAT_AHEAD_UNITS, FLAT_AHEAD_SLOPE)] : []), air(),
        ];
        orders.take(m);
        if (wearsTextures) textured.push(m);
        return m;
      };
      // The town's own draw before the railroad's, so where a crossing's panel lies flush with a street the panel is drawn last.
      const wearsTextures = textures !== null;
      // Whether the rooms are seen through their glass out of focus: the frame behind the glass is kept, and the glass has its plugin.
      const through = behind !== undefined && wearsTextures;
      const town = { flat: material(true, wearsTextures), solid: material(false, wearsTextures) };
      // The material of the room a player walks into: the town's solid one with no wet look (a floor indoors is not wet with the rain; the split of the colour that the wet look ends with is kept). It keeps the air, which also carries the display curve and the grade of the tiers with no post chain.
      const indoor = createPbrMaterial({ baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: PROP_ROUGHNESS, usePhysicalLightFalloff: true });
      indoor.plugins = [baseColourPlugin(), ...(wearsTextures && textures !== null ? [townSurfacePlugin(textures, readied, low, undefined, false, undefined, true)] : []), surfaceSplitPlugin(), air()];
      orders.take(indoor);
      if (wearsTextures) textured.push(indoor);
      flashReaders.push(indoor);
      // The arms (`../hand/handModels.ts`): each a real model, loaded the first time it is wanted, drawn with the engine's lighting, the air, the street lamps near the player and
      // a depth shift toward the eye, as the people are. The torch's beam is read by the rooms' own-lit surfaces (`FLASH_CODE`), whose materials the hand tells when it changes.
      handHost = {
        engine, scene, tier: host.tier, air, ahead, lamps: armLamps, signal: armLoads.signal, uploads: host.uploads, ready: () => ready,
        dressed: (m) => armMaterials.push(m), othersJoined: () => bodiesJoined,
        dirty: () => {
          for (const m of flashReaders) markMaterialUboDirty(m);
        },
        blocked,
      };
      // The glass: blended over what is behind it (the rooms), after every opaque draw, with the town's plugin for the sky's reflection. It needs the plugin, so without the textures' arrays there is no glass drawn (the openings show their rooms).
      const glassMaterial = (): PbrMaterialProps => {
        const m = createPbrMaterial({ baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.1, alphaBlend: true, usePhysicalLightFalloff: true });
        m.plugins = [baseColourPlugin(), ...(textures !== null ? [townSurfacePlugin(textures, readied, low)] : []), air()];
        if (textures !== null) textured.push(m);
        return m;
      };
      // The glass of a shop's pane where the frame behind the glass is kept (`townBlur.ts`): the same, opaque. It reads its room from the kept frame, out of focus, and writes the whole pixel, its own depth,
      // and in the frame's alpha how much of the lines behind it it hides, which the engine's line reads (`look.ts`, `lineThrough`).
      const throughMaterial = (): PbrMaterialProps | null => {
        if (!through || behind === undefined || textures === null) return null;
        const m = createPbrMaterial({ baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.1, usePhysicalLightFalloff: true });
        m.plugins = [baseColourPlugin(), townSurfacePlugin(textures, readied, low), townBlurPlugin(behind, shared, low), air()];
        orders.take(m);
        textured.push(m);
        return m;
      };
      // The lettering's atlas (`signAtlas.ts`): planned while the town is built, made at the height its rows reach once every sign is placed, and painted then.
      const atlas = new SignAtlas(low ? 2048 : 4096, low ? 1152 : 2048, low ? 36 : 56);
      let atlasTexture: ReturnType<typeof createTexture2DArray> | null = null;
      const signMaterial = (tex: NonNullable<typeof atlasTexture>): PbrMaterialProps => {
        const m = createPbrMaterial({ baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.7, alphaBlend: true, usePhysicalLightFalloff: true });
        m.plugins = [baseColourPlugin(), townSurfacePlugin(textures as NonNullable<typeof textures>, readied, low, tex), air()];
        textured.push(m);
        return m;
      };
      // The dark at the walls' feet (`footShade.ts`): the glass's material, which reads a sheet by its seed, drawn ahead of the flat ground it lies over.
      const shadeMaterial = (): PbrMaterialProps => {
        const m = createPbrMaterial({ baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1, alphaBlend: true, usePhysicalLightFalloff: true });
        m.plugins = [baseColourPlugin(), ...(textures !== null ? [townSurfacePlugin(textures, readied, low)] : []), ahead(SHADE_AHEAD_UNITS, 0), air()];
        if (textures !== null) textured.push(m);
        return m;
      };
      const seeThrough = wearsTextures ? { glass: glassMaterial(), through: throughMaterial(), sign: null as PbrMaterialProps | null, shade: low ? null : shadeMaterial() } : null;
      // The railroad's own materials (its draw order is its own, after the town's), reading the same texture layers and wear.
      const materials = { flat: material(true, wearsTextures), solid: material(false, wearsTextures) };
      worldSeed = forest.seed;
      const railDraw = { engine, scene, materials, textured: wearsTextures, orders: { flat: orders.of(materials.flat) ?? DRAW_ORDER.scenery, solid: orders.of(materials.solid) ?? DRAW_ORDER.scenery } };
      rail = createRailStream(host, railDraw, worldSeed);
      // The highway's cells share the railroad's flat material (the town's own, with the depth lead of the flat ground) and its draw order.
      highway = createHighwayStream(host, railDraw, worldSeed, low);
      inland = createInlandStream(host, railDraw, worldSeed, low);
      bridge = createBridgeStream(host, railDraw, worldSeed, low);
      jetties = createJettyStream(host, railDraw, worldSeed, low);
      roadside = createRoadsideStream(host, railDraw, worldSeed, low);
      pads = createPadStream(host, railDraw, worldSeed, low);
      forestPlaces = createForestStream(host, railDraw, worldSeed, low);

      const ground = townGround(worldSeed);
      // The ground a car is drawn on and its camera kept over: the town's, with the decks and spans the simulation drives it over (`drivenGround.ts`).
      const driven = drivenGround(ground);
      drawnGround = driven;
      spanBlocked = spanBlocks(worldSeed, BOX_MARGIN);
      const fleet = low ? [] : fleetOf(ground, "full");
      const joins = createLateJoin(scene, { frame: nextFrame, pipelines: whenPbrPipelinesIdle, after });
      lateJoin = joins;
      const joined = (meshes: readonly object[], gone?: () => boolean): Promise<void> => joins.joined(meshes, gone);
      joinsEnding = false;
      if (!low) {
        vehicles = createVehicleParts({
          joined, engine, scene, tier: host.tier, shared, air, wet, jobs: host.jobs, eye: host.pose, uploaded: (bytes) => host.uploads.count("geometry", bytes, 4),
          ...(hardCover === undefined ? {} : { cover: hardCover, redrawCover: () => host.redrawCover() }),
          ...(opts.from === undefined ? {} : { fileAhead: modelsAhead.whole }),
        }, fleet);
      }

      // The car a session on the road starts in is waited for by the cut, and so for its own pipelines alone.
      car = createCarParts({ joined: opts.from === undefined ? joined : (meshes) => joins.own(meshes), engine, scene, tier: host.tier, shared, air, wet, jobs: host.jobs, eye: host.pose, uploaded: (bytes) => host.uploads.count("geometry", bytes, 4), groundAt: driven, overSpan: spanOver(ground), ahead, marks });
      damage = createDamageParts({ engine, scene, air, ahead });
      (globalThis as { __portAshtonCar?: CarDebug }).__portAshtonCar = carDebug({ state: () => (holding ? held : null), pose: (id) => car?.pose(id) ?? null, camera: () => (chasing ? chaseSeen : null), prompt: promptShown, sound: voiceShown, lamp: () => (lampWritten ? lampSeen : null), knocked: () => knocked.list.map((d) => ({ id: d.id, kind: d.kind, x: d.x, z: d.z, angle: fallenBy(d), age: d.age })), struck: () => ({ hits: struck.hits, marks: struck.marks.map((m) => ({ solid: m.solid, x: m.x, y: m.y, z: m.z, size: m.size, age: m.age })), shoves: struck.shoves.map((q) => ({ solid: q.solid, kind: struckSolids(worldSeed)[q.solid]?.kind ?? "", sx: q.sx, sz: q.sz, angle: rockOf(q), since: q.since })) }) });
      // What a measuring tool may read of the people: who is drawn (where their schedule has them), what is being said, and how far a person is moved off their schedule. Copies.
      (globalThis as { __portAshtonPeople?: PeopleDebug }).__portAshtonPeople = {
        seen: () => seen.map((p) => ({ ...p })),
        said: () => react.said.map((q) => ({ ...q })),
        moved(key) {
          const n: Nudge = { dx: 0, dy: 0, dz: 0, yaw: 0, lx: 1, lz: 0, lean: 0, dive: -1, act: "dive", run: false };
          return nudgeOf(react, key, 0, n) ? n : null;
        },
        provoke(key, what) {
          const p = seen.find((q) => q.key === key);
          if (p === undefined) return false;
          // The same rules as a frame's, with a car or a walker made up for the purpose: a car coming at them from behind, or someone walking into their back.
          const bx = -Math.sin(p.yaw);
          const bz = -Math.cos(p.yaw);
          const before = react.said.length;
          // (One in a room is taken to be in the open for it: there is no other way to look at a jump up close.)
          if (what === "car") stepReact(react, seen.map((q) => (q.key === key ? { ...q, sheltered: false } : q)), [{ x: p.x + bx * 5 + bz * 0.3, z: p.z + bz * 5 - bx * 0.3, hx: -bx, hz: -bz, speed: 9, slip: 0 }], null, 0, shownHour, blockedNow());
          else if (what === "walker") stepReact(react, seen, NO_POSES, { x: p.x + bx * 0.45, y: p.y, z: p.z + bz * 0.45, vx: -bx * 1.4, vz: -bz * 1.4, onFoot: true }, 0, shownHour, blockedNow());
          // A sprint into them: from in front, from behind, or into their right side.
          const tackle = what === "tackle" ? [-bx, -bz] : what === "tackle-back" ? [bx, bz] : what === "tackle-side" ? [-bz, bx] : null;
          if (tackle !== null) {
            const [fx, fz] = tackle as [number, number];
            temperWorld.blocked = blockedNow();
            temperWorld.surface = whereNow === 0 ? surfaceNow : null;
            // (From where they are now, which may be off their schedule.)
            const off: Nudge = { dx: 0, dy: 0, dz: 0, yaw: 0, lx: 1, lz: 0, lean: 0, dive: -1, act: "dive", run: false };
            nudgeOf(react, key, 0, off);
            stepTemper(temper, react, seen, { x: p.x + off.dx + fx * 0.8, y: p.y, z: p.z + off.dz + fz * 0.8, vx: -fx * 7, vz: -fz * 7, onFoot: true }, 0, temperWorld);
          } else if (what === "angry") {
            temperWorld.blocked = blockedNow();
            provokeTemper(temper, react, seen, p);
          }
          return react.said.length > before || nudgeOf(react, key, 0, { dx: 0, dy: 0, dz: 0, yaw: 0, lx: 1, lz: 0, lean: 0, dive: -1, act: "dive", run: false });
        },
        temper: (key) => temperState(temper, key),
        push: () => ({ holds: temper.push.holds.length, left: temper.push.left }),
        slow(scale) {
          peopleSlow = Number.isFinite(scale) ? Math.max(0, Math.min(1, scale)) : 1;
        },
        splashes: () => temper.splashes.map((q) => ({ ...q, age: temper.clock - q.at })),
      };
      const plan = ground.plan;
      // The rooms' own textures are not made here: `insideParts.ts` asks for them (and so for this material, which reads them) when a player first walks into a designed room.
      // The material has the town's uniforms (the hour, the glow, the lamps and doors, shared by reference) and a ready flag of its own.
      const interior = wearsTextures
        ? {
            low,
            signal: loading.signal,
            make: (arrays: NonNullable<typeof textures>) => {
              const own: TownReady = { ...readied, townReady: [0] };
              const m = createPbrMaterial({ baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: PROP_ROUGHNESS, usePhysicalLightFalloff: true });
              m.plugins = [baseColourPlugin(), townSurfacePlugin(arrays, own, low, undefined, false, INTERIOR_SET), surfaceSplitPlugin(), air()];
              // Written again whenever the town's are (the hour, and the flashlight's beam, which this material takes: `FLASH_CODE`).
              textured.push(m);
              flashReaders.push(m);
              return {
                material: m,
                landed: (filled: boolean) => {
                  if (!filled || disposed) return;
                  own.townReady[0] = 1;
                  markMaterialUboDirty(m);
                },
              };
            },
          }
        : null;
      const roomsThrough = seeThrough?.through ?? null;
      inside = createInsideParts({ engine, scene, material: indoor, order: orders.of(indoor) ?? DRAW_ORDER.scenery, textured: wearsTextures, ground, detail: low ? "low" : "full", uploads: host.uploads, through: roomsThrough === null ? null : { material: roomsThrough, order: orders.of(roomsThrough) ?? DRAW_ORDER.scenery }, interior });
      lamps = lampsLitBy(lampSites(ground), opts.windowLight);
      lampMax = low ? LOW_LAMPS : MAX_LAMPS;
      // The people and the walkers: none where the town is asked for none (the cold open's empty streets).
      if (opts.people !== false) {
        const roomers = peopleFor(plan);
        const outside = outdoorPeopleFor(plan, ground.anchor);
        const placedBare: PlacedPerson[] = [
          ...roomers.map((person) => ({ person, at: personWorld(ground, plan, person), hours: person.hours, outdoor: false, held: heldBy(person.activity, tradeAt(plan, person.building, person.unit)), venue: venueOfTrade(tradeAt(plan, person.building, person.unit)) })),
          // Two who stand together outside are each other's partner, by their places in this list.
          ...outside.map((person) => ({ person, at: outdoorWorld(ground, person), hours: person.hours, outdoor: true, held: heldBy(person.activity, tradeAt(plan, person.building, person.unit)), venue: venueOfReason(person.reason), ...(person.partner < 0 ? {} : { partner: roomers.length + person.partner }) })),
          // The copies of the three rooms' people in the hidden rooms, shown only to a player in that room.
          ...insidePeople(ground),
        ];
        // In a room, two near each other are together (`pairUp`): the ones at one table, side by side at the bar.
        const together = pairUp(placedBare.map((p, i) => ({ x: p.at.x, z: p.at.z, group: p.outdoor ? `o${i}` : `${p.room ?? 0}:${Math.round(p.at.y * 4)}:${(p.person as { building?: number }).building ?? -1}:${(p.person as { unit?: number }).unit ?? -1}` })));
        // A room's people talk of what the room is (its copy's as the room's own do).
        const venued = (p: PlacedPerson): PlacedPerson => {
          if (p.venue !== undefined) return p;
          const of = p.person as { building?: number; unit?: number };
          return of.building === undefined || of.unit === undefined ? p : { ...p, venue: venueOfTrade(tradeAt(plan, of.building, of.unit)) };
        };
        const placed = placedBare.map((p, i): PlacedPerson => venued(p.outdoor || (together[i] as number) < 0 ? p : { ...p, partner: together[i] as number }));
        const walkCap = walkCapacity(openDowntownUnits(plan));
        // The soft dark under each person shown (`peopleShade.ts`): one draw, written by the people's part with the set it shows and each frame for the walkers; not on the low tier.
        const shade = low ? undefined : createPeopleShade({ engine, scene, air, ahead, aheadUnits: SHADE_AHEAD_UNITS, order: SHADE_ORDER + 0.5 }, placed.length + walkCap);
        // The ground one outside stands on, as `outdoorWorld` has it: one moved off their place is stood on it where they now are, and what they say is over their head there.
        const standAt = (x: number, z: number): number => Math.max(ground.heightAt(x, z), ground.deckAt(x, z));
        react.ground = standAt;
        surfaceNow = standAt;
        splashes = createSplashParts({ engine, scene, air, order: SEE_THROUGH_ORDER.spray + 0.5 });
        people = createPeopleParts(
          { joined, engine, scene, air, clock: skinClock, uploads: host.uploads, eye: host.pose, low, groundAt: standAt, ...(shade === undefined ? {} : { shade }), ...(opts.from === undefined ? {} : { fileAhead: modelsAhead.whole }) },
          placed,
          {
            cap: walkCap, get: () => walkerList,
            // Where a walker is, by their own clock (`walkerTime.ts`: one the player has stopped is late). A door hides them by the day's clock: one who
            // comes to their door late finds it shut, and is gone at its threshold.
            at: (w, hour) => {
              const own = walkerHour(walkerTimes, w.id, hour);
              const along = alongAt(w, own);
              if (along < 0) {
                walkerDone(walkerTimes, w.id);
                return null;
              }
              return doors !== null && hiddenByDoor(doors, w, along, hour) ? null : walkerWorld(ground, w, own);
            },
            along: (w, hour) => alongAt(w, walkerHour(walkerTimes, w.id, hour)),
            still: (w) => walkerStill(walkerTimes, w.id),
          },
        );
        people.setHour(shownHour);
        people.setInside(whereNow);
        people.setNudge((key, yaw, out) => nudgeOf(react, key, yaw, out));
        people.setShield((key) => shieldOf(dazzle, key));
        people.setCover((key) => coverOf(horn, key));
        people.setNose(noseOf);
      }
      streaks = createWaterStreaks({ engine, scene, air, ahead, aheadUnits: SHADE_AHEAD_UNITS, low }, ground);
      // The paint surface and its pixels are this function's alone: they are let go when it returns.
      function* paintAtlas(texture: NonNullable<typeof atlasTexture>): Slices {
        const surface = createPaintSurface(atlas.width, atlas.fittedHeight);
        if (surface === null) return;
        for (let k = 0; k < atlas.requests.length; k++) {
          paintRequest(surface, atlas.requests[k] as (typeof atlas.requests)[number]);
          if (k % 24 === 23) yield;
        }
        const px = surface.ctx.getImageData(0, 0, atlas.width, atlas.fittedHeight);
        updateTexture2DArrayFromPixels(engine, texture, new Uint8Array(px.data.buffer));
        host.uploads.count("textures", px.data.byteLength, 4);
      }

      function* build(): Slices {
        const batches: TownBatch[] = yield* townGeometry(ground, host.tier === "low" ? "low" : "full", (opts.near ?? opts.from ?? townStart)(worldSeed), atlas, through);
        // A code-built car for each model vehicle until its model lands (and for good where its file fails): made first, so they stand with the town's first cells.
        if (fleet.length > 0) batches.unshift(...(yield* standInGeometry(ground, fleet)));
        // The atlas is as tall as its signs reach (the sign batches' UV are already in its terms); made, painted a few signs a slice and uploaded once.
        if (seeThrough !== null) {
          try {
            atlasTexture = createTexture2DArray(engine, atlas.width, atlas.fittedHeight, 1, { mipMaps: true, srgb: true });
          } catch (error) {
            console.warn("the town's lettering atlas could not be made; its signs are not drawn:", error);
          }
          if (atlasTexture !== null) {
            seeThrough.sign = signMaterial(atlasTexture);
            yield* paintAtlas(atlasTexture);
          }
        }
        left = batches.length;
        // The count is known now: every batch, and the texture images the town waits for (`waiting` counts both down).
        partsTotal = batches.length + (textures === null ? 0 : TOWN_IMAGES);
        for (const batch of batches) {
          if (disposed) return;
          const a = batch.arrays;
          if (((batch.layer === "glass" || batch.layer === "haze") && seeThrough === null) || (batch.layer === "through" && (seeThrough === null || seeThrough.through === null)) || (batch.layer === "sign" && (seeThrough === null || seeThrough.sign === null)) || (batch.layer === "shade" && (seeThrough === null || seeThrough.shade === null))) {
            left--;
            continue;
          }
          const mesh = createPackedMesh(engine, `town_${batch.layer}_${batch.cx}_${batch.cz}`, a);
          if (wearsTextures) mesh.pluginVertexData = packSurface(a.surface);
          if (batch.layer === "shade") {
            mesh.material = (seeThrough as NonNullable<typeof seeThrough>).shade as PbrMaterialProps;
            mesh.renderOrder = SHADE_ORDER;
          } else if (batch.layer === "through") {
            // A marked pane is an opaque draw, first in the half of the frame after the break: it writes its own depth and the whole pixel (`townBlur.ts`).
            const own = (seeThrough as NonNullable<typeof seeThrough>).through as PbrMaterialProps;
            mesh.material = own;
            mesh.renderOrder = orders.of(own) ?? DRAW_ORDER.scenery;
            mesh.afterBreak = true;
          } else if (batch.layer === "glass" || batch.layer === "sign" || batch.layer === "haze") {
            // A blended mesh stands at the world's origin among the see-through draws (`drawOrder.ts`); its place says where in them.
            const set = seeThrough as NonNullable<typeof seeThrough>;
            // A room's haze is the glass's material (its sheets say what they are), drawn before the lettering and the glass, which are laid over it.
            mesh.material = batch.layer === "sign" ? (set.sign as PbrMaterialProps) : set.glass;
            // Where a pane reads the frame behind it, it is drawn in the half after the break and writes its whole pixel (its layer above): the lettering is
            // then drawn after the glass, not before it, and stands in front of the pane's depth.
            mesh.renderOrder = batch.layer === "glass" ? SEE_THROUGH_ORDER.glass : batch.layer === "sign" ? (through ? LETTERING_OVER_GLASS : SEE_THROUGH_ORDER.lettering) : HAZE_ORDER;
          } else {
            mesh.material = town[batch.layer];
            mesh.renderOrder = orders.of(town[batch.layer]) ?? DRAW_ORDER.scenery;
          }
          addToScene(scene, mesh);
          host.uploads.count("geometry", packedBytes(a.positions.length / 3, a.indices.length, a.surface.byteLength), 4);
          host.uploads.made();
          if (isRainCover(batch.layer)) hardCover?.add(mesh);
          made.push({ mesh, layer: batch.layer, ...boundsOf(a.positions), shown: true, ...(batch.model === undefined ? {} : { model: batch.model }) });
          leaner.add(mesh);
          left--;
          yield;
        }
        building = false;
        // The town stands; now the vehicles' files are asked for, and each lands when it has.
        if (opts.from !== undefined) return;
        vehicles?.begin();
        car?.begin();
        people?.begin();
        endJoins();
      }

      /** The town's making where the session starts on the road: after the road's cells, and what it throws is said. */
      function* buildAway(): Slices {
        for (let i = 0; i < ROAD_FIRST_FRAMES && !(highway?.stands() === true && rail?.stands(ROAD_REACH) === true); i++) yield SLICE_WAITS;
        try {
          yield* build();
        } catch (error) {
          AWAY.failed = true;
          throw error;
        }
      }

      building = true;
      host.jobs.begin(owner, opts.from === undefined ? build() : buildAway(), false, "town");
      if (opts.from !== undefined) {
        AWAY.renderers++;
        AWAY.stands = false;
        car.begin();
        loadModels();
      }

      // The walkers' trips, as the scheduler's idle work: what is left of a frame's share when no job that cannot wait is pending. Not a timer's: a timer's slices
      // come on top of that share, a few in a frame. Nor a patient job: those run in the order they were begun, so the vehicles' and the car's models, begun
      // after it, would wait until the last trip is planned.
      function* planWalks(): Slices {
        const job = walkerJob(plan, ground.anchor);
        for (;;) {
          const step = job.next();
          if (step.done === true) {
            yield;
            walkerList = step.value;
            doors = low ? null : doorsFor(plan, ground.anchor, walkerList);
            return;
          }
          if (sliceDue(SLICE_READ_UNITS)) yield;
        }
      }
      if (people !== null) host.jobs.idle(walkOwner, planWalks());
    },

    begin(state, localId, alpha, dt) {
      base.side.begin(state, localId, alpha, dt);
      frameDt = dt;
      held.cars = (state as { cars?: readonly Car[] }).cars ?? NO_CARS;
      held.localId = localId;
      held.players = state.players as unknown as typeof held.players;
      holding = true;
      const me = state.players.get(localId) as { ride?: Ride } | undefined;
      const driven = me?.ride?.phase === SEATED && me.ride.seat === 0 ? me.ride.car : 0;
      car?.frame((state as { cars?: readonly Car[] }).cars ?? NO_CARS, state.tick, alpha, dt, driven);
      layDown(held.cars, dt);
      // Where the local player is by the rooms: the room is built or let go, the people and the town follow.
      const by = (me as { inside?: Inside } | undefined)?.inside;
      inside?.frame(by, (me as { key?: boolean } | undefined)?.key === true);
      // The thing the local player was served is on their table while they eat or drink it (`../needs/served.ts`).
      const mine = me as { order?: { item: number; ticks: number } } | undefined;
      const served = by !== undefined && mine?.order !== undefined ? servedAt(worldSeed, by, mine.order) : null;
      if (served !== null && mine?.order !== undefined) sipAt(mine.order.ticks, sip);
      else { sip.lift = 0; sip.left = 1; sip.inHand = false; }
      sipDrink = served !== null && isDrink(served.item);
      inside?.serve(served, sip);
      // The showers running in the built room: every player washing there, the local one or another (`../needs/showerWater.ts`).
      waterClock += dt;
      washing.length = 0;
      washRoom = inside?.built() ?? 0;
      if (washRoom !== 0) state.players.forEach(addWashing);
      inside?.water(washing, waterClock);
      whereNow = whereOf(by);
      townHidden = hidesTown(by);
      people?.setInside(whereNow);
      answer(state, localId, dt);
    },

    shot(seconds, pose, local, state, localId, alpha) {
      const past = lastSeconds < 0 ? 0 : seconds - lastSeconds;
      lastSeconds = seconds;
      const ride = (local as { ride?: Ride }).ride;
      const drawn = ride !== undefined && ride.phase !== FOOT && drawnGround !== null ? (car?.pose(ride.car) ?? null) : null;
      // The cameras that trail a car stand with one a scene holds (`../car/carHeld.ts`).
      const dt = heldStep(past, drawn !== null && drawn.x === shotCar.x && drawn.z === shotCar.z);
      shotCar.x = drawn?.x ?? NaN;
      shotCar.z = drawn?.z ?? NaN;
      if (ride === undefined || drawn === null || drawnGround === null) {
        chase.started = false;
        chasing = false;
        shownSeat = 0;
        viewKeys.cineOff();
        cineOn = false;
        const out = base.side.shot(seconds, pose, local, state, localId, alpha);
        // The arms' small answer in the view, last of all on the eye (the arms are placed from this pose, after this): on foot only, and not while a door holds the player.
        const phase = (local as { inside?: Inside }).inside?.phase ?? 0;
        const foot = ride === undefined || ride.phase === FOOT;
        const hidden = !foot || phase === 1 || phase === 3;
        const sway = armSway.step(dt, hidden ? null : (handLoad.made()?.pose.raised ?? 0), hidden ? null : WATCH_SEEN.raised, SWAY_INPUT.scale, SWAY_INPUT.paused);
        pose.y += sway.dy;
        // Seated: the eye comes down to a sitter's height, and back up as they get up (`../needs/seatedView.ts`).
        const seat = (local as { inside?: Inside }).inside;
        eyeDrop = stepEyeDrop(eyeDrop, !hidden && phase === SITTING && seat !== undefined ? dropFor(seat.place, seat.spot) : 0, dt);
        pose.y -= eyeDrop;
        // A sip tips the head back as the glass comes up; a bite brings it level (`../needs/sips.ts`).
        if (phase === SITTING && sip.lift > 0) pose.pitch += ((sipDrink ? SIP_PITCH : BITE_PITCH) - pose.pitch) * sip.lift * 0.85;
        pose.pitch += sway.pitch;
        pose.roll += sway.roll;
        // What the drinks do to the view (`../needs/drunkLook.ts`, written each frame by the needs' half of the session): a slow roll and turn, nothing while sober.
        pose.roll += DRUNK_VIEW.roll;
        pose.yaw += DRUNK_VIEW.yaw;
        return out;
      }
      armSway.reset();
      eyeDrop = 0;
      if (ride.car !== chasedCar) chase.started = false;
      chasedCar = ride.car;
      shownSeat = seatStep(shownSeat, seatTarget(ride.phase, ride.ticks), dt);
      // A scripted view starts in the seat: there is no walker's eye to ease from.
      const scripted = VIEW_SCRIPT.active();
      if (scripted && ride.phase === SEATED) shownSeat = 1;
      const seated = shownSeat;
      Object.assign(chaseEye, pose);
      chaseLook.yaw = local.yaw;
      chaseLook.pitch = local.pitch;
      chaseLook.behind = viewKeys.behind();
      let trail = dt;
      if (scripted) {
        // The scene begins with the car going at its speed: every camera that trails it starts as if it always had.
        const settle = VIEW_SCRIPT.takeSettle();
        if (settle > 0) {
          cine.assume = settle;
          cine.shot = NO_SHOT;
        }
        // Until the tick that puts the car at that speed is drawn the settled chase stands: it neither closes on the car nor takes its rest for a hit.
        if (cine.assume > 0 && drawn.speed === 0) trail = 0;
        if (settle > 0) settleChase(chase, drawn, chaseLook, settle, trail);
        VIEW_SCRIPT.step(dt);
        // A seek that landed in another entry shows that shot again, begun afresh.
        if (VIEW_SCRIPT.takeRewind()) cine.shot = NO_SHOT;
      } else {
        cine.forced = NO_SHOT;
        cine.assume = 0;
      }
      const widen = stepChase(chase, drawn, chaseLook, seated, trail, blocked, drawnGround, chaseEye, pose);
      chaseShot.fov = host.lens.fov + widen;
      // The cinematic view, for a player who is in the seat: it begins with a cut and ends with one.
      const wasCine = cineOn;
      cineOn = viewKeys.cine() && ride.phase === SEATED && seated >= 1;
      const read = scripted ? VIEW_SCRIPT.read() : null;
      if (cineOn) {
        if (!wasCine) cine.shot = NO_SHOT;
        if (read !== null) {
          Object.assign(chasePoseNow, pose);
          chaseShot.fov = stepScripted(cine, read.shot, read.from, read.ease, read.span, drawn, dt, blocked, drawnGround, chasePoseNow, chaseShot.fov, easedPose, cinePose);
        } else {
          chaseShot.fov = stepCine(cine, drawn, dt, blocked, drawnGround, cinePose);
        }
        Object.assign(pose, cinePose);
      } else if (ride.phase !== SEATED) {
        viewKeys.cineOff();
      }
      chaseSeen.shot = cineOn ? cine.shot : NO_SHOT;
      chaseShot.centre.x = drawn.x;
      chaseShot.centre.z = drawn.z;
      chasing = true;
      chaseSeen.x = pose.x;
      chaseSeen.y = pose.y;
      chaseSeen.z = pose.z;
      chaseSeen.yaw = pose.yaw;
      chaseSeen.pitch = pose.pitch;
      chaseSeen.fov = chaseShot.fov;
      chaseSeen.seated = seated;
      chaseSeen.pulled = chase.back;
      return chaseShot;
    },

    // The lamp is the car's while the local player is seated in a car with its lights on, and off when that car's lights are off; on foot it is the player's torch (`../hand/handSwitch.ts`).
    lampOn(local) {
      const ride = (local as { ride?: Ride }).ride;
      if (ride === undefined || ride.phase === FOOT) return HAND_SWITCH.on;
      return litFor(ride, car?.pose(ride.car) ?? null);
    },

    lamp(lamp) {
      base.side.lamp(lamp);
      const ride = held.players.get(held.localId)?.ride;
      headlightsFor(lamp, ride, ride === undefined || ride.phase !== SEATED ? null : (car?.pose(ride.car) ?? null));
      // (No arm either, while a scene holds the models.)
      if (handHost !== null && modelsFree()) {
        if (HAND_SWITCH.on || HAND_SWITCH.forced) handLoad.ask(true);
        if (WATCH_SEEN.on) watchLoad.ask(true);
        if (opts.armsAhead !== false) armsAhead.step(frameDt, !building && (textures?.pending() ?? 0) === 0, arms);
      }
      const hand = handLoad.made();
      const watch = watchLoad.made();
      const litOnFoot = lamp.lit.on && HAND_SWITCH.on && (ride === undefined || ride.phase === FOOT);
      const litGain = litGainAt(shownHour, look);
      const warm = warmUp(frameDt, litOnFoot, handLoad.loading());
      if (hand === null && handLoad.loading() && litOnFoot) {
        // No arm to hold it yet: the dim light comes from a little right of the eye and below it, where the hand will be.
        const eye = host.pose;
        const a = cameraAxes(eye.yaw, eye.pitch, eye.roll, handAxes);
        warmPlace.x = eye.x + a.rx * 0.2 - a.ux * 0.2;
        warmPlace.y = eye.y + a.ry * 0.2 - a.uy * 0.2;
        warmPlace.z = eye.z + a.rz * 0.2 - a.uz * 0.2;
        warmPlace.dx = a.fx;
        warmPlace.dy = a.fy;
        warmPlace.dz = a.fz;
        lightTorch(lamp, warmPlace, warm, warmState, litGain);
      }
      // What was served: on the table, or at the mouth, from the eye the frame has settled on.
      inside?.lift(host.pose.x, host.pose.y, host.pose.z, host.pose.yaw);
      if (hand !== null || watch !== null) {
        // The arms: placed from the eye the frame has settled on; the torch's lamp is moved to its lens while it is lit on foot.
        const me = held.players.get(held.localId) as { vel?: { x: number; z: number }; inside?: Inside } | undefined;
        const eye = host.pose;
        const speed = me?.vel === undefined ? 0 : Math.hypot(me.vel.x, me.vel.z);
        const inside = me?.inside?.phase ?? 0;
        const frame = {
          dt: frameDt, eye, axes: cameraAxes(eye.yaw, eye.pitch, eye.roll, handAxes), ridePhase: ride === undefined ? 0 : ride.phase, insidePhase: inside,
          roomUndrawn: inside === 2 && !roomDrawn(), speed, sprinting: speed > 6.2, aspect: viewAspect, litGain, warm,
        };
        hand?.frame(frame, lamp);
        watch?.frame(frame);
      }
      lampSeen.on = lamp.lit.on;
      lampSeen.x = lamp.at.x;
      lampSeen.y = lamp.at.y;
      lampSeen.z = lamp.at.z;
      lampSeen.dx = lamp.at.dx;
      lampSeen.dy = lamp.at.dy;
      lampSeen.dz = lamp.at.dz;
      lampSeen.angle = lamp.at.angle;
      lampSeen.range = lamp.at.range;
      lampSeen.intensity = lamp.lit.state.intensity;
      lampSeen.r = lamp.lit.state.colour.r;
      lampSeen.g = lamp.lit.state.colour.g;
      lampSeen.b = lamp.lit.state.colour.b;
      lampWritten = true;
      // The roadside's reflectors and signs return the lamp toward the eye (`retroLamp.ts`).
      if (ready !== null && writeRetro(ready, { on: lamp.lit.on, at: lamp.at, intensity: lamp.lit.state.intensity, r: lamp.lit.state.colour.r, g: lamp.lit.state.colour.g, b: lamp.lit.state.colour.b })) {
        for (const m of textured) markMaterialUboDirty(m);
      }
    },

    bodies(dt, lamp) {
      base.side.bodies(dt, lamp);
      if (modelsFree()) people?.step(dt);
      moveDoors();
    },

    seen(planes, cover) {
      base.side.seen(planes, cover);
      rail?.seen(planes);
      highway?.seen(planes);
      inland?.seen(planes);
      bridge?.seen(planes);
      jetties?.seen(planes);
      roadside?.seen(planes);
      pads?.seen(planes);
      forestPlaces?.seen(planes);
      if (opts.from !== undefined) {
        waitModels();
        loadModels();
      }
      if (modelsFree()) vehicles?.seen(planes);
      car?.seen(planes);
      // A stand-in car goes for good the moment its model's meshes are made: out of the scene, its buffers let go, out of this list.
      if (vehicles !== null && modelsFree()) {
        const models = vehicles;
        retireStandIns(made, (model) => models.ready(model), (m) => {
          if (isRainCover(m.layer)) hardCover?.remove(m.mesh);
          if (standing !== null) removeFromScene(standing, m.mesh);
          leaner.remove(m.mesh);
          disposeMeshGpu(m.mesh);
          host.uploads.dropped();
        });
      }
      leaner.step();
      for (const m of made) {
        let want = inView(planes, m);
        // The standing and the ground layers are cover for the rain: shown to the map's pass while they reach into the map's square.
        if (!want && isRainCover(m.layer) && cover !== null && Math.abs(m.x - cover.x) <= cover.half + m.radius && Math.abs(m.z - cover.z) <= cover.half + m.radius) want = true;
        // The town is below the floor of the room the player is in: it is not drawn, nor shown to the rain's map.
        if (townHidden) want = false;
        if (want !== m.shown) {
          m.shown = want;
          setMeshVisible(m.mesh, want);
        }
      }
      if (opts.from !== undefined && !AWAY.stands) {
        standFrames = standsNow() ? standFrames + 1 : 0;
        AWAY.stands = standFrames >= STANDS_FRAMES;
        if (standFrames > 0) {
          tellWhole?.();
          tellWhole = null;
        }
      }
    },

    ready() {
      if (opts.from === undefined || host.forest === null) return base.side.ready();
      if (AWAY.stands) return Promise.resolve();
      whole ??= new Promise<void>((resolve) => (tellWhole = resolve));
      return whole;
    },

    waiting: () => (building ? Math.max(1, left) : 0) + (textures?.pending() ?? 0),

    parts: () => partsTotal,

    release() {
      if (seed !== null && seedScene !== null) {
        removeFromScene(seedScene, seed);
        disposeMeshGpu(seed);
      }
      seed = null;
      seedScene = null;
      base.side.release();
    },

    releaseBodies() {
      disposed = true;
      lateJoin?.done();
      lateJoin = null;
      loading.abort();
      textures = null;
      textured.length = 0;
      rail?.dispose();
      rail = null;
      highway?.dispose();
      highway = null;
      inland?.dispose();
      inland = null;
      bridge?.dispose();
      bridge = null;
      jetties?.dispose();
      jetties = null;
      roadside?.dispose();
      roadside = null;
      pads?.dispose();
      pads = null;
      forestPlaces?.dispose();
      forestPlaces = null;
      vehicles?.dispose();
      vehicles = null;
      car?.dispose();
      car = null;
      armLoads.abort();
      handLoad.dispose();
      watchLoad.dispose();
      handHost = null;
      armMaterials.length = 0;
      flashReaders.length = 0;
      holding = false;
      chasing = false;
      chase.started = false;
      shownSeat = 0;
      viewKeys.dispose();
      // The script is the page's, not this renderer's: a scene that ended by another road must not leave the keys dead.
      VIEW_SCRIPT.set(null);
      cineOn = false;
      react.minds.clear();
      dazzle.people.clear();
      dazzle.counts.clear();
      walkerTimes.late.clear();
      walkerTimes.still.clear();
      react.said.length = 0;
      showCaptions([]);
      knocked.list.length = 0;
      struck.marks.length = 0;
      struck.shoves.length = 0;
      struck.seen.length = 0;
      movedModels.length = 0;
      damage?.dispose();
      damage = null;
      knockedDown = false;
      drawnGround = null;
      spanBlocked = null;
      held.cars = NO_CARS;
      held.players = new Map();
      delete (globalThis as { __portAshtonCar?: CarDebug }).__portAshtonCar;
      delete (globalThis as { __portAshtonPeople?: PeopleDebug }).__portAshtonPeople;
      setPlayerPush(null);
      setIndoorLife(null);
      people?.dispose();
      splashes?.dispose();
      people = null;
      streaks?.dispose();
      streaks = null;
      inside?.dispose();
      inside = null;
      whereNow = 0;
      townHidden = false;
      lamps = [];
      host.jobs.cancel(owner);
      host.jobs.idle(walkOwner, null);
      for (const m of made) {
        if (isRainCover(m.layer)) hardCover?.remove(m.mesh);
        if (standing !== null) removeFromScene(standing, m.mesh);
        disposeMeshGpu(m.mesh);
        host.uploads.dropped();
      }
      made.length = 0;
      leaner.clear();
      building = false;
      base.side.releaseBodies();
    },
  };
  return { side, api: base.api };
};

export const townParts = townPartsWith({});
