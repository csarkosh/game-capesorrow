/**
 * How big the town is for the houses it holds: every number the "town fits its houses" change (the owner's check, 2026-11) authored, in
 * one place. EVERY NUMBER HERE IS AUTHORED, NOT RESEARCHED: the research found no figure for how far a town's grid reaches past its
 * houses, how long a business street is for so many dwellings, or how a street is cut back; they were set by looking at the plans
 * (`client/test/town/townSize.test.ts` asserts what they are for) and by one real ratio, the counted towns' tavern share
 * (`business/trades.ts`: 31 of 846 storefront businesses). Changing any of them changes the plan: raise `TOWN_GEN`.
 *
 * The aim: about 3.5 dwellings or more to each shop unit (a real town has perhaps 15 to 25; the condensed map cannot hold that), the
 * game's town of 200 to 260 houses in 299 buildings or fewer, and no more than about a tenth of the streets with no building near.
 */
export const SIZING = {
  // ---- How many lots the grid takes (`growth.ts`): growth stops when the blocks taken hold this many lots, whatever the block budget says.
  /** The area of block, m2, a lot takes (a block's lots are about 490 m2 of lot and a share of the alley and the corners). */
  /** The share of the compass plat's blocks beside the highway that the downtown's lot budget counts as the strip while it grows (the strip itself is `planStrip`'s): it was 0.3, as the old strip was drawn. */
  STRIP_SHARE: 0.3,
  LOT_AREA: 520,
  /** The lots the history's smallest budget lets the grid hold, and the lots each block of budget over the smallest adds. */
  LOTS_BASE: 330,
  LOTS_PER_BLOCK: 3,
  /**
   * The same two numbers for a town on a river's estuary, where the budget is the company's plat alone (the downtown's blocks and lots are not charged to it: `port/estuary/layout.ts`). Authored by the
   * measure of the 41 estuaries: a town of the history's smallest budget gets fewer lots than the open coast's, one of a large budget more, so that the played town (budget 28) holds about 250 houses (the hill's 217 and the mill housing's 35)
   * and every town holds at least the houses `origin/main` gave its seed where the land allows.
   */
  EST_LOTS_BASE: 258,
  EST_LOTS_PER_BLOCK: 6,

  // ---- The business street (`layout.ts`).
  /** The dock district is the one block of the quay's row at least this many and under this many columns past the wharf street (it was every one from 1.5 on). */
  DOCK_FROM: 1.5,
  DOCK_TO: 2.5,

  // ---- What stands in the blocks (`buildings.ts`, `business/`).
  /** The town's fill raises every district's chance of a building until this many stand, or this share of the grid's lots, whichever is more. */
  MIN_BUILDINGS: 280,
  /** (It was 0.88; the downtown shrank and left old-plat blocks to houses, so that more of the streets keep a building within 20 m.) */
  FILL: 0.92,
  /** Past a random cap in this range, houses thin out, one a lot (it was 330 to 430, over a town that held about 300). */
  HOUSE_CAP: [390, 470] as readonly [number, number],
  /** The weight of a tavern among the core's and the dock's building kinds (it was 6 and 25 of about 100 each), and of a tavern's trade in the dock's bays (it was 1.5). */
  TAVERN_CORE: 1.2,
  TAVERN_DOCK: 7,
  /** On an estuary the downtown's nightlife stands on the front street along the water: the weight of a tavern among the kinds of a lot that faces it, and of one that does not (the dock's keeps its own). */
  TAVERN_FRONT: 16,
  TAVERN_BACK: 0,
  /**
   * The lots of the downtown on an estuary that face the road inland (the rear row of a double-loaded row behind the main street, and a row across the road) are mostly flats: the weights of their kinds, so that
   * the business doors of the downtown stand near the water (at least 85 percent of them within 120 m of the quay's line) and the nightlife's front street is not matched by a second shopping street at the back.
   */
  REAR_APARTMENT: 70,
  REAR_BOARDING: 4,
  REAR_SHOP: 10,
  REAR_OFFICE: 2,
  /** The row across the road is beyond the reach of the downtown's doors: the weight of a shop in it. */
  ACROSS_SHOP: 12,
  TAVERN_TRADE_DOCK: 0.7,
  /** The weight of a restaurant, a diner, a pizza place or the theater in a bay of the downtown's front street (the quay's row, looking at the water), and in any other bay of the downtown: the town eats and goes out on the water. */
  EVENING_FRONT: 6,
  EVENING_OFF_FRONT: 0.7,
  /** The highway strip's weights of a motel and a gas station among the kinds of a strip lot (they were 26 and 24). */
  STRIP_MOTEL: 16,
  STRIP_GAS: 18,

  // ---- Streets cut back to what they serve (`trim.ts`).
  /** A street serves a building whose wall stands within this of it, metres, and a building on a lot of more than `GROUND` m2 is served by every street along the lot. */
  SERVE: 20,
  GROUND: 2500,
  /** A street keeps this far past its last served stretch (a shop front is up to 24 m wide), metres; an alley with under this share of its length beside a building is dropped. */
  MARGIN: 10,
  ALLEY_SERVES: 0.55,

  // ---- Shops' sidewalks (`edges.ts`).
  /** A shop's sidewalk runs on past its frontage to the nearest junction or run, but no further than this, metres. */
  SHOP_WALK_REACH: 60,

  // ---- The downtown (`downtown.ts`). AUTHORED, NOT RESEARCHED: every business of the old town, lodging, apartment and the municipal building stand in one connected set of blocks (the highway's own, the school and the hospital stand outside it).
  /** The area of block, m2, a downtown building takes (core lots are 7.6 to 15 m wide and about 25 m deep, a share of the alley and the corners). */
  DT_LOT: 300,
  /** The downtown grows until its blocks hold this many lots more than the blocks the old plan gave to shops and the dock (it makes room for the apartments and the courthouse the old plan spread over the town). */
  DT_EXTRA: 2,
  /** Two blocks are neighbours when they stand beside one street and no more than this far apart (a street's width, a cross street and a corner), metres. */
  DT_LINK: 30,
  /** The highway joins blocks too: a block is beside it within this far of its centre line, and two blocks across it are neighbours within this far apart, metres (the railroad's corridor and the highway lie between). */
  DT_BESIDE_HIGHWAY: 45,
  DT_LINK_HIGHWAY: 60,
  /** A block of fewer m2 than this is never added to the downtown (a sliver the land left). */
  DT_MIN_AREA: 1500,
  /**
   * The highway strip is one or two blocks of the company's plat beside the highway at the town's north or south END, outside the downtown: a block within this of the highway's centre line,
   * metres (60), of at least `DT_MIN_AREA`, not the mill's or the terminal's, and at least `STRIP_GAP` beyond the box around the downtown's blocks.
   */
  DT_STRIP_NEAR: 60,
  STRIP_GAP: 100,
  /** At most this many strip blocks (one at each end). */
  DT_STRIP_MAX: 2,
  /** The chance, in a town that has a strip block at each end, that it holds both and not one. */
  STRIP_BOTH: 0.5,
  /** A strip block's chance of a building on a lot. */
  DT_STRIP_OCC: 0.85,
  /** The share of a downtown block's lots built, at the least (a vacant or boarded building counts); it was 0.65, and its outer blocks were built at 0.7 of the core's chance. */
  DT_BUILT: 0.85,
  /** The main city is not a dying one: the most of the core's shops that stand vacant, whatever the history's share says, and the most of an outer block's shops, of the dock's and of the whole downtown's (buildings and unit bays). What the history's share would add is not built vacant. */
  DT_VACANT_CAP: 0.1,
  DT_VACANT_ALL: 0.15,
  /** The core's storefronts and taverns stand 1, 2, 3 or 4 storeys by these weights (the dock keeps the old rule); the hotel stands 4 to 6, an apartment or boarding house of the downtown 3 to 4. */
  DT_SHOP_STOREYS: [[1, 1], [2, 4], [3, 4], [4, 2]] as readonly (readonly [number, number])[],
  DT_HOTEL_STOREYS: [4, 6] as readonly [number, number],
  DT_HOUSING_STOREYS: [3, 4] as readonly [number, number],
  /** At least this share of the core's shops stand 3 storeys or more: the lowest are raised to 3 after the draws until they do. */
  DT_SHOPS_TALL: 0.5,
  /** The most buildings a town keeps before the houses of its hill blocks (the company's plat inland of the highway, 6500 m2 and more, near the town) are taken down. */
  TOWN_CAP: 296,
  /** ... and no more than this many are taken down (a larger town stays larger). */
  TOWN_CAP_MOST: 8,
  /** No town holds more buildings than this (the size rule's limit is 420 in all, and the piers and the outskirts stand outside this stage: 12 are left for them): past it the houses of the company's far blocks are taken down, the farthest first. */
  TOWN_MAX: 408,
  DT_LODGING_MIN: 3,
  DT_APARTMENT_MIN: 3,
  /** The weights of a boarding house, a shop and an apartment among the kinds of an outer block of the downtown: no house and no garage stands there (a house was a third of its buildings). */
  DT_EDGE_BOARDING: 8,
  DT_EDGE_SHOP: 50,
  DT_EDGE_APARTMENT: 38,
  /** The weight of a boarding house among the kinds of a block of the downtown. */
  DT_BOARDING: 3,
  /** The weight of an apartment among the kinds of an inner block (a shop is 86): on a lot of 12 m or more. */
  DT_CORE_APARTMENT: 60,

  // ---- The thin edge of the town (`outskirts.ts`): how far the highway's single buildings reach past the last block, metres (it was 560).
  OUT_REACH: 300,
} as const;
