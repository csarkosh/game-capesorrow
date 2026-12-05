/**
 * The forest's glades' numbers, in one record (`FOREST_TUNABLES`), written in a file of its own with no import so that the place (`sim/town/place.ts`, which spreads them into its tunables and so into the level id)
 * can read them without reading the forest's code (the layering is `test/town/banned.test.ts`'s). `sim/forest/tunables.ts` re-exports them.
 */

/** Raised whenever the same world gives different glades, a different mask, or different solids. */
export const FOREST_GEN = 4;

/** A cell's side, in metres. */
export const FOREST_CELL = 512;
/** Cell `i` spans x in `[128 + 512 i, 128 + 512 (i + 1))`; cells with `i < 0` hold no glade. */
export const FOREST_ORIGIN_X = 128;
/** A glade's centre keeps this far from its cell's edges, so a glade is asked about in its own cell only. */
export const GLADE_MARGIN = 110;
/** Trees shut to this distance from a glade's centre. */
export const GLADE_RADIUS = 15;
/** The trees open again over this distance beyond the radius. */
export const GLADE_RAMP = 4;
/** Of 1,024 cells, this many hold a glade (60 percent). */
export const GLADE_ODDS = 614;
/** The forest's own constant, hashed with the world's seed for the stage's second stream. Never renumbered: a new draw takes a new constant. */
export const FOREST_SALT = 0x46524553;
/** What is left of ground cover (grass, meadow carpet, flowers, bushes) at a glade's centre. */
export const GLADE_COVER = 0.35;
/** Ground cover is thinned to `GLADE_COVER` out to this distance from a glade's centre, and is back to full at `GLADE_RADIUS`. */
export const GLADE_COVER_RADIUS = 9;
/** Ground cover is shut altogether within this distance of a glade's centre (where whatever stands there stands, trodden bare), and is back to `GLADE_COVER` over the ramp beyond it. */
export const GLADE_CORE = 5;
export const GLADE_CORE_RAMP = 3;
/** What is left of loose rock (scattered stones, driftwood) at a glade's centre; back to full where the trees are. */
export const GLADE_LOOSE = 0.2;

/** Metres between a foot path's curve's stations, nominally. Along the straight line they are at most 0.9 of it apart, so that the wobble's steepest stretch still leaves them under 2.6 m apart. */
export const PATH_STEP = 2;
/** The most a foot path's curve leaves the straight line, metres. */
export const PATH_WOBBLE = 9;
/** The curve's wobble wavelength, metres. */
export const PATH_WAVE = 70;
/** A path ends this far from a glade's centre. */
export const PATH_END = 9;
/** The metres over which the curve's wobble eases in and out at each end. */
export const PATH_EASE = 20;
/** The curve's own constant, hashed with the world's seed for its noise. Never renumbered. */
export const PATH_SALT = 0x50415448;
/** Ground cover is shut within this of a path's curve, metres. */
export const PATH_BAND_COVER = 0.5;
/** And back to full this much further out. */
export const PATH_BAND_COVER_RAMP = 0.9;
/** No tree stands within this of a path's curve, metres. */
export const PATH_BAND_TREE = 1.0;
/** And the trees are back to full this much further out. */
export const PATH_BAND_TREE_RAMP = 1.0;

/** No glade stands, and so no path, place or band, where its centre is within this of the axis of a valley (in z, metres): the valleys' roads and floors are another system's. */
export const VALLEY_KEEP = 1000;

export const FOREST_TUNABLES = {
  FOREST_GEN, FOREST_CELL, FOREST_ORIGIN_X, GLADE_MARGIN, GLADE_RADIUS, GLADE_RAMP, GLADE_ODDS, FOREST_SALT, GLADE_COVER, GLADE_COVER_RADIUS, GLADE_CORE, GLADE_CORE_RAMP, GLADE_LOOSE,
  PATH_STEP, PATH_WOBBLE, PATH_WAVE, PATH_END, PATH_EASE, PATH_SALT, PATH_BAND_COVER, PATH_BAND_COVER_RAMP, PATH_BAND_TREE, PATH_BAND_TREE_RAMP, VALLEY_KEEP,
} as const;
