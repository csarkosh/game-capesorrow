/** Importing this registers the coast the game is played on: the engine's, with Port Ashford's place laid over it. */
import { registerOlympic } from "@csarkosh/engine/sim/olympic";
import { registerForestHooks } from "./sim/forest/hooks.js";
import { registerRoadsideHooks } from "./sim/roadside/hooks.js";
import { PORTASHTON_PLACE } from "./sim/town/place.js";

// The highway's stops (a pull-off's ground, mask and paving, and the table's making) are the place's through a door they open (`sim/town/roadsideHooks.ts`): on every thread, before the coast is registered.
registerRoadsideHooks();
// The forest's glades (their clearing in the feature mask) go through a door too (`sim/town/forestHooks.ts`).
registerForestHooks();
registerOlympic(PORTASHTON_PLACE);
