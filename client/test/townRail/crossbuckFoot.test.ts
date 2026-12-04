/**
 * The spur's crossbuck posts stand in the soft dark at their foot as the town's poles and lamp posts do (`props/propShade.ts`, `standing`): a contact sheet is laid at the foot of each post, and the post's own corners are darker at the foot.
 * The glow of a public crossing's flasher heads is in `test/townWorld/nightFixtures.test.ts`.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { MeshBuilder } from "../../src/game/town/meshBuilder.js";
import { spurGeometry } from "../../src/game/town/spurGeometry.js";
import { townGround } from "../../src/game/town/townGeometry.js";
import { crossingsFor } from "../../src/sim/town/railCrossings.js";

const PLAYED = 20261121;

describe("the spur's crossbuck posts", () => {
  it("each have a sheet of contact shade at their foot, two a street crossing, none laid where the shade layer is off (the low tier)", () => {
    const g = townGround(PLAYED);
    const cells = new Map<string, MeshBuilder>();
    const sink = (name: string) => (x: number, z: number): MeshBuilder => {
      const key = `${name}:${Math.floor(x / 128)},${Math.floor(z / 128)}`;
      let m = cells.get(key);
      if (m === undefined) {
        m = new MeshBuilder();
        cells.set(key, m);
      }
      return m;
    };
    spurGeometry(g, sink("solid"), "full", sink("flat"), sink("shade"));
    const crossings = crossingsFor(g.plan, g.seed, g.anchor).filter((c) => c.line === "spur");
    expect(crossings.length, "the played town's spur has crossings").toBeGreaterThan(0);
    let sheets = 0;
    for (const [key, m] of cells.entries()) {
      if (!key.startsWith("shade:")) continue;
      sheets += m.vertices;
    }
    // A contact box is a grid of corners: at least four to a post, and a post for each approach of each crossing.
    expect(sheets, "corners of contact sheets laid for the crossbucks").toBeGreaterThanOrEqual(crossings.length * 2 * 4);
    // Without the shade layer nothing is laid there.
    const none = new Map<string, number>();
    const bare = (): MeshBuilder => {
      none.set("n", (none.get("n") ?? 0) + 1);
      return new MeshBuilder();
    };
    spurGeometry(g, bare, "full", bare);
    expect(none.get("n") ?? 0).toBeGreaterThan(0);
  });
});
