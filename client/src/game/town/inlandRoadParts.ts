/**
 * The road inland outside the town's own drawing, streamed by the camera's place as the highway's cells are (`highwayParts.ts`): the engine's road is endless inland, so cells of
 * `INLAND_CELL` m along it (`inlandRoadCells.ts`, pure from the seed, an index and a level of detail) are made over frames as jobs of the engine's scheduler
 * when the camera comes within `BUILD_REACH` of them, and let go (meshes removed, their GPU memory freed) when it leaves past `RELEASE_REACH`. Beyond the
 * built cells the engine's own painted road shows, as it does on the highway. The reaches, levels and materials are the highway's (the road is the same road).
 *
 * - **Reach.** The rail builds to 4300 m because what it builds at the fog's edge is a ballast strip of a few triangles a metre. The highway's paving
 *   is about 20 vertices a metre with its wear, so it is built to 600 m (300 on the low tier) and let go past 720 (380): the distance at which the wear is
 *   no longer told from the engine's painted road. The two meet where the stream ends with no seam to speak of (the engine's asphalt is as wide).
 * - **Levels.** Within `NEAR_REACH` the near cell (rows of 2 m and all the wear), beyond it the far one (rows of 8 m, the large patches), with `HYSTERESIS`
 *   of room so that a camera at the boundary does not rebuild.
 * - **Depth.** The cells' meshes use the rail's flat material: drawn the town's flat layer's number of depth steps toward the eye of the terrain, as the
 *   rail's far cells and the town's streets are. A step is z * z / (0.05 * 2^24) m at a distance z, so at 600 m the road wins the depth test over terrain
 *   up to about 50 m nearer the eye than it: the road is the surface there, and a crest between it and the eye hides it only by more than that.
 * - **Every valley's road.** The stream holds the cells of valley 0 (the town's) and of the valleys the camera is nearest in z (the one whose cell holds it and its two neighbours): `inlandWorldOf` makes each from the engine alone, as the camera comes near; a valley the camera has left is let go.
 * - **Counts.** `highwayStats()` gives what stands: cells, vertices, triangles and the bytes the GPU holds for them.
 */
import { leanMesh } from "./leanMesh.js";
import { packSurface } from "./surfacePack.js";
import { addToScene, disposeMeshGpu, removeFromScene, setMeshVisible, type Mesh } from "@babylonjs/lite";
import type { ViewFrustumPlane } from "@csarkosh/engine/game/lite/cameraPose";
import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import type { Slices } from "@csarkosh/engine/game/syncJobs";
import { BUILD_REACH, LOW_BUILD_REACH, LOW_NEAR_REACH, LOW_RELEASE_REACH, MAX_PENDING, NEAR_REACH, RELEASE_REACH, gpuBytes, highwayLodFor } from "./highwayParts.js";
import { inlandRoadValley } from "@csarkosh/engine/sim/olympic";
import { INLAND_CELL, cellOffRoad, inlandCentreZ, inlandCellSlices, inlandWorldOf, type InlandLod, type InlandWorld } from "./inlandRoadCells.js";
import type { RailDraw } from "./railParts.js";
import { createPackedMesh, packedBytes } from "./vertexPack.js";

export type InlandStats = { cells: number; vertices: number; triangles: number; bytes: number; pending: number; byLod: [number, number] };

type Cell = { k: number; valley: number; w: InlandWorld; lod: InlandLod; mesh: Mesh | null; x: number; y: number; z: number; radius: number; shown: boolean; lean: boolean; vertices: number; triangles: number; bytes: number; built: boolean; owner: object | null; want: InlandLod; cx: number; cz: number };

export type InlandStream = {
  /** Each frame, with the view's planes: streams the cells by the camera's place and shows those in view. */
  seen(planes: readonly ViewFrustumPlane[]): void;
  stats(): InlandStats;
  dispose(): void;
};

function boundsOf(positions: Float32Array): { x: number; y: number; z: number; radius: number } {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i] as number;
    const y = positions[i + 1] as number;
    const z = positions[i + 2] as number;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2, radius: Math.sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0) + (z1 - z0) * (z1 - z0)) / 2 };
}

