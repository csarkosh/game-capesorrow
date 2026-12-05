/**
 * Writes the cabin's mesh as OBJ files to look at, when `FOREST_OBJ_DIR` is set: `cabin-<variant>-<door>.obj` for one cabin of each variant and `cabin-far-<variant>-<door>.obj` for one far form, each centred on the cabin,
 * with `v x y z r g b` (the flat colour), normals and faces. Without the variable it only checks that the writer runs on one plan in memory.
 */
import "../../src/terrain.js";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cabinArrays, type CabinLod, type MeshArrays } from "../../src/game/forest/cabinGeometry.js";
import { cabinPlan, type CabinPlan } from "../../src/sim/forest/cabin.js";

const SEED = 20261121;

/** The OBJ text of a mesh, moved so that the cabin's centre is at the origin in x and z. */
function objOf(a: MeshArrays, p: CabinPlan): string {
  const out: string[] = [];
  const n = a.positions.length / 3;
  for (let i = 0; i < n; i++) {
    out.push(`v ${((a.positions[i * 3] as number) - p.x).toFixed(4)} ${(a.positions[i * 3 + 1] as number).toFixed(4)} ${((a.positions[i * 3 + 2] as number) - p.z).toFixed(4)} ${(a.colors[i * 4] as number).toFixed(3)} ${(a.colors[i * 4 + 1] as number).toFixed(3)} ${(a.colors[i * 4 + 2] as number).toFixed(3)}`);
  }
  for (let i = 0; i < n; i++) out.push(`vn ${(a.normals[i * 3] as number).toFixed(4)} ${(a.normals[i * 3 + 1] as number).toFixed(4)} ${(a.normals[i * 3 + 2] as number).toFixed(4)}`);
  for (let t = 0; t < a.indices.length; t += 3) {
    const f = [0, 1, 2].map((k) => (a.indices[t + k] as number) + 1);
    out.push(`f ${f.map((i) => `${i}//${i}`).join(" ")}`);
  }
  return out.join("\n") + "\n";
}

function oneOfEach(): CabinPlan[] {
  const found: (CabinPlan | undefined)[] = [undefined, undefined, undefined, undefined];
  for (let i = 0; i < 40; i++) {
    for (let j = -40; j < 40; j++) {
      const p = cabinPlan(SEED, i, j);
      // The first of each variant, preferring a shut or ajar door and a window not boarded, so that the look is seen.
      if (p !== null && found[p.variant] === undefined && p.door !== 2 && !p.boarded) found[p.variant] = p;
    }
  }
  return found.filter((p): p is CabinPlan => p !== undefined);
}

describe("the cabin's OBJ files", () => {
  const dir = process.env["FOREST_OBJ_DIR"];
  it(dir === undefined ? "writes one plan's near and far forms in memory" : `writes the near forms and a far form to ${dir}`, () => {
    const plans = oneOfEach();
    expect(plans.length).toBe(4);
    for (const p of plans) {
      for (const lod of [0, 1] as CabinLod[]) {
        const text = objOf(cabinArrays(p, lod).solid as MeshArrays, p);
        expect(text.startsWith("v ")).toBe(true);
        if (dir !== undefined && (lod === 0 || p === plans[0])) {
          mkdirSync(dir, { recursive: true });
          writeFileSync(join(dir, lod === 0 ? `cabin-${p.variant}-${p.door}.obj` : `cabin-far-${p.variant}-${p.door}.obj`), text);
        }
      }
    }
  }, 120_000);
});
