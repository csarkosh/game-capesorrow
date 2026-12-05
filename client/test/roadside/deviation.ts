/**
 * How far a near mesh stands from a far one: shared by the stops' geometry tests (the level change is placed where the far form differs from the near by under two pixels).
 */
import type { MeshArrays } from "../../src/game/town/padGeometry.js";

/** The distance from a point to a triangle (the closest point of it: Ericson's, Real-Time Collision Detection). */
function pointTri(p: readonly number[], t: readonly number[]): number {
  const a = [t[0] as number, t[1] as number, t[2] as number];
  const b = [t[3] as number, t[4] as number, t[5] as number];
  const c = [t[6] as number, t[7] as number, t[8] as number];
  const sub = (u: number[], v: readonly number[]): number[] => [u[0]! - v[0]!, u[1]! - v[1]!, u[2]! - v[2]!];
  const dot = (u: number[], v: number[]): number => u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!;
  const ab = sub(b, a);
  const ac = sub(c, a);
  const ap = sub([p[0]!, p[1]!, p[2]!], a);
  const d1 = dot(ab, ap);
  const d2 = dot(ac, ap);
  const hit = (q: number[]): number => Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!);
  if (d1 <= 0 && d2 <= 0) return hit(a);
  const bp = sub([p[0]!, p[1]!, p[2]!], b);
  const d3 = dot(ab, bp);
  const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return hit(b);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return hit([a[0]! + v * ab[0]!, a[1]! + v * ab[1]!, a[2]! + v * ab[2]!]);
  }
  const cp = sub([p[0]!, p[1]!, p[2]!], c);
  const d5 = dot(ab, cp);
  const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return hit(c);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return hit([a[0]! + w * ac[0]!, a[1]! + w * ac[1]!, a[2]! + w * ac[2]!]);
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return hit([b[0]! + w * (c[0]! - b[0]!), b[1]! + w * (c[1]! - b[1]!), b[2]! + w * (c[2]! - b[2]!)]);
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  return hit([a[0]! + ab[0]! * v + ac[0]! * w, a[1]! + ab[1]! * v + ac[1]! * w, a[2]! + ab[2]! * v + ac[2]! * w]);
}

/** How far the near level's furthest vertex stands from the far level's surface, metres. */
export function deviation(near: MeshArrays | null, far: MeshArrays | null): number {
  if (near === null) return 0;
  const tris: number[][] = [];
  if (far !== null) {
    for (let t = 0; t < far.indices.length; t += 3) {
      const row: number[] = [];
      for (let k = 0; k < 3; k++) {
        const i = far.indices[t + k] as number;
        row.push(far.positions[i * 3] as number, far.positions[i * 3 + 1] as number, far.positions[i * 3 + 2] as number);
      }
      tris.push(row);
    }
  }
  let worst = 0;
  for (let i = 0; i < near.positions.length; i += 3) {
    const p = [near.positions[i] as number, near.positions[i + 1] as number, near.positions[i + 2] as number];
    let least = Infinity;
    for (const tri of tris) least = Math.min(least, pointTri(p, tri));
    worst = Math.max(worst, least);
  }
  return worst;
}
