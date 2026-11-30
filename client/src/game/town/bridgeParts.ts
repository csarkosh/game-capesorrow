/**
 * The coast highway's bridge, streamed by the camera's place as the highway's cells and the railroad's are (`highwayParts.ts`, `railParts.ts`): it is not in the town's
 * batches. `bridgeGeometry.ts` makes it (pure from the seed and a level of detail) over frames as a job of the engine's scheduler when the camera comes within `BUILD_REACH` of
 * the span, and it is let go (meshes removed, their GPU memory freed) past `RELEASE_REACH`.
 *
 * - **Reach.** The span is a few hundred metres of road, built from 900 m of the nearest point of its deck (450 on the low tier) and let go past 1020 (570), as far as the highway's
 *   cells are seen across the water.
 * - **Levels.** Within `NEAR_REACH` the near level (rows of 2 m, the wear, the posts and both rails), beyond it the far one (rows of 8 m, the large patches, the top rail), with
 *   `HYSTERESIS` of room so that a camera at the boundary does not rebuild.
 * - **Layers.** The paving, curbs and sidewalks are the flat material (drawn ahead of the terrain by the flat layer's depth steps, as the highway's cells are); the slab, parapets, piers
 *   and abutments are the solid one. Both are the railroad's materials, wearing the air and the wet look.
 * - **Counts.** `bridgeStats()` gives what stands.
 */
import { addToScene, disposeMeshGpu, removeFromScene, setMeshVisible, type Mesh } from "@babylonjs/lite";
import type { ViewFrustumPlane } from "@csarkosh/engine/game/lite/cameraPose";
import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import type { Slices } from "@csarkosh/engine/game/syncJobs";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { worldSpans, type Bridge } from "../../sim/town/bridgeDeck.js";
import { bridgeSlices, bridgeWorld, type BridgeLod, type BridgeWorld } from "./bridgeGeometry.js";
import { leanMesh } from "./leanMesh.js";
import type { MeshArrays } from "./meshBuilder.js";
import type { RailDraw } from "./railParts.js";
import { townGround } from "./townGeometry.js";
import { SURFACE_PACKED_BYTES, packSurface } from "./surfacePack.js";
import { createPackedMesh, packedBytes } from "./vertexPack.js";

/** The span is built when the camera is within this distance of it, and let go beyond `RELEASE_REACH`, metres: the full tiers' and the low tier's. */
export const BUILD_REACH = 900;
export const RELEASE_REACH = 1020;
export const LOW_BUILD_REACH = 450;
export const LOW_RELEASE_REACH = 570;
/** The distance inside which the span is the near one, metres, and the room it keeps its level in. */
export const NEAR_REACH = 300;
export const LOW_NEAR_REACH = 150;
export const HYSTERESIS = 40;

export type BridgeStats = { bridges: number; meshes: number; vertices: number; triangles: number; bytes: number; pending: number; byLod: [number, number] };

type Piece = { mesh: Mesh; x: number; y: number; z: number; radius: number; shown: boolean; lean: boolean };
type Span = { bridge: Bridge; world: BridgeWorld | null; lod: BridgeLod; pieces: Piece[]; vertices: number; triangles: number; bytes: number; owner: object | null; built: boolean };

export type BridgeStream = {
  /** Each frame, with the view's planes: streams the span by the camera's place and shows its pieces in view. */
  seen(planes: readonly ViewFrustumPlane[]): void;
  stats(): BridgeStats;
  dispose(): void;
};

/** The level the span wants at distance `d`, with `held` its present level giving it room. */
export function bridgeLodFor(d: number, held: BridgeLod | null, near: number = NEAR_REACH): BridgeLod {
  return d < near + (held === 0 ? HYSTERESIS : 0) ? 0 : 1;
}

/** The distance from (x, z) to the nearest point of a bridge's deck centre line (z clamped to the span). */
export function distanceToBridge(b: Bridge, x: number, z: number): number {
  const zc = Math.max(b.zA, Math.min(b.zB, z));
  const dx = x - b.centreX(zc);
  const dz = z - zc;
  return Math.sqrt(dx * dx + dz * dz);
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

export function createBridgeStream(host: RenderHost, draw: RailDraw, seed: number, low: boolean): BridgeStream {
  const build = low ? LOW_BUILD_REACH : BUILD_REACH;
  const release = low ? LOW_RELEASE_REACH : RELEASE_REACH;
  const near = low ? LOW_NEAR_REACH : NEAR_REACH;
  const spans: Span[] = worldSpans(seed).map((bridge) => ({ bridge, world: null, lod: 1, pieces: [], vertices: 0, triangles: 0, bytes: 0, owner: null, built: false }));
  let disposed = false;

  const drop = (s: Span): void => {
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

  function* job(s: Span, lod: BridgeLod): Slices {
    if (s.world === null) s.world = bridgeWorld(seed, s.bridge, townGround(seed), (x, z) => elevationSampleAt(seed, x, z).h);
    const arrays = yield* bridgeSlices(s.world, lod);
    if (disposed || !spans.includes(s)) return;
    const made: Piece[] = [];
    let vertices = 0;
    let triangles = 0;
    let bytes = 0;
    for (const layer of ["flat", "solid"] as const) {
      const a = arrays[layer];
      if (a === null) continue;
      const need = packedBytes(a.positions.length / 3, a.indices.length, a.surface.byteLength);
      yield* host.uploads.hold(need);
      if (disposed) return;
      const mesh = createPackedMesh(draw.engine, `bridge_${layer}_${lod}`, a);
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
    for (const s of spans) {
      const d = distanceToBridge(s.bridge, cx, cz);
      if (d > release) {
        if (s.built || s.owner !== null) drop(s);
        continue;
      }
      if (d > build && !s.built && s.owner === null) continue;
      const want = bridgeLodFor(d, s.built ? s.lod : null, near);
      if (s.owner === null && (!s.built || want !== s.lod)) {
        const owner = {};
        s.owner = owner;
        host.jobs.begin(owner, job(s, want), false, "bridge");
      }
    }
  }

  const inView = (planes: readonly ViewFrustumPlane[], p: Piece): boolean => {
    for (const plane of planes) if (plane.normal.x * p.x + plane.normal.y * p.y + plane.normal.z * p.z + plane.d <= -p.radius) return false;
    return true;
  };

  const api: BridgeStream = {
    seen(planes) {
      if (disposed) return;
      stream(host.pose.x, host.pose.z);
      for (const s of spans) {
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
      const out: BridgeStats = { bridges: 0, meshes: 0, vertices: 0, triangles: 0, bytes: 0, pending: 0, byLod: [0, 0] };
      for (const s of spans) {
        if (s.built) {
          out.bridges++;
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
      for (const s of spans) drop(s);
    },
  };
  // What stands of the bridge, for the page's console and a look at the counts in development.
  (globalThis as { __portAshtonBridge?: BridgeStream }).__portAshtonBridge = api;
  return api;
}
