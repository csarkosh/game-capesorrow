import { describe, expect, it } from "vitest";
import { planTown } from "../../src/sim/town/plan.js";
import { TOWN_GEN } from "../../src/sim/town/version.js";
import type { TownPlan } from "../../src/sim/town/types.js";
import { SEEDS, digest, realSite, syntheticSite, townFor } from "./sites.js";

/** A leg without the version 8 fields (curb and sidewalk by side; its `walk` is the street's width and was there before). */
function stripLeg(o: Record<string, unknown>): Record<string, unknown> {
  const { curbLeft, curbRight, walkLeft, walkRight, ...rest } = o;
  void [curbLeft, curbRight, walkLeft, walkRight];
  return rest;
}

/** A corner without the version 8 fields (a curb return, a corner sidewalk). */
function stripCorner(o: Record<string, unknown>): Record<string, unknown> {
  const { curb, walk, ...rest } = o;
  void [curb, walk];
  return rest;
}

describe("the plan is deterministic", () => {
  it("is deeply equal for the same site, made twice", () => {
    for (const seed of [20261121, 1, 2, 17, 36]) {
      expect(planTown(realSite(seed), "port")).toEqual(planTown(realSite(seed), "port"));
    }
    // And on the synthetic coast, which is a different shape of ground.
    for (const seed of [1, 9]) expect(planTown(syntheticSite(seed), "port")).toEqual(planTown(syntheticSite(seed), "port"));
  });

  it("carries the generator's version, the seed and the kind", () => {
    const { site, plan } = townFor(5);
    expect(plan.version).toBe(TOWN_GEN);
    expect(plan.seed).toBe(site.seed);
    expect(plan.kind).toBe("port");
  });

  it("differs, in history and in layout, for a different seed", () => {
    for (const seed of SEEDS.slice(0, 39)) {
      const a = townFor(seed).plan;
      const b = townFor(seed + 1).plan;
      expect(JSON.stringify(a.history), `history ${seed}`).not.toBe(JSON.stringify(b.history));
      expect(JSON.stringify(a.blocks.map((x) => x.polygon)), `layout ${seed}`).not.toBe(JSON.stringify(b.blocks.map((x) => x.polygon)));
    }
  });

  it("does not change with the order the towns are made in", () => {
    const first = digest(planTown(realSite(9), "port"));
    planTown(realSite(10), "port");
    expect(digest(planTown(realSite(9), "port"))).toBe(first);
  });

  // Pinned digests of three named world seeds. A change here means the same site now gives a different plan:
  // raise TOWN_GEN (client/src/sim/town/version.ts) in the same commit, then re-pin. (Version 6: junctions, where streets meet,
  // each with its legs, corners, control, crosswalks and ramps. Version 7: what is in the buildings, `plan.uses`. Version 8: what stands beside each street (its sidewalks, curbs and paving) and how each lot's ground is kept. Version 9: fewer blinds on offices' and bars' windows, so that the room shows. Version 10: what stands in the streets, yards and docks, `plan.props`. Version 11: the two together. Version 13: the town made to fit its houses: the grid held to the lots the houses fill, a short business street, the streets cut back to what the buildings serve, a shop's door on a sidewalk, `plan.gaps`. Version 14: each parked vehicle has a model of its own and its box is the model's footprint, `plan.props.vehicles[].model`. Version 15: the post office is named "Post Office", not "United States Post Office". Version 16: a banner says what the tenant's record allows, so no sale or grand opening on a post office, bank, clinic or office. Version 17: parked vehicles come in a rural spread of eighteen paints and no two of one model within 45 m share one. Version 18: what stands on the sidewalks and lies on them, `plan.props.furniture` and `plan.props.litter`. Version 19: the room behind each front ends at a back partition at a depth of its trade and its unit's own, and its furnishings are laid out afresh.  Version 20: nothing stands on the railroad: no building, porch, addition, fence, prop, vehicle or terminal yard within the clearance of the main line or the spur, and a lot the track crosses is a yard of gravel, weeds and brush. Version 21: the front of each room is full: every window has its thing, a second rank of furnishings stands between 1.45 and 4 m behind the glass with a way in kept clear from the door, a tall thing stands on each side wall in the band, and about one room in six is left thin; `interior.thin` says which. Version 22: the street lights follow the dark: a light at every junction of the highway, an avenue or a main street and at about half of the others, and along an avenue or main street wherever the next is more than about 70 m off, with a pole of its own at a major junction that has none near. Version 23: the harbour's working lights, `plan.harbour.lights`: lamps along every pier, posts along the quay's apron, dock lights on the floats, flood masts at the terminal's yard and yard lights at a running mill; the props keep their places off them. Version 24: a street that meets the highway is no longer shut with a planter for its angle: it runs on to the bed's edge and joins, with an acute corner, and the highway's two edge legs stand at the middle of the pavement's stretch along the edge; and no prop keeps off the joint of two lengths of the highway's own line. Version 25: one downtown: every business, lodging, apartment, the school, the hospital and the gas stations stand in one connected set of blocks, the FBI office is the municipal building, and every town has an open lodging (a hotel, a motel, or an inn made of a rooming house where neither is open), bar and cafe in the downtown, `plan.downtown` and `plan.places`. Version 27: the town stands beside the mouth of a river, which the engine's valleys make at the cove: the site is read from the valley's ground with an estuary record (`site.estuary`), the old plat's quay window keeps 105 m from the river's axis, has at least a 300 m quay and may stand along the shore as far as 600 m, no block touches the river's water, the mill, the terminal and the spur stay on the town's bank and the spur comes in from the side away from the mouth, and a pole keeps clear of a spur's ends (the pins below were taken again: every plan moved). Version 26: the downtown built up and the highway's own out of it: the strip is one or two company blocks at the town's north or south end, holding only the highway's kinds; the school and the hospital stand on the hill; the downtown holds no lot for them, so it shrank (no more blocks and no larger a box in any of the forty seeds); no block of it is under 85 percent built; its shops stand 1 to 4 storeys (half 3 or more), its hotels 4 to 6, its apartments and boarding houses 3 to 4; the core's vacancy is capped at 0.12 and the rest is given to its outer blocks and the dock; an outer block holds no house; `plan.downtownEdge`. Version 33: the mill yard's pad ends 8 m short of the port road (the bank of its cut no longer lies across the road's roadway) and a spill of litter keeps a piece 0.3 m past the kerb's edge (the pins below were taken again: 20261121 was d1c614c1, 1 was e29aa960, 7 was d563d2f0; the plan's own part moved with the pad record: 8410007b, 733a0ae8, 04e17a1a). Version 32: the road inland's segments that span crossings are cut where their chord strays over 1.5 m from the engine's line (the version moved every digest below, 20261121 was d267ac6e, 1 was 79b00fad and 7 was 1c3d0296; seed 7's own part moved too, 13d0410b was 31's: with the cut taken out it is 13d0410b again). Version 30: the road inland's segments span crossings closer than twice the joint's clearance and no company street runs within 12 m of the town bridge's street, which moved seed 7's own part (21fae6b9 was 29's) and the version in every digest (49ecc8a8, 8bae0fd8, bf628991 were 29's). Version 29: the houses are back (the company's plat grown by the history's budgets on top of the waterfront plat, an estuary's own lot numbers, the size caps counting what stands outside the downtown, a hill band on the longest stretch of the floor that has room, the row across the road clear of the road, a street that starts on the road inland kept to it, the burned core's courthouse rebuilt with it, the street lights and the poles of the junctions of the road inland; the industrial bank's mill housing, grown from the terminal's yard and the mill's site, and the fill along the quay running on 8 m past its streets' ends; the pins below were taken again: 20261121 was b10550e1, 1 was 3408a303, 7 was ee89c020; the plan's own part, 467f31c4, 505e6df2, 6ea5f072). Version 28: the blocks are laid on the river's banks (`port/estuary/layout.ts`): the downtown a waterfront plat along one bank's quay, the road inland a `route` street, the company's plat on the hill and behind the industrial flats, the town bridge's place and the streets to its landings, `plan.quays`, and the main port town named "Port Ashton" in every world (the pins below were taken again: every plan moved).)
  // Taken again at 35 (3be8073d, 874d9eeb and 12b4244a were 34's): the downtown's night life moved `uses` (the trade mix of the front street's bays, its units' `onFront`, a fascia on every open unit's front) and `props` (the front street's lamp poles and the thinner parked cars); the plan's own part below stood.
  // Taken again at 36 (967bb496, 3a2f8993 and 45cc7884 were 35's; the second pin below, 8cbc94bf, c1adf398 and 05f4a949): the town is named "Port Ashford" (`TOWN_NAME`), and the history's events, the landmarks named after the town, the signs and the tenants named after it carry the name, the version is part of the plan, and a tenant's name is hashed into its room's furnishing.
  // Taken again at 37 (245678b8, 3f561d63 and f5a85724 were 36's, and the played world's was 83d82f6e before the second pass over a wide room's bare stretches; the second pin below, a250ac6b, c03a3ab0 and 3092972f): the highway strip stands on the junction's pad (its blocks, the company lines that run from the highway to them, the crosswalks across the highway at their junctions, the lamps of the downtown's cross streets), the company's streets keep 26 m from a street that is never cut back, a dock's road is laid from 36 m, and an enclosed budget wood is a block.
  // Taken again at 38 (98190de3, 2f7050dc and 7cedf5ce were 37's; the second pin below, 24cce3d3, 7ffcd371 and 1043f37c): the town's own track on the estuary (its route, bed and crossings, the highway's among them, the passenger depot's block and lot, the outlying lots kept off the track, and the history's railroad that says how far the spur reached).
  // Taken again at 39 (c5c838d0, 83120a5b and 7395ac7f were 38's; the second pin below, 2f656137, f483dccf and a0f5ceeb): the river's mouth has its jetties (records, lights of their hue on their tips in the place of the harbour light and the day beacon, the reasons a bank has none),
  // the Coast Guard's station stands in a block of its own on the north cove strip (a landmark, its mark the block's rectangle) and the beach park is a record of the props with its tables and benches.
  // Taken again at 40 (3d308a89, 62f4d36f and 57557065 were 39's): the station and the depot have a private drive each, from the highway's edge across the main line (`plan.rail.drives`, their crossings in `plan.rail.crossings`, `driveNotes`).
  // Taken again at 42 (d6530547, dc88a343 and 0bd92da6 were 41's): the plan's places gain a restaurant (`plan.places.restaurant`), a restaurant or diner ensured open downtown, the water-facing one preferred on the estuary.
  // Taken again at 44 (1406e2b0, 3077360f and b25e1899 were 43's): the two Bridge Streets end in `bridge` ends at the town bridge's landings (`plan.ends`).
  // Taken again at 43 (0daf8c45, 22276099 and 87f95957 were 42's): a fence's gate hangs only from the piece of the run it touches (`plan.props.fences`), and the road's side is read where the engine's road first stands (world 47's; none of the three).
  it("pins three plans by digest (a change means raising TOWN_GEN)", () => {
    expect(TOWN_GEN).toBe(44);
    expect({ 20261121: digest(townFor(20261121).plan), 1: digest(townFor(1).plan), 7: digest(townFor(7).plan) }).toEqual({
      20261121: "47bed0c9",
      1: "b925174e",
      7: "c8441f90",
    });
  });

  // What the business stage and the ground's (edges, yards, the junctions' curb and sidewalk flags) added is added alone: the plan of a
  // seed, with `version`, `uses`, `edges`, `yards`, `props` and the junctions' new flags taken out, is what the layout, lots and buildings
  // made, whatever those stages added after. These digests were first taken at generator 6 (origin/main f09b897), before any of those existed,
  // and were taken again at 13 (4674c34c, b46785b3, 7e9ee956 were version 6's): the town-size change moved the layout, the lots and the buildings
  // themselves, so what they pin now is the plan's own part at 13, and the stages above it still add nothing to it. They were taken again at 28 (a45591cf, 356d199a, e3b7649f were version 27's: the blocks were laid on the river's banks, so the layout, lots and buildings themselves moved; the stages above still add nothing to them). They were taken again at 25 (1ff43796, 81eb4d1e, 1dfcfc61 were version 13's through 24's): the downtown moved the districts, the lots and the buildings, and `places`, which the business stage makes, is taken out with the rest of what it makes. And again at 27 (c59aaf37, 65087d2b, d77b8c21 were version 26's): the town's own place, its blocks, lots and buildings, moved with the site and the old plat's window (the river's mouth is at the cove). And at 26 (337ecf0f, af840590, c66962aa were version 25's; the downtown of 26 keeps the blocks the old plan's shops and dock needed, minus the strip's, and holds more shops): the downtown shrank to what it holds, the highway's strip moved to the town's end, the school and the hospital to the hill, and the buildings are built up; `plan.downtownEdge` is the layout's.
  // Taken again at 34 for worlds 20261121 and 7 (6c931791 and 56c886b7 were 33's; world 1's stood): a crossing of the road inland whose segment is about as long as the pavement has the road's legs, so those worlds' junctions (the played world's 14, Vance Street over Valley Road) have legs they had not, and what the layout made and the junctions are is what these pin.
  it("changes nothing earlier in the plan: with its new fields removed it is what the layout, lots and buildings made", () => {
    const BEFORE: Record<number, string> = { 20261121: "e61af493", 1: "2e61d62a", 7: "75caab0e" };
    for (const seed of [20261121, 1, 7]) {
      const rest: Record<string, unknown> = { ...townFor(seed).plan };
      delete rest.version;
      delete rest.uses;
      delete rest.edges;
      delete rest.yards;
      delete rest.props;
      // The four places (version 25) are found in `uses` once they are made.
      delete rest.places;
      // The private drives to the station and the depot (version 40) and their crossings of the main line are added alone: with them out, the record of the railroad is what it was.
      const rail = townFor(seed).plan.rail;
      rest.rail = { crossings: rail.crossings.filter((c) => c.kind !== "private"), spurs: rail.spurs, main: rail.main };
      // The harbour's working lights (version 23) are drawn last by its stage: with them out, its other data is what it was.
      const harbour = townFor(seed).plan.harbour;
      rest.harbour = { ...harbour, lights: harbour.lights.filter((l) => l.kind === "harbour light" || l.kind === "day beacon" || l.kind === "pier light") };
      // The town bridge's two streets end in `bridge` ends (version 44): they were landings at the water, and read as such the plan's earlier part is what it was.
      rest.ends = (townFor(seed).plan.ends as readonly { kind: string }[]).map((e) => (e.kind === "bridge" ? { ...e, kind: "landing" } : e));
      // The junctions' legs and corners carry which sides have a curb and a sidewalk (version 8).
      rest.junctions = (townFor(seed).plan.junctions as readonly Record<string, unknown>[]).map((j) => ({
        ...j,
        legs: (j.legs as readonly Record<string, unknown>[]).map(stripLeg),
        closed: (j.closed as readonly Record<string, unknown>[]).map(stripLeg),
        corners: (j.corners as readonly Record<string, unknown>[]).map(stripCorner),
      }));
      expect.soft(digest(rest as unknown as TownPlan), `seed ${seed}`).toBe(BEFORE[seed]);
    }
  });
});
