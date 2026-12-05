/**
 * Writes the camp's mesh as OBJ files to look at, when `FOREST_OBJ_DIR` is set: `camp-<variant>.obj` for one camp of each variant and `camp-far-<variant>.obj` for its far form, each centred on the camp, with
 * `v x y z r g b` (the flat colour), normals and faces. Without the variable it only checks that the writer runs on one plan in memory.
 */
import "../../src/terrain.js";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { campArrays, type CampLod, type MeshArrays } from "../../src/game/forest/campGeometry.js";
import { campPlan, type CampPlan } from "../../src/sim/forest/camp.js";

const SEED = 20261121;

/** The OBJ text of a mesh, moved so that the camp's centre is at the origin in x and z. */
function objOf(a: MeshArrays, p: CampPlan): string {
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

function oneOfEach(): CampPlan[] {
  const found: (CampPlan | undefined)[] = [undefined, undefined, undefined, undefined];
  for (let i = 0; i < 40; i++) {
    for (let j = -40; j < 40; j++) {
      const p = campPlan(SEED, i, j);
      if (p !== null && found[p.variant] === undefined) found[p.variant] = p;
    }
  }
  return found.filter((p): p is CampPlan => p !== undefined);
}

describe("the camp's OBJ files", () => {
  const dir = process.env["FOREST_OBJ_DIR"];
  it(dir === undefined ? "writes the near and far forms in memory" : `writes the near and far forms to ${dir}`, () => {
    const plans = oneOfEach();
    expect(plans.length).toBe(4);
    for (const p of plans) {
      for (const lod of [0, 1] as CampLod[]) {
        const text = objOf(campArrays(p, lod).solid as MeshArrays, p);
        expect(text.startsWith("v ")).toBe(true);
        if (dir !== undefined) {
          mkdirSync(dir, { recursive: true });
          writeFileSync(join(dir, lod === 0 ? `camp-${p.variant}.obj` : `camp-far-${p.variant}.obj`), text);
        }
      }
    }
  }, 120_000);
});
