import { it } from "vitest";
import { townFor } from "../town/sites.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";
it("st", () => {
  const out: string[] = [];
  for (const seed of ALL_SEEDS.slice(0, 10)) {
    const { plan } = townFor(seed);
    out.push(`${seed} stairs ${plan.streets.filter((s) => s.kind === "stair").length} streets ${plan.streets.length} blocks ${plan.blocks.length}`);
  }
  process.stderr.write("ST " + out.join(" | ") + "\n");
}, 300000);
