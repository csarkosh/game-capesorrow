import "../../src/terrain.js";
import { it } from "vitest";
import { writeFileSync } from "node:fs";
import { roadCenterX, roadGradeAt } from "@csarkosh/engine/sim/olympic";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { whileReadingWithoutStops } from "../../src/sim/roadside/reading.js";
import { walked } from "./worlds.js";
it("prof", () => {
  const seed = 20261121; const t = walked(seed).table; const o: string[] = [];
  for (let i = 0; i < t.n; i++) if (t.kind[i] === 1) {
    const z = t.z[i] as number; o.push(`stop ${i} z ${z} grade ${roadGradeAt(seed, z).h.toFixed(2)}`);
    for (const dz of [-12, 0, 12]) {
      const row: string[] = [];
      for (let u = -14; u >= -100; u -= 3) { const h = whileReadingWithoutStops(() => elevationSampleAt(seed, roadCenterX(seed, z + dz) + u, z + dz).h); row.push(`${u}:${h.toFixed(1)}`); }
      o.push(`dz ${dz}: ` + row.join(" "));
    }
  }
  writeFileSync("/private/tmp/claude-501/-Users-csarko-Projects/61a74ac2-f08b-4d86-b86f-19ddced92f00/scratchpad/prof.txt", o.join("\n"));
});
