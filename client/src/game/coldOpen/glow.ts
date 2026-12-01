/**
 * The creature's glow: the light that leads the eye to it, a large flat disc of light behind it, facing the eye, its light a bell with a long
 * faint tail brought to nothing at its rim (`cardFalloff`), lit only by itself (`glowPlugin`) and fogged by its distance as everything is. It
 * is lit fog, not a lamp: its middle is under the look's glow threshold, so it does not halo, and only a small core of it is bright enough
 * for the grade to hold level (`GRADE_KNEE`). The street film stands it in the world for its one eye (`film/streetStage.ts`); the cold open
 * builds it once in its own frame (`localCard`) and turns it to the eye each frame (`creatureParts.ts`), and lights its home's porch with
 * a small warm one.
 */
import type { MaterialPlugin } from "@babylonjs/lite";
import type { Rgb } from "../town/meshBuilder.js";

export type Tint = "cold" | "amber";

/** The light's two colours, each 1 in its brightest channel: a cold blue-white, the title's lightning's kind; and a sodium street lamp's amber. */
export const TINTS: Readonly<Record<Tint, Rgb>> = {
  cold: [0.7, 0.84, 1],
  amber: [1, 0.6, 0.26],
};

/**
 * The card's light (its alpha times its gain) past which the film's grade holds it level, read off the rig's stills of glow 1 and 0.5: the
 * teal pull and the contrast lift a fainter light steeply and then flatten it, so a card whose light stays over this across its middle shows
 * as a flat patch with a short edge. The falloff keeps only a small core over it and falls away slowly under it.
 */
export const GRADE_KNEE = 0.25;

/**
 * The card's shape. `behind`: how far past the creature it stands down the street, m: far enough that it is the air beyond the figure, and
 * near enough that the street's far end does not close in front of it on any of the candidate streets (Frances St's ends at a storefront's
 * flank 42 m past its creature). `width` and `height`: its extent, m, much larger than the light that shows, which is its bell's middle
 * (`spread`): its faint tail runs on toward the houses and up into the sky, and is about a tenth of the grade's knee where it meets the
 * houses' fronts, 17 m and more off the street's line. `aim`: the share of the creature's height that its middle stands behind, as the
 * camera's first frame sees it, between the street's vanishing point and the creature's chest. `brightness`: the light of its middle at a
 * glow of 1 (linear, before the fog), under the look's glow threshold (0.5). `rings` and `sides`: its mesh.
 */
export const CARD = Object.freeze({ behind: 35, width: 48, height: 48, aim: 0.45, brightness: 0.45, spread: 3.5, rings: 14, sides: 32 });

/**
 * How much of the card's light is left at `r`, its distance from the middle as a fraction of the way to its rim: a bell (`CARD.spread`) with
 * a long, faint tail, brought to nothing at the rim. Peaked, not flat-topped: the grade holds a light over `GRADE_KNEE` level, and the old
 * falloff, (1 - r²)², stayed over it across a third of the card and fell from there to nothing in a few per cent of the frame, which the rig's
 * stills showed as a lit patch with a hard top; this keeps a small core over it and takes three times as far to fall away.
 */
export function cardFalloff(r: number): number {
  const q = Math.min(1, Math.max(0, r));
  return Math.exp(-CARD.spread * q * q) * (1 - q * q);
}

/** A WGSL float literal. */
const f32 = (v: number): string => (Number.isInteger(v) ? `${v}.0` : `${v}`);

/**
 * The card's own light: at the point before the lights, its colour (the material's white times its corner's tint) times `gain` becomes what
 * it gives off, and its lit colour is taken away, so the scene's lights add nothing to it. The air's plugin fogs the result after.
 */
export function glowPlugin(gain: number): MaterialPlugin {
  return {
    name: "FilmGlow",
    priority: 100,
    getCustomCode: (stage) => (stage === "fragment" ? { CUSTOM_FRAGMENT_BEFORE_LIGHTS: `emissive=baseColor*${f32(gain)};surfaceAlbedo=vec3<f32>(0.0);` } : null),
  };
}

