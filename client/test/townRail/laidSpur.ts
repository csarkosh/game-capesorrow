/**
 * A spur with a trestle laid by hand. On a river's estuary the town's spur keeps to the land (its route is refused where it would be wet: `port/estuary/spurRoute.ts`), so none of the real spurs has a wet
 * stretch; the trestle's deck and hold are tested on the real spur of a world with a stretch of its points laid wet (at the apron's level, as the plan's wet stretches were), as the rail's spans are laid by
 * hand elsewhere in these tests.
 */
import { DECK_TOP } from "../../src/sim/town/levels.js";
import { layTrack, spurOf, type SpurRun, type SpurTrack } from "../../src/sim/town/railSpur.js";

/** The world seeds the tests lay a trestle on. */
export const TEST_SEEDS: readonly number[] = [20261121, 99, 2, 4, 7, 8, 9, 12];

/** The real spur of `seed` with the points `from` to `to` laid as a trestle's stretch, now what `spurOf` answers; null where the seed has no spur. */
export function laidSpur(seed: number, from = 30, to = 44): SpurTrack | null {
  const real = spurOf(seed);
  if (real === null || real.trestles.length > 0) return real;
  const points = real.points.map((p, i) => (i >= from && i <= to ? { ...p, wet: true, h: DECK_TOP } : p));
  const reach = 3;
  let x0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  for (let i = from; i <= to; i++) {
    const p = points[i]!;
    x0 = Math.min(x0, p.x);
    x1 = Math.max(x1, p.x);
    z0 = Math.min(z0, p.z);
    z1 = Math.max(z1, p.z);
  }
  const run: SpurRun = { from, to, x0: x0 - reach, z0: z0 - reach, x1: x1 + reach, z1: z1 + reach };
  const track: SpurTrack = { points, trestles: [run] };
  layTrack(seed, track);
  return track;
}
