/**
 * The creature's fade in play: a dissolve its own material carries, so that the figure stays the opaque, depth-writing mesh it was at
 * every fade and only how many of its pixels are drawn changes.
 *
 * The renderer's mesh opacity (`setMeshOpacity`) cannot fade an opaque dark figure honestly. Below 1 it moves the mesh to another
 * pipeline (blended, its depth not written) and builds its draw again at every crossing of 1: a figure drawn so shows limb through limb,
 * leaves the depth the post chain reads to what stands behind it (the far softening's blur and ground cloud are laid over it by that
 * depth, not its own), and stands among the see-through draws, sorted by its origin, with whatever is drawn after it over it. Faded so,
 * the figure was seen at no fade on a real GPU, its glow alone in the frame.
 *
 * The dissolve keeps the figure in the opaque pass with its depth: a screen-door of the pixels (`coldFigureNoise`, the engine's own
 * pattern for its trees' distance fade), each pixel drawn whole or not at all, keeping about the fade's share of them. So while it fades it
 * is one silhouette, its nearest surface wherever it is drawn, partway between absent and present over its glow; at a fade of 1 every pixel
 * is kept and the figure is drawn as it was before it faded (`figureKeeps`). The fade is a uniform of the material's buffer: changing it
 * writes the buffer (`markMaterialUboDirty`) and builds nothing again.
 */
import type { MaterialPlugin } from "@babylonjs/lite";
import { uniformFields, writeUniforms } from "@csarkosh/engine/game/lite/pluginUniforms";
import dissolveSource from "./shaders/figureDissolve.wgsl?raw";
import noiseSource from "./shaders/figureNoise.wgsl?raw";

/** The plugin's name, and the uniform the fade is read from (`material.coldFigureFade` in the WGSL). */
export const FIGURE_FADE_PLUGIN = "ColdFigureFade";
export const FIGURE_FADE_UNIFORM = "coldFigureFade";

/** Where the dissolve cannot be written, the figure is shown whole from this fade (the director counts it seen from half) and hidden under it. */
export const FIGURE_WHOLE_FROM = 0.5;

/** The material's own values: the fade, 0 to 1. A new material holds the figure whole. */
export type FigureFadeValues = { [FIGURE_FADE_UNIFORM]: Float32Array };

export function figureFadeValues(): FigureFadeValues {
  return { [FIGURE_FADE_UNIFORM]: new Float32Array([1]) };
}

/** A WGSL file as the plugin hands it on: its comments taken out and its lines joined. */
const code = (source: string): string => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s*\n\s*/g, "").trim();
const NOISE = code(noiseSource);
const DISSOLVE = code(dissolveSource);

/**
 * The dissolve as a material plugin, drawn by `values`: one record, written into the material's buffer whenever it is written. First of
 * the material's plugins, so no colour is worked out for a pixel it drops.
 */
export function figureFadePlugin(values: FigureFadeValues): MaterialPlugin {
  return {
    name: FIGURE_FADE_PLUGIN,
    priority: 10,
    getCustomCode: (stage) => (stage === "fragment" ? { CUSTOM_FRAGMENT_DEFINITIONS: NOISE, CUSTOM_FRAGMENT_MAIN_BEGIN: DISSOLVE } : null),
    getUniforms: () => ({ ubo: uniformFields(values) }),
    writeUbo(data, offsets) {
      writeUniforms(data, offsets, values);
    },
  };
}

/** The pattern at a pixel's centre (`x`, `y`, as the fragment stage has them), as the WGSL computes it, in single precision. */
function noise(x: number, y: number): number {
  const fract = (v: number): number => v - Math.floor(v);
  const inner = Math.fround(fract(Math.fround(Math.fround(Math.fround(0.06711056) * x) + Math.fround(Math.fround(0.00583715) * y))));
  return Math.fround(fract(Math.fround(Math.fround(52.9829189) * inner)));
}

/** Whether the dissolve at `fade` draws the pixel whose centre is (`x`, `y`): the WGSL's test, mirrored. Every pixel at 1, none at 0. */
export function figureKeeps(fade: number, x: number, y: number): boolean {
  return noise(x, y) < fade;
}
