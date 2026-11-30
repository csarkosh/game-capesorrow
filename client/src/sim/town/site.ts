/**
 * A town's site: what the town's plan is made from, and all the plan may know
 * of the ground it stands on. The plan (`plan.ts`) is a pure function of a
 * site, so a town can be made and looked at with no world behind it; the world
 * (`siteFor`) reads a site off the coast for a seed.
 *
 * The frame is the town's own: its origin at the anchor, +x inland (east),
 * +z north along the shore, metres, the same hand and turn as the world's, so
 * a place in the world is the place in the frame plus the anchor. The sea lies
 * to the west, at negative x.
 */
export type TownSite = {
  /** The town's own seed: the world's, mixed with which town this is. Every draw the plan makes comes from it. */
  readonly seed: number;
  /** Where the frame's origin stands in the world: on the highway's centre line. */
  readonly anchor: { readonly x: number; readonly z: number };
  /** The spacing of the samples below along z, metres. */
  readonly step: number;
  /** The z of the first sample, in the frame: negative, the site reaching as far south of the anchor as north. */
  readonly z0: number;
  /** The shoreline's x at each sample (the frame's x at which the ground meets the sea): negative. */
  readonly shoreX: readonly number[];
  /** The highway's centre line's x at each sample: 0 at the anchor's own sample. */
  readonly roadX: readonly number[];
  /** The highway's grade line (the height of its bed, which the main line keeps) at each sample, metres; none for a site made by hand. */
  readonly grade?: readonly number[];
  /** How far inland of the highway the made ground reaches, metres. */
  readonly inland: number;
  /** The coast's own ground over and beyond the town, for routing roads out of it. A site made without one (the synthetic coast) has no roads out. */
  readonly ground?: GroundGrid;
  /** The estuary the town stands on, where the site has one: read once, plain data. Absent, the coast is open and everything behaves as it does without one. */
  readonly estuary?: EstuarySite;
};

/** A stretch of a bank that is straight: from `x0` to `x1` the waterline stays within 2 m of the line z = `z`. */
export type Run = { readonly x0: number; readonly x1: number; readonly z: number };

/**
 * The estuary on a town's site, in the site's frame: its axis is the line z = `axisZ`, running inland (+x) from the
 * narrows under the highway bridge to the head of tide, and it is sampled at stations every `step` metres from `x0` (the narrows)
 * to the head plus 200 m. North is +z. Each bank has three lines, as a z at every station: the sea-level waterline,
 * the bank's top (where the ground first stands 2.5 m up) and the floor's foot (where the slope has passed 14 percent
 * for 16 m); the north lines are above the axis and increase in that order, the south lines are below it and decrease.
 */
export type EstuarySite = {
  /** The frame's z of the axis. */
  readonly axisZ: number;
  /** The first station's x (the narrows) and the spacing of the stations, metres. */
  readonly x0: number;
  readonly step: number;
  readonly waterN: readonly number[];
  readonly waterS: readonly number[];
  readonly topN: readonly number[];
  readonly topS: readonly number[];
  readonly footN: readonly number[];
  readonly footS: readonly number[];
  /** The narrows' x (the first station), the head of tide's x, and the x where the harbour's taper to the head begins. */
  readonly narrowsX: number;
  readonly headX: number;
  readonly taperX: number;
  /** The longest straight run of each bank's waterline (within 2 m of a line). */
  readonly straight: { readonly N: Run; readonly S: Run };
  /** The highway's bridge over the narrows: its ends along the axis's cross line, the deck's height, and the water's and the channel's half widths under it. */
  readonly bridge: {
    readonly zA: number;
    readonly zB: number;
    readonly xA: number;
    readonly xB: number;
    readonly deck: number;
    readonly waterHalf: number;
    readonly channelHalf: number;
  };
  /** The road inland: the bank it keeps (+1 north, -1 south), where it leaves the highway, and at each station its z and the grade of its bed. */
  readonly road: {
    readonly side: 1 | -1;
    readonly startX: number;
    readonly startZ: number;
    readonly z: readonly number[];
    readonly grade: readonly number[];
  };
  /** The channel kept clear along the axis through the beach and under the bridge: its half width. */
  readonly channel: { readonly half: number };
};

/**
 * The coast's own ground as a grid of heights over and beyond the town, in the site's frame: `nx` by `nz` samples `step` metres
 * apart from (`x0`, `z0`), row by row along z (`h[ix * nz + iz]`). What a road out of town is routed over.
 */
export type GroundGrid = {
  readonly x0: number;
  readonly z0: number;
  readonly step: number;
  readonly nx: number;
  readonly nz: number;
  readonly h: readonly number[];
};

/** The grid's height at a point of the site's frame (bilinear), clamped to the grid's edge. */
export function groundAt(grid: GroundGrid, x: number, z: number): number {
  const fx = Math.max(0, Math.min(grid.nx - 1.000001, (x - grid.x0) / grid.step));
  const fz = Math.max(0, Math.min(grid.nz - 1.000001, (z - grid.z0) / grid.step));
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = fx - ix;
  const tz = fz - iz;
  const h = grid.h;
  const a = h[ix * grid.nz + iz] as number;
  const b = h[(ix + 1) * grid.nz + iz] as number;
  const c = h[ix * grid.nz + iz + 1] as number;
  const d = h[(ix + 1) * grid.nz + iz + 1] as number;
  return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
}

/** The z of sample `i` of a site, in its frame. */
export function sampleZ(site: TownSite, i: number): number {
  return site.z0 + i * site.step;
}