/**
 * Home's light: the one warm light in the town (`creatureParts.ts` stands it at the porch). In the title's look the tone map pales a bright
 * amber toward white before the palette, which keeps a colour out of its teal pull only while red stands well over green and blue
 * (`keepWarm`): so the old amber card (1, 0.6, 0.26) came out of the grade as the shops' teal, and a pure red as the windows' red. A
 * deep orange light (`tint`) made bright (`gain`, linear, before the fog) comes out of the tone map as a warm white, which the palette's
 * highlights leave nearly alone and its midtones no longer pull to teal: a warm yellow-white core that stays warm through the air at
 * 250 to 500 m, and a halo that falls through gold and amber to a dark orange, never teal and never the windows' red
 * (`client/test/coldOpen/home.test.ts`, through the engine's reference of the grade). `gain` is the lowest, to a quarter, at which the
 * core still holds that colour through a quarter of the air's light: no hotter. `core`: the core's width, metres, about a dozen pixels
 * at 250 m on 1080 lines, a lit window's worth of light and not a point; `halo`: the card's width, three times the core's; `haloPeak`:
 * the halo's light at the core's edge, as a share of the core's; `rings` and `sides`: its mesh. Even at this gain the core is far over
 * the title look's glow threshold, so the grade's halation takes it (orange, through a blur whose taps stand 24 px apart): these are its
 * sizes near the house, and further off the card is scaled so that its glow's halation is one halo, not a lattice (`homeScale`).
 */
export const HOME_LAMP = Object.freeze({
  tint: Object.freeze([1, 0.4, 0]) as unknown as Rgb,
  gain: 12,
  core: 4.8,
  halo: 14.4,
  haloPeak: 0.14,
  rings: 18,
  sides: 24,
});

/**
 * Home's light's least span on the screen, as a lamp blooms in mist with distance. The title look's glow draws the grade's halation from
 * a quarter-size frame through a 33-tap blur whose taps stand a texel pair apart, stepped by the glow's radius (3): 23.8 px apart on the
 * frame the engine draws, at any height. A light whose part over the glow's threshold is narrower than that comes out of the blur as a
 * lattice of separate orange copies; wider, they run together into one halo. So the card is scaled each frame (`homeScale`) so that
 * part never spans less than `HOME_MIN_SPAN`: 1.3 times the taps' step on a 720-line frame drawn at the render scale's first step down
 * (626 lines; the GPU's still showed its copies 25 to 30 px apart), through the game's lens (1.4 rad): 0.0832 rad. `HOME_HOT` is that
 * part's share of the card's width through half the air's light (about 250 m), from `homeFalloff`, the gain and the look's threshold.
 * Near the house the plain card already spans more, and the scale is 1. `client/test/coldOpen/home.test.ts` works both out from the
 * engine's numbers.
 */
export const HOME_MIN_SPAN = 0.0832;
export const HOME_HOT = 0.417;
/** The scale per metre of distance that holds the hot part to `HOME_MIN_SPAN`: worked out once, so a frame's scale is a multiply. */
export const HOME_SCALE_PER_M = HOME_MIN_SPAN / (HOME_HOT * HOME_LAMP.halo);

/** How much home's card is scaled, across and up, at `distance` metres from the eye: 1 where its plain hot part spans `HOME_MIN_SPAN` or more, else enough that it does. */
export function homeScale(distance: number): number {
  return homeScaleAt(distance, HOME_SCALE_PER_M);
}

/** The same at a scale per metre of its own (0 for no floor). */
export function homeScaleAt(distance: number, perMetre: number): number {
  return Math.max(1, distance * perMetre);
}

/**
 * Home's light as the measuring call reads and sets it (`homeLight` in `creatureParts.ts`): its colour before the grade (`r`, `g`, `b`),
 * its gain, its core's and halo's widths in metres, and its least span in radians (0 for none).
 */
export type HomeLightValues = { r: number; g: number; b: number; gain: number; core: number; halo: number; minSpan: number };

/** Home's light as the scene draws it: `HOME_LAMP` and `HOME_MIN_SPAN`. */
export const HOME_LIGHT: Readonly<HomeLightValues> = Object.freeze({
  r: HOME_LAMP.tint[0],
  g: HOME_LAMP.tint[1],
  b: HOME_LAMP.tint[2],
  gain: HOME_LAMP.gain,
  core: HOME_LAMP.core,
  halo: HOME_LAMP.halo,
  minSpan: HOME_MIN_SPAN,
});

