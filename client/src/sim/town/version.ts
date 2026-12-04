/**
 * The generator's version, part of every plan.
 *
 * It MUST be raised whenever the same site would give a different plan: any change to a stage's
 * draws, to a table, to a constant that shapes the output, or to the order things are made in. A
 * seed is only a promise for one version; the pinned digests in `test/town/determinism.test.ts`
 * fail when this is forgotten, and the fix for a failing digest is to raise this number and re-pin.
 *
 * 24: a street that meets the highway at under 60 degrees is no longer shut with a planter; it runs on and joins, with an acute corner.
 *
 * 25: one downtown (`port/downtown.ts`): every shop, office, tavern, restaurant, bank, lodging, apartment, the lodge hall, school, hospital and gas station stands in one connected set of
 * blocks, and nothing of these stands out in the town or its outskirts. The old start office is gone: the town's municipal building (a landmark, in the downtown, with the town's name on its signs)
 * takes its place, and the player starts at its door. Every town has an open lodging, tavern and cafe in the downtown, recorded in `plan.places`.
 *
 * 26: the downtown built up and the highway's own out of it: the strip is one or two company blocks at the town's north or south end (`planStrip`, the `strip` stream) holding only the highway's kinds; the school and
 * hospital stand on the hill; the downtown is the old one without the strip's blocks (no more blocks, no larger a box, no fewer shops); no block under 85 percent built, the core's shops 1 to 4 storeys (half 3 or more),
 * hotels 4 to 6, apartments and boarding houses 3 to 4; the main city is busy: vacancy at most 0.10 in the core and 0.15 in the whole downtown, no ruin; an outer block holds no house.
 *
 * 27: the town stands on a river's estuary (the engine's valleys, on for the coast): the site is read from the valley's ground (`siteGround.ts`) with an estuary record (`siteEstuary.ts`), the grid inland is 1600 m,
 * and the old plat's quay window keeps clear of the river's mouth (105 m from the axis), may stand further along the shore and have as few as two columns; the made ground leaves the river's water, banks and the
 * valley's floor as the valley made them (`estuaryGround.ts`, `TOWN_GROUND` 11).
 *
 * 28: the downtown is laid on the river's bank (`port/estuary/layout.ts`): a waterfront plat along the quay (the front street, row 0, the main street, row 1, cross streets and the wharf street's pier; a row across the road
 * where the road inland leaves too little room), the road inland a plan street of its own kind (`route`), the company's plat on the hill beyond it and behind the industrial flats, the terminal's yard and the mill's block
 * on the industrial bank, `plan.quays`, the town bridge's place and the streets to its landings (`plan.townBridge`); the downtown's lots are narrow fronts built to the street, its rear row flats; the main port town is
 * named in every world as `TOWN_NAME` says (from 36, "Port Ashford"; before it, "Port Ashton").
 *
 * 29: the houses are back (the downtown's ten blocks and their lots no longer take the company plat's budget: `port/estuary/layout.ts` grows the plat by the history's budgets on top of the waterfront plat, with an
 * estuary's own lot numbers `EST_LOTS_BASE` and `EST_LOTS_PER_BLOCK`; the caps on a town's size count the buildings outside the downtown, `port/buildings.ts`; and a band behind a bank whose floor pinches before
 * its far end is the longest stretch that has room, not nothing, `port/estuary/zones.ts`; and the industrial bank's mill housing grows from the terminal's yard and the mill's site on a budget of its own, `port/estuary/layout.ts`): every town holds at least the houses `origin/main` gave its seed, the played town about 250.
 *
 * 31: the two stages' work together (both were 30 on their own branches): the road inland's segments join a company street's crossing and the town bridge's street in one, a segment spanning crossings closer than twice `JOINT_AWAY`, and no company street runs within `BRIDGE_CLEAR` (12 m) of the town bridge's street (`port/estuary/layout.ts`): a street that met the road 4 m from a joint, beside another 10 m off, merged four junctions into one.
 *
 * 32: the road inland's segments that span crossings are cut where their straight chord would stand more than `ROUTE_OFF` (1.5 m) from the engine's centre line, at the middle of the widest gap between two crossings that leaves
 * `JOINT_LEAST` (12 m) clear of each (`port/estuary/layout.ts`): seeds 25 and 29 had a 75 m and a 77 m chord 2.06 and 2.10 m off the line, and the road is the engine's line to within 2 m everywhere.
 *
 * 33: the mill yard's pad ends `PAD_ROAD` (8 m) short of the road its zone stands against (`port/estuary/harbour.ts`): the pad is a level yard cut into the rising flats, up to 3.5 m under the road's side, and the bank of that cut
 * (`PAD_BANK`, 6 m) lay across the port road's roadway along the mill's whole length (a 180 m scarp at 0.4 to 0.9 m of fall to the metre under the roadway's outer band, in every one of 41 worlds), so the pad's level and its bank, which the ground reads
 * from `plan.harbour.pads`, moved; and a spill of litter keeps a piece 0.3 m past the kerb's edge, so that none straddles it (`port/props/street.ts`).
 *
 * and the working port on the estuary (`port/estuary/docks.ts`, `port/estuary/harbour.ts`): the docks of the mouth funnel on the downtown's bank (the harbour master's with its fuel float, the fish dock with its ice house and fish plant,
 * the net dock, the boatyard with its boat shed and travel lift) and the boat basin's floats and gangways off an apron on piles, a small marina and the Coast Guard's boathouse on the other bank's cove strip; the terminal's block runs
 * from the berth's apron (a quay of its own, `plan.quays[1]`, with its apron deck) and its row of transit sheds faces the quay, the siding's line behind them, a grain port's elevator with its spout at the berth, a ship at the berth where the port
 * is alive (and a barge and tug), the mill's row of blocks follows the taper's waterline with its log pond, boom, jack ladder and burner (the pond in the taper), industrial blocks behind the port road
 * (warehouses, freight depot, machine shop, marine supply, substation), a tank farm by the highway junction, level pads recorded for the ground (`harbour.pads`), the sites reserved for the passenger depot and beach park
 * (`harbour.sites`), and jetties with the harbour's light and day beacon at their ends.
 *
 * 34: a crossing of the road inland whose segment is about as long as the pavement is a junction with the road's legs (`junctions.ts`): where both of the road's legs at a cluster were shorter than their mouths they were both dropped as stubs the
 * pavement covers, leaving the crossing street with no junction at all, its roadway, curbs and sidewalks laid straight across the road's roadway (seeds 3, 7, 10, 17 and the played world's Vance Street over Valley Road among them). A route's one short leg is
 * dropped as before. With `TOWN_GROUND` 17 (the streets' cut and lift leave the road inland's roadway to the engine: `streetField.ts`).
 *
 * 35: the downtown has a night life (`business/`, `props/`): the front street's bays (the quay's row, looking at the water) are weighted toward the restaurant, the diner, the pizza place and the theater (`SIZING.EVENING_FRONT`, so the trade mix
 * is the counted share of restaurants again), the units there are marked `onFront` (their eating places keep late hours, `game/town/hours.ts`) and every open unit has a fascia or a blade on its front, the board that is lit at night; the front street's
 * land side has a lamp pole every 35 to 45 m, staggered against the quay's lamps (`props/poles.ts`, `frontStreetLamps`); the parked cars are thinner (a stall's chance at most 0.55, the quay side of the front street a third of the land side's and none
 * across from the end of a street that comes down to the water, never more than three in a row, a gap of 8 to 20 m after a run: `props/vehicles.ts`).
 *
 * 36: the town's name is "Port Ashford" (`TOWN_NAME`): its landmarks, signs and map labels, the port's boards (`portOf`), and every tenant named after the town, whose name is hashed into its room's furnishing.
 *
 * 37: the highway strip stands on the junction's pad (`port/estuary/layout.ts`): where the history has one, one or two blocks of the company's plat on the road's bank between the highway and the first company street that clears it, nearest where
 * the road inland leaves the highway (the other bank, behind the port road, where the road's bank beside the highway is a headland), on buildable land, with the company's lines that bound it run as streets from the highway (never cut back) and the
 * strip's blocks counted as the core for the crosswalks across the highway (`junctions.ts`); no company street within 26 m of a street that is never cut back (the town bridge's, a dock's road) and a dock's road laid only from 36 m; two streets that end
 * where they meet in one line are no crossing at a sharp angle (`junctions.ts`); a budget wood the streets wrap on every side is a block of houses; and a lamp at the middle of each downtown cross street's block of 60 m or more (`port/props/poles.ts`).
 *
 * 38: the town's own track on a river's estuary (`port/estuary/spurRoute.ts`): where the history has a railroad the spur leaves the main line on the industrial bank, crosses the coast highway at grade once, crosses the port road square and runs along the
 * terminal's siding and on to the mill, at a radius of 65 m or more and a grade of two in a hundred, its bed graded into the ground (`spurGround.ts`, `TOWN_GROUND` 18); where no such route reaches the mill it serves the terminal only, and where none reaches the
 * terminal there is none and the history has no railroad. Every street or road that crosses the spur is a crossing (`plan.rail.crossings`), the highway's included; the passenger depot stands on the cove strip within 12 m of the main line.
 *
 * 39: the river's mouth has its jetties as records (`port/estuary/jetties.ts`, the `jetty` stream): a rubble mound on each bank 118 m from the axis with a cap 3.2 m over the sea, 120 to 260 m long, rooted where the ground falls to the cap's height and
 * ending in water 3 m deep, a light of its own hue on the tip (red on the south, green on the north) in the place of the harbour light and the day beacon; a bank whose mouth cannot take one has none and says why (`harbour.jettyNotes`); no float, pile, deck or boat
 * within the mound's footprint. The Coast Guard's station stands on the north cove strip's site and the beach park on the south's, which the plan keeps for them.
 *
 * 40: the Coast Guard's station and the passenger depot each have a private gravel drive from the highway's edge, across the main line at a private grade crossing (`plan.rail.crossings`, `kind: "private"`), to a yard (`plan.rail.drives`, `port/estuary/drives.ts`; `driveNotes`
 * says why a block has none: the land gives no line for one); its bed is graded into the ground (`driveGround.ts`, `TOWN_GROUND` 19).
 *
 * 41: the outlying night's lights are the plan's (G9c): a lamp on a pole in each lot of the highway's strip whose shorter side is 25 m or more (two from 35 m), a lamp on a pole at every public grade crossing that has none within 22 m, a yard light every 30 to 36 m along each transit shed's front,
 * one at a closed mill's log pond's edge, and a small lamp at each gangway's head on its apron or pier (`port/props/poles.ts`, `port/estuary/harbour.ts`); and the downtown's evening venues are weighted a little more toward the front street (`SIZING.EVENING_FRONT` 6 to 8).
 *
 * 42: the plan's places gain a restaurant, and every town has an open restaurant or diner in the downtown, recorded in `plan.places.restaurant` (the salmon house a player walks into; main's generator 27), preferring on a river's estuary the one whose front looks at the water, as the bar does.
 *
 * 43: the plan's faults (G10): the estuary plane's band closes where the road inland stands within a ramp's length of the water (`estuaryPlane.ts`, `TOWN_GROUND` 20: its ramps ran under the quay, a pit 40 m deep behind the road in 9 worlds that the streets crossing the road ran over;
 * with the road's side read where the engine's road first stands, `siteEstuary.ts`: world 47's road begins 80 m in and was given the wrong bank), and a fence's gate hangs only from the piece of the run it touches (`port/props/fences.ts`: every piece a building cut a run into had the gate,
 * a gap with no fence before it gave its gate to the lot's first piece).
 *
 * 44: the town bridge's span (G10): the two Bridge Streets end in `bridge` ends at its landings (`plan.ends`, `port/ends.ts`: no gravel, bulb, barricade or landing strip, no dead-end sign) where the deck begins (`townBridgeDeck.ts`).
 */
export const TOWN_GEN = 44;
