/**
 * A landmark streamed by the camera's place, as the highway's cells and the railroad's are (`highwayParts.ts`, `railParts.ts`): the bridge and the jetties are not in the town's batches. A part is a list of items
 * (each a thing of one place: the bridge, one jetty), each built as a job of the engine's scheduler when the camera comes within `build` of it, in one of two levels of detail chosen by the camera's distance with
 * `HYSTERESIS` of room (so that a camera at the boundary does not rebuild), and let go (meshes removed, their GPU memory freed) past `release`. The new level replaces the old in the same frame.
 *
 * What an item is made of is its builder's (`bridgeGeometry.ts`, `jettyGeometry.ts`): arrays for the flat layer (drawn ahead of the terrain by the flat layer's depth steps, as the highway's cells are) and the standing
 * one, both the railroad's materials, wearing the air and the wet look.
 */
import { addToScene, disposeMeshGpu, removeFromScene, setMeshVisible, type Mesh } from "@babylonjs/lite";
import type { ViewFrustumPlane } from "@csarkosh/engine/game/lite/cameraPose";
import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import type { Slices } from "@csarkosh/engine/game/syncJobs";
import { leanMesh } from "./leanMesh.js";
import type { MeshArrays } from "./meshBuilder.js";
import type { RailDraw } from "./railParts.js";
import { SURFACE_PACKED_BYTES, packSurface } from "./surfacePack.js";
import { createPackedMesh, packedBytes } from "./vertexPack.js";

export const HYSTERESIS = 40;
export type PartLod = 0 | 1;
export type PartLayer = "flat" | "solid";
export type PartArrays = { readonly flat?: MeshArrays | null; readonly solid?: MeshArrays | null };

/** The reaches of one tier, metres: built within `build`, let go past `release`, near level within `near`. */
export type PartReach = { readonly build: number; readonly release: number; readonly near: number };

export type PartStats = { items: number; meshes: number; vertices: number; triangles: number; bytes: number; pending: number; byLod: [number, number] };

export type PartSpec<I> = {
  /** The name the meshes carry and the scheduler's job class. */
  readonly name: string;
  /** The items there always are. */
  readonly items: readonly I[];
  /**
   * The items that may be wanted at the camera's place (x, z), within `reach` metres of it, for a part whose items cannot be listed (the bridges of a highway that runs on without end). The same object stands for the
   * same item each time it is named; the list may be the caller's own, read before the next call. An item named is held as one of `items` is, and forgotten once let go past `release`.
   */
  near?(x: number, z: number, reach: number): readonly I[];
  /** The distance from (x, z) to the nearest point of an item, metres. */
  distance(item: I, x: number, z: number): number;
  /** The item's pieces at a level of detail, in the slice discipline of the scheduler. */
  build(item: I, lod: PartLod): Slices<PartArrays>;
  readonly full: PartReach;
  readonly low: PartReach;
};

export type StreamedPart = {
  /** Each frame, with the view's planes: streams the items by the camera's place and shows their pieces in view. */
  seen(planes: readonly ViewFrustumPlane[]): void;
  stats(): PartStats;
  dispose(): void;
};

type Piece = { mesh: Mesh; x: number; y: number; z: number; radius: number; shown: boolean; lean: boolean };
type Held<I> = { item: I; lod: PartLod; pieces: Piece[]; vertices: number; triangles: number; bytes: number; owner: object | null; built: boolean };

/** The level an item wants at distance `d`, with `held` its present level giving it room. */
export function partLodFor(d: number, held: PartLod | null, near: number): PartLod {
  return d < near + (held === 0 ? HYSTERESIS : 0) ? 0 : 1;
}

/** The bytes a piece's arrays take on the GPU: positions, UVs, the packed normals and colours, the packed surface records and the indices (`vertexPack.ts`). */
export function gpuBytes(a: MeshArrays): number {
  const vertices = a.positions.length / 3;
  return packedBytes(vertices, a.indices.length, vertices * SURFACE_PACKED_BYTES);
}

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

