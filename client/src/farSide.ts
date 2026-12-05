/**
 * The session's half that keeps the far windows (`farKeep.ts`) for the bodies the page simulates: the outermost of the game's halves but the save's (`game.ts`), on the host's screen and a follower's alike.
 *
 * - Before **each tick** the local player's body is made sure of (`ensureOne`: the windows within a body's step's reach are held, walked here if they are not, which is counted as late).
 * - Before **each frame's sync** every body of the state the frame draws (each player's, each car's) is given to the keeper, which makes sure of what the frame draws, asks the workers for windows ahead of the bodies and lets go of the
 *   ones no body is near any more (`step`).
 * - At the end of the session the far windows are let go (`release`).
 *
 * The bodies are gathered with a callback that is the module's own and writes the z into a register, and nothing is made for a frame in which every window is held.
 */
import type { SessionSide } from "@csarkosh/engine/game/sessionGame";
import { AT, FAR_KEEPER } from "./farPage.js";
import { farWorldIs } from "./farPage.js";
import type { WalkClient, WalkHost, WalkRenderer } from "./game.js";
import type { WalkState, WalkWorld, Walker } from "./sim.js";
import { farCounts } from "./sim/roadside/farHold.js";
import { farMissed } from "./sim/roadside/lookup.js";

type Side = SessionSide<WalkWorld, WalkState, Walker, WalkRenderer, WalkHost, WalkClient>;

function addPlayer(p: Walker): void {
  AT[0] = p.pos.z;
  FAR_KEEPER.add();
}

/** The far windows' numbers for the console: what the keeper counts and what this thread has walked, adopted and let go, and the samples that found a window not held (which should stay zero). */
export function farStatus(): { keeper: ReturnType<typeof FAR_KEEPER.stats>; counts: ReturnType<typeof farCounts>; missed: number } {
  return { keeper: FAR_KEEPER.stats(), counts: farCounts(), missed: farMissed() };
}

export function createFarSide(inner: Side): Side {
  let seed: number | null = null;
  (globalThis as { __portAshtonFar?: () => ReturnType<typeof farStatus> }).__portAshtonFar = farStatus;
  return {
    ...inner,
    worldIn(world) {
      seed = world.forest.seed;
      farWorldIs(seed);
      inner.worldIn(world);
    },
    command(sample, me, world) {
      if (me !== undefined && seed !== null) {
        AT[0] = me.pos.z;
        FAR_KEEPER.ensureOne(seed);
      }
      return inner.command(sample, me, world);
    },
    beforeSync(world, state, localId, dt) {
      if (seed !== null) {
        FAR_KEEPER.begin();
        state.players.forEach(addPlayer);
        const cars = state.cars as readonly { readonly z: number }[] | undefined;
        if (cars !== undefined) {
          for (let i = 0; i < cars.length; i++) {
            AT[0] = (cars[i] as { readonly z: number }).z;
            FAR_KEEPER.add();
          }
        }
        FAR_KEEPER.step(seed);
      }
      inner.beforeSync(world, state, localId, dt);
    },
    dispose() {
      if (seed !== null) FAR_KEEPER.release(seed);
      farWorldIs(null);
      seed = null;
      inner.dispose();
    },
  };
}
