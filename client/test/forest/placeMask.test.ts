import { describe, expect, it } from "vitest";
import "../../src/coast.js";
import { GLADE_R, gladeInto } from "../../src/sim/forest/cells.js";
import { LINK_EAST, PATH_R, linkIn, linkStationInto, linkStations } from "../../src/sim/forest/path.js";
import { forestHooks, setForestHooks } from "../../src/sim/town/forestHooks.js";
import { PORTASHTON_PLACE } from "../../src/sim/town/place.js";
import { beyondTown } from "../../src/sim/town/clearing.js";

const SEED = 20261121;
const mask = (x: number, z: number) => {
  const m = PORTASHTON_PLACE.featureMask!(SEED, x, z, 20);
  return { ...m };
};

function centre(): { x: number; z: number } {
  for (let i = 0; i < 40; i++) for (let j = -20; j < 20; j++) {
    if (!gladeInto(SEED, i, j)) continue;
    const x = GLADE_R[0] as number;
    const z = GLADE_R[1] as number;
    if (beyondTown(SEED, x, z) && beyondTown(SEED, x + 200, z)) return { x, z };
  }
  throw new Error("no glade");
}

describe("the place's mask with the door", () => {
  const door = forestHooks();
  const { x, z } = centre();

  it("is registered by the coast", () => {
    expect(door).not.toBeNull();
  });

  it("shuts the trees at a glade's centre and is as without the door 200 m off", () => {
    const shut = mask(x, z);
    expect(shut.tree).toBe(0);
    const far = mask(x + 200, z);
    setForestHooks(null);
    try {
      expect(mask(x + 200, z)).toEqual(far);
      expect(mask(x, z).tree).not.toBe(0);
    } finally {
      setForestHooks(door);
    }
  });

  it("with the door unregistered, 5,000 points are as the door gives away from every glade", () => {
    const pts: [number, number][] = [];
    for (let k = 0; k < 5000; k++) pts.push([3000 + k * 37.3, -4000 + ((k * 7919) % 9000)]);
    const withDoor = pts.map(([a, b]) => ({ p: [a, b], m: mask(a, b), near: forestHooks()!.mask(SEED, a, b, { tree: 1, clutter: 1, meadow: 1, bare: 0 }) }));
    setForestHooks(null);
    try {
      for (const r of withDoor) {
        const without = mask(r.p[0] as number, r.p[1] as number);
        if (r.near.tree === 1 && r.near.clutter === 1) expect(r.m).toEqual(without);
      }
    } finally {
      setForestHooks(door);
    }
  });

  it("keeps ground cover and trees off a foot path's curve, and not without the door", () => {
    let spot: { x: number; z: number } | null = null;
    for (let i = 0; i < 30 && !spot; i++) for (let j = -20; j < 20 && !spot; j++) {
      if (!linkIn(SEED, i, j, LINK_EAST)) continue;
      linkStationInto(SEED, i, j, LINK_EAST, linkStations(SEED, i, j, LINK_EAST) >> 1);
      const x = PATH_R[0] as number, z = PATH_R[1] as number;
      if (beyondTown(SEED, x, z) && beyondTown(SEED, x + 3, z) && beyondTown(SEED, x - 3, z)) spot = { x, z };
    }
    expect(spot).not.toBeNull();
    const { x, z } = spot as { x: number; z: number };
    const on = mask(x, z);
    expect(on.tree).toBe(0);
    expect(on.clutter).toBe(0);
    setForestHooks(null);
    try {
      const off = mask(x, z);
      expect(off.clutter).toBeGreaterThan(0);
    } finally {
      setForestHooks(door);
    }
  });
});
