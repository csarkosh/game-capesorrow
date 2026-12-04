/**
 * The cold open's part of the renderer: the town's own part (`townPartsWith`, as the cold open asks for it) wrapped, with the creature,
 * its glow and the light at home's door added, each placed every frame from the director's stage (`director.ts`, written by the session's
 * side). Only the cold open's game is made with it (`coldGame.ts`); play's renderer part is `townParts`, which none of this is
 * (`client/test/film/streetFilm.test.ts` and `client/test/coldOpen/creatureParts.test.ts` hold it).
 *
 * - **The creature** is its skeleton's segments (`creatureSkeleton.ts`: the body drawn near, cut at its joints), a mesh each, built once
 *   in the creature's own frame (soles at 0, facing +z) and placed each frame where the pose of the stage's joints puts them (`posePlaces`,
 *   `stage.joints` and the head's shift in `stage.shake`, written by the side from the shake; at rest where it has none): the pelvis, the root, by the creature's position and
 *   a turn about y, as the one mesh was, and the rest turned about their joints, the head on the eye. Fourteen small meshes placed each
 *   frame (their cost on the medium tier not yet measured), and each keeps the renderer's own opacity and the air's plugin, which a skinned mesh would need a shader of its own
 *   for. Near black, rough and not metal, one material for all of them, wearing the air's plugin so the fog and the rain lie over it.
 *   Hidden until the director stands it somewhere. Its opacity is the director's fade (`stage.fade`: out of the murk it fades in over two
 *   seconds, and out as it withdraws), every segment together, through the renderer's own mesh opacity (`setMeshOpacity`), which leaves
 *   the material as it is and, below 1, draws the mesh in the sorted blended pass without writing depth: its glow card, further from the
 *   eye, is drawn before it, so the figure darkens over its mist as it fades. At nothing it is not drawn; at 1 it is the opaque body it
 *   always was. Where the renderer refuses to fade any segment, the whole figure is shown whole from half its fade (when the director
 *   counts it seen) and hidden under that, coming in under its glow's fade.
 * - **Its smear**: while a part shakes (`stage.shake.shaking`, its own joint or one it hangs from), it is drawn again at each of the
 *   shake's kept poses (17, 33 and 50 ms ago, `SMEAR_LAGS`), fainter the older (`SMEAR_OPACITY`), so it reads as a blur and not a strobe.
 *   Under a fade, a shaking part's own draw is thinned so that it and its copies over one another sum to the figure's fade, as a still
 *   part's one draw does. The smoke's streams are held on the mean of the pose now and the kept poses while anything shakes.
 *   Three copies of every segment's mesh are made with the figure, on the body's own material, under an opacity of 1 from their making
 *   (so their draws are the fading body's blended form, made then, never at a burst's first frame), sorted at the figure's one point in the
 *   fading body's place (`BODY_FADED_ORDER`), hidden while the part is still. Each is faded with the figure and gone with it; where the
 *   renderer cannot fade the figure, none is drawn. Each frame anything shakes, the three kept poses are posed (`posePlaces`) and the
 *   copies of the parts shaking placed: three more draws a part shaking, at most 42 with all fourteen.
 * - **Its glow** is the street film's card built once in its own frame (`localCard`), lit only by itself (`glowPlugin`), blended first of
 *   the see-through draws; each frame it is placed where the director says (behind the creature, on the line from the eye) and turned to
 *   the eye, and its opacity is the director's fade.
 * - **Home's light** is a small card at the porch of the house the walk heads to (`home.ts`), turned to the eye each frame: a bright core
 *   about a dozen pixels wide at 250 m and a soft halo three times its size (`HOME_LAMP`, `homeFalloff` in `glow.ts`), coloured so that what the
 *   title's grade leaves of it is the town's one warm pale yellow light, not a window's red nor a shop's teal. Nearer than `HOME_LAMP.from`
 *   it is scaled each frame by the eye's distance (its mesh's scaling, `homeScaleAt`) down to a porch lamp's size, and its gain eased
 *   (`homeGainAt`) through a factor in its material's buffer (`homeNearPlugin`): a beacon far, a porch lamp near. It is drawn blended
 *   after the opaque draws, read against their depth, so a wall, a fence or a post between it and the eye hides it.
 *
 * - **Its smoke** (`smoke.ts`): its three streams as one mesh and the pool under it as another, made once with the figure, standing in the
 *   world as their vertices say. Each frame the streams are written in place from the pose (down the posed body, turned to the eye) and
 *   sent (`updateMeshPositions`), at the size of the visit on the stage (`stage.smoke`, written by the side); the pool is laid on the drawn
 *   ground (the town's, as the props stand on it) in the frame after the figure stands somewhere new, and sent and shown then: no ground
 *   is read in the frame a visit arrives. One material for the streams and
 *   one for the pool, lit by nothing (`smokePlugin`: its own near-black colour, no light and no glow) and wearing the air's plugin after
 *   it. Its blended draws are sorted at the world's origin (`sortOrigin`), as the motes, the mist and the rain stand, with the glow card's
 *   and the fading body's, in the places card, body, smoke, then the motes, the mist and the rain, the same from every view
 *   (`FIGURE_SORT`). Its motion is its shader's, by the clock the side runs (`stage.smoke.clock`), written to
 *   the two materials' buffers on a frame it moves. Shown, faded and gone with the figure; its opacity held under 1 from the scene's making
 *   (`SMOKE_OPACITY`), so its draws are made in their blended form then, and no fade asks for another.
 *
 * - **The bar's door's leaves**, while the opening draws them (`stage.doors`, written by the side, `coldSide.ts`): one flat dark slab the
 *   size of the doorway, or a pair for a wide one (`doorLeafGeometry`: one metre square and a few centimetres thick, scaled to the leaf's
 *   width and height), hinged at the jambs, turned shut behind her once she is clear of them, and gone when the opening ends.
 *
 * Nothing here is hard cover for the rain's map: at thirty metres and more no drop is seen to fall through the creature.
 */
