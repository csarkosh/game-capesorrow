import { relative } from "node:path";
import { BaseSequencer, type TestSpecification } from "vitest/node";

/**
 * How the cloud's `client` job shares the suite among its runners (`--shard`, .github/workflows/test.yml). Vitest's own
 * sharding cuts the files by a hash of their paths into equal counts, and most of this suite's time is in a few of them:
 * the files are dealt out by what they cost instead. A file's weight only moves it between shards and up or down the
 * order: every file given is run in exactly one shard, listed here or not, so a stale or missing weight costs balance and
 * never coverage.
 */

/**
 * Seconds of test time for each file that took 50 s or more on a slow runner (run 47388135110, 2026-12-04), by its path
 * under `client/`. Worth refreshing from a run's log when the shards' times drift apart.
 */
export const FILE_SECONDS: Readonly<Record<string, number>> = {
  "test/townWorld/geometry.test.ts": 998,
  "test/townGround/clearing.test.ts": 709,
  "test/townWorld/openFaces.test.ts": 597,
  "test/townWorld/cornerSpread.test.ts": 374,
  "test/town/coverReject.test.ts": 227,
  "test/townWorld/terrainUnderStreets.test.ts": 220,
  "test/townWorld/depthSeparation.test.ts": 217,
  "test/townWorld/buildingFronts.test.ts": 190,
  "test/townRail/noRailArray.test.ts": 156,
  "test/town/props.test.ts": 152,
  "test/car/body.test.ts": 145,
  "test/townWorld/streetGround.test.ts": 138,
  "test/townWorld/signAtlas.test.ts": 134,
  "test/townWorld/steps.test.ts": 130,
  "test/townWorld/flanks.test.ts": 121,
  "test/townWorld/townBridgeGeometry.test.ts": 111,
  "test/town/business.test.ts": 110,
  "test/town/estuaryLayout.test.ts": 108,
  "test/townWorld/jetties.test.ts": 102,
  "test/roadside/stops.test.ts": 110,
  "test/roadside/pullOffGround.test.ts": 210,
  "test/roadside/wayWalk.test.ts": 220,
  "test/roadside/wayGaps.test.ts": 110,
  "test/roadside/beachGeometry.test.ts": 85,
  "test/forest/recordWorlds.test.ts": 58,
  "test/forest/pathRouteWorlds.test.ts": 173,
  "test/forest/cells.test.ts": 44,
  "test/forest/gladeMaskNoAlloc.test.ts": 40,
  "test/forest/pathMask.test.ts": 69,
  "test/forest/path.test.ts": 16,
  "test/roadside/padCar.test.ts": 45,
  "test/roadside/beachCar.test.ts": 45,
  "test/roadside/stationGround.test.ts": 80,
  "test/roadside/stationCar.test.ts": 80,
  "test/roadside/stationWords.test.ts": 80,
  "test/town/estuaryDry.test.ts": 96,
  "test/townGround/estuaryGround.test.ts": 91,
  "test/town/roads.test.ts": 91,
  "test/town/size.test.ts": 88,
  "test/town/downtown.test.ts": 84,
  "test/townWorld/solid.test.ts": 84,
  "test/car/bridgeJunction.test.ts": 83,
  "test/townWorld/highwayPaving.test.ts": 82,
  "test/car/trestleSurface.test.ts": 82,
  "test/town/harbour.test.ts": 79,
  "test/townWorld/bridgeGeometry.test.ts": 78,
  "test/townGround/fill.test.ts": 75,
  "test/townWorld/walkers.test.ts": 75,
  "test/town/determinism.test.ts": 72,
  "test/town/keptClearing.test.ts": 72,
  "test/townRail/spur.test.ts": 72,
  "test/town/trackClear.test.ts": 71,
  "test/map/estuary.test.ts": 71,
  "test/townWorld/meshes.test.ts": 70,
  "test/townWorld/decks.test.ts": 69,
  "test/town/validity.test.ts": 67,
  "test/townWorld/hours.test.ts": 67,
  "test/townWorld/nightFixtures.test.ts": 66,
  "test/townWorld/nightPeople.test.ts": 64,
  "test/furniture/roadside.test.ts": 62,
  "test/town/estuaryReal.test.ts": 62,
  "test/town/edges.test.ts": 61,
  "test/town/townSize.test.ts": 61,
  "test/town/estuaryPort.test.ts": 61,
  "test/townWorld/bridgeArches.test.ts": 59,
  "test/town/drives.test.ts": 59,
  "test/car/keptGround.test.ts": 59,
  "test/townGround/estuaryPlane.test.ts": 58,
  "test/town/streetLights.test.ts": 58,
  "test/townRail/crossings.test.ts": 58,
  "test/townWorld/vertexPack.test.ts": 57,
  "test/inside/designs.test.ts": 57,
  "test/town/junctions.test.ts": 56,
  "test/town/inlandRoadGround.test.ts": 55,
  "test/townWorld/surfacePack.test.ts": 55,
  "test/townWorld/bothSides.test.ts": 54,
  "test/town/nightLife.test.ts": 54,
  "test/townRail/estuaryTrestle.test.ts": 54,
  "test/map/townBridge.test.ts": 53,
  "test/townWorld/materials.test.ts": 53,
  "test/town/coastGuard.test.ts": 53,
  "test/town/history.test.ts": 53,
  "test/townWorld/bridgeDeck.test.ts": 52,
  "test/town/streetEnds.test.ts": 52,
  "test/town/fenceGates.test.ts": 52,
};

/** What a file not listed is taken to cost: the average of the rest in the same run, its imports included. */
export const OTHER_SECONDS = 9;

export function weightOf(path: string): number {
  return FILE_SECONDS[path] ?? OTHER_SECONDS;
}

/** The paths, heaviest first, equal weights by path: the same order on every machine, whatever order they come in. */
export function heaviestFirst(paths: readonly string[]): string[] {
  return [...paths].sort((a, b) => weightOf(b) - weightOf(a) || (a < b ? -1 : a > b ? 1 : 0));
}

/** The paths dealt into `count` shards: each, heaviest first, to the shard with the least so far. */
export function dealShards(paths: readonly string[], count: number): string[][] {
  const shards: string[][] = Array.from({ length: count }, () => []);
  const totals: number[] = shards.map(() => 0);
  for (const path of heaviestFirst(paths)) {
    const lightest = totals.indexOf(Math.min(...totals));
    shards[lightest]!.push(path);
    totals[lightest]! += weightOf(path);
  }
  return shards;
}

/** Vitest's sequencer, but for a sharded run: shards dealt by weight, and each started on its heaviest files. */
export class ShardSequencer extends BaseSequencer {
  private pathOf(spec: TestSpecification): string {
    return relative(this.ctx.config.root, spec.moduleId).replaceAll("\\", "/");
  }

  private byPath(specs: TestSpecification[], paths: readonly string[]): TestSpecification[] {
    const found = new Map(specs.map((spec) => [this.pathOf(spec), spec]));
    return paths.map((path) => found.get(path)!);
  }

  override async shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const { index, count } = this.ctx.config.shard!;
    return this.byPath(files, dealShards(files.map((f) => this.pathOf(f)), count)[index - 1]!);
  }

  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    if (!this.ctx.config.shard) return super.sort(files);
    return this.byPath(files, heaviestFirst(files.map((f) => this.pathOf(f))));
  }
}
