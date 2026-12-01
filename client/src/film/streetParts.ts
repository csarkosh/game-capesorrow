/**
 * The street film's part of the renderer: the town's own part (`townPartsWith`, as the title film has it) wrapped, with the creature, the
 * glow card and the pool of light of `streetStage.ts` added, and the player's car left out. Film-only: play's part is `townParts`, which this
 * file is not, and nothing `main.ts` imports reaches `src/film/`.
 *
 * - **The creature** is one mesh in world coordinates, made once the scene is registered (`late`), in a material of its own: near black, rough
 *   and not metal, wearing the air's plugin, so the fog and the rain lie over it as over the town and its edges soften with distance. It
 *   stands among the opaque bodies, and it is hard cover for the rain's map where the map reaches.
 * - **The glow card** is one mesh blended over the frame before every other see-through draw (it is the farthest of them), lit only by
 *   itself: a plugin of its own makes its tint, times the card's gain, its emitted light and takes away its lit colour, and its corners'
 *   alpha carries the falloff. It wears the air's plugin too, so its distance fogs it.
 * - **The pool**, where it is asked for (`?pool=1`; it is off by default), is the engine's one lamp, which the renderer places at the eye each
 *   frame and hands the game's side (`lamp`): after the town's own placing, this part moves it behind the creature and lights it, every frame
 *   (the film's renderer puts it out each frame).
 * - **The car**: the world holds the player's car, parked at the municipal building's curb 3 m left of the camera's start on 12th St. The
 *   town is handed each frame's state without its cars (`begin`), so it is not drawn; nothing else of the film reads the cars.
 */
import {
  addToScene, createMeshFromData, createPbrMaterial, disposeMeshGpu, removeFromScene,
  type MaterialPlugin, type Mesh, type SceneContext,
} from "@babylonjs/lite";
import { DRAW_ORDER, SEE_THROUGH_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import { baseColourPlugin } from "@csarkosh/engine/game/lite/forestPlugins";
import type { NoPartsApi } from "@csarkosh/engine/game/lite/noParts";
import type { RenderGame, RenderPlayer, RenderState } from "@csarkosh/engine/game/lite/renderGame";
import type { StreetStaging } from "./streetStage.js";

/** The town's part of the renderer, as `townPartsWith` makes it. */
export type TownPart = RenderGame<RenderState<RenderPlayer>, RenderPlayer, NoPartsApi>;

/** The meshes' names: no file outside `src/film/` names them (a test holds it). */
export const CREATURE_MESH = "film.creature";
export const GLOW_MESH = "film.glow";

/** The card's place among the see-through draws: first of them, under the motes, since it lies beyond them all. */
export const GLOW_ORDER = SEE_THROUGH_ORDER.motes - 1;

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

/** A frame's state with no cars: the town draws none. */
const NO_CARS: readonly never[] = [];
function withoutCars<S extends RenderState<RenderPlayer>>(state: S): S {
  return { ...state, cars: NO_CARS };
}

/** `inner` (the town's part) with `staging` added and the cars left out. */
export function streetPartsWith(inner: TownPart, staging: StreetStaging): TownPart {
  return (host) => {
    const town = inner(host);
    const made: Mesh[] = [];
    let scene: SceneContext | null = null;
    let cover: { remove(mesh: Mesh): void } | undefined;
    let creature: Mesh | null = null;
    const side: typeof town.side = {
      ...town.side,

      begin(state, localId, alpha, dt) {
        town.side.begin(withoutCars(state), localId, alpha, dt);
      },

      late(make) {
        town.side.late(make);
        if (host.forest === null) return;
        scene = make.scene;
        cover = make.hardCover;
        const c = staging.creature;
        const body = createMeshFromData(make.engine, CREATURE_MESH, c.positions, c.normals, c.indices, undefined, undefined, undefined, c.colors);
        // Its colour is its corners' own: the material's is white.
        const skin = createPbrMaterial({ baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1, usePhysicalLightFalloff: true });
        skin.plugins = [baseColourPlugin(), make.air()];
        body.material = skin;
        body.renderOrder = DRAW_ORDER.bodies;
        addToScene(make.scene, body);
        make.hardCover?.add(body);
        creature = body;
        made.push(body);
        host.uploads.count("geometry", c.positions.byteLength + c.normals.byteLength + c.colors.byteLength + c.indices.byteLength, 4);
        host.uploads.made();
        const g = staging.card;
        if (g !== null) {
          const card = createMeshFromData(make.engine, GLOW_MESH, g.positions, g.normals, g.indices, undefined, undefined, undefined, g.colors);
          const light = createPbrMaterial({
            baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1, alphaBlend: true, doubleSided: true, directIntensity: 0, environmentIntensity: 0,
          });
          light.plugins = [glowPlugin(g.gain), make.air()];
          card.material = light;
          card.renderOrder = GLOW_ORDER;
          addToScene(make.scene, card);
          made.push(card);
          host.uploads.count("geometry", g.positions.byteLength + g.normals.byteLength + g.colors.byteLength + g.indices.byteLength, 4);
          host.uploads.made();
        }
      },

      lamp(lamp) {
        town.side.lamp(lamp);
        const pool = staging.pool;
        if (pool === null) return;
        Object.assign(lamp.at, pool.at);
        lamp.lit.on = true;
        lamp.lit.state = pool.state;
      },

      releaseBodies() {
        if (creature !== null) cover?.remove(creature);
        for (const mesh of made) {
          if (scene !== null) removeFromScene(scene, mesh);
          disposeMeshGpu(mesh);
          host.uploads.dropped();
        }
        made.length = 0;
        creature = null;
        scene = null;
        town.side.releaseBodies();
      },
    };
    return { side, api: town.api };
  };
}