export function createInlandStream(host: RenderHost, draw: RailDraw, seed: number, low: boolean): InlandStream {
  const build = low ? LOW_BUILD_REACH : BUILD_REACH;
  const release = low ? LOW_RELEASE_REACH : RELEASE_REACH;
  const near = low ? LOW_NEAR_REACH : NEAR_REACH;
  const cells = new Map<number, Cell>();
  /** A cell's key: its valley and its index along x (an index is within 8192 of 0: x to a million metres). */
  const keyOf = (valley: number, k: number): number => valley * 16384 + k + 8192;
  let disposed = false;

  const drop = (cell: Cell): void => {
    if (cell.owner !== null) host.jobs.cancel(cell.owner);
    cell.owner = null;
    if (cell.mesh !== null) {
      removeFromScene(draw.scene, cell.mesh);
      disposeMeshGpu(cell.mesh);
      host.uploads.dropped();
      cell.mesh = null;
    }
  };

  function* job(cell: Cell, lod: InlandLod): Slices {
    const arrays = yield* inlandCellSlices(cell.w, cell.k, lod);
    if (disposed || cells.get(keyOf(cell.valley, cell.k)) !== cell) return;
    let made: Mesh | null = null;
    let bounds = { x: 0, y: 0, z: 0, radius: 0 };
    if (arrays !== null) {
      const bytes = packedBytes(arrays.positions.length / 3, arrays.indices.length, arrays.surface.byteLength);
      yield* host.uploads.hold(bytes);
      if (disposed || cells.get(keyOf(cell.valley, cell.k)) !== cell) return;
      const mesh = createPackedMesh(draw.engine, `inland_${cell.valley}_${cell.k}_${lod}`, arrays);
      if (draw.textured) mesh.pluginVertexData = packSurface(arrays.surface);
      mesh.material = draw.materials.flat;
      mesh.renderOrder = draw.orders.flat;
      addToScene(draw.scene, mesh);
      host.uploads.stream("geometry", bytes, 4);
      host.uploads.made();
      made = mesh;
      bounds = boundsOf(arrays.positions);
    }
    // The new level replaces the old in the same frame.
    if (cell.mesh !== null) {
      removeFromScene(draw.scene, cell.mesh);
      disposeMeshGpu(cell.mesh);
      host.uploads.dropped();
    }
    cell.mesh = made;
    Object.assign(cell, bounds, { shown: true, lean: false, built: true, lod, owner: null, vertices: arrays === null ? 0 : arrays.positions.length / 3, triangles: arrays === null ? 0 : arrays.indices.length / 3, bytes: arrays === null ? 0 : gpuBytes(arrays) });
  }

  /** The valleys the camera's z is near: valley 0's (the town's, always) and the one nearest z with its two neighbours. */
  function valleysNear(cz: number): number[] {
    const v = inlandRoadValley(seed, cz);
    const out = [0];
    for (let d = -1; d <= 1; d++) if (v + d !== 0) out.push(v + d);
    return out;
  }

  function stream(cx: number, cz: number): void {
    const k0 = Math.floor((cx - release) / INLAND_CELL);
    const k1 = Math.floor((cx + release) / INLAND_CELL);
    const wanted: Cell[] = [];
    const kept = new Map<number, true>();
    for (const valley of valleysNear(cz)) {
      const world = inlandWorldOf(seed, valley);
      if (world === null) continue;
      for (let k = k0; k <= k1; k++) {
        if (cellOffRoad(world, k)) continue;
        const key = keyOf(valley, k);
        let cell = cells.get(key);
        const xc = (k + 0.5) * INLAND_CELL;
        const zc = cell?.cz ?? inlandCentreZ(seed, xc, valley);
        const d = Math.sqrt((xc - cx) * (xc - cx) + (zc - cz) * (zc - cz));
        if (cell === undefined) {
          if (d > build) continue;
          cell = { k, valley, w: world, lod: 1, mesh: null, x: 0, y: 0, z: 0, radius: 0, shown: true, lean: false, vertices: 0, triangles: 0, bytes: 0, built: false, owner: null, want: highwayLodFor(d, null, near), cx: xc, cz: zc };
          cells.set(key, cell);
          kept.set(key, true);
          wanted.push(cell);
          continue;
        }
        kept.set(key, true);
        if (d > release) {
          drop(cell);
          cells.delete(key);
          continue;
        }
        cell.want = highwayLodFor(d, cell.built ? cell.lod : null, near);
        if (cell.owner === null && (!cell.built || cell.want !== cell.lod)) wanted.push(cell);
      }
    }
    // Cells let go that the loop's range no longer reaches (the camera moved a long way at once, or left a valley).
    for (const [key, cell] of cells) {
      if (!kept.has(key)) {
        drop(cell);
        cells.delete(key);
      }
    }
    wanted.sort((a, b) => (a.cx - cx) * (a.cx - cx) + (a.cz - cz) * (a.cz - cz) - ((b.cx - cx) * (b.cx - cx) + (b.cz - cz) * (b.cz - cz)) || a.valley - b.valley || a.k - b.k);
    let pending = 0;
    for (const c of cells.values()) if (c.owner !== null) pending++;
    for (const cell of wanted) {
      if (pending >= MAX_PENDING) break;
      const owner = {};
      cell.owner = owner;
      host.jobs.begin(owner, job(cell, cell.want), false, "highway");
      pending++;
    }
  }

  const inView = (planes: readonly ViewFrustumPlane[], c: Cell): boolean => {
    for (const plane of planes) if (plane.normal.x * c.x + plane.normal.y * c.y + plane.normal.z * c.z + plane.d <= -c.radius) return false;
    return true;
  };

  const api: InlandStream = {
    seen(planes) {
      if (disposed) return;
      stream(host.pose.x, host.pose.z);
      for (const cell of cells.values()) {
        if (cell.mesh === null) continue;
        // Its arrays are let go once the GPU has them (`leanMesh.ts`).
        if (!cell.lean) cell.lean = leanMesh(cell.mesh);
        const want = inView(planes, cell);
        if (want !== cell.shown) {
          cell.shown = want;
          setMeshVisible(cell.mesh, want);
        }
      }
    },
    stats() {
      const s: InlandStats = { cells: 0, vertices: 0, triangles: 0, bytes: 0, pending: 0, byLod: [0, 0] };
      for (const c of cells.values()) {
        if (c.mesh !== null) {
          s.cells++;
          s.vertices += c.vertices;
          s.triangles += c.triangles;
          s.bytes += c.bytes;
          s.byLod[c.lod]++;
        }
        if (c.owner !== null) s.pending++;
      }
      return s;
    },
    dispose() {
      disposed = true;
      for (const c of cells.values()) drop(c);
      cells.clear();
    },
  };
  // What stands of the road inland, for the page's console and a look at the counts in development.
  (globalThis as { __portAshtonInland?: InlandStream }).__portAshtonInland = api;
  return api;
}
