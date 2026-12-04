/**
 * The highway's stops' numbers, in one record (`ROADSIDE_TUNABLES`), as the railroad's bed has `RAIL_TUNABLES`. They are written in `sim/town/roadsideTuning.ts`, a file of its own with no import, so that the place
 * (`sim/town/place.ts`, which spreads them into its tunables and so into the level id) can read them without reading the stops' code, which reads the town (the layering is `test/town/banned.test.ts`'s).
 */
export * from "../town/roadsideTuning.js";
