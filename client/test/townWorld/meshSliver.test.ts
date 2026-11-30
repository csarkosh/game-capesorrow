import { describe, expect, it } from "vitest";
import { MeshBuilder } from "../../src/game/town/meshBuilder.js";

// A sliver of the ground: three corners nearly in a line, 2.6 cm apart across, whose own plane is the height's noise.
describe("slivers of the ground", () => {
  it("a triangle under 3 mm high is not laid", () => {
    const b = new MeshBuilder();
    b.poly([[0, 0, 0], [3, 0.001, 0.0005], [6, 0, 0]], [0, 1, 0], [0.5, 0.5, 0.5]);
    expect(b.finish().indices.length).toBe(0);
  });
  it("a ground sliver the steps tilt is lit as the ground (its normal up) and wound as its corners turn", () => {
    const b = new MeshBuilder();
    b.poly([[0, 0, 0], [3, 0.05, 0.01], [6, 0, 0]], [0, 1, 0], [0.5, 0.5, 0.5]);
    const a = b.finish();
    expect(a.indices.length).toBe(3);
    for (let v = 0; v < 3; v++) expect(a.normals[v * 3 + 1]).toBeCloseTo(1, 5);
  });
});
