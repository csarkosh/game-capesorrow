/**
 * The forest's glades' numbers, in one record (`FOREST_TUNABLES`), written in a file of its own with no import so that the place (`sim/town/place.ts`, which spreads them into its tunables and so into the level id)
 * can read them without reading the forest's code (the layering is `test/town/banned.test.ts`'s). `sim/forest/tunables.ts` re-exports them.
 */

/** Raised whenever the same world gives different glades, a different mask, or different solids. */
export const FOREST_GEN = 2;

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
/** What is left of loose rock (scattered stones, driftwood) at a glade's centre; back to full where the trees are. */
export const GLADE_LOOSE = 0.2;

export const FOREST_TUNABLES = { FOREST_GEN, FOREST_CELL, FOREST_ORIGIN_X, GLADE_MARGIN, GLADE_RADIUS, GLADE_RAMP, GLADE_ODDS, FOREST_SALT, GLADE_COVER, GLADE_COVER_RADIUS, GLADE_LOOSE } as const;