export function createStreamedPart<I>(host: RenderHost, draw: RailDraw, spec: PartSpec<I>, low: boolean): StreamedPart {
  const reach = low ? spec.low : spec.full;
  const fresh = (item: I): Held<I> => ({ item, lod: 1, pieces: [], vertices: 0, triangles: 0, bytes: 0, owner: null, built: false });
  const held: Held<I>[] = spec.items.map(fresh);
  /** How many of `held` are the spec's own: the rest were named by `near` and are forgotten when let go. */
  const fixed = held.length;
  let disposed = false;

  const drop = (s: Held<I>): void => {
    if (s.owner !== null) host.jobs.cancel(s.owner);
    s.owner = null;
    for (const p of s.pieces) {
      removeFromScene(draw.scene, p.mesh);
      disposeMeshGpu(p.mesh);
      host.uploads.dropped();
    }
    s.pieces = [];
    s.built = false;
    s.vertices = 0;
    s.triangles = 0;
    s.bytes = 0;
  };

  function* job(s: Held<I>, lod: PartLod): Slices {
    const arrays = yield* spec.build(s.item, lod);
    if (disposed || !held.includes(s)) return;
    const made: Piece[] = [];
    let vertices = 0;
    let triangles = 0;
    let bytes = 0;
    for (const layer of ["flat", "solid"] as const) {
      const a = arrays[layer];
      if (a === null || a === undefined) continue;
      const need = packedBytes(a.positions.length / 3, a.indices.length, a.surface.byteLength);
      yield* host.uploads.hold(need);
      if (disposed) return;
      const mesh = createPackedMesh(draw.engine, `${spec.name}_${layer}_${lod}`, a);
      if (draw.textured) mesh.pluginVertexData = packSurface(a.surface);
      mesh.material = draw.materials[layer];
      mesh.renderOrder = draw.orders[layer];
      addToScene(draw.scene, mesh);
      host.uploads.stream("geometry", need, 4);
      host.uploads.made();
      made.push({ mesh, ...boundsOf(a.positions), shown: true, lean: false });
      vertices += a.positions.length / 3;
      triangles += a.indices.length / 3;
      bytes += gpuBytes(a);
      yield;
    }
    // The new level replaces the old in the same frame.
    for (const p of s.pieces) {
      removeFromScene(draw.scene, p.mesh);
      disposeMeshGpu(p.mesh);
      host.uploads.dropped();
    }
    s.pieces = made;
    s.lod = lod;
    s.vertices = vertices;
    s.triangles = triangles;
    s.bytes = bytes;
    s.built = true;
    s.owner = null;
  }

  function stream(cx: number, cz: number): void {
    if (spec.near !== undefined) {
      const named = spec.near(cx, cz, reach.release);
      for (let i = 0; i < named.length; i++) {
        const item = named[i] as I;
        let known = false;
        for (let j = 0; j < held.length; j++) {
          if ((held[j] as Held<I>).item === item) {
            known = true;
            break;
          }
        }
        if (!known) held.push(fresh(item));
      }
    }
    for (let i = 0; i < held.length; i++) {
      const s = held[i] as Held<I>;
      const d = spec.distance(s.item, cx, cz);
      if (d > reach.release) {
        if (s.built || s.owner !== null) drop(s);
        // An item named by `near` and let go is forgotten, so the list does not grow with the road.
        if (i >= fixed) {
          held.splice(i, 1);
          i--;
        }
        continue;
      }
      if (d > reach.build && !s.built && s.owner === null) continue;
      const want = partLodFor(d, s.built ? s.lod : null, reach.near);
      if (s.owner === null && (!s.built || want !== s.lod)) {
        const owner = {};
        s.owner = owner;
        host.jobs.begin(owner, job(s, want), false, spec.name);
      }
    }
  }

  const inView = (planes: readonly ViewFrustumPlane[], p: Piece): boolean => {
    for (const plane of planes) if (plane.normal.x * p.x + plane.normal.y * p.y + plane.normal.z * p.z + plane.d <= -p.radius) return false;
    return true;
  };

  return {
    seen(planes) {
      if (disposed) return;
      stream(host.pose.x, host.pose.z);
      for (const s of held) {
        for (const p of s.pieces) {
          // Its arrays are let go once the GPU has them (`leanMesh.ts`).
          if (!p.lean) p.lean = leanMesh(p.mesh);
          const want = inView(planes, p);
          if (want !== p.shown) {
            p.shown = want;
            setMeshVisible(p.mesh, want);
          }
        }
      }
    },
    stats() {
      const out: PartStats = { items: 0, meshes: 0, vertices: 0, triangles: 0, bytes: 0, pending: 0, byLod: [0, 0] };
      for (const s of held) {
        if (s.built) {
          out.items++;
          out.meshes += s.pieces.length;
          out.vertices += s.vertices;
          out.triangles += s.triangles;
          out.bytes += s.bytes;
          out.byLod[s.lod]++;
        }
        if (s.owner !== null) out.pending++;
      }
      return out;
    },
    dispose() {
      disposed = true;
      for (const s of held) drop(s);
    },
  };
}
