/**
 * What the map needs the first time it is wanted, made beforehand and a little each frame, so that no key press finds it all to do: the streets' graph (routes and
 * the list's distances), the paths of every tile, and the phone's elements. `minimap.ts` steps it once a frame; the first frames of play make all of it in a second or two.
 *
 * A step is one piece of bounded work, whatever the size of the town: a slice of the graph (`PAIRS_A_SLICE` pairs of streets), one tile's paths, or the phone. Where the map is
 * already shown the tiles in its view come first, one a frame beside the step, and the map draws those it has.
 */
import { CELL, type MapData } from "./mapData.js";
import { TILE_CELLS, type MapDrawer, type Tile } from "./mapDraw.js";
import { graphIfMade, graphJob } from "./mapRoute.js";

export type MapReady = {
  readonly data: MapData;
  /** Does this frame's piece. `shown` are the tiles the map shows now (none where it is not shown): the nearest to (`x`, `z`) is made first. */
  step(shown: readonly Tile[], x?: number, z?: number): void;
  /** Whether everything is made. */
  done(): boolean;
};

function nearestFirst(tiles: readonly Tile[], x: number, z: number): Tile[] {
  const half = (TILE_CELLS * CELL) / 2;
  const d = (t: Tile): number => Math.hypot(t.x0 + half - x, t.z0 + half - z);
  return [...tiles].sort((a, b) => d(a) - d(b));
}

export function createMapReady(data: MapData, drawer: Pick<MapDrawer, "makeNext">, makePhone: () => void): MapReady {
  const graph = graphJob(data);
  let graphDone = graphIfMade(data) !== null;
  let tilesDone = false;
  let phoneDone = false;
  return {
    data,
    step(shown, x = 0, z = 0) {
      if (shown.length > 0 && !tilesDone) {
        // The view's tiles before the graph: they are what the player is looking at.
        if (drawer.makeNext(data, nearestFirst(shown, x, z))) return;
        tilesDone = true;
      }
      if (!graphDone) graphDone = graph.next().done === true;
      else if (!tilesDone) tilesDone = !drawer.makeNext(data);
      else if (!phoneDone) {
        phoneDone = true;
        makePhone();
      }
    },
    done: () => graphDone && tilesDone && phoneDone,
  };
}