/**
 * The share of a light's card's width over the glow's threshold through `through` of the air's light: where its gain times the falloff
 * passes `thresholdGain`, the threshold as a gain of its colour. Measured once on a setting, never in a frame.
 */
export function homeHotShare(v: Pick<HomeLightValues, "gain" | "core" | "halo">, thresholdGain: number, through = 0.5): number {
  const least = thresholdGain / (v.gain * through);
  const edge = v.core / v.halo;
  let q = 0;
  while (q < 1 && homeFalloffAt(q + 1e-4, edge) > least) q += 1e-4;
  return q;
}

/**
 * How much of home's light is left at `q`, its distance from the middle as a fraction of the way to the card's rim: the core, level to
 * about its edge (`HOME_LAMP.core`, a third of the way out) and gone soon after it, over a soft halo that falls from `haloPeak` there to
 * nothing at the rim.
 */
export function homeFalloff(q: number): number {
  return homeFalloffAt(q, HOME_LAMP.core / HOME_LAMP.halo);
}

/** The same for a core whose edge is `edge` of the way to the card's rim (its core's width over its halo's). */
export function homeFalloffAt(q: number, edge: number): number {
  const r = Math.min(1, Math.max(0, q));
  if (r >= 1) return 0;
  // The core: level to 0.7 of its edge, gone by 1.3 of it, a smooth step between.
  const t = Math.min(1, Math.max(0, (r - edge * 0.7) / (edge * 0.6)));
  const core = 1 - t * t * (3 - 2 * t);
  // The halo: a bell from the core's soft edge out, brought to nothing at the rim.
  const u = Math.max(0, (r - edge * 0.7) / (1 - edge * 0.7));
  const halo = HOME_LAMP.haloPeak * Math.exp(-3 * u * u) * (1 - u * u);
  return core + (1 - core) * halo;
}

/** A card's shape for `localCard`: its extent, metres, and its mesh's rings and sides. */
export type CardShape = { readonly width: number; readonly height: number; readonly rings: number; readonly sides: number };

/** A card as arrays, in its own frame: its middle at the origin, facing +z, its across +x. */
export type LocalCard = { positions: Float32Array; normals: Float32Array; colors: Float32Array; indices: Uint32Array };

/**
 * A card in its own frame (its middle at the origin, its face toward +z, so a turn about y by a yaw faces it that way), its corners
 * carrying the tint and, as alpha, the falloff (the glow's `cardFalloff`, or another) times `most` (up to 1): laid as the street film's
 * world card is, ring by ring.
 */
export function localCard(shape: CardShape, tint: Rgb, most: number, falloff: (r: number) => number = cardFalloff): LocalCard {
  const count = 1 + shape.rings * shape.sides;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const colors = new Float32Array(count * 4);
  const put = (v: number, u: number, w: number, r: number): void => {
    positions[v * 3] = u;
    positions[v * 3 + 1] = w;
    normals[v * 3 + 2] = 1;
    colors[v * 4] = tint[0];
    colors[v * 4 + 1] = tint[1];
    colors[v * 4 + 2] = tint[2];
    colors[v * 4 + 3] = r >= 1 ? 0 : falloff(r) * Math.min(1, most);
  };
  put(0, 0, 0, 0);
  for (let k = 1; k <= shape.rings; k++) {
    const r = k / shape.rings;
    for (let j = 0; j < shape.sides; j++) {
      const a = (j / shape.sides) * Math.PI * 2;
      put(1 + (k - 1) * shape.sides + j, Math.cos(a) * r * (shape.width / 2), Math.sin(a) * r * (shape.height / 2), r);
    }
  }
  const indices: number[] = [];
  const at = (k: number, j: number): number => (k === 0 ? 0 : 1 + (k - 1) * shape.sides + (j % shape.sides));
  for (let j = 0; j < shape.sides; j++) indices.push(at(0, 0), at(1, j), at(1, j + 1));
  for (let k = 1; k < shape.rings; k++) {
    for (let j = 0; j < shape.sides; j++) indices.push(at(k, j), at(k + 1, j), at(k + 1, j + 1), at(k, j), at(k + 1, j + 1), at(k, j + 1));
  }
  return { positions, normals, colors, indices: Uint32Array.from(indices) };
}
