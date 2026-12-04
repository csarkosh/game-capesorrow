/**
 * A fence's gate hangs in the gap its run leaves for it: the gap is the run's end (a gate's hinge is at the run's start or its end, or in the run if the gap lies inside), never stretches of road away from it.
 * The fault: a run that a building cut into pieces gave every piece the gate of the gap, so the pieces past the first had a gate hung where none of them stood (a gap's middle at 9.6 m of a run 6.2 m long in the
 * played town), and a gap with no stretch of fence before it gave its gate to the first piece of the lot's run, however far.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { ALL_SEEDS } from "./estuaryZones.js";
import { townFor } from "./sites.js";

describe("the fences' gates", () => {
  it("hang in a gap that touches the run they belong to, in every world of the sample", () => {
    const bad: string[] = [];
    let gates = 0;
    for (const seed of ALL_SEEDS) {
      for (const f of townFor(seed).plan.props.fences) {
        if (f.gate === null) continue;
        gates++;
        const run = Math.hypot(f.bx - f.ax, f.bz - f.az);
        const lo = f.gate.at - f.gate.width / 2;
        const hi = f.gate.at + f.gate.width / 2;
        // The gap is a stretch of the run's own line that touches or overlaps the run: it ends at the run's start or begins at its end, or lies along it.
        if (lo > run + 0.06 || hi < -0.06) bad.push(`world ${seed}: fence ${f.id} (lot ${f.lot}, ${f.kind}), run ${run.toFixed(2)} m, gap ${lo.toFixed(2)} to ${hi.toFixed(2)}`);
      }
    }
    expect(gates).toBeGreaterThan(1000);
    expect(bad).toEqual([]);
  }, 300000);
});
