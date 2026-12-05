import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { createGroundField } from "@csarkosh/engine/sim/ground";
import { coastGround, roadCenterX, roadCorridorOverD, valleyGroundOver, valleyPadOver } from "@csarkosh/engine/sim/olympic";
import { activeTerrainVariant, elevationAt, elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { townBlendWindowD } from "../../src/sim/town/blend.js";
import { clearAt, townClutterStands, townCover, townFeatureMask, townKeepD, townStripWeight, townYardWeight } from "../../src/sim/town/clearing.js";
import { coverD } from "../../src/sim/town/cover.js";
import { deckTopAt } from "../../src/sim/town/decks.js";
import { fillWindowD, smootherstepD } from "../../src/sim/town/fill.js";
import { alongD, bankD, inlandD, madePlaneD, townGroundD } from "../../src/sim/town/ground.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { railGroundD } from "../../src/sim/town/railGround.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { streetChannelD, streetLiftD, streetLowerD, withStreets } from "../../src/sim/town/streetField.js";

/**
 * The town's ground, to the bit. Every function the ground under the town is made of is asked at many thousand places
 * and the doubles it answers are folded into a digest; the digests below were taken from the functions as they stood
 * before any was rewritten to answer without making an object (they were a fifth of a load's short-lived memory). A
 * rewrite of how a function carries its answer must leave every digest as it is: the arithmetic and its order are the
 * world's identity.
 *
 * A digest that moves means the arithmetic moved. Put the arithmetic back; never the digest.
 *
 * The one other thing that moves a digest is the plan itself: the streets are cut into the ground, so a change of plan
 * (`TOWN_GEN` raised) that moves a street or a junction's pavement moves the ground under it. Then, and only with no
 * change to any file of the ground's arithmetic, the worlds whose plan moved are pinned again. (Plan 24 opened the
 * streets that were shut at the highway: world 20261121's three were taken again, worlds 1 and 6 stood.)
 *
 * `TOWN_GROUND` 17 (the streets' cut and lift leave the road inland's roadway to the engine, `vetoAt` in `streetField.ts`: the roadway is the engine's own ground, so a cut of the streets that cross it was not in the terrain there, and the lift that restored it stood 12 to 20 cm over the road) moved the `town:`, `walked:` and `world:` keys of all three worlds (the `hooks:` and `windows` keys stood). With the veto switched off only world 20261121's three keys differ from the generator 33 pins (its junction 14, Vance Street over Valley Road, has its legs now and its pavement is cut into the ground: generator 34), so worlds 1 and 6 moved by the veto alone.
 *
 * `TOWN_GROUND` 16 (no change to the made ground's arithmetic: the mill's yard pad, `plan.harbour.pads`, which the ground reads, ends 8 m short of the port road at generator 33, so its level and its bank moved the `town:`, `walked:` and `world:` keys of all three worlds (the `hooks:` and `windows` keys stood).
 *
 * `TOWN_GROUND` 15 (on a river's estuary the made ground's fill pieces are lifted seaward under the apron's deck by the sea of the quay each faces, `liftedFill` in `ground.ts`: the terminal's berth, across the river from the downtown, was lifted by the downtown's sea, which moved its landward corners and left its outline hollow, so that the fill's weight fell short of 1 at its ends and the ramp there was 0.3 where it is 0.15) moved the `hooks:`, `town:`, `walked:` and `world:` keys of all three worlds (the terminal's fill lies in each); `windows` stood. Plan 32 (the road inland's cut spans) moved none of them but seed 7's, which is not pinned here.
 *
 * `TOWN_GROUND` 13 (the estuary plane `estuaryPlane.ts` and the level pads `estuaryPads.ts`, the valley window and the dry window's envelope, the fill's lip under the apron and its sag, no own relief in the valley) moved the `hooks:`, `town:`, `walked:` and `world:` keys of all three worlds (the made ground's heights moved, so the streets cut into it, the engine's world and what the place's strip and mask read); the `windows` key (the made ground's own smooth steps) stood. The old values were: hooks 49393da650267768, 995e2decd765bf37, ab38fd9ff08ea724; town fe4b2b5c69628021, 8798be7b6d72e5b6, d3351d07b3d0262e; walked a5341a0cdb506cbe, 805e1beba450b765, 1518c8bd24e65641; world 680be5afd1d28f56, 2651ef4bdf46ee84, b6e906bcf4d2135b.
 *
 * Plan 37 (the highway strip on the junction's pad, the company streets' clearance of the streets that are never cut back, `TOWN_GEN` 37; no file of the ground's arithmetic changed, `TOWN_GROUND` stays 17) moved the `hooks:`, `town:`, `walked:` and `world:` keys of all three worlds (the streets and blocks the ground and the mask read), and no `windows:` key.
 *
 * Plan 29 (the houses back, `TOWN_GEN` 29, and `TOWN_GROUND` 12: on a river's estuary the fill along the quay is level at the quay's height and rises to the flats' over the front street, `ESTUARY_FILL_RISE` and `ESTUARY_FILL_OVER`, where it had been the coast's climbing plane, 45 to 80 m up along the waterfront) moved the `world:`, `hooks:`, `town:` and `walked:` keys of all three worlds (every world has the estuary), and the `windows` key stood. Retaken with the engine's valleys head 2fe6ae8 (the valley floor's kept relief beyond the head of tide is up to 2.95 m lower), which moves the ground under the town's far ends for that reason alone.
 *
 * Plan 28 (the blocks on the river's banks, `TOWN_GEN` 28; no file of the ground's arithmetic changed) moved the `hooks:`, `town:`, `walked:` and `world:` keys of all three worlds and the `windows` key stood: the plan moved (a new layout, so every block, street and quay), and the streets are cut into the ground, the cover and the clearing follow the blocks, and the pavement under the road inland and the streets of the downtown's bank moved the walked and the world's samples.
 *
 * Plan 27 (the town beside a river's mouth, `TOWN_GEN` 27, `TOWN_GROUND` 11, `VERGE_GEN` 2) moved the `world:`, `hooks:`, `town:` and `walked:` keys of all three worlds, and the `windows` key stood: the coast is registered with the engine's valleys, so the ground under every
 * place near the cove is the river's (the `world` and `walked` keys), the site, the old plat and so every block, the cover and the clearing moved (`hooks:`, `town:`), the made ground's weight has the estuary's windows in it (`estuaryGround.ts`) and the
 * `town:` key now takes the valley's ground as the base the place is handed, with the junction's pad under the highway's corridor, as the engine's sample does. The `windows` key (the made ground's own smooth steps) did not move.
 *
 * Plan 26 (the downtown built up, `TOWN_GEN` 26) moved the same four keys of all three worlds again and no other, for the same reasons: the paved districts' blocks (the strip is at the town's end now, the downtown smaller), the shops' sidewalks, the lots and
 * so the cover and the clearing; the made ground and the grid's streets are as they were.
 *
 * Plan 25 (the downtown: `TOWN_GEN` 25) moved the `hooks:`, `town:`, `walked:` and `world:` keys of all three worlds, and no other: the grid's streets and the made ground did not move (every block, the fill and
 * the quay are as they were, and so are the grid's streets bar a trimmed end or two), but the paved districts' blocks did (the downtown's blocks are the core, the highway strip only in it),
 * a few streets beside shops take the sidewalk-and-curb style (`wayOf`'s `shops`), the outskirts' lots changed (no gas station, motel, tavern or garage out there), and the cover and the
 * clearing follow the lots. `windows` did not move.
 *
 * `WALL_RAMP` 0.35 to 0.9 m (`clearing.ts`: the grass round a yard's building thins over most of a metre toward its walls, a tunable of the
 * clearing's and so of the level id) moved the `hooks:` and `town:` keys of all three worlds on purpose, and no other, as `VERGE_GEN` 2 did.
 *
 * `VERGE_GEN` 2 (nothing grows through what is laid over the ground: the decks, the quay's apron among them, the street ends' gravel and the
 * junctions' pavement and corners, `clearing.ts`) moved the `hooks:` and `town:` keys of all three worlds on purpose, and no other: they fold the
 * town's mask and the place's; the heights did not move.
 *
 * `VERGE_GEN` 3 (the version had stood at 2 for two changes that met in a merge: the river mouth's strip and mask, and the grass that thins toward a wall's foot) moved no digest: the digests fold what the hooks answer and not the number, and the merge
 * had already moved and pinned them. The number is raised so that the level id tells the two arithmetics from the one that carried 2 before them.
 *
 * The three `hooks:` keys moved on purpose (the verge, `verge.ts`): they fold the place's shore strip and its feature mask, and the
 * strip now also covers the town's unclaimed made ground and the highway's corridor, and the mask adds weeds and no trees there.
 * No other key moved: the ground's heights, the town's own mask and strip, and the cover are the same arithmetic.
 *
 * The grass that thins toward a wall's foot over 0.9 m and keeps off the quay's apron, the street ends and the junctions (`clearing.ts`, `WALL_RAMP`, merged from `origin/main`) moved the `hooks:` and `town:` keys of the three worlds and no other (the heights and the walked ground stood); each was the same on a second sample in the same process, after the engine's 0.2.56 fix of the first sample of a fresh thread.
 *
 * And the engine's own ground under the place: with the beach's shape asked for (`PORTASHTON_PLACE.beach`, engine v0.2.25: the storm
 * ridge, cusps, bars and hummocks), the coast's heights on the beach moved on purpose, so the `world`, `walked` and `hooks` keys of
 * all three worlds were taken again; with `beach: { shape: 0 }` every key stood as it was, and the `town` and `windows` keys (the
 * made ground's own arithmetic) did not move.
 */

const SEEDS = [20261121, 1, 6];

/** Folds doubles into 64 bits, by their own bits. */
class Digest {
  private a = 0x811c9dc5 | 0;
  private b = 0x01000193 | 0;
  private readonly f = new Float64Array(1);
  private readonly u = new Uint32Array(this.f.buffer);
  count = 0;
  add(n: number): void {
    this.f[0] = n;
    const lo = this.u[0] as number, hi = this.u[1] as number;
    this.a = Math.imul(this.a ^ lo, 0x01000193);
    this.a = Math.imul(this.a ^ hi, 0x01000193);
    this.b = (Math.imul(this.b ^ hi, 0x85ebca6b) + lo) | 0;
    this.b = (this.b << 13) | (this.b >>> 19);
    this.count++;
  }
  rec(o: Readonly<Record<string, number>>, keys: readonly string[]): void {
    for (const k of keys) this.add(o[k] as number);
  }
  hex(): string {
    return (this.a >>> 0).toString(16).padStart(8, "0") + (this.b >>> 0).toString(16).padStart(8, "0");
  }
}

/** A run of numbers in [0, 1) of its own (mulberry32): the places asked are no function of what is under test. */
function rng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HDXZ = ["h", "dx", "dz"] as const;
const VDXZ = ["v", "dx", "dz"] as const;
const MASK = ["tree", "clutter", "meadow", "bare"] as const;

/** Places over the town and round it: three in four within the town's own reach of its anchor, the rest out to the sea, the massif and along the coast. */
function places(seed: number, n: number, each: (x: number, z: number) => void): void {
  const r = rng(seed ^ 0x70a7);
  const ax = siteFor(seed).anchor.x;
  for (let i = 0; i < n; i++) {
    const kind = i % 4;
    if (kind === 0) each(ax - 1500 + r() * 3600, (r() - 0.5) * 5000);
    else if (kind === 1) each(roadCenterX(seed, 0) + (r() - 0.5) * 500, (r() - 0.5) * 1700);
    else each(ax - 250 + r() * 950, (r() - 0.5) * 1500);
  }
}

function digests(): Record<string, string> {
  const out: Record<string, string> = {};
  const group = (name: string, fill: (d: Digest) => void): void => {
    const d = new Digest();
    fill(d);
    out[name] = `${d.hex()}/${d.count}`;
  };
  const v = activeTerrainVariant();

  for (const seed of SEEDS) {
    const plan = planFor(seed);
    const ax = siteFor(seed).anchor.x;

    group(`world:${seed}`, (d) => {
      places(seed, 60000, (x, z) => {
        d.rec(v.sample(seed, x, z), HDXZ);
        d.add(elevationAt(seed, x, z));
      });
    });

    group(`hooks:${seed}`, (d) => {
      places(seed, 30000, (x, z) => {
        d.add(v.coastDistance?.(seed, x, z) ?? 0);
        d.add(v.roadDistance?.(seed, x, z) ?? 0);
        d.add(v.coveMask?.(seed, x, z) ?? 0);
        const m = v.featureMask?.(seed, x, z);
        if (m !== undefined) {
          d.rec(m, MASK);
          d.add(m.loose ?? 1);
        }
        d.add(v.shoreStrip?.at(seed, x, z) ?? 0);
        d.add(v.clutterStands?.(seed, (x * 7 + z) & 7, x, z) === false ? 0 : 1);
        d.add(v.wildlifeGround?.(seed, (x + z * 3) & 3, x, z) === false ? 0 : 1);
        d.add(deckTopAt(seed, x, z) ?? -1);
      });
    });

    group(`town:${seed}`, (d) => {
      places(seed, 40000, (x, z) => {
        // The ground the engine hands the place: the coast's with the river's valley laid over it (the town stands beside a river's mouth, TOWN_GEN 27).
        const c0 = coastGround(seed, x, z);
        const c = { u: c0.u, uDz: c0.uDz, ground: valleyGroundOver(seed, x, z, c0.u, c0.uDz, c0.ground) };
        const made = townGroundD(seed, x, z, c.u, c.uDz, c.ground);
        d.rec(made, HDXZ);
        d.rec(townGroundD(seed, x, z, c.u, c.uDz, c.ground, plan.fill), HDXZ);
        const cut = streetChannelD(seed, x, z, made);
        d.rec(cut, HDXZ);
        const railed = railGroundD(seed, z, c.u, c.uDz, cut);
        d.rec(railed, HDXZ);
        d.rec(roadCorridorOverD(seed, z, c.u, c.uDz, valleyPadOver(seed, x, z, railed)), HDXZ);
        const plane = madePlaneD(seed, x, z, c.u, c.uDz);
        if (plane === null) d.add(-1);
        else d.rec(plane, HDXZ);
        d.rec(streetLowerD(seed, x, z), VDXZ);
        d.rec(streetLiftD(seed, x, z), VDXZ);
        d.rec(townKeepD(c.u, c.uDz, z, seed), VDXZ);
        const w = townBlendWindowD(z, seed);
        d.add(w.v); d.add(w.dz);
        d.add(townCover(seed, x, z));
        d.rec(townFeatureMask(seed, x, z), MASK);
        d.add(townClutterStands(seed, (x + z) & 7, x, z) ? 1 : 0);
        d.add(townYardWeight(seed, x, z));
        d.add(townStripWeight(seed, x, z));
        const xf = x - ax;
        d.rec(coverD(plan, xf, z, true), VDXZ);
        d.rec(fillWindowD(plan.fill, xf, z), VDXZ);
        const cl = clearAt(plan, xf, z);
        d.add(cl.tree); d.add(cl.clutter); d.add(cl.yard); d.add(cl.meadow);
      });
    });

    group(`walked:${seed}`, (d) => {
      const field = withStreets(createGroundField(seed), seed);
      const n = { x: 0, y: 0, z: 0 };
      places(seed, 20000, (x, z) => {
        const h = field.heightAt(x, z);
        d.add(h);
        d.rec(elevationSampleAt(seed, x, z), HDXZ);
        field.normalAt(x, z, n);
        d.add(n.x); d.add(n.y); d.add(n.z);
        d.add(field.above?.(x, h + 0.03, z) === true ? 1 : 0);
        d.add(field.standNormalY?.(x, z) ?? 0);
      });
    });
  }

  group("windows", (d) => {
    const r = rng(77);
    for (let i = 0; i < 80000; i++) {
      const s = smootherstepD(-3 + r() * 2, 4 + r() * 2, (r() - 0.5) * 14);
      d.add(s.v); d.add(s.d);
      const a = alongD((r() - 0.5) * 2400);
      d.add(a.v); d.add(a.dz);
      const inl = inlandD((r() - 0.5) * 1600);
      d.add(inl.v); d.add(inl.du);
      const b = bankD((r() - 0.5) * 40, (r() - 0.5) * 2, (r() - 0.5) * 3, (r() - 0.5) * 0.1);
      d.rec(b, VDXZ);
      d.add(b.foot);
    }
  });

  return out;
}

// Taken again at generator 40 (made ground 19: the drives to the station and the depot are laid on the ground, `driveGround.ts`, and the plan's yards and strips are shut in the mask): the hooks:, town:, walked: and world: keys of all three worlds moved and the windows key stood.
// Taken again at generator 39 (made ground 18 stands, `VERGE_GEN` 4): the hooks:, town:, walked: and world: keys of all three worlds moved and the windows key stood. The plan moved (the river mouth's jetties, the Coast Guard's block on the north cove strip, the beach park), so the blocks the streets are cut by and the mask read, the engine's world and the walked ground; and the feature mask has the park's lawn as laid ground (`clearing.ts`, version 4 of the verge), so no tree, scrub or tall grass stands in it.
// Taken at generator 38, made ground 18: the spur's bench and banks are laid on the ground of the worlds that have a spur (1 and 20261121; world 6 has none, and its keys stand), and the plan the town's ground reads has the spur's windows. VERGE_GEN stands at 3 (the strip's and the mask's arithmetic are as they were).
// Taken again at generator 43 (made ground 20: the estuary plane's band closes where the road inland stands within a ramp's length of the water, `estuaryPlane.ts`, and the ramps never run under the quay): the hooks:, town: and walked: keys of worlds 1 and 20261121 and the world: keys of all three moved (world 6's hooks:, town: and walked: keys and the windows key stood). Old: hooks 659fe0630dc7c23f, ce17032e04bbe1db; town 626a9db85981fc5e, ea3926d69feafe02; walked 0cda7f83be5aa6f0, c122d8dea7b29cf7; world a476b23d8d6b3aae, 128a0fb37484f482, 6ba3a38bc0b31082 (1, 20261121, 6).
const PINNED: Record<string, string> = {
  // The hooks: keys of all three worlds moved at `FOREST_GEN` 1, again at 2 (the cells' hash is thirty bits, so the glades stand elsewhere) and at 3 (a foot path's band, `sim/forest/pathMask.ts`, and no glade within `VALLEY_KEEP` of a valley's axis, `sim/forest/cells.ts`): a forest glade's clearing (`sim/forest/gladeMask.ts`) falls in each window's mask, beyond the town. The town:, walked: and world: keys stood. At `FOREST_GEN` 4 (ground cover shut within `GLADE_CORE` = 5 m of a glade's centre, ramp 3 m) worlds 1 and 20261121 moved (17667085a7fe03b2, 7abb8f72846b2112 before; 50a80e35, e863c305 at the first try with core 6 and ramp 2.5) and world 6's stood.
  "hooks:1": "bfef76e03ca011e1/360000",
  "hooks:20261121": "7b3a498e7498eec8/360000",
  "hooks:6": "1c6ede536fe67117/360000",
  "town:1": "402860a2bb30acc2/1876578",
  "town:20261121": "c07b660f71a7a9fc/1877358",
  "town:6": "f6c22771e52118b2/1876628",
  "walked:1": "d737fdb33396b447/180000",
  "walked:20261121": "2c87e7ae3afcd694/180000",
  "walked:6": "d3bd330733fbe56b/180000",
  windows: "89b5a4c96dc02509/800000",
  "world:1": "c83e53e07c59ae7b/240000",
  "world:20261121": "80336eea6778b2ce/240000",
  "world:6": "9ee3182dd19c2432/240000",
};

describe("the town's ground", () => {
  it("is what it was, to the bit", () => {
    expect(digests()).toEqual(PINNED);
  }, timeLimit(600_000));
});
