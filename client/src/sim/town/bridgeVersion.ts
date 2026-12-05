/**
 * The highway's bridges' version, part of the place's tunables and so of the level id: two machines whose walking ground differs over a river's mouth must not meet.
 * It is a record of its own (no import) so that the place can read it without reading the bridges, which read the site, which reads the place.
 *
 * - `BRIDGE_SPANS` is how many of a coast's valleys have a deck laid over the highway's span: 1 (where only the town's valley, valley 0, had one; the others' spans were
 *   the channel's ground and the road ended in the river), 2 with a deck at every valley (`bridgeDeck.ts`). Raise it when the set of spans, or how a span is found, changes
 *   with the plan and the ground as they were.
 * - 3: the deck's side toward the road inland is open at every valley's span, and the pylons of that end stand past it (`bridgeMouth.ts`, `valleyMouthOf`): only the town's was.
 */
export const BRIDGE_TUNABLES: Readonly<Record<string, number>> = { BRIDGE_SPANS: 3 };