import {
  addToScene, createMeshFromData, createPbrMaterial, disposeMeshGpu, markMaterialUboDirty, removeFromScene, setMeshOpacity, setMeshVisible, updateMeshPositions,
  type Material, type Mesh, type SceneContext,
} from "@babylonjs/lite";
import { DRAW_ORDER, SEE_THROUGH_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import { baseColourPlugin } from "@csarkosh/engine/game/lite/forestPlugins";
import type { GameLook } from "@csarkosh/engine/game/gameLook";
import type { NoPartsApi } from "@csarkosh/engine/game/lite/noParts";
import { blurKernel, blurTaps } from "@csarkosh/engine/game/lite/postWgsl";
import type { RenderGame, RenderMakeLate, RenderPlayer, RenderState } from "@csarkosh/engine/game/lite/renderGame";
import { HALATION_KERNEL, HALATION_RATIO } from "@csarkosh/engine/game/postFrame";
import { glowParams } from "@csarkosh/engine/game/postParams";
import { exposureUnder } from "@csarkosh/engine/game/weather";
import { creatureSkeleton, meanPose, posePlaces, type SegmentPlace } from "./creatureSkeleton.js";
import { JOINTS, SMEAR_LAGS, type Joint } from "./twitch.js";
import type { DoorLeaf, Placed, Stage } from "./director.js";
import {
  CARD, HOME_LAMP, HOME_LIGHT, TINTS, glowPlugin, homeFalloffAt, homeGainAt, homeNearPlugin, homeScaleAt, localCard, type CardShape, type HomeLightValues,
} from "./glow.js";
import { homeFor } from "./home.js";
import { SMOKE_OPACITY, drapePool, poolGeometry, smokePlugin, smokeSize, streamGeometry, streamPositions, type SmokeArrays } from "./smoke.js";
import { townGround } from "../town/townGeometry.js";
import { groundAt } from "../town/props/kit.js";

/** The town's part of the renderer, as `townPartsWith` makes it. */
export type TownPart = RenderGame<RenderState<RenderPlayer>, RenderPlayer, NoPartsApi>;

/** The meshes' names: no file outside the cold open's names them (a test holds it). The creature's root segment is `COLD_CREATURE_MESH`, the rest it followed by a dot and the segment's name. */
export const COLD_CREATURE_MESH = "coldopen.creature";
export const COLD_GLOW_MESH = "coldopen.glow";
export const COLD_HOME_MESH = "coldopen.home";
export const COLD_DOOR_MESH = "coldopen.door";
/** The smoke's meshes: this and `.streams`, and this and `.pool`. */
export const COLD_SMOKE_MESH = "coldopen.smoke";
/** The smear's copies: this, a dot, the segment's name, a dot, and which of the kept poses (1 the newest). */
export const COLD_SMEAR_MESH = "coldopen.smear";
/** Each copy's opacity, by the kept pose it is drawn at, the newest first: the older the fainter (times the figure's fade). */
export const SMEAR_OPACITY: readonly number[] = Object.freeze([0.5, 0.3, 0.15]);

/** The door's leaf's thickness (m), and its colour: a dark painted door. */
const DOOR_THICK = 0.05;
const DOOR_COLOUR: readonly [number, number, number] = [0.07, 0.05, 0.045];

/**
 * The door's leaf in its own frame: a slab one metre along +x from its hinge at the origin and one metre up, `DOOR_THICK` through about
 * z = 0, its six faces flat, its colour in its corners. Placed by its hinge and turn (`placeMesh`) and scaled across and up to the doorway.
 */
export function doorLeafGeometry(): { positions: Float32Array; normals: Float32Array; colors: Float32Array; indices: Uint32Array } {
  const h = DOOR_THICK / 2;
  // Each face: its normal and its four corners in turn about it (the triangles are wound against it, below).
  const faces: [readonly [number, number, number], readonly (readonly [number, number, number])[]][] = [
    [[0, 0, 1], [[0, 0, h], [1, 0, h], [1, 1, h], [0, 1, h]]],
    [[0, 0, -1], [[1, 0, -h], [0, 0, -h], [0, 1, -h], [1, 1, -h]]],
    [[1, 0, 0], [[1, 0, h], [1, 0, -h], [1, 1, -h], [1, 1, h]]],
    [[-1, 0, 0], [[0, 0, -h], [0, 0, h], [0, 1, h], [0, 1, -h]]],
    [[0, 1, 0], [[0, 1, h], [1, 1, h], [1, 1, -h], [0, 1, -h]]],
    [[0, -1, 0], [[0, 0, -h], [1, 0, -h], [1, 0, h], [0, 0, h]]],
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  for (const [n, corners] of faces) {
    const base = positions.length / 3;
    for (const c of corners) {
      positions.push(c[0], c[1], c[2]);
      normals.push(n[0], n[1], n[2]);
      colors.push(DOOR_COLOUR[0], DOOR_COLOUR[1], DOOR_COLOUR[2], 1);
    }
    // Wound as the engine's meshes are: the turn from the first edge to the second runs against the face's outward normal.
    indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), colors: new Float32Array(colors), indices: new Uint32Array(indices) };
}

/** The glow as the owner picked it for the street film (2026-11-30): a glow of 0.7, cold. */
export const COLD_GLOW = Object.freeze({ glow: 0.7, tint: "cold" as const });

/** Home's light's card: `HOME_LAMP`'s halo across, its rings and sides. */
export const HOME_CARD: CardShape = Object.freeze({ width: HOME_LAMP.halo, height: HOME_LAMP.halo, rings: HOME_LAMP.rings, sides: HOME_LAMP.sides });

/**
 * The measuring call's hold on home's light (`homeLight`, read through the measuring hook's `light`, `coldDebug.ts`): the values in force, and a count that
 * moves when they are set, which the renderer part reads once a frame and acts on only when it has moved. Colour, core and halo are in the
 * card's corners (their colour, and the falloff's alpha) and its width, and the gain is in its material's shader, so setting any of them
 * makes the card again; `from`, `least` and `nearGain` are read each frame and make nothing. One per game, as the stage is (`coldGame.ts`).
 */
export type HomeLightKnob = {
  values: HomeLightValues;
  version: number;
  /** The scale and the gain the light was drawn at on the latest frame, written in place by the renderer part. */
  readonly drawn: { scale: number; gain: number };
  /** The look's halation, as the light is weighed against it: its threshold, its warm term, the exposure and its taps' step in drawn pixels. */
  readonly halation: { threshold: number; warm: number; exposure: number; tapStep: number };
  /** The drawn frame's height, pixels, as the renderer part reads it from its engine's canvas; null before it is made. */
  frameHeight: () => number | null;
};

/**
 * What the measuring call answers: the values in force, the halation's threshold as a gain of their colour, its taps' step, the drawn
 * frame's height in pixels, and the scale and the gain the light is drawn at now (`drawnScale`, `drawnGain`).
 */
export type HomeLightRead = HomeLightValues & { thresholdGain: number; tapStep: number; frameHeight: number | null; drawnScale: number; drawnGain: number };

/** A knob at the scene's own values, weighed against `look`'s halation as the engine draws it (`postChain.ts`, `postWgsl.ts`). */
export function homeLightKnob(look: GameLook): HomeLightKnob {
  const glow = glowParams(look.glow, look.weather.mist);
  const reads = blurTaps(blurKernel(HALATION_KERNEL)).offsets.filter((o) => o > 0).sort((a, b) => a - b);
  const tapStep = (((reads[reads.length - 1] as number) - (reads[0] as number)) / (reads.length - 1)) * (glow.radius / HALATION_RATIO);
  return {
    values: { ...HOME_LIGHT },
    version: 0,
    drawn: { scale: 1, gain: HOME_LIGHT.gain },
    halation: { threshold: glow.threshold, warm: glow.warm, exposure: exposureUnder(look.weather, 0) * look.exposure, tapStep },
    frameHeight: () => null,
  };
}

/** The halation's threshold as a gain of a colour: its threshold over the colour's glow measure (its luminance, or its red over the rest by the warm term) times the exposure. */
function thresholdGainOf(knob: HomeLightKnob, v: HomeLightValues): number {
  const h = knob.halation;
  const measure = Math.max(0.2126 * v.r + 0.7152 * v.g + 0.0722 * v.b, h.warm * Math.max(v.r - Math.max(v.g, v.b), 0));
  return measure > 0 ? h.threshold / (measure * h.exposure) : Infinity;
}

/**
 * The measuring call: with no `set`, the values in force; with one, any of its nine finite numbers taken (a colour channel, the gain and
 * `nearGain` 0 or more, the core, the halo, `from` and `least` over 0, the core no wider than the halo and `least` no wider than the core,
 * a core set under it taking it down with it; anything else left as it was), and the values then in force. The renderer part draws them on
 * its next frame.
 */
export function homeLight(knob: HomeLightKnob, set?: Partial<HomeLightValues>): HomeLightRead {
  if (set !== undefined && set !== null) {
    const next = { ...knob.values };
    const take = (key: keyof HomeLightValues, ok: (v: number) => boolean): void => {
      const v = (set as Record<string, unknown>)[key];
      if (typeof v === "number" && Number.isFinite(v) && ok(v)) next[key] = v;
    };
    take("r", (v) => v >= 0);
    take("g", (v) => v >= 0);
    take("b", (v) => v >= 0);
    take("gain", (v) => v >= 0);
    take("core", (v) => v > 0);
    take("halo", (v) => v > 0);
    take("from", (v) => v > 0);
    take("least", (v) => v > 0);
    take("nearGain", (v) => v >= 0);
    if (next.core > next.halo) next.core = knob.values.core <= next.halo ? knob.values.core : next.halo;
    if (next.least > next.core) next.least = knob.values.least <= next.core ? knob.values.least : next.core;
    knob.values = next;
    knob.version++;
  }
  const v = knob.values;
  return {
    ...v, thresholdGain: thresholdGainOf(knob, v), tapStep: knob.halation.tapStep, frameHeight: knob.frameHeight(),
    drawnScale: knob.drawn.scale, drawnGain: knob.drawn.gain,
  };
}

/** The cards' place among the see-through draws: first of them, under the motes, since they lie beyond them all. */
const GLOW_ORDER = SEE_THROUGH_ORDER.motes - 1;
/**
 * The figure's blended draws, all sorted at one point (`FIGURE_SORT`: the world's origin, where the motes, the mist and the rain stand), so
 * their places alone order them from every view: its glow card first (it lies behind the figure), then the body while it fades, then its
 * smoke, then the motes, the mist and the rain, which lie over it all. The body whole is opaque, drawn in its own place (`DRAW_ORDER.bodies`);
 * it takes its blended place only while its opacity is under 1, which the renderer reads again when the opacity crosses 1.
 */
const CARD_ORDER = SEE_THROUGH_ORDER.motes - 3;
const BODY_FADED_ORDER = SEE_THROUGH_ORDER.motes - 2;
const SMOKE_ORDER = SEE_THROUGH_ORDER.motes - 1;
const FIGURE_SORT: readonly [number, number, number] = [0, 0, 0];

/** The quaternion of a turn by `yaw` about y (0 faces +z, a quarter turn +x), as the renderer composes it: +z to (sin yaw, 0, cos yaw). */
export function yawQuaternion(yaw: number): [number, number, number, number] {
  return [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
}

/** Puts a mesh at a place, turned by its yaw. */
export function placeMesh(mesh: Mesh, at: Placed): void {
  mesh.position.set(at.x, at.y, at.z);
  const q = yawQuaternion(at.yaw);
  mesh.rotationQuaternion.x = q[0];
  mesh.rotationQuaternion.y = q[1];
  mesh.rotationQuaternion.z = q[2];
  mesh.rotationQuaternion.w = q[3];
}

/** `inner` (the town's part) with the creature, its glow and home's light added, placed each frame from `stage`. */
export function creaturePartsWith(inner: TownPart, stage: Readonly<Stage>, knob: HomeLightKnob | null = null): TownPart {
  return (host) => {
    const town = inner(host);
    const made: Mesh[] = [];
    let scene: SceneContext | null = null;
    /** The creature's segments, the root first, and where the pose puts them (written in place each frame). */
    const body: Mesh[] = [];
    const places: SegmentPlace[] = [];
    /**
     * The smoke's streams and pool, and their positions (written in place: the streams each frame, the pool where the figure stands somewhere
     * new); where and at which visit the pool was last laid; the clock and the pool's radius as its materials were last written; the drawn ground.
     */
    let streams: Mesh | null = null;
    let pool: Mesh | null = null;
    const streamPos = new Float32Array(streamGeometry().positions.length);
    const poolPos = new Float32Array(poolGeometry().positions.length);
    const laid = { x: NaN, z: NaN, n: NaN };
    /** The place and visit the figure was first seen at and the pool is to be laid for, on the frame after (none: NaN); whether the pool shows. */
    const seen = { x: NaN, z: NaN, n: NaN };
    let poolShown = false;
    const smokeHeld = { clock: 0, reach: smokeSize(1).pool / 2 };
    const smokeMaterials: Material[] = [];
    let drawnGround: ((x: number, z: number) => number) | null = null;
    /** Every mesh the figure is: the body's segments, then its smoke's. Shown and faded together. */
    const figure: Mesh[] = [];
    /** How many of `figure` are the body's: the rest, the smoke's, are held under 1 (`SMOKE_OPACITY`). */
    let bodyCount = 0;
    /**
     * The smear: for each kept pose, a copy of every segment, and where the pose puts them; whether each is shown and the opacity each
     * kept pose's copies were last given; the joints that move each segment (its own and those it hangs from); which segments are smeared
     * this frame; and whether the renderer fades them.
     */
    const smear: Mesh[][] = [];
    const smearPlaces: SegmentPlace[][] = SMEAR_LAGS.map(() => []);
    const smearShown: boolean[][] = [];
    const smearOpacity: number[] = SMEAR_LAGS.map(() => -1);
    let movedBy: Joint[][] = [];
    const smeared: boolean[] = [];
    let smears = true;
    /** Whether any joint shakes this frame; the mean of the pose now and the kept poses (the smoke's hold); each body segment's opacity as last set. */
    let shakingAny = false;
    const meanPlaces: SegmentPlace[] = [];
    const bodyOpacity: number[] = [];
    let card: Mesh | null = null;
    let home: Mesh | null = null;
    let homeAt: Placed | null = null;
    /** The door's two leaf meshes (the second drawn only for a pair), and whether each is shown. */
    const doors: Mesh[] = [];
    const doorShown = [false, false];
    let maker: RenderMakeLate | null = null;
    /** The knob's count the light was last drawn at, and the values its card was made with. */
    let knobSeen = 0;
    let homeMade: HomeLightValues = HOME_LIGHT;
    /** Home's gain drawn now over the gain its card was made with: what its material's near plugin writes (`homeNearPlugin`). */
    const homeDim = { dim: 1 };
    // What is shown, so a frame that changes nothing calls nothing.
    let creatureShown = false;
    let cardShown = false;
    let cardOpacity = -1;
    // Where the renderer cannot fade a mesh, the card is shown whole or not at all; the figure, whole from half its fade.
    let fades = true;
    let figureFades = true;
    let figureOpacity = -1;

    const show = (mesh: Mesh, want: boolean, was: boolean): boolean => {
      if (want !== was) setMeshVisible(mesh, want);
      return want;
    };
    const fadeCard = (mesh: Mesh, alpha: number): void => {
      if (!fades || alpha === cardOpacity) return;
      try {
        setMeshOpacity(mesh, alpha);
        cardOpacity = alpha;
      } catch (e) {
        fades = false;
        console.warn("the cold open's glow cannot be faded; it is shown whole", e);
      }
    };
    /** The figure at `fade`, every segment together: their opacity, or where that cannot be, whether it shows at all. Whether it is to be drawn. */
    const fadeFigure = (fade: number): boolean => {
      if (fade <= 0) return false;
      if (!figureFades) return fade >= 0.5;
      if (fade === figureOpacity) return true;
      try {
        for (let i = 0; i < figure.length; i++) {
          const mesh = figure[i] as Mesh;
          if (i < bodyCount) {
            // Its blended place while faded, set before the opacity crosses 1 (when the renderer reads it again).
            const order = fade < 1 ? BODY_FADED_ORDER : DRAW_ORDER.bodies;
            if (mesh.renderOrder !== order) mesh.renderOrder = order;
          }
          setMeshOpacity(mesh, i < bodyCount ? fade : fade * SMOKE_OPACITY);
          if (i < bodyCount) bodyOpacity[i] = fade;
        }
        figureOpacity = fade;
        return true;
      } catch (e) {
        figureFades = false;
        console.warn("the cold open's figure cannot be faded; it is shown whole from half its fade", e);
        // Those already faded made whole again, so the figure is one.
        for (let i = 0; i < figure.length; i++) {
          try {
            if (i < bodyCount) (figure[i] as Mesh).renderOrder = DRAW_ORDER.bodies;
            setMeshOpacity(figure[i] as Mesh, i < bodyCount ? 1 : SMOKE_OPACITY);
          } catch {
            // At 1 it is the opaque mesh it was made.
          }
        }
        return fade >= 0.5;
      }
    };
    const count = (m: { positions: Float32Array; normals: Float32Array; colors: Float32Array; indices: Uint32Array }): void => {
      host.uploads.count("geometry", m.positions.byteLength + m.normals.byteLength + m.colors.byteLength + m.indices.byteLength, 4);
      host.uploads.made();
    };
    const glowing = (make: RenderMakeLate, name: string, g: ReturnType<typeof localCard>, gain: number, near = false): Mesh => {
      const mesh = createMeshFromData(make.engine, name, g.positions, g.normals, g.indices, undefined, undefined, undefined, g.colors);
      const light = createPbrMaterial({
        baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1, alphaBlend: true, doubleSided: true, directIntensity: 0, environmentIntensity: 0,
      });
      light.plugins = near ? [glowPlugin(gain), homeNearPlugin(homeDim), make.air()] : [glowPlugin(gain), make.air()];
      mesh.material = light;
      mesh.renderOrder = GLOW_ORDER;
      addToScene(make.scene, mesh);
      made.push(mesh);
      count(g);
      return mesh;
    };
    /** Home's card for `v`: its halo across, its corners its colour and the falloff for its core, its material giving off its gain. */
    const homeCard = (make: RenderMakeLate, v: HomeLightValues): Mesh => {
      const edge = v.core / v.halo;
      const shape: CardShape = v === HOME_LIGHT ? HOME_CARD : { width: v.halo, height: v.halo, rings: HOME_LAMP.rings, sides: HOME_LAMP.sides };
      return glowing(make, COLD_HOME_MESH, localCard(shape, [v.r, v.g, v.b], 1, (q) => homeFalloffAt(q, edge)), v.gain, true);
    };
    /** The knob's values on the live light: a new card where its colour, size or gain moved, the old one gone. */
    const retune = (k: HomeLightKnob): void => {
      knobSeen = k.version;
      const v = k.values;
      if (home === null || maker === null || scene === null) return;
      if ((["r", "g", "b", "gain", "core", "halo"] as const).every((key) => v[key] === homeMade[key])) return;
      removeFromScene(scene, home);
      disposeMeshGpu(home);
      host.uploads.dropped();
      made.splice(made.indexOf(home), 1);
      homeMade = { ...v };
      home = homeCard(maker, homeMade);
      if (homeAt !== null) placeMesh(home, homeAt);
    };

    const side: typeof town.side = {
      ...town.side,

      late(make) {
        town.side.late(make);
        if (host.forest === null) return;
        scene = make.scene;
        // Its colour is its corners' own: the material's is white.
        const skin = createPbrMaterial({ baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1, usePhysicalLightFalloff: true });
        skin.plugins = [baseColourPlugin(), make.air()];
        body.length = 0;
        creatureSkeleton().segments.forEach((seg, i) => {
          const c = seg.geometry;
          const name = i === 0 ? COLD_CREATURE_MESH : `${COLD_CREATURE_MESH}.${seg.name}`;
          const mesh = createMeshFromData(make.engine, name, c.positions, c.normals, c.indices, undefined, undefined, undefined, c.colors);
          mesh.material = skin;
          mesh.renderOrder = DRAW_ORDER.bodies;
          mesh.sortOrigin = FIGURE_SORT;
          setMeshVisible(mesh, false);
          addToScene(make.scene, mesh);
          body.push(mesh);
          made.push(mesh);
          count(c);
        });
        figure.length = 0;
        figure.push(...body);
        bodyCount = body.length;

        // The smear's copies, three of each segment on the body's material, under 1 from now on and hidden until a part shakes.
        const segs = creatureSkeleton().segments;
        movedBy = segs.map((_, i) => {
          const out: Joint[] = [];
          for (let s = i; s >= 0; s = (segs[s] as (typeof segs)[number]).parent) {
            const j = (segs[s] as (typeof segs)[number]).joint;
            if (j !== null) out.push(j);
          }
          return out;
        });
        smeared.length = segs.length;
        smeared.fill(false);
        meanPlaces.length = 0;
        for (let i = 0; i < segs.length; i++) meanPlaces.push({ x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 });
        for (let k = 0; k < smearPlaces.length; k++) {
          const at = smearPlaces[k] as SegmentPlace[];
          at.length = 0;
          for (let i = 0; i < segs.length; i++) at.push({ x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 });
        }
        bodyOpacity.length = segs.length;
        bodyOpacity.fill(1);
        smear.length = 0;
        smearShown.length = 0;
        smears = true;
        SMEAR_LAGS.forEach((_, k) => {
          const copies: Mesh[] = [];
          segs.forEach((seg) => {
            const c = seg.geometry;
            const mesh = createMeshFromData(make.engine, `${COLD_SMEAR_MESH}.${seg.name}.${k + 1}`, c.positions, c.normals, c.indices, undefined, undefined, undefined, c.colors);
            mesh.material = skin;
            mesh.renderOrder = BODY_FADED_ORDER;
            mesh.sortOrigin = FIGURE_SORT;
            setMeshVisible(mesh, false);
            addToScene(make.scene, mesh);
            if (smears) {
              try {
                setMeshOpacity(mesh, SMEAR_OPACITY[k] as number);
              } catch (e) {
                smears = false;
                console.warn("the cold open's smear cannot be faded; the shaking is drawn without it", e);
              }
            }
            copies.push(mesh);
            made.push(mesh);
            count(c);
          });
          smear.push(copies);
          smearShown.push(segs.map(() => false));
          smearOpacity[k] = SMEAR_OPACITY[k] as number;
        });

        // The smoke: one mesh for the streams and one for the pool, made now and never again, in the world as their vertices say, sorted
        // at the world's origin, and below an opacity of 1 from now on.
        const smoky = (name: string, g: SmokeArrays, positions: Float32Array, kind: "stream" | "pool"): Mesh => {
          const mesh = createMeshFromData(make.engine, name, positions, g.normals, g.indices, g.uvs);
          mesh.material = kind === "stream" ? streamSmoke : poolSmoke;
          mesh.renderOrder = SMOKE_ORDER;
          mesh.sortOrigin = FIGURE_SORT;
          setMeshVisible(mesh, false);
          addToScene(make.scene, mesh);
          setMeshOpacity(mesh, SMOKE_OPACITY);
          made.push(mesh);
          figure.push(mesh);
          host.uploads.count("geometry", positions.byteLength + g.normals.byteLength + g.uvs.byteLength + g.indices.byteLength, 4);
          host.uploads.made();
          return mesh;
        };
        const smokeMaterial = (kind: "stream" | "pool") => {
          const m = createPbrMaterial({
            baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1, alphaBlend: true, directIntensity: 0, environmentIntensity: 0,
          });
          m.plugins = [smokePlugin(kind, smokeHeld), make.air()];
          return m;
        };
        const streamSmoke = smokeMaterial("stream");
        const poolSmoke = smokeMaterial("pool");
        smokeMaterials.length = 0;
        smokeMaterials.push(streamSmoke, poolSmoke);
        smokeHeld.clock = 0;
        smokeHeld.reach = smokeSize(1).pool / 2;
        laid.x = laid.z = laid.n = NaN;
        seen.x = seen.z = seen.n = NaN;
        poolShown = false;
        streams = smoky(`${COLD_SMOKE_MESH}.streams`, streamGeometry(), streamPos, "stream");
        pool = smoky(`${COLD_SMOKE_MESH}.pool`, poolGeometry(), poolPos, "pool");
        const ground = townGround(host.forest.seed);
        drawnGround = (x, z) => groundAt(ground, x, z);

        // The bar's door's leaves (one, or a pair), drawn only while the opening stands them.
        const leafShape = doorLeafGeometry();
        doors.length = 0;
        for (let k = 0; k < 2; k++) {
          const leaf = createMeshFromData(make.engine, COLD_DOOR_MESH, leafShape.positions, leafShape.normals, leafShape.indices, undefined, undefined, undefined, leafShape.colors);
          const paint = createPbrMaterial({ baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.8, usePhysicalLightFalloff: true });
          paint.plugins = [baseColourPlugin(), make.air()];
          leaf.material = paint;
          leaf.renderOrder = DRAW_ORDER.bodies;
          setMeshVisible(leaf, false);
          addToScene(make.scene, leaf);
          doors.push(leaf);
          made.push(leaf);
          count(leafShape);
        }

        maker = make;
        card = glowing(make, COLD_GLOW_MESH, localCard(CARD, TINTS[COLD_GLOW.tint], COLD_GLOW.glow), CARD.brightness * Math.max(1, COLD_GLOW.glow));
        card.renderOrder = CARD_ORDER;
        card.sortOrigin = FIGURE_SORT;
        setMeshVisible(card, false);

        const h = homeFor(host.forest.seed);
        if (h !== null) {
          homeMade = knob === null ? HOME_LIGHT : knob.values;
          home = homeCard(make, homeMade);
          homeAt = { x: h.porch.x, y: h.porch.y, z: h.porch.z, yaw: Math.atan2(h.front.x, h.front.z) };
          placeMesh(home, homeAt);
        }
        if (knob !== null) {
          knobSeen = knob.version;
          const canvas = (make.engine as { canvas?: { height?: number } }).canvas;
          knob.frameHeight = () => (typeof canvas?.height === "number" ? canvas.height : null);
        }
        creatureShown = false;
        cardShown = false;
        doorShown.fill(false);
        cardOpacity = -1;
        figureOpacity = -1;
      },

      begin(state, localId, alpha, dt) {
        town.side.begin(state, localId, alpha, dt);
        const c = stage.creature;
        const shake = stage.shake ?? null;
        if (body.length > 0) {
          if (c !== null) {
            posePlaces(creatureSkeleton(), stage.joints ?? null, c, stage.eye, places, shake?.head ?? null);
            for (let i = 0; i < body.length; i++) {
              const mesh = body[i] as Mesh;
              const p = places[i] as SegmentPlace;
              mesh.position.set(p.x, p.y, p.z);
              mesh.rotationQuaternion.x = p.qx;
              mesh.rotationQuaternion.y = p.qy;
              mesh.rotationQuaternion.z = p.qz;
              mesh.rotationQuaternion.w = p.qw;
            }
            // While anything shakes, its kept poses posed (the smear's copies and the smoke's hold).
            shakingAny = false;
            if (shake !== null) for (let m = 0; m < JOINTS.length && !shakingAny; m++) shakingAny = shake.shaking[JOINTS[m] as Joint];
            if (shakingAny && shake !== null) {
              for (let k = 0; k < smearPlaces.length; k++) {
                const then = shake.past[k];
                if (then !== undefined) posePlaces(creatureSkeleton(), then.angles, c, stage.eye, smearPlaces[k] as SegmentPlace[], then.head);
              }
            }
            // Its smoke with it, at the visit's size: the streams down the body as posed (while it shakes, its pose now and its kept
            // poses' mean, so they hold through the shaking and do not flicker with it), turned to the eye; the pool laid where it stands.
            const n = stage.smoke?.visit ?? 1;
            let moved = false;
            if (streams !== null && maker !== null) {
              streamPositions(creatureSkeleton(), shakingAny ? meanPose(places, smearPlaces, meanPlaces) : places, stage.eye, n, streamPos);
              updateMeshPositions(maker.engine, streams, streamPos);
            }
            // A new place is marked in the frame the figure appears there, and its pool laid in the next: the ground is never read in the
            // frame of a visit's arrival, which carries its search, its beat and its sound. Until laid, the pool is not drawn.
            if (pool !== null && maker !== null && drawnGround !== null && (c.x !== laid.x || c.z !== laid.z || n !== laid.n)) {
              if (c.x === seen.x && c.z === seen.z && n === seen.n) {
                drapePool(drawnGround, c, n, poolPos);
                updateMeshPositions(maker.engine, pool, poolPos);
                laid.x = c.x;
                laid.z = c.z;
                laid.n = n;
                smokeHeld.reach = smokeSize(n).pool / 2;
                moved = true;
              } else {
                seen.x = c.x;
                seen.z = c.z;
                seen.n = n;
              }
            }
            const clock = stage.smoke?.clock ?? 0;
            if (clock !== smokeHeld.clock || moved) {
              smokeHeld.clock = clock;
              for (const m of smokeMaterials) markMaterialUboDirty(m);
            }
          }
          const want = c !== null && fadeFigure(stage.fade);
          if (want !== creatureShown) for (const mesh of figure) if (mesh !== pool) setMeshVisible(mesh, want);
          creatureShown = want;
          // The smear: each part shaking drawn again at the shake's kept poses, faded with the figure.
          let any = false;
          for (let i = 0; i < smeared.length; i++) {
            let on = false;
            if (shake !== null && shakingAny && c !== null && want && smears && figureFades) {
              const by = movedBy[i] as Joint[];
              for (let m = 0; m < by.length && !on; m++) on = shake.shaking[by[m] as Joint];
            }
            smeared[i] = on;
            if (on) any = true;
          }
          for (let k = 0; k < smear.length; k++) {
            const copies = smear[k] as Mesh[];
            const shown = smearShown[k] as boolean[];
            if (any) {
              const at = smearPlaces[k] as SegmentPlace[];
              const o = Math.min(1, stage.fade) * (SMEAR_OPACITY[k] as number);
              if (o !== smearOpacity[k]) {
                try {
                  for (const mesh of copies) setMeshOpacity(mesh, o);
                  smearOpacity[k] = o;
                } catch (e) {
                  smears = false;
                  console.warn("the cold open's smear cannot be faded; the shaking is drawn without it", e);
                }
              }
              for (let i = 0; i < copies.length; i++) {
                if (smeared[i] !== true) continue;
                const mesh = copies[i] as Mesh;
                const p = at[i] as SegmentPlace;
                mesh.position.set(p.x, p.y, p.z);
                mesh.rotationQuaternion.x = p.qx;
                mesh.rotationQuaternion.y = p.qy;
                mesh.rotationQuaternion.z = p.qz;
                mesh.rotationQuaternion.w = p.qw;
              }
            }
            for (let i = 0; i < copies.length; i++) shown[i] = show(copies[i] as Mesh, smears && smeared[i] === true, shown[i] === true);
          }
          // Under a fade, a shaking part's own draw thinned so it and its copies, over one another, sum to the fade as a still part's one
          // draw does: 1 - (1 - own) x the copies' (1 - each) = fade. Whole at a fade of 1.
          if (want && figureFades) {
            const f = Math.min(1, stage.fade);
            let through = 1;
            for (let k = 0; k < SMEAR_OPACITY.length; k++) through *= 1 - f * (SMEAR_OPACITY[k] as number);
            const thinned = f >= 1 ? 1 : Math.max(0, 1 - (1 - f) / through);
            for (let i = 0; i < bodyCount; i++) {
              const o = smears && smeared[i] === true && f < 1 ? thinned : f;
              if (o === bodyOpacity[i]) continue;
              try {
                setMeshOpacity(body[i] as Mesh, o);
                bodyOpacity[i] = o;
              } catch {
                // Faded whole with the figure, as fadeFigure left it.
              }
            }
          }
          // The pool with them once it is laid where the figure stands.
          if (pool !== null) poolShown = show(pool, want && c !== null && c.x === laid.x && c.z === laid.z && (stage.smoke?.visit ?? 1) === laid.n, poolShown);
        }
        const g = stage.card;
        if (card !== null) {
          const want = c !== null && g !== null && g.alpha > 0;
          if (want) {
            placeMesh(card, g);
            // Smaller and dimmer where something stands near behind the creature (the director's `CARD_NEAREST` to `CARD_BEHIND`).
            if (card.scaling.x !== g.scale) card.scaling.set(g.scale, g.scale, 1);
            fadeCard(card, g.alpha * g.light);
          }
          cardShown = show(card, want, cardShown);
        }
        const leaves: readonly DoorLeaf[] = stage.doors ?? [];
        for (let k = 0; k < doors.length; k++) {
          const mesh = doors[k] as Mesh;
          const leaf = leaves[k];
          if (leaf !== undefined) {
            placeMesh(mesh, leaf);
            if (mesh.scaling.x !== leaf.width || mesh.scaling.y !== leaf.height) mesh.scaling.set(leaf.width, leaf.height, 1);
          }
          doorShown[k] = show(mesh, leaf !== undefined, doorShown[k] === true);
        }
        // The measuring call's values, only on a frame after it was made.
        if (knob !== null && knob.version !== knobSeen) retune(knob);
        if (home !== null && homeAt !== null) {
          // Turned to the eye, so it is a light from any side.
          const dx = stage.eye.x - homeAt.x;
          const dy = stage.eye.y - homeAt.y;
          const dz = stage.eye.z - homeAt.z;
          homeAt.yaw = Math.atan2(dx, dz);
          placeMesh(home, homeAt);
          // A beacon far, a porch lamp near: scaled across and up about its middle, its gain eased, with the eye's distance.
          const v = knob === null ? HOME_LIGHT : knob.values;
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          const s = homeScaleAt(d, v);
          if (home.scaling.x !== s || home.scaling.y !== s) home.scaling.set(s, s, 1);
          const gain = homeGainAt(d, v);
          const dim = homeMade.gain > 0 ? gain / homeMade.gain : 1;
          if (dim !== homeDim.dim) {
            homeDim.dim = dim;
            markMaterialUboDirty(home.material);
          }
          if (knob !== null) {
            knob.drawn.scale = s;
            knob.drawn.gain = gain;
          }
        }
      },

      releaseBodies() {
        for (const mesh of made) {
          if (scene !== null) removeFromScene(scene, mesh);
          disposeMeshGpu(mesh);
          host.uploads.dropped();
        }
        made.length = 0;
        body.length = 0;
        streams = null;
        pool = null;
        figure.length = 0;
        bodyCount = 0;
        smear.length = 0;
        smearShown.length = 0;
        smeared.length = 0;
        movedBy = [];
        smokeMaterials.length = 0;
        drawnGround = null;
        card = null;
        doors.length = 0;
        home = null;
        homeAt = null;
        maker = null;
        homeMade = HOME_LIGHT;
        homeDim.dim = 1;
        if (knob !== null) knob.frameHeight = () => null;
        scene = null;
        town.side.releaseBodies();
      },
    };
    return { side, api: town.api };
  };
}
