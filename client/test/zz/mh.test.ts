import { it } from "vitest";
import { townFor } from "../town/sites.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";
it("mh", () => {
  const out: string[] = [];
  for (const seed of ALL_SEEDS) {
    const { plan } = townFor(seed);
    const mh = plan.blocks.filter((b) => b.district === "mill housing").length;
    const houses = plan.buildings.filter((b) => b.lot >= 0 && plan.blocks[plan.lots[b.lot]!.block]!.district === "mill housing").length;
    out.push(`${seed} ${mh} ${houses} ${plan.buildings.filter((b) => b.kind === "house").length}`);
  }
  process.stderr.write("MH " + out.join(" | ") + "\n");
}, 300000);
