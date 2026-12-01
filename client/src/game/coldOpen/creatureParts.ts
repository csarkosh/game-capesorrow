/**
 * The cold open's part of the renderer: the town's own part (`townPartsWith`, as the cold open asks for it) wrapped, with the creature,
 * its glow and the light at home's door added, each placed every frame from the director's stage (`director.ts`, written by the session's
 * side). Only the cold open's game is made with it (`coldGame.ts`); play's renderer part is `townParts`, which none of this is
 * (`client/test/film/streetFilm.test.ts` and `client/test/coldOpen/creatureParts.test.ts` hold it).
 *
 * - **The creature** is one mesh built once in its own frame (`creatureGeometry`: soles at 0, facing +z), placed by its position and a turn
 *   about y, near black, rough and not metal, wearing the air's plugin so the fog and the rain lie over it. Hidden until the director stands
 *   it somewhere.
 * - **Its glow** is the street film's card built once in its own frame (`localCard`), lit only by itself (`glowPlugin`), blended first of
 *   the see-through draws; each frame it is placed where the director says (behind the creature, on the line from the eye) and turned to
 *   the eye, and its opacity is the director's fade.
 * - **Home's light** is a small warm card at the porch of the house the walk heads to (`home.ts`), turned to the eye each frame: bright at
 *   its core, so it reads up the street through the rain.
 *
 * Nothing here is hard cover for the rain's map: at thirty metres and more no drop is seen to fall through the creature.
 */
import {
  addToScene, createMeshFromData, createPbrMaterial, disposeMeshGpu, removeFromScene, setMeshOpacity, setMeshVisible,
  type Mesh, type SceneContext,
} from "@babylonjs/lite";
import { DRAW_ORDER, SEE_THROUGH_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import { baseColourPlugin } from "@csarkosh/engine/game/lite/forestPlugins";
import type { NoPartsApi } from "@csarkosh/engine/game/lite/noParts";
import type { RenderGame, RenderPlayer, RenderState } from "@csarkosh/engine/game/lite/renderGame";
import { creatureGeometry } from "./creature.js";
import type { Placed, Stage } from "./director.js";
import { CARD, TINTS, glowPlugin, localCard, type CardShape } from "./glow.js";
import { homeFor } from "./home.js";

/** The town's part of the renderer, as `townPartsWith` makes it. */
export type TownPart = RenderGame<RenderState<RenderPlayer>, RenderPlayer, NoPartsApi>;

/** The meshes' names: no file outside the cold open's names them (a test holds it). */
export const COLD_CREATURE_MESH = "coldopen.creature";
export const COLD_GLOW_MESH = "coldopen.glow";
export const COLD_HOME_MESH = "coldopen.home";

/** The glow as the owner picked it for the street film (2026-11-30): a glow of 0.7, cold. */
export const COLD_GLOW = Object.freeze({ glow: 0.7, tint: "cold" as const });

/** Home's light: a small card, warm, bright at its core (over the look's glow threshold, so it halos a little). Tuned by eye on the rig. */
export const HOME_LIGHT: CardShape & { readonly brightness: number } = Object.freeze({ width: 6, height: 6, rings: 8, sides: 24, brightness: 3 });

/** The cards' place among the see-through draws: first of them, under the motes, since they lie beyond them all. */
const GLOW_ORDER = SEE_THROUGH_ORDER.motes - 1;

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
export function creaturePartsWith(inner: TownPart, stage: Readonly<Stage>): TownPart {
  return (host) => {
    const town = inner(host);
    const made: Mesh[] = [];
    let scene: SceneContext | null = null;
    let creature: Mesh | null = null;
    let card: Mesh | null = null;
    let home: Mesh | null = null;
    let homeAt: Placed | null = null;
    // What is shown, so a frame that changes nothing calls nothing.
    let creatureShown = false;
    let cardShown = false;
    let cardOpacity = -1;
    // Where the renderer cannot fade a mesh, the card is shown whole or not at all.
    let fades = true;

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
    const count = (m: { positions: Float32Array; normals: Float32Array; colors: Float32Array; indices: Uint32Array }): void => {
      host.uploads.count("geometry", m.positions.byteLength + m.normals.byteLength + m.colors.byteLength + m.indices.byteLength, 4);
      host.uploads.made();
    };

    const side: typeof town.side = {
      ...town.side,

      late(make) {
        town.side.late(make);
        if (host.forest === null) return;
        scene = make.scene;
        const c = creatureGeometry();
        const body = createMeshFromData(make.engine, COLD_CREATURE_MESH, c.positions, c.normals, c.indices, undefined, undefined, undefined, c.colors);
        // Its colour is its corners' own: the material's is white.
        const skin = createPbrMaterial({ baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1, usePhysicalLightFalloff: true });
        skin.plugins = [baseColourPlugin(), make.air()];
        body.material = skin;
        body.renderOrder = DRAW_ORDER.bodies;
        setMeshVisible(body, false);
        addToScene(make.scene, body);
        creature = body;
        made.push(body);
        count(c);

        const glowing = (name: string, g: ReturnType<typeof localCard>, gain: number): Mesh => {
          const mesh = createMeshFromData(make.engine, name, g.positions, g.normals, g.indices, undefined, undefined, undefined, g.colors);
          const light = createPbrMaterial({
            baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1, alphaBlend: true, doubleSided: true, directIntensity: 0, environmentIntensity: 0,
          });
          light.plugins = [glowPlugin(gain), make.air()];
          mesh.material = light;
          mesh.renderOrder = GLOW_ORDER;
          addToScene(make.scene, mesh);
          made.push(mesh);
          count(g);
          return mesh;
        };
        card = glowing(COLD_GLOW_MESH, localCard(CARD, TINTS[COLD_GLOW.tint], COLD_GLOW.glow), CARD.brightness * Math.max(1, COLD_GLOW.glow));
        setMeshVisible(card, false);

        const h = homeFor(host.forest.seed);
        if (h !== null) {
          home = glowing(COLD_HOME_MESH, localCard(HOME_LIGHT, TINTS.amber, 1), HOME_LIGHT.brightness);
          homeAt = { x: h.porch.x, y: h.porch.y, z: h.porch.z, yaw: Math.atan2(h.front.x, h.front.z) };
          placeMesh(home, homeAt);
        }
        creatureShown = false;
        cardShown = false;
        cardOpacity = -1;
      },

      begin(state, localId, alpha, dt) {
        town.side.begin(state, localId, alpha, dt);
        const c = stage.creature;
        if (creature !== null) {
          if (c !== null) placeMesh(creature, c);
          creatureShown = show(creature, c !== null, creatureShown);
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
        if (home !== null && homeAt !== null) {
          // Turned to the eye, so it is a light from any side.
          homeAt.yaw = Math.atan2(stage.eye.x - homeAt.x, stage.eye.z - homeAt.z);
          placeMesh(home, homeAt);
        }
      },

      releaseBodies() {
        for (const mesh of made) {
          if (scene !== null) removeFromScene(scene, mesh);
          disposeMeshGpu(mesh);
          host.uploads.dropped();
        }
        made.length = 0;
        creature = null;
        card = null;
        home = null;
        homeAt = null;
        scene = null;
        town.side.releaseBodies();
      },
    };
    return { side, api: town.api };
  };
}
