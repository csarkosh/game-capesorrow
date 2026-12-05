/**
 * The car's surface rule's version, part of the place's tunables and so of the level id: two builds that read a wheel's ground differently (what it runs on over a rail trestle's deck and a jetty's cap)
 * give a car different grip, ride and sound, and must not meet. It is a record of its own (no import) so that the place can read it without reading the car's surface, which reads the town.
 *
 * - 1: the surface was the street's, the road's and the paved ground's, and a trestle's deck and a jetty's cap read open ground (the unnumbered rule: no tunable).
 * - 2: a rail trestle's deck reads TRACKS (it is the railroad) and a jetty's cap PAVED.
 * - 3: a gas station's lot and the aprons of its mouths read PAVED (`roadside/pad.ts`, `stationSurfaceAtU`).
 * - 4: the road inland of every valley is paved to the car (valley 0's alone was): within `ROAD_BED_HALF` of its centre at any x a wheel reads PAVED (`car/surface.ts`).
 */
export const CAR_SURFACE_TUNABLES: Readonly<Record<string, number>> = { CAR_SURFACE_RULE: 4 };
