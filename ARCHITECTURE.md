# Architecture

Port Ashford is a game on [`@csarkosh/engine`](https://github.com/csarkosh/engine), which draws the world, runs the
netcode and the deterministic simulation, and owns the page. The game gives the engine's shell one page definition and
one identity, and lays three things of its own over the engine's world: a generated port town, one car to drive in it,
and the title page. The game's rules are the engine's walking and the car's. This file says what is true of the
repository today, in the order the pieces depend on each other: the engine and what the game hands it, the town, the car, the map,
the title page, hosting, and what is still scaffold and unfinished.

## The engine and what the game hands it

The game installs the engine as a release's tarball (the address in `client/package.json`; it is on v0.2.45). The engine
makes the world from a seed: the coast (the engine's `olympic` terrain, with its cove, its highway and its massif), the
forest and the clutter on it, the weather and the sky. A game registers the coast with a place laid over it, and the
world is then the engine's coast with that place's ground.

`client/src/main.ts` registers the shipped files and the terrain (`terrain.ts`, which imports `coast.ts`, which registers
the coast with `PORTASHTON_PLACE`: see "The ground the game lays over the coast"), then calls the engine's `startShell` with
`PORTASHTON_PAGE` (`client/src/page.ts`), a `PageGame`:

- `game`: the game a session is of (`EMPTY_GAME`, `client/src/game.ts`). Its renderer is the engine's, made with the town's renderer part (`townParts`), its start is the town's (`townStart`), and its rules (`WALK_RULES`, `client/src/sim.ts`) are the engine's walking and the car's: `spawn` searches out from the town's start for the first place a hull stands free, `newPlayer` gives each player a ride, `held` and `move` are the car's (a player getting in or out is held, a seated player is moved by the car), `constrain` is the town's buildings and the cars as walls, and `hostStep` is the car's step on the host (see "The car"). `floatsInWater` is on (`WALK_RULES`, and the same constant is handed to the renderer in `walkRenderer`): nothing in the rules keeps a walker out of the sea, so a walker who wades in past the depth of its body floats, its feet held 1.3 m under the still level so its eye rides 0.3 m over the water, at the engine's one afloat speed (no jump, water's drag), and wades out where the bed rises; the camera rides the sea as it is drawn, waves and wind sea together, with a small bob (the engine's `sim/float.ts`, `game/floatView.ts`, `game/seaSurface.ts`). The game draws no body for a player, so there is no body to lift; there are no footsteps to silence. The game's `actions` name the two buttons the car uses (interact and the lamp), its audio is the engine's with the car's voice added, and its half of a session (`createCapeSide`) adds the line at a car's door and the `carhome` command to the day's clock.
- The game's `look` (`PORTASHTON_LOOK`, `client/src/look.ts`), carried by `game`: the part of the engine's look the game changes, named Harbour, a cold, clear, wet working port at midday under high cloud. The engine's own look is Day Hike's, a landscape in oils; a town is read by its edges, its lettering and its paint, so the paint filter and the softening of what is far are off, the frame is half again as bright, the grade's palette is the game's own (blue-black shadows, a middle left almost alone so that brick and paint keep their colour, a slightly warm white), and a session starts at midday under damp weather with more cloud than sun. The grade follows the day: a palette and an exposure at four heights of the sun (night, dusk, late afternoon, midday), each for a clear sky and for full cloud, which the engine mixes between at every hour. Over the picture lies a finish that is the same at every hour: fine film grain, a faintly darker edge to the frame, the light barely gathered into bands, and a thin grey line where one thing ends against another, found by the engine from the scene's depth and not from the picture, so a brick wall's mortar draws none. The line begins at a step of half a part in a hundred of the distance behind it and is full at two and a half, half the engine's own, so that a sill or a casing is drawn from across a street; paint on a wall lies flush under its depth rank and draws none. Far off the line thins (`lineNear`, `lineFar`, `lineFarBand`, `lineFarWeight`): within 40 m it is as said, and from there to 600 m, eased along the logarithm of the distance, a step must be up to twenty times deeper to draw and the line fades to half its strength, so that a far forest is tone with a quiet edge and a mountain keeps one light contour, where each crown and fold used to be outlined. The look also sets the ground under the grass (`sward`): the line darkens every blade, so the terrain inside the blades' reach is pulled all the way to a floor as dark as they are, and ground the blades have not reached yet does not show pale. The look also asks for the engine's deeper sand (`sand`, engine v0.2.25: the beach's sand and pebbles read without visible repetition, varied in colour at three scales, with tide lines by height, darker hollows, ripples near the water and a ragged, graded wet edge), and the place asks for what lies on the beach and for its shape (`PORTASHTON_PLACE.beach`: a wrack line of kelp, cobbles, small driftwood and dune grass; a storm ridge, cusps, bars and channels that hold pools, hummocks), and says which ground it paves (`pavedGround`, the highway's bed: the engine's patches of finer ground beside steep banks leave it out, or they drew the engine's painted road over the game's). The low tier has no grade and none of the chain's screen passes, so it takes the weather, the hour and the exposure and neither the palette nor the finish's grain, edge and bands; the line it does draw (engine v0.2.23: one pass after the scene, from the scene's depth, by the same measure and thresholds), coarser there because that tier draws fewer pixels and has no anti-aliasing over time to steady it.
- `side`: the game's own of the page (`createPortAshtonPage`), which the shell calls at the page's own points: it shows the title page, repaints it, shows a panel by its address, and keeps the mode. No world plays before a session starts; the title page loops the title film behind it (see "The title film").
- `identity` (`client/src/identity.ts`): the game's name, its word for a session (`case`), what a nameless player is called (`Detective`), and the prefix of everything it keeps in the browser (`capesorrow`, the game's former name, kept on purpose because players' saved settings are stored under it).
- `away`: what the page for a visitor whose browser cannot play shows of the game: no still, and the same credits the Credits screen shows.
- `protocol`, `worldWorker`, `worldWorkers`, `statusLine`, `scene`, `probeState`: the session's wire version, the worker that makes its world (`world.worker.ts`, handed the town's start and the chunk cells its first spawn reads, `townSpawnCells`), how many of it the page runs (2: the first builds the terrain's rings and the rock faces for the session, the second looks up the cells of the ground's clutter, so that a drive does not wait on either), a line of status, the staged scenes (none), and the state the tier check measures the renderer on.

## The town

The town is simulation code in `client/src/sim/town/`: every machine computes the same town from the world's seed, with
nothing sent over the wire. The folder's rules (the arithmetic allowed, no trigonometry, bearings as triples, one random
stream per stage, `TOWN_GEN`) are in `AGENTS.md`, and `client/test/architecture.test.ts` and `client/test/town/banned.test.ts`
enforce them.

### The site

A plan is made from a `TownSite` (`site.ts`) and nothing else of the ground: the town's own seed (the world's, mixed with
which town this is), an anchor on the highway's centre line, and, in the town's own frame (origin at the anchor, +x
inland, +z north, metres), the shoreline's x and the highway's x sampled every 16 m along z, 1008 m either way of the
anchor, how far inland of the highway the town may reach (480 m), and a grid of the coast's own heights (8 m apart, out to 1.1 km inland and along the shore) that roads out of town are routed over and the land is judged on. The samples reach 1008 m either way of the anchor (the town's blocks reach 600 m, its outlying buildings further). `siteFor(worldSeed)` (`siteFor.ts`) reads it off
the engine's coast at the cove: the highway's line, and for each sample the shore found by a seaward scan from the highway
and then a fixed number of bisection steps, so every machine finds the same bits. It reads the coast's own ground, as it is
without a town laid over it (`coastGround`), so the site does not move when the town's ground is laid. Where a headland stands
at a sample the shore is the headland's tip; where the cove opens it is the cove's. There is one site, at the engine's cove. While the site is read the cliff bands are kept off a generous rectangle, so that the grid is the ground without them, as the roads out and the made ground lay it.

**The land** (`land.ts`) is derived once per site from the grid: for each cell its height and slope and whether it is buildable (no steeper than 14 percent, above 0.5 m, off the highway's bed, off the railroad's corridor, not on a headland's tongue), and the buildable hectares within the town's reach. The coast's own flats between the water and the highway stand 0 to 2 m, and the made ground lifts them to 2.5 m at the water's edge, so the height rule tests only that a cell is land and not tideflat awash. A site with no grid (the synthetic coast) has a flat land. Reading the site takes about 45 ms on a developer's machine and the land about 1 ms.

**The estuary record.** A site may carry an `EstuarySite` (`site.estuary`, optional, plain readonly data): the estuary the town stands on, sampled at stations every 16 m from the narrows under the highway bridge to the head of tide plus 200 m. For each bank (north is +z) it holds the sea-level waterline, the bank's top (where the ground first stands 2.5 m up) and the floor's foot (where the slope has passed 14 percent for 16 m), as a z at every station; the x of the narrows, the head of tide and where the harbour's taper begins; each bank's longest straight run (`{ x0, x1, z }`, the waterline within 2 m of the line z); the highway bridge (its ends, the deck's height, the water's and the channel's half widths under it); the road inland (its bank, where it leaves the highway, and its z and grade at each station); and the half width of the channel kept clear (75 m). Absent, every reader behaves exactly as it does on an open coast, and no plan, digest or version moves. The helpers that read it: `shore.ts` (`waterlineAt`, `bankTopAt`, `footAt`, `straightRunOf`, `mouthHalfAt`, `estuaryEnd`) and `land.ts` (`inEstuaryWater(site, p, margin)`, `inChannel`, `bankOf`: +1, -1 or 0 on the open coast; and `gradedHeight`, which inside the valley floor, inland of the narrows by 60 m, is the land's own height). Estuary water and the channel are unbuildable because the site's grid stands under 0.5 m there, as the sea does. `syntheticSite(seed, { estuary })` (`townMap/syntheticSite.ts`) gives the synthetic coast an estuary of the engine's harbour form, with its numbers as parameters defaulting to the medians of the worlds measured (the bridge to the head of tide 1580 m; a span of 223 m and water 45 m either side of the axis under it; the funnel opening to the straight run 485 m inland, whose water's edge stands 147 m from the axis for about 620 m; a taper of 480 m; flats rising from 3.5 m at the bank at 1.3 percent; the floor's foot 640 m from the axis; the road inland 155 m behind the edge, its bench 1.4 m under the flats; a deck of 9 m), a ground grid that agrees with the record, and three stress cases by name: `roadShort` (the road's bank's run under 380 m), `bothShort` (both under 380 m) and `roadNear` (the road within 90 m of the edge). The map page draws an estuary's water, banks, runs, bridge and road (`?site=synthetic&estuary=1`, or the case's name). Nothing reads the record to lay a town out yet, and the real site has none.

### The plan

`planTown(site, kind)` (`plan.ts`) returns a plain-data `TownPlan`: the history, the plats and the seam between them, the
streets and their ends, the roads out of town, blocks, lots, buildings, the landmarks, the made ground (`fill`), the `quay` and the `spawn`. The stages run in a
fixed order, each on a stream of its own: names, history, plats and streets, lots, buildings, landmarks. The history is drawn
first (`port/history.ts`) and every part of the form is derived from it, so that a difference between two towns has a cause a
player can name. `planFor(worldSeed)` (`planFor.ts`) is the plan on the world's own site, cached. A kind of town is a recipe
(`recipes.ts`) and a folder beside `port/`; the shared code never asks the kind, and only the large port exists. `TOWN_GEN` is
the generator's version (11) and is part of every plan.

On the real coast the shore runs near north to south, the highway stands 70 to 270 m inland of it, and at the cove two narrow
headlands run out to sea, so the cove is a natural harbour. The old plat stands at the cove behind a straight quay, partly on
made ground; the land company's compass plat wraps around it; the mill and the public port's terminal take the flats' shore;
the highway, which the engine paints and the town paves where it runs through (see "How the town is drawn"), runs through, and blocks keep clear of it. A plan has 20 to
55 blocks and 150 to 420 buildings (`client/test/town/size.test.ts`): the land and the history's budget set it, as the next section says.

**The town is laid where the land allows, outward from where it began** (`port/layout.ts`, `port/growth.ts`). The old plat stands at the best landing on the cove (of the places along it a window of columns can stand with water for a quay, the one with most buildable land behind it), to the bearing the history gives it, but only as many of its blocks as the land takes (a block needs 60 percent of its ground buildable, a mean slope of 14 percent or less, and its mean height within 4.5 m of the graded plane the made ground will be: where the land takes fewer than four, the four best stand). The history gives the town a SIZE, a budget of blocks: 28, and up to 14 more for how long the town had to grow (a founding in 1889 adds none, one in 1851 all), 6 and up to 4 more where the boom was not cut short by the panic of 1893 (a peak in 1900 adds none, 1912 all), and 3 for a county seat, clamped to 26 to 55. The company's grid is laid over the whole of the land the town could reach (600 m either way along the shore, 480 m inland of the highway), and the budget is spent on its blocks one at a time, always on the cheapest next to the town: a cell's price is its distance on foot from the core (along the blocks taken, in metres), 8 m for each percent of its mean slope, 120 m for the whole of it being unbuildable, less up to 45 m for standing on the highway (falling to nothing 70 m off it) and up to 30 m for standing on the water (60 m). A cell less than 60 percent buildable, steeper than 14 percent, or off the graded plane by more than 4.5 m is never taken; where a hump or a gully stands in a block's place the block is left as woods (`plan.woods`, with its reason, the land's or the budget's) and the grid goes round it, and two parts either side of the cove are possible where that is where the land is. The budget of blocks is held as well to the town's houses (`growth.ts`, `lotBudget`; every number of the change is in `port/sizing.ts`, authored): growth stops when the lots the blocks taken would hold (their area over 520 m2 a lot) reach 330 and, for each block the history's budget stands over 26, 3 more, so that a town's lots come to about the buildings it holds (the game's town: 28 blocks, 317 lots, 291 buildings) and the grid does not run on over land the houses do not reach. The business street is short: a town the panic of 1893 stopped has one block of shops either side of the main street (the block on one side of the wharf street, its dock side when the founding year is even), a town that kept its boom one more in the row nearer the main street, where the land lets them; the dock district is the one block of the quay's row a block or two past the wharf street (it was every such block); the highway strip is one or two blocks of the company's plat at the town's north or south end, outside the downtown (see "The downtown"); a tavern is a few in a hundred shop units (the counted towns' 3.7 percent). The blocks the business street no longer takes are houses, so the game's town holds about 210 houses to 42 shop units; the town's fill raises every district's chance of a building until 280 stand or 92 percent of the lots do, and the cap past which houses thin out is 340 to 420. Streets are the grid's lines pruned to the blocks that exist (`port/ends.ts`) and then, once the buildings stand, cut back to what the buildings serve (`port/trim.ts`: from each free end inward to the first stretch with a building within 20 m of it or the first junction, a street that serves nothing dropped where the network stays whole, an alley dropped where under 55 percent of it has a building near; the stretches cut away are the unbuilt plat, whose lots stay and whose streets are gone), so that about 10 percent of the town's streets have no building near, and where a street would climb more than 15 percent over 16 m on the coast's own ground it is cut there and the stretch is a public STAIR (`port/stairs.ts`, a `stair` street of 3.5 m of steps in the street's right of way; 0 to 9 a town over forty worlds). Where the town's blocks end the town thins out (`port/outskirts.ts`): single buildings on lots of their own, each a block of one lot (`outskirts` district) and each with a reason (`plan.outskirts`): a gas station and a motel on the highway where the last blocks end, a tavern, a church, houses on large lots, a junkyard, a shake mill, a volunteer fire hall, fewer the further out (0.8 chance of one at the town's edge falling to none 560 m out), and a few along the first 240 m of a road out; each on land the plan can build on, off the railroad's corridor. The railroad's main line (`rail.ts`, 16 m seaward of the highway) is kept clear (no block, lot or building within 5 m of it); streets cross it at grade (`plan.rail.crossings`), and the town's own track is a SPUR (`plan.rail.spurs`, `port/spur.ts`): where the history has a railroad it leaves the main line beyond the end of the town on the mill's side, curves to the strip between the water and the blocks, runs past the mill and along the quay and on to the terminal, every bend an arc of 70 m radius or more. The depot stands in the block beside the main line nearest the core. The blocks keep clear of the main line's bank as well as its corridor (`railBank.ts`: the bank's width grows with how far the highway's grade line stands over the made ground at the line, so blocks stand 24 to 50 m from the highway's centre), a street that would end in the corridor is run on across it to the highway (a recorded crossing) or cut back to its edge, and no outlying lot stands on the sea's side of the highway, where it would have to cross the line to be reached. Where the main line stands higher than 10 m at both ends of the town (the highway climbs a headland there) the town has no spur. The spur's corners are rounded with arcs of 85 m and, where the legs are too short, relaxed until none bends tighter than 65 m; its points are 8 m apart.

**The downtown** (`port/downtown.ts`; `plan.downtown`, the ids of its blocks; `plan.places`, `port/places.ts`). The town's shops stand in one connected set of blocks: the shops, offices, taverns, restaurants, banks, hotels, boarding houses and apartments, the lodge hall, the post office and the municipal building. The highway's own (the motels, gas stations, garages, the big-box store and the restaurants beside them) stand in the highway strip, outside it, and the school and the hospital stand on the hill. Houses and mill housing, the mill and its yard, the industrial warehouses, the silos, the junkyard, the shake mill, the churches, the fire hall, the harbour's own (the quay, terminal, piers, cannery, dock warehouses) and the customs house and courthouse stay where the old plan put them (the courthouse is a lot of the downtown's outer blocks where the town is the county seat). THE RULE (authored, not researched): two blocks are neighbours when both stand beside one street (the highway counts, for the old plat stands either side of it) and are no more than 30 m apart (60 m across the highway); the downtown starts from the old core (the business street's blocks) and the dock block by the quay, takes the blocks between them by the shortest way along the streets, and grows outward one neighbouring block at a time, nearest the core and the dock first, until its blocks hold the lots the old plan gave to shops, the dock and the strip, and the rows the landmarks need (each block has two rows, one landmark in each); the old strip's blocks stand in the set while it grows (stepping stones and part of its budget) and leave it after, so the downtown is the old one without the strip's blocks: no more blocks and no larger a box in any of the forty seeds, and no fewer shops. Every block of it is "core" (the dock block stays "dock"), so everything that reads the district (the walkers, the lamps' and sidewalks' notion of the core, the shop signs, the paving) follows it. The blocks between the old core and the dock, and every block added, are the downtown's outer blocks (`BlockMeta.edge`, where one has a street to a block outside it): built as full as the core, with shops, apartments and boarding houses and no house (`plan.downtownEdge` lists them); the core's vacancy the cap takes off lands in them and then on the dock. THE HIGHWAY STRIP (`planStrip`, `plan.blocks` of district "highway strip", where the history has one): one or two blocks of the company's plat within 60 m of the highway, 1500 m2 or more, not the mill's or the terminal's, at the town's north or south end, the nearest such block at least 100 m beyond the box around the downtown's blocks on each side, one end or both by a draw on a stream of its own (`strip`); where none qualifies the best eligible block is forced. Every lot of a strip block holds a motel, gas station, restaurant, garage or (on a lot 40 m or wider) a big-box store, and no gas station, garage, motel or big-box store stands in a downtown block. THE SCHOOL AND THE HOSPITAL stand on the hill: the company's blocks inland of the highway (25 m, 6500 m2 or more; failing that 3500 m2, then any company block outside the downtown), the nearest to the highway, and keep their district. A town with no old plat has no old core: its downtown begins at the block nearest where the core would be. The streets and the blocks are the old layout's (nothing of `layout.ts` moved but each block's district, and a street beside shops takes the shops' sidewalk and curb); the outskirts (`outskirts.ts`) hold no gas station, motel, tavern or garage any more. EVERY TOWN HAS, OPEN FOR BUSINESS, IN THE DOWNTOWN: the municipal building (a landmark, reserved with the others, with `ensureMunicipal` as the fallback that makes a building of the downtown it where its lot gave none), a lodging (`buildings.ts` opens a hotel, motel or boarding house of the downtown, or makes a shop of it one; `business/index.ts` opens its bay, and where no hotel's lobby and no motel is open there, the broadest open rooming house of the downtown takes the trade "inn", so the place is always a hotel, a motel or an inn, where a room is taken by the night), a bar (a tavern building, the same way) and a cafe (a bay of the downtown that holds the trade, opened, or a shop's bay that takes it); `plan.places` names each, `{ building, unit }` (the office has no unit: the whole municipal building), and `client/test/town/downtown.test.ts` holds all four, open, over sixty-four seeds. THE DOWNTOWN IS BUILT UP: no block of it has under 85 percent of its lots built (a vacant or boarded building counts; a lot that will not fit its building is given a smaller one, and the draws' empty lots are built in the order of their draws until the share is met); its storefronts and taverns stand 1, 2, 3 or 4 storeys by weights 1:1, 2:4, 3:4, 4:2 (the dock keeps the old wood rule), the lowest raised to 3 until half of them stand 3 or more, a hotel 4 to 6, an apartment or boarding house 3 to 4; the main city is busy, not dying: the core's vacant share is the history's capped at 0.10, an outer block's and the dock's at 0.15 (the unit bays' too), so the whole downtown's is at most 0.15, what the history's share would add is not built vacant, and nothing of the downtown is a ruin; the dock block is a working block like the rest; at least three lodging buildings (the hotel and boarding houses) and three buildings with flats (apartment buildings, and shops with flats over them count): a shop is made one only where it holds fewer. A lot of the downtown that no building can stand on (a sliver, or one the railroad's clearance takes) is not cut, so that 85 percent of its lots can stand built. The hotel, the bank, the lodge hall and the municipal building stand on core blocks, never on the strip (and the depot never on it). The municipal building's front is a pair of doors 2.3 m wide centred under its portico with two steps, windows kept 4.4 m clear of them, a name board of 0.4 m letters over the portico and boards of 0.26 m letters for "CITY HALL" and "SHERIFF" beside the door, in cream on dark or dark on cream; `plan.places.office.door` is `{ s, width }` along its front frame, the door the player will enter by. To keep a world under the game's memory limit (the played world's town stays under 1,750,000 vertices), a town past `TOWN_CAP` (296) buildings loses up to 8 houses of its big hill blocks (the company's plat inland of the highway, 6500 m2 and more, near the town, where the school and the hospital stand).

**What stands beside each street, and how each lot is kept** (`port/edges.ts`, `port/yards.ts`; `plan.edges` by street id, `plan.yards` by lot id; each on a stream of its own). The history decides, as it did in the towns of this coast, and every number is authored (the research found none). A street's ERA is `core` (the main street, the avenue, streets between shops and the civic blocks: a sidewalk on both sides all the way, 3.5 to 4 m wide, kept up), `old` (the old plat's house streets: 88 percent of sides have any, a gap of 5 to 25 m about every 100 m, worn), `later` (the company's plat: none 35 percent, one side 45, both 20; a sidewalk may stop mid-block where the money ran out) or `edge` (the later plat's last streets, over 400 m from the core: none 60 percent, one side 30, both 10). A sidewalk is poured in RUNS of 18 to 60 m, each its own decade (1900 to 2020, weighted to the booms and the 1950s) and wear (its age, the era and a vacant lot beside it), each with a joint spacing of 1.35 to 1.8 m. A side has a CURB with its sidewalk in the core and the old plat, mostly in the later plat and rarely on the edges; the curb stands 15 cm over the gutter where the street was rebuilt and each overlay of asphalt buried 3.5 cm of it, to 5 cm: the roadway has one to four stretches of PAVING, each with a decade, a curb height and a wear, so the curb steps down where the street was overlaid. A side with no curb has a gravel shoulder 0.9 to 1.6 m wide and, on more than half of the later and edge streets, a shallow ditch. A SHOP'S DOOR OPENS ONTO A SIDEWALK whatever the era: after every street's own draws, every stretch of a grid street's side that a business or civic front stands on (storefront, tavern, restaurant, office, bank, hotel, lodge, depot, church, school, hospital, motel, garage and the rest with a door on the street) is given a sidewalk and a curb for its frontage and on to the nearest junction or neighbouring run (60 m at most), poured in its own decade (`addShopWalks`; a test over 40 seeds asks every unit door of `plan.uses` for a sidewalk run at its station). Over the 12 worlds of the pass (and 40 seeds in `test/town/edges.test.ts`): sidewalk on 100 percent of core street sides, 92 percent of the old plat's, 48 percent of the later plat's and 24 percent of the edges'. A lot's YARD is `mown`, `shaggy`, `tall`, `bare`, `mossy`, `brush` (or `paved`, in a paved district) from its building's state and era, the district and a roll of its own: a vacant lot is tall grass, brush or shaggy, a ruin brush, a vacant building shaggy or tall or mossy, the lots of the outskirts barer; a house lot has a drive about half the time (gravel, dirt two-track, or a concrete ribbon) and a front walk six times in ten as broken as the yard is neglected.

How the history decides the form:

| In the history | In the plan |
|---|---|
| What the town was founded for (sawmill, cannery, customs act, railroad bet) and when | The town's name, the founder's, and with a customs act a customs house among the landmarks |
| What the first plat was laid to: the wagon road that became the highway, or (where the highway runs near north) the line of the first wharf or a railroad's survey | The old plat's bearing: the highway's own line, or one 22 to 37 degrees off the compass; so the highway is the old main street, or cuts across the old blocks |
| The second plat, a land company's or a railroad's, laid to the compass | The compass plat wrapped around the old one; where the two bearings differ by 25 degrees or more, a seam where the grids do not line up |
| A railroad, and when | A spur from the main line along the flats' shore and the quay, between the water and the town, and a depot beside the main line; none without a railroad |
| A fire, and whether it took the waterfront too | A core of the later era and material (brick, or concrete after 1921), the main street widened; without a fire an older core, some of it in wood |
| The 1893 bust | More vacant buildings, and a boom-era hotel never filled |
| The county seat | A courthouse on the hill if the town is the seat, and none otherwise |
| The public port after 1911, what it handles | A terminal on the flats |
| The mill: which side, when it opened, closed or working, cleaned up or not | The mill's site on the north or south flats; a closed mill's site has no open mill building, a cleared one fewer buildings than a fenced one |
| The present-day layer | The core's vacant share, a tsunami refuge on the hill or not, a strip of motels and big stores along the highway or not |

The streets are the two plats' grids, the wharf street, the rail and alleys where a block has them. Rights of way are those of a small
Northwest town (`ways.ts`): an ordinary street 14 to 16 m with a roadway of 7.5 to 9 m, sidewalks of 1.7 m and a grass verge between
sidewalk and curb (a sidewalk in its place between shops and on the working waterfront); the main street 18 m with 11 m of roadway and
sidewalks of 3.5 m (20, 12 and 4 after a fire); the one avenue 20 m with 12 m of roadway and a painted median; alleys 4 m of gravel with no
sidewalk; nothing is wider than 12 m of roadway beside the highway's 11 m bed. The blocks keep their centre-line sizes, so lots gain the
difference. A grid street runs only as far as the last block it serves (`port/ends.ts` cuts every stub past its last intersection or fronting
lot, with 4 m past the last lot); each end that is no junction is named in `plan.ends` as a landing at the water or a made end, a turnaround or a
barricade. A few roads leave town (`plan.roads`, `port/roads.ts`): from the grid's inland ends a county road to the cemetery on the hill (every
town) and on most an old logging road to a landing, a gravel pit or a water tank, and, where a street on the flats side reaches the grid's end and
there is room, a road along the shore's flats to a landing, a gate or a pit (none of the forty tested seeds has one). Each road is stepped across the
site's ground grid in 12 m steps, the heading turning by exact Pythagorean rotations, costed by the grade along and across it, held to 9 percent a step
and 7 percent over the last 24 m (loosened only where no road is found), and narrows from paved to gravel to two wheel tracks; its destination is a
landmark of no building (`Landmark.at`) and a sentence of the history. Blocks are cut by the shore and the highway; a district's lot rule
(`port/rules.ts`) cuts its lots, with real widths (commercial lots 7.5 to 15 m, house lots 15 m); each lot is built on or left empty, with a kind, an era, a material, a roof and a state (open, vacant or
ruin) that follow from its district and the history. Landmarks reserve their blocks before the lots are cut and are bound to
the buildings that take them afterwards: the municipal building (shared by the sheriff and the town's government: a civic building of the 1930s with a cornice, a portico and a flagpole, on the main street's side of a block of the downtown, with the town's name on a board over its door and a smaller board each for "CITY HALL" and "SHERIFF"; always landmark 0, and the player's office), the hotel, the bank, a lodge hall, a depot, the port's terminal, two churches, the high school, the
hospital, and as the history says a customs house, a courthouse and a tsunami refuge. The hotel, bank, lodge hall, municipal building and courthouse each take one of a downtown block's two rows (a block carries two reservations, one a row); the school and the hospital take the hill's blocks inland of the highway, and the churches, the depot, the terminal and the refuge stand outside the downtown too. Grids are turned to bearings that are
Pythagorean triples (`bearings.ts`), so a plat's rotation is exact arithmetic.

**Junctions** (`junctions.ts`, `junctionShape.ts`; `plan.junctions`; its figures are the published research "How a small-town street intersection is built", the section named beside each in the code's comments). A junction is found where two streets of the grid meet (their centre lines cross, or one ends within the other's right of way) or a street ends within the highway's bed (the bed's edge, `ROAD_BED_HALF`, is a leg of its own with no pavement of ours); meetings within 3.5 m are one junction. Each has its LEGS, counter-clockwise, each a ray with the street's roadway, walk and width (`mouth`: where the leg's roadway begins; `bandLeft`, `bandRight`: where its curb, verge and sidewalk begin on each side), and its CORNERS, each a curb return (`radius`, tangent points `ta` and `tb`, centre `c`, the point `v` where the two curbs meet, and `lot` where the two lot lines meet) or a straight wedge (a tee's through side) or a sharp corner. Its KIND is a four-way (or a compound of more legs), a bend (two streets that end on each other's ends), a tee (with its stem), a skew (a four-way crossing more than 15 degrees off square: `skew` is the sine of that angle), a highway junction, or one of four that share no pavement: an alley's mouth (a driveway apron), a road end (a street's end where a road out goes on, with where the pavement ends), a stair, a rail crossing (crossbucks and stop line from the line's centre). Radii are 10 ft (3.0 m) between neighbourhood streets, 20 ft (6.1 m) with the main street or the avenue, 30 ft (9.1 m) to the highway's edge; authored: an obtuse corner keeps a square one's tangent and takes the radius that gives it, an acute one's tangent stops at 10 m, and two junctions so close that their returns would meet are `tight` (every corner 3.0 m), and where that is not enough they are one compound junction. CONTROL: none between quiet residential streets crossing within 15 degrees of square, STOP on a tee's stem, on the lesser street of a skewed crossing or of a marked one, and on every street meeting the avenue, the main street or the highway, and all-way stops at the one or two busiest corners of the core; there are no signals. Marked crosswalks are on the main street's and the avenue's legs, at the school's and the hospital's corners, and across the highway at the junctions of the core; every other crossing is unmarked. Every rebuilt corner has curb ramps (two per corner of a four-way) where both sides have a curb and a sidewalk; a corner has its curb return and its corner sidewalk only where both legs it joins have them on the sides that meet (`JunctionCorner.curb`, `.walk`, from `plan.edges`), and otherwise the pavement turns in a plain radius of asphalt into gravel, with no ramp; authored: 60 percent of the old plat's and 30 percent of the land company's residential junctions have older ramp-less corners. Where two town streets cross within 60 degrees (the seam's sharp crossings) the lesser street's nearer leg is closed with a planter and a sign, and where two lie nearly one along the other (within 26 degrees) the lesser is held back until its roadway clears the other's, each leg closed with a planter (`closed`, `legacy: "planter"`); no island is made. **A street that meets the highway is never closed for its angle:** it runs on to the bed's edge and joins, however sharp (a street within 26 degrees of the highway's line is dropped from the junction as a leg lying nearly along the edge, and a street shorter than the bed's clearance is a stub the pavement covers), the junction is a highway junction whatever its angle, and every street leg of it is open and stops for the highway. A curb return to the highway's edge keeps its 9.1 m radius while the corner can take it; at an acute corner the tangent stops at 10 m and the radius shrinks to give it (2.3 m at the sharpest met, 26 degrees); where the returns of two streets that meet each other beside the highway would cross on the one edge, the corners on the edge are plain (the curbs meet at a point on the edge), and only where even that leaves two streets' near curbs crossing is the lesser of the two streets closed with a planter, as at any crossing within 60 degrees. The two edge legs stand at the middle of the pavement's stretch along the edge, so that its outline never runs out past it and back. The drawing and the pavement's shape read these records; a junction's polygon is `pavementPolygon`.

**What is in the buildings** (`port/business/`; `plan.uses`, one `BuildingUse` for each building, by id; the stage runs last, from the finished plan and the `business` stream, each building drawing from a stream of its own, so the streets, blocks, buildings and junctions of a seed are byte for byte what generator 6 made: `determinism.test.ts` holds three digests of the plan without `version` and `uses`). **NOTHING OF IT IS DRAWN YET**; it is data for a later drawing pass. A building's front is a `FrontFrame` (the left end of the front wall as seen from the street, the outward normal, the way along it) and all positions are `s` along it and `d` into the building. A shop, office, tavern, hotel, lodge hall, bank, gas station, motel, garage or big-box store has UNITS (bays) that tile its front exactly, cut at widths drawn from its own stream (a 15 m lot may be a 5 m barber and a 10 m shop; a strip of shops under one roof 3 to 6 bays), each with a door where its plan puts it (an old one recessed, centred, a third in or at the corner; a postwar one flush at an end; never forced to the middle), its windows between piers of differing widths, the height of its fascia, and, for about half the buildings of before 1960, one `remodel` (a widened opening, a bricked one, a dropped fascia, a new door). A building of two storeys or more has a narrow street door to its stairs inside one unit's frontage, and its upper floors have a use (apartments, offices, a lodge hall, storage, hotel rooms, empty) and windows. Each unit has a STATE (open; closed for the day; vacant for lease, with one window papered; vacant and boarded), a TENANT (trade, name, the decade it opened, never before the building's era or the trade's invention) and the earlier tenants (`past`, a building of 1905 has had several), the year it was vacated, and whether its lights are on. TRADES (`trades.ts`) are 73 (65 open today, the rest of the past only) with the mixes counted from the cached OpenStreetMap extracts of 21 coastal towns (the weights are the counts; the district multipliers, widths and earliest decades are authored); the history asks for marine trades only in a fishing port, a union hall in a mill town, lawyers and a title company at a county seat, kites and taffy on the tourist road; every town has a grocery, a cafe, a hardware store and one post office. NAMES (`names.ts`, authored placeholders) are an owner's surname or given name and the trade, the town's or a street's name and the trade, a place word, initials, or the bare trade, unique in a town (the past tenants' too), some of them the families a street or a landmark is named for. SIGNS (`signs.ts`) are data: a kind (fascia, blade, glass lettering, wall painting, pole, sandwich board, banner, OPEN, FOR LEASE, ghost, board), its lines, the style of its decade (hand-painted, neon and porcelain, backlit box, vinyl), its condition 0 to 1, whether it is lit, and where it goes (wall, how far along, height, which side of the door); an earlier tenant's fascia is sometimes left up, so that its words no longer match; the civic and industrial buildings carry a church's name and service times, the school's name and mascot, the municipal building's three boards (the town's name over the door, "CITY HALL" and "SHERIFF"), a fire hall's district, the port's tenant board, a gas station's price pole (invented brands, prices of the present day) and a motel's VACANCY pole. ROOMS (`interiors.ts`) give each unit a depth, a ceiling, an interior type and 4 to 24 oriented boxes (shelf runs, counters, tables, booths, stool rows, cases, coolers, washers, desks, racks, crates, a ladder and paint cans in a vacant unit) with something in every window, the counter on the side of the door with most floor, nothing in the door's way, and lights on or off. The first four metres behind the glass (the band) are what the street sees, so the plan fills them: after the room's own layout it makes sure the service point (a till counter, checkout lanes, the reception counter, the bar) has a part in the band where the width allows, stands a tall thing against each side wall inside it, and then lays a second rank between 1.45 and 4 m in across the bare stretches (tables and chairs, a booth along a side wall, high tables, display cases, stands, bins, endcaps, racks, a bench and a couch, cabinets, a plant, a water cooler, a folding table, a workbench, by the kind of room and the trade) until a share the unit's own hash and record set is furnished: most rooms 0.86 to 0.98, about one in six (more in an old shop) deliberately thin (`interior.thin`). A 1.2 m way in stays clear from the door's zone to the back of the band, and a thing is skewed or pushed to a wall or a neighbour here and there. Only the hash is drawn from, so the rest of a room is what it was; `roomFront.test.ts` measures it. Houses, apartments and the floors above have, for each window, a treatment (curtained, blinds, lit, dark, boarded, broken) and a sill (plant, lamp), from the household's habit. The OSM counts, the lists and every authored number are in the comments of their files.

**What stands in the streets, yards and docks** (`port/props/`; `plan.props`, the last stage, on a stream of its own, each category on a sub-stream of it; every authored number is in `tuning.ts`). Each prop has a cause in what the plan holds, never a scatter. Keep-out boxes (every junction's pavement and the crosswalk and clearance beyond it, drive and alley mouths, street ends, the spawn, front walks, buildings) are laid first and everything else is placed against them. **Vehicles**: at the curb of the core and old streets, one side of a narrow street and both of the main street, crooked a few degrees and off the curb by a hand to half a metre, thick outside the open diner, tavern and grocery (a unit's trade draws cars, a vacant front draws none), on the shoulder where there is no curb; in a house's drive and yard by whether it is lived in and how the yard is kept (a project car on blocks, a dead one in the tall grass, a camper in a side yard, trucks in a bare lot); in the highway strip's painted stalls (the same rule `groundGeometry.ts` paints them by, held by a test); in business lots; and on the harbour's apron. **Boats on trailers** in yards (more near the harbour) and on the apron. **Poles** every 35 to 45 m down one side of each street (the side and spacing by its era), behind the curb or at the shoulder's edge, crossarms on the older streets, leaning ones, stubs, transformers, a streetlight at some junctions, and a service drop to each building that has power. **Fences** by household (picket on a few mown front yards, weathered board along a side and the back, post-and-wire on edge lots, chain-link round working yards), cut at drives and walks, with gates. **Carts** by the house or left at the curb, dumpsters and pallets behind businesses, **mailboxes** on posts where there is no sidewalk (ragged groups of two to four on the edge streets, a cluster box in later additions), **gear** in a fisherman's yard and on the piers and quay. A dedupe pass repaints a lot whose set equals a neighbour's. `plan.props.solids` holds the boxes a walker may not pass (`propSolid.ts`).

### The harbour

The made ground along the quay is one convex polygon for each stretch of the quay with water seaward (`plan.quay.wet`), with collinear quay-side edges and no overlap, so the bank along the quay is one smooth slope. `plan.decks` lists every deck over the water (the quay's apron along each wet stretch, piers, the platforms of sheds on piles, the wharf street, and the boat basin's floats and gangways) as an oriented rectangle with the height of its top (`DECK_TOP` 2.6 m, floats `FLOAT_TOP` 0.4 m, a gangway's from one to the other): the one list the walking and the drawing both read. `plan.harbour` (`port/harbour.ts`, its own random stream) holds the rest, decided by the history:

- **The basin and its boats.** One or two main floats parallel to the quay, 22 m out, each reached by a gangway from the apron, with finger floats and slips of three classes. A cannery town or a seafood port keeps a full basin of working boats; a mill, customs or railhead town fewer and more pleasure boats and sailboats; the share of the core's vacant storefronts is also the share of empty slips and the weight of derelicts (a few degrees' list, faded, gear gone) and of one that has sunk at its mooring. Boats (`{ id, kind, x, z, heading, length, beam, draft, state, colour, name, mooring }`; troller, gillnetter, crabber, tug, skiff, sailboat, pleasure; 4.5 to 20 m) lie in slips, alongside piers, a few at anchor, and a tug by the terminal's barge. They do not move.
- **Pilings.** Fields of dead piles (uneven tops, some leaning, gaps) where a closed mill's or a cannery's wharf was pulled down (or an old fish dock), with the year in a sentence of the history's list; dolphins (three piles lashed) off the longer pier ends.
- **The mill's water.** A working mill has a log pond held by a boom of sticks chained between piles, floating logs, and a jack ladder to a jack house; a closed mill's boom is empty and, if the mill is old enough and not cleared, the rusting wigwam burner stands on its site.
- **The terminal.** A yard by what the port handles (decks of logs in trapezoid stacks and perhaps a chip pile, silos and a bulk shed, rows of containers, rows of cars), on the terminal's open lots (the terminal's blocks are built to 42 per cent so there is room), and at the port's wharf (the wharf street's pier, in the cove's deep water) a loaded barge with its tug and, for grain and chips, a loading spout. A terminal the history says is idle (more likely the emptier the town) has an empty yard and no barge.
- **Lights.** A white harbour light on one headland's tip and a day beacon on the other (the tongues are the samples where the site's shore runs far seaward), and a light at the end of the longest pier. Structures only: no lamps are lit.

Depth is not read from the ground (the plan reads the site alone): it is estimated from the distance seaward of the shore, one way in the cove between its headlands and a shallower one outside, and checked in `test/town/harbour.test.ts` against the coast's real floor, which finds about 2 per cent of boat footprint points over a sea stack the site cannot see.

### The ground the game lays over the coast

What the game lays over the engine's coast is `PORTASHTON_PLACE` (`place.ts`), a `CoastOverlay` that the coast is registered with
(`coast.ts`). It is made of:

- **The cover** (`cover.ts`). The made ground follows the plan, not a rectangle (an outlying lot's window is small, 6 m held and 30 m of fall, and levels nothing: its ground is the land's own, and only the cliff bands and the forest keep off it): its weight is the smooth union of a window over each block polygon (whole to 16 m beyond a block's edge, falling to nothing over the next 160 m) and a window about the quay's line, found through a 24 m grid so a terrain sample tests only the blocks near it. Beyond it the ground is the coast's own.
- **The made ground** (`ground.ts`). Where the cover holds, the ground is a graded plane over the coast's own, built as before: 2.5 m above the sea at the water's edge, rising at a grade set at each z so that its height at the highway is exactly the highway's grade line, easing to a hill of 4 percent inland of the highway that steepens to 8 percent between 200 and 420 m (where the coast's own hill does), with a bank at the water's edge. It keeps relief: a saturated share of the coast's own height over the plane (0.2 on the flats, 0.3 on the hill, at most 2 m either way: the coast's own humps under the town are tens of metres across and several high; raised from 0.12, 0.2 and 1.2 m) and low relief of its own from the engine's derivative-carrying noise (3 m of amplitude on the flats, 2 on the hill, 140 m wavelength). None of it stands on the fill, within 14 m of the quay, within 14 m of the highway or by the water's edge, each opening smoothly. Measured over the ten seeds the pass was measured on, before the town was laid over the land and after (relief 0.12, 0.2 and 1.2 m, then 0.2, 0.3 and 2 m): the rise across a block on the flats had a median of 0.37 m and a 90th percentile of 0.81 (greatest 1.55), and has 0.41, 2.08 (5.4); on the hill 3.72, 5.28 (7.9) and 3.81, 5.98 (10.6). Of 17000 windows of 20 m along streets none was over 12 percent, and now 20 of 14900 are (0.13 percent, on the ends of streets that meet the highway across a hillside; the greatest is 27 percent), and 6 and 4 of 3000 footprints span over 2.5 m. The relief cannot be raised further within what a person can build on: the plane's own 4 to 8 percent on the hill, and the land's up to 14, make a block rise 4 to 6 m whatever the share, and each raise of the share puts more footprints over 2.5 m (a share of 0.8 and 0.9 puts 59 of 2850 there). What keeps the made ground near the land is that a block is taken only where the land is within 4.5 m of the plane: the ground is moved 1.6 m at the median in a block and 19 m at the worst. Its height and slope are exact derivatives, as the engine's passes are.
- **The fill behind the quay** (`fill.ts`). Where the plan's straight quay lies seaward of the natural shore, one convex polygon of fill for each wet stretch of the quay (`plan.fill`, `plan.quay.wet`) raises the ground to the quay's height over what was sea, with a 6 m bank at the quay's edge: flat, at the quay's height (`levels.ts`, shared with the harbour's decks and apron, which stand a step above it), and exactly as the harbour was built to; the relief window is shut on it and within 14 m of the quay's line, so the apron and every pier's landward end meet the ground. The plan reads the coast's own ground and the made ground reads the plan's fill, so nothing loops. The shore between the site's samples is a monotone cubic spline (`shoreSpline.ts`), so the gradient stays exact.
- **The climb to the massif drawn out** (`blend.ts`). On the coast's own the climb ends 40 to 500 m inland of the shore, so the ground behind the highway would rise tens of metres in the town's first hundred and sixty. Inside a window along the shore the climb is drawn out to the world's own end (the engine's `blend` hook, whose end and window are handed the seed): the end is drawn from 800 to 2400 m inland (the mean of two draws, so the middle is likeliest), the window's half length from 450 to 1100 m of coast and its centre up to 600 m north or south of the cove (the same), so one world has a broad low plain behind the cove, another a narrow shelf with the mountain close, and the hill inland of the highway is a slope and not a wall. Buildable land within the town's reach is 24 to 61 ha over forty worlds. The highway does not move; its grade line, which follows the ground, comes down with the foot of the hill.
- **The forest by the lot** (`clearing.ts`). The engine asks the place for a feature mask at a tree cell's centre or a ground-cover sample: shut over every street's right of way and 1.5 m of it, every building's footprint and 3.5 m of it (more, by the engine's tree jitter of up to 5 m, since a tree stands off its cell's centre), every paved block (the core, the dock end, the working waterfront, the mill's site, industrial flats, the highway strip) and the cleared places about a road's destination; open on yards (house lots, the churchyard, the school's and hospital's grounds, vacant lots) at 22 percent of the forest's trees and whole for ground cover; whole beyond the outermost blocks, up to the back fences; and no loose rock or driftwood on the town. The engine paints the ground by its height (sand and pebble under 4 m) and gates grass on 7 m and trees on 4 m, and its mask's `meadow` only thickens the grass and `bare` is not read, so a yard on the made flats (2 to 3 m) would paint as the beach's pebble; the place's `shoreStrip` hook (`townStripWeight`) says a yard's ground reads 12 m higher to the shore's rules, so a yard paints as grass and bears trees and grass, and `meadow` thickens its lawn. The strip is also every street's right of way and 2 m past it (`STRIP_RAMP`) and every paved block, so the terrain under and beside the pavement paints as soil and a sliver that shows at an edge is dirt at the edge of the asphalt, never a stripe of beach (before, 40 to 70 percent of the terrain under the town's flat surfaces painted as sand). The sand no longer keeps trees and grass off a block's edge, so a paved block shuts both beyond its edge by their jitter (`blockWindowOff`). A road clears the forest only to its own width and a ditch, so the trees close over it. The mask reads the street and the lot (the engine's blades are 0.5 m cells, so it can say a verge from a sidewalk): shut within a metre of a roadway's edge (the curb and the trough), shut on a sidewalk's slabs but for the back 45 cm (30 percent), 12 percent on a gravel shoulder, on a verge the grass of the lot beside it (70 percent of its ground cover, ramped in over 0.8 m), in an alley shut between the wheel tracks' lines and open beside and between them; and a yard is its lot's own (`YARD_MASK`: how thick and tall the grass, `meadow`, and the share of trees: mown 0.4 cover, shaggy 1.1, tall 2.1 with meadow 1, bare 0.1, mossy 0.7 under 0.32 of the trees, brush 2.4), with a drive's or a walk's rectangle shut. The cliff bands are kept off where the town's cover holds, and along the roads out (`townKeepD`). Round a building whose lot is a yard the mask is shut only inside its walls and 0.3 m beyond and opens slowly over the next 0.9 m (`WALL_RAMP`), so the engine's grass thins toward the wall's foot, where the dark at the foot lies, and a wall does not stand in a lawn cut square to it; the place's `clutterStands` (`townClutterStands`) then keeps each clump, fern, bush and shrub its own half width off the wall by where it stands itself, and the ground before the front door (its steps or porch) stays bare. A building on pavement keeps its ring of 2 m.
- **Not beach: the rest of the made ground and the transport corridor** (`verge.ts`). The strip above stops at yards, paved blocks and streets, but the engine's sand is a height (under 4 m, fading to soil by 9 m) and the made ground (2.5 m at the quay), the highway's grade line and the railroad's bench (2 to 7 m along the whole coast) stand in it, so whatever the plan did not claim painted as a wide pale beach. The place's `shoreStrip` is now the larger of the town's own weight and the verge's: the town's made ground (the cover united with the fill, from 0.4 to 0.85 of it) and a corridor along the highway for the whole coast (whole from the inland edge of the highway's bed, falling over 6 m inland; across the ground between the highway and the railroad; to 6 m seaward of the railroad's ballast, then falling over 12 m to the real beach, the paint reading `h + 12 w` and being soil from 9 m, so the visible edge is about 4 m wide), each weighted by the ground's own height (0.8 to 1.6 m: the cove's beach below the quay and its bank, and the sea floor under a causeway, keep painting as beach). Lifted, the ground paints as the grass and forest floor mottle and leaf litter, never sand or pebble; the engine's roads' and the railroad's clearances still keep the ground cover off the roadway and the ballast, and the town's own mask off paved ground and buildings. The place's feature mask adds, where the verge is new ground to the shore's rules and the town's own strip is not already there: no trees (the lift would let in the forest where the beach was bare), `meadow` in irregular patches (two value noises, 19 m and 6 m, only above 2.6 m, so the quay's edge is bare) and the ground cover thinned in other patches to bare soil. It cannot paint gravel (the paint chooses by height and slope alone); the town's own gravel is drawn as its meshes. The strip reads the ground's height from the world where the hook is not handed it (`vergeWeight`), only where the lateral weight is above 0. Its version is the clearing's tunable `VERGE_GEN`.

- **The streets cut into it** (`streetField.ts`). A real street is graded so that its sidewalk and the lots beside it stand at one level and the roadway lies a curb's face below: so after the made ground the place's `shapeD` cuts it down along every roadway, by the curb's height there (the paving's `curb`, 15 cm at most, none on a side with no curb; the two sides' heights lie across the roadway as a fall), across the pavement of every junction (the deepest of its legs' curbs), the window 1 over the roadway to the curb line and 0 by 30 cm beyond it (a grade of 0.94 at the steepest for 15 cm: a person can stand on it), and a seam between two paving stretches blending over 1.2 m. A shallow ditch (22 cm, 1.8 m wide) lies beside a side with no curb and no sidewalk. The sidewalk, the verge and the lawns behind keep the made ground's height, so a sidewalk is level with its lot. The engine draws the terrain as a mesh of 1 m (2 m on the low tier) that cannot hold a step of 15 cm over a few, and it stood through the roadway: the terrain is therefore cut a further 20 cm under every roadway (fading over 1.4 m beyond it) and 12 cm under every sidewalk's pours (fading over 0.6 m beyond the lot line: a slab is a flat triangle of up to 4 m over ground that keeps its relief, and 5 cm let the terrain through on a bump), and what is walked and drawn is the terrain plus that fill (`streetLiftD`; `withStreets` is the walking field, wrapped under the decks and trestles in `sim.ts`, and `townGround.heightAt` the drawing's). The values and the slopes are analytic (a ditch where it meets another street's roadway leaves its window's slope out). The terrain is cut 12 cm out of sight under the town's other paved ground too (`HIDDEN_PAVED`, fading over 0.6 m beyond it: every polygon of `pavedGround.ts`, below). `TOWN_GROUND` is 9. The engine's clipmap is an upper envelope that grows coarser (and blends toward the next ring from the middle of each) with distance, so no cut holds the terrain under a street at 2 m spacing or more; there the surface is held by its depth step, which grows with the square of the distance, and what is measured is the rings of 2 m or finer (`test/townWorld/terrainUnderStreets.test.ts`, which builds the engine's real rings, `clipTerrain.ts`). What the engine's mesh stands over a surface at the lip of a drop to the sea (a street's end at the water, where the made ground falls 2 m in 4: the envelope lifts a 2 m mesh by up to a metre) is the engine's to change; the game cannot hold it down (and it does not show: the flat layer's depth offset is about 1.43e-4 times the distance squared in metres, 36 cm at 50 m, and over every ring and every lip the terrain beats it at fewer than 1 sample in 10,000 of the town's surfaces, which the test asserts). And what shows of the terrain at an edge paints as soil: see the strip below.

- **Where animals may not be** (`wildlifeGround.ts`). The engine's ambient wildlife (elk, deer, rabbits, squirrels, birds, butterflies) is placed from the world's seed by the terrain's own rules, and the town's lawns make the whole town forest ground to them, so herds would stand in the streets. The overlay's `wildlifeGround` hook (asked of a species and a place, only where the engine's own rules allow the animal) says no: elk and deer are kept out of the town, and rabbits to the house yards within 90 m of its edge. The town is read once per seed on a 16 m grid over the plan's bounds: a cell is the town if any part of it is within 25 m of a built block (not the outskirts' lone lots), a street's right of way, the quay, the fill behind it or the terminal's yard, and so is every cell the town wholly encloses (a wooded block among built ones). A cell's depth is its distance to the nearest cell that is not the town. A rabbit in the town is let stay only within 90 m of the edge and only where the nearest building (within 30 m) is a house. Squirrels and butterflies are not asked; birds are never asked. The hook is the renderer's alone: it is no tunable, moves no plan or ground, and is no part of the level id.

Every constant that shapes this ground is in the overlay's tunables, which the engine makes part of the level id.

The engine asks these hooks at every height sample, tree and piece of ground cover on the whole coast, so each answers at once
beyond the town's reach (`townReachOf` in `clearing.ts`): one rectangle per plan, found from the plan's own numbers as the union of
every stage's grid or box (the cover's, the quay's window, the fill's, the street field's, the clearing's and the roads' out) grown
by a metre. Outside it `townKeepD` keeps the cliff bands whole (testing the along-shore coordinate before it asks the coast for the
highway's line), `shapeD` lays only the railroad's bed, the feature mask is the engine's open mask, every piece of ground cover
stands and the shore strip is 0: the answers each stage reached by its own tests, to the bit (`test/town/townReach.test.ts`
compares every hook with the whole path, which is kept as `…Full`). The rectangle is about 0.9 by 1.4 to 1.6 km.

### How the town is drawn

`client/src/game/town/` turns the plan and the ground's height into plain arrays (positions, normals, vertex colours,
indices), with no renderer, so the builders are tested as pure functions:

- **Streets and junctions** (`streetGeometry.ts`, `junctionGeometry.ts`, `junctionPaint.ts`, `signGeometry.ts`, `surface.ts`, `junctionWorld.ts`, `signFont.ts`). Every surface is the walked ground's height (which is already cut down for the roadway: see "The ground the game lays over the coast") plus a lift of a centimetre or so: a roadway 1.2 cm, the sidewalk's slabs 1.2 cm with up to 1.6 cm of heave at a joint (never more than 3 cm over the lot's ground), a curb's top at the lots' level (read 30 cm past the curb line) over a face down to the gutter, a corner sidewalk 2.8 cm; a vertex follows the ground's roll (a junction's cross-slopes are resolved by this: its pavement is draped over the ground as a street's strips are, with no plane of its own). A street is drawn by what its side has (`plan.edges`): the roadway in its paving stretches (the new dark asphalt after 2000 where under half worn, else the old, cracked one, each with a tone of its own, the texture running along the street, a seam across between stretches), the curb in sections of about 3 m (some replaced, lighter), the sidewalk slab by slab (`walkGeometry.ts`: tooled joints every 1.35 to 1.8 m by the pour, each pour's tone by its decade, slab by slab heave at the joints, cracks, broken corners, slabs gone and filled with asphalt or gravel, dirt and moss thickening toward the back edge and in the joints, weeds in the joints and over the edge, a back edge that wanders by up to 18 cm, a rusted cover or two), and where a side has no curb an asphalt edge that wanders by 10 to 20 cm against a gravel shoulder with its own ragged edge. `roadWear.ts` lays utility cuts (darker rectangles at angles, some overlapping, with sealed seams), sealed cracks, potholes on the least-used streets and the worst paving, the gutter's band of needles and dirt, gravel dragged out of alley mouths, manholes and storm drains; the paint is worn (some dashes short, some gone, the rest faded by the street's use). `yardGeometry.ts` lays each lot's drive (gravel bed, dirt two-track, concrete ribbon), front walk, bare and mossy patches, and the worn verge (a drive's apron, a desire line from the curb to the sidewalk, a pull-off for a bare yard). An alley is two wheel tracks of gravel with grass between. A street is cut where it meets another: its roadway strip ends at each junction's `mouth`, its verge, sidewalk and curb at the corner's tangent point, and the pavement between is the junction's own, ONE surface bounded by its curb returns (an ear-cut polygon split in four, once or twice, so no triangle is much over 9 m), drawn first; the strips of roadway laid after it are laid without any ground already laid (`RoadSet`: a convex tile minus the convex pieces it overlaps), so no two roadway surfaces overlap anywhere. The corner is a curb along the return and the sidewalk behind it in one piece to the two lot lines; a ramp is cut through the curb at each side of each leg's crosswalk (where both sides have a curb and a sidewalk), 4 ft wide, laid in strips across so it follows the ground's own cut (the ramp's run is the ground's 30 cm, not the research's 1.81 m: the walking and the drawing agree, which a smooth ramp would not), with a 2 ft yellow dome panel at its foot; a ramp-less corner has a full-height curb round, and a corner where a leg has no curb is a plain asphalt radius with a gravel shoulder. The paint is the research's: ladder bars 2 ft wide with gaps of 5 ft at most, 10 ft long, just outside the pavement on each marked leg; a stop line 18 in wide 4 ft before the crosswalk (6 ft from the pavement where none is marked); the main street's centre line in 10 ft dashes with 30 ft gaps ending 5 ft short of a crosswalk and carried through the junction as a dotted line of 2 ft dashes with 6 ft gaps; parking stalls held back 20 ft from a crosswalk and 30 ft from a STOP sign; the avenue's median ending short of the junction; none at all on a residential junction or its streets. Signs are geometry: a STOP sign (a red octagon 30 in across on a post 1 ft behind the curb, its bottom 7 ft over the curb's top, "STOP" in white), green street-name blades on a post at one corner (a blade for each street, parallel to it, the plan's name in capitals, as geometry from a 5 by 7 pixel face, `signFont.ts`, on both faces on the full tier and blank on the low), a DEAD END sign, a PAVEMENT ENDS diamond, three red diamond markers 18 in on a side 4 ft over the road at a turnaround. A T's through street runs unbroken across its top; an alley's mouth is a flared driveway apron through the verge with the curb a lip, the sidewalk carried straight across at its own level and the alley's gravel rising to it. The wharf is a timber deck; ground under the sea is not drawn; a surface that reaches into the highway's bed is cut along its edge, the bed being the highway's own paving (next).
- **The highway's paving** (`highwayGeometry.ts`, `highwayBed.ts`). The engine shapes a flat bed 11 m wide for the highway and paints 7 m of asphalt on it with a gravel shoulder either side, so a street that ended at the bed's edge would meet gravel and another asphalt. Where the highway runs through the town the town paves the whole bed itself, in its own street asphalt, in stretches of 40 to 70 m (`highwayLook.ts`: each with its own layer, tone and age, and a texture frame of its own turned to the road's direction at its middle, so the grain and the cracks run along the road wherever it bends; a seam crosses it between stretches), laid in bands across so that dirt and wear gather toward the edges (and cut across again, near the town's streets, until each band's plane follows the walked ground: the trough of a street that meets the highway rises through the bed), at the ground's height and a roadway's lift, as one more roadway in the flat layer: so the streets and the highway are one surface, in the same cells and batches as the streets (no mesh of its own). The bed is cut into tiles of 2 m along z, each a quad between two chords of the centre line (`highwayBed.ts`); every surface of the town is cut off those tiles (`Surface`), and the paving is laid on them, so the two share their edges exactly however the centre line bends. A junction's pavement is solved against the highway's edge as a straight line, which lies up to a quarter of a metre in or out of the bed's edge: where it lies in, the pavement is cut off the tiles; where it lies out, the junction takes in the ground between the edge and the bed (`bedFillers`) as its own pavement, so there is no gap and no face is drawn twice at a meeting; the curb returns end where they did. The strip runs from 25 m (measured along the centre line) before the first street that meets the highway to 25 m after the last, and each end is a clean line square to the highway, as a street's made end is: beyond it the stream below takes over. It has the wear a street has, drawn from a stream of its own by slots of 32 m (`layFeatures`: patches, utility cuts with sealed seams, sealed cracks, potholes, standing water, wheel tracks and oil in both lanes, stains, and a manhole every 90 m or so; no drains, it has no curb), none of it in a slot where a street's trough reaches into the bed. Its marks are in the streets' style and rank: a double yellow centre line, broken across the roadway of each street that meets the highway, and a white line at each lane's edge (3.5 m from the centre, where the engine's asphalt ends), broken across the opening of each pavement on its side; the highway is kept up, so its paint is faded by a roll of its own per 8 m and dirtied, none of it worn through. The highway has no stop line of its own, and the side streets keep theirs; where the plan marks a crosswalk across the highway (`marked` on its edge leg, at the junctions of the core) it is laid on this paving as a ladder of bars across the bed, in the size of any crosswalk's, at the lift and rank of the streets' marks, with the centre line and both lane lines broken across it. The pavement of a junction may meet the edge in more than one stretch (two streets that meet it close together, with a corner of lot between them), and each is a meeting of its own. Where the town's spur crosses the highway, the paving and its marks are cut off the track's bed (its whole width), which keeps its own ground. Nothing grows on the bed (the weeds of a sidewalk's joints, `growth.ts`, stand off it) and a made end's gravel is cut off it (`endsGeometry.ts`). Both tiers have the strip and every mark.
- **The highway outside the strip** (`highwayCells.ts`, `highwayParts.ts`, with the look of `highwayLook.ts` that the strip shares). The engine's road is endless (`roadCenterX` and `roadGradeAt` are pure functions of z), so past the strip the game draws it as cells of 128 m along the road, built as the player comes near and let go as they leave, as the rail's are (`railParts.ts`): a cell is a pure function of the seed, its index and a level, any machine builds the same one in any order, and nothing of the plan is read beyond the strip's own two ends, so a cell builds at any z. They are built within 600 m of the camera (300 on the low tier) and let go past 720 (380): the rail's 4300 m is for a ballast strip of a few triangles a metre, this road is about 20 vertices a metre with its wear, and beyond 600 m the engine's own painted road shows, as before. Within 200 m (100 low) a cell is the near one (rows of 2 m, the bed's own tiles, and all the wear); beyond, the far one (rows of 8 m and the large patches only), with 40 m of room before a level changes; at most three cell jobs are begun at once, nearest first, and a job yields between slots. Each cell is one mesh in the rail's flat material (the town's, with the flat layer's depth lead and its draw order), so it is outside the town's 170-mesh count, as the rail's are: at 600 m the lead is about 50 m of depth (a step is z * z / (0.05 * 2^24) m), the same as the rail's cells accept at their distance. The cross-section out of town is a rural two-lane road: asphalt 7 m wide (the width the engine paints) with a ragged edge that wanders by a decimetre or two (the street's own `edgeOffset`), gravel shoulders (the town's gravel layer, at the street shoulder's rank and group) to the bed's edge at 5.5 m, a white edge line 0.4 m inside the asphalt's edge (3.1 m from the centre) and a single yellow centre line of dashes 3 m long in every 12 m (in z), in the streets' worn paint. At the strip's end the asphalt keeps its whole width to the end line's farther corner, then narrows from 11 m to 7 m over 10 m (the edge line moves from 3.5 m to 3.1 m with it), and the double yellow gives way to the dashes at the end line. What lies between the strip's two end lines is the strip's: each polygon of a cell is cut to what lies before the start line or past the end line, a cell wholly inside is not built, and the soft bands of the wheel tracks are laid only where all their corners lie in it. Where the town's spur comes within the bed its ground is left out, as the strip leaves it (the main line runs 16 m seaward of the centre line and never meets the highway; the engine has no bridge or trestle on the road). Everything is a function of the world's seed and the place along the road: stretches by a jittered boundary every 55 m (set on the 2 m grid), features by slots of 32 m that each lie in one cell (a feature lies wholly in its slot, so none is cut by a cell's edge and none lies over another cell's), the stream's key `highwayKey(seed)`, nothing of the plan's streams, so `TOWN_GEN` is untouched. Heights are read once for a z on the centre line (the engine's ground is exactly level across the bed: `highwayStream.test.ts` holds it) and the street trough where it is (`streetLiftD`). A cell takes about 3 to 4 ms to make on a loaded laptop (the near one), 20 vertices and 11 triangles a metre, 1.1 KB a metre on the GPU; the 1200 m standing at 600 m is about 1.4 MB. `__portAshtonHighway.stats()` in the page's console gives what stands.
- **Made ends** (`endsGeometry.ts`): the pavement stops at a clean line and gravel runs beyond for 6 m, a bulb for a turnaround, a barricade of two striped boards on three posts, a timber bumper at a landing.
- **Where a house meets the ground** (`houseSeam.ts`, `seamWall.ts`, `seamGround.ts`, and the growth at the walls in `growth.ts`). The house builder notes each house's walls, foundation, door and steps or porch; the passes after it dress the seam by the household's record (the yard's upkeep, the house's era and state): a foundation in dull concrete, block or brick with splash, algae and uneven skirt boards; ragged patches of soil, moss, gravel or bark along the walls, wider at a downspout; things at the door and against the walls; patches of clover, moss, straw and bare earth on the lawn; ferns, dock and bramble at the walls of a house nobody keeps. The grass itself is the engine's, let up to the wall by the clearing.
- **Paved ground** (`groundGeometry.ts`): on each block of a paved district a patch 4.8 cm over the ground in 8 m tiles (a concrete walk in the core, gravel on the dock end, the mill's site and industrial flats, asphalt on the waterfront and the highway strip, which has a row of painted stalls where a whole stall fits clear of the buildings). The paved polygons are one list the simulation side owns (`sim/town/pavedGround.ts`, cached per plan): those blocks, and the APRON of each gas station, motel and fire hall that stands alone beyond the last blocks (the lot inset 2.5 m at its sides and back and 0.5 m at the street, and no deeper than 3 m behind the building: asphalt, with the unpaved margin left to weeds). The drawing lays its patches by that list, and the clearing (`clearing.ts`) shuts trees and every kind of ground cover over each polygon and a margin beyond it (a block's `BLOCK_MARGIN`, an apron's `APRON_MARGIN`), and the streets' field (`streetField.ts`) cuts the terrain under it, so the three cannot disagree about where there is paving. The lot's drive, walk and patches are not laid on an apron.
- **Roads out** (`roadGeometry.ts`): strips by surface (asphalt, gravel, two wheel tracks) narrowing along the road, and each destination drawn crudely: a cemetery's fence and headstones, a landing's logs, a pit, a tank on legs, a gate.
- **Surfaces** (`townSurface.ts`, `groundSurfaces.ts`, `buildingSurfaces.ts`): see "The town's textures", below. Streets and ground wear asphalt, sidewalk concrete and gravel; buildings their walls' and roofs' layers.
- **Buildings** (`buildingGeometry.ts` and the files it calls; see "Buildings from the plan", below): shells on the plan's oriented rectangles (on sloping ground the floor is the highest ground under the footprint and the walls run down to the lowest; a front on a slope is entered at the sidewalk's height), roofs by kind (flat with a parapet, gable, hip, shed; the oldest wooden gables sag at the ridge), walls cut around their openings, fronts, rooms, windows, signs and parts from the plan's `uses`, vacant buildings dull and boarded, ruins roofless and broken at the top, and one touch for each landmark (a cornice, a flagpole and portico for the municipal building, a steeple, an open tower on legs for the refuge, a mill's stack). Colour comes from the material and the building's id; no random call is made.
- **The quay** (`quayGeometry.ts`): along each wet stretch an apron (a deck) and a straight wall a hand's width beyond its edge, so the bank is hidden: timber cribwork under a timber cap, or, where a fire after 1921 took the waterfront, steel sheet piling under a concrete cap (`plan.quay.wall`), with wales or a corrugated face, fender piles every 6 m, ladders every 40 m and bollards every 15 m.
- **Decks and rails** (`pileGeometry.ts`): each deck of `plan.decks` with its top at exactly the height the walking uses, a skirt, and piles for piers and sheds; a timber bull rail with posts along every edge the simulation holds a walker back from.
- **Parked vehicles as models** (full tier; `tools/models/build.py`, `client/assets/models/`, `game/town/props/vehicle*.ts`). Twelve files (`vehicle.<id>.glb`, 11 MB in all) and a manifest (`vehicles.json`: footprint, wheels' contact points, roles) are written from the downloaded sources: each baked to one frame (metres, +x the front, on y = 0 at the tyres), joined into one mesh a role (`paint`, `glass`, `lamp`, `plate`, `tyre`, `under`, `interior`, or `body` for the worn ones), the paint a colour with no texture. The plan gives each vehicle its model (`sim/town/port/props/vehicleModels.ts`, from its kind, state, load, age and seed; a camper has none) and its box is the model's footprint, so the walker's box is the file's own; the room planned for a kind in `tuning.ts` is the largest of its models. `vehicleFleet.ts` stands each on the plane fitted through its four wheels' ground contacts, `vehicleLook.ts` gives it a paint from a table of dull period colours, grime, dust and (for derelicts and project cars) algae, `vehicleMaterial.ts` wears that by instance, and `vehicleParts.ts` loads the files once the town's geometry is made, one patient job a model, and draws a model's roles as thin instances culled each frame to the view and 160 m. The contact patch under each stays in the town's flat layer; a model that fails to load is left out. The low tier, campers and trailers stay code-built. The engine's loader hands every model back mirrored in x; the car that is driven has its parts turned half a circle about up to answer that (see "The car"), and the parked vehicles' parts are not turned.
- **Props** (`game/town/props/`, drawn after the harbour, as a generator of slices): vehicles are lofted through stations from the rear bumper to the nose (a smooth-shaded `MeshBuilder.grid`; the wheel arches cut by raising the lower edge of the stations over each wheel; side glass and screens as the town's see-through effect over a dark cabin with seats you can make out; wheels in the arches; bumpers, lamps, mirrors, door seams), in the roof-bitumen layer (the smoothest of the town's layers) tinted by the paint, with rust at the arches and sills of old ones, grime low on the body, a faded roof and bonnet, and algae at the seals of one that has not moved; a work vehicle carries its gear, a project car stands on blocks under a tarp, a derelict sits low on flat tyres. Boats are lofted hulls on trailers (aluminium skiff in the sheet-metal layer, fibreglass runabout), some under a tarp, some with weeds through the trailer. Poles are tapered timbers of the weathered-boards layer; wires are three-sided tubes wider than a real wire, hung in a parabola. Fences follow the ground post by post; chain-link is a faint see-through sheet with rails and posts, because a mesh of wires would shimmer. Each vehicle has a ragged dark stain of ground under it and, beyond it, a soft dark that fades out past its outline (see "The sky a wall sees"; the scene has no shadow). The low tier lofts through the shape's own stations, draws three vehicles in five with no interior, mirrors or seams, thinner poles and wires, no service drops, and fewer fences and gear.
- **Boats and the harbour's things** (`boatGeometry.ts`, `harbourGeometry.ts`): hulls lofted through six stations with a sheer line, wheelhouses with dark windows and the kind's gear; piles, boom sticks and logs, the jack ladder, the burner, the yard's stacks, silos, containers and cars, the barge, and the lights.
- **Batches** (`townGeometry.ts`): by cells of 128 m, one set of arrays for what lies flat and one for what stands, built as a generator of slices the engine's scheduler spreads over frames, so no frame stalls on the town.

`townParts.ts` is the renderer part: a `RenderGame` that wraps the engine's `noParts` and, once the scene is registered, makes
a Lite mesh of each batch as a job of the scheduler, the cells nearest the start first, under the town's material (`townMaterial.ts`), the engine's air and wet look as
its props are, with the flat layer drawn a depth step ahead of the terrain (toward the eye: the renderer's depth runs from 1 at the near plane to 0 far away, so the layer's steps and a rank's share are added to the clip depth, and `test/townWorld/depthLead.test.ts` holds their signs; with the other sign a surface with no cut under it, a yard's drive or walk, is covered by the terrain from a few metres off, and a mark by the surface it lies on. The layer takes no share of the engine's slope-scaled offset: that is worked out a vertex at a time, so two surfaces at one place got different shares wherever their triangles differ, by far more than a rank's step, and a patch was eaten by the roadway under it in a wedge that moved with the eye. A surface over ground the terrain is not cut under, a shoulder's outer edge or an alley's wheel tracks, lies `OPEN_GROUND_LIFT` (4 cm) over it, as a yard's surfaces do, since the terrain is drawn a few centimetres over the ground wherever it bends). Lite culls no mesh, so each frame shows a cell's
meshes while its bounding sphere is in the view's planes. The standing meshes are registered as hard cover for the rain (on
the tiers above low). The low tier builds simpler rooms, windows and trim (see "Buildings from the plan"); the
geometry is otherwise the same on all three tiers. The glass and the signs are meshes of their own, drawn blended after the opaque ones. One thing to know of Lite: its PBR pipelines are built when the scene is
registered, and know vertex colours only if a mesh of the scene had them then, so `townParts` stands one hidden triangle of no
size with a colour a vertex in the scene from the start (`early`), as the engine's lake panorama does. The town's textured materials need nothing of the seed: their pipelines (the UV, the plugin's vertex data and its two texture arrays) are made when the first mesh of one joins the registered scene, as the engine's props' plugin pipelines are.

### The town's textures

The town's geometry wears scanned CC0 PBR textures (each work credited in `CREDITS.md`) on its walls, roofs and street surfaces. Everything else is still flat vertex colour. The rooms a player walks into have a second set of their own, loaded on first entry ("The rooms' own set", below).

- **The files.** `tools/textures/build.py` turns the sources into `client/assets/textures/` (Git LFS): for each of 22 layers, `town.<name>.color.webp` (512 x 512, sRGB; a layer that is *paintable* (painted lap siding, stucco, aged corrugated metal and the generated asphalt shingles) is neutral grey detail, luminance over its mean times 0.5, for a paint colour to multiply) and `town.<name>.data.webp` (512 x 512 lossless RGBA, data: R, G the normal's x and y in the OpenGL convention, B roughness, A = 0.5 + 0.5 AO; AO is in the upper half of alpha because a browser that decodes through a canvas premultiplies). `town.layers.json` lists each layer: name, index, asset id, credit id (the work's section in `CREDITS.md`, which alone says where it came from), tile size in metres across and up (the figures the source gives, and the project's estimates, marked `tileEstimated`), paintable, generated. The layers are walls (siding_painted, planks_peeling, shingle_siding, planks_weathered, brick, metal_aged, metal_painted, concrete_board, stucco, stone, plywood, shutter), roofs (roof_metal, roof_bitumen, roof_shingle) and ground (sidewalk, asphalt, asphalt_dark, gravel, mud, moss, rust). `asphalt_dark` (new paving, a cut, a seam) and `mud` (grime: dirt in joints and gutters, worn ground) are used by the worn ground and the buildings; `moss` and `rust` are the wear overlays. The game registers its files beside the engine's (`assets.ts`, `mergeAssets`), by their names under `textures/`.
- **The builders' interface.** `MeshBuilder.poly(points, hint, colour, surface?)` (also `quad` and `wall`): a `Surface` is a layer name, a `UvFrame` in metres (an origin and two axes on the polygon's plane; each vertex's UV is its offset along each axis divided by the layer's tile size, so a texture is at true scale; swapping the axes turns it on its side), an optional `tint` (what the texture is multiplied by: by default the polygon's colour for a paintable layer and white for the rest) and a `wear` (a share 0 to 1 of the surface, a number or a function of a vertex's position) with a `wearKind` (`moss`, the default, `rust`, `peel`, `algae` or `grime`), whether it runs in `streaks`, and a second wear (`wear2`, `wearKind2`, `streaks2`) laid over the first. `colour` stays the flat colour the polygon is drawn in where there is no texture and until the textures land. `wallFrame`, `edgeFrame` and `groundFrame` make the usual frames. The arrays gain `uvs` and `surface` (twelve floats a vertex: layer or -1, the first wear's amount, its kind, the glow; tint rgb, how clear it is; the second wear's amount and kind, two spare). A polygon with no surface is unchanged.
- **The material** (`townMaterial.ts`, a Lite `MaterialPlugin`, priority 200). Per fragment, at `CUSTOM_FRAGMENT_UPDATE_DIFFUSE`: it samples the layer's colour and data arrays by the UV, multiplies the colour by the tint, sets roughness, occlusion and the normal (a tangent frame from screen-space derivatives of the world position and the UV: no tangent attribute), and lays two wears' overlays (moss, rust, peeling boards, algae film, grime: each kind's layer and colour grade in the plugin) where three octaves of world-space value noise are under the wear's amount, with a soft edge: patches, or, for streaks, noise stretched down the surface. Bare metal sheet is half metallic and the wear takes that away. A surface can also light itself (`glow`) and be see-through (`clear`, with the reflection by direction and the grime described under windows and glass), which is how a room's walls (baked light in the vertex tint), a lit sign and the glass work; the sign layer's plugin also reads the lettering atlas. A vertex with no layer is untouched. The vertex packing and the injection points are in the file's header. The colour array is an sRGB texture (filtering in linear light), the data array is data; both have mips and repeat. Lite takes no anisotropy.
- **Loading** (`townTextures.ts`). The arrays are made empty with the renderer's part and filled in place by one upload when the 44 images have been decoded (four at a time, the engine's decoder, `decodeGroundLayer`); until then the plugin's `townReady` uniform is 0 and the town draws as flat colour. The part's `waiting()` counts the images. If the arrays cannot be made the town stays flat colour, with one warning. On the low tier the arrays are 256 x 256 (a quarter of the memory), the wear has two octaves and its overlay brings colour and roughness but no second normal. The full tiers' arrays are about 62 MB of GPU memory with their mips, the low tier's 15 MB.
- **The rooms' own set, loaded on first entry** (`interiorLayers.ts`, `interiorTextures.ts`, `insideLayers.ts`; `build.py` writes it beside the town's). There are two sets, not one. The second, `interior.<layer>.color.webp`, `interior.<layer>.data.webp` and `interior.layers.json`, is self-contained: the seven scanned layers that only the rooms use (Marble019, Carpet004, oak_veneer_04, WoodFloor008, Fabric036, Tiles036, Wicker008A), a generated smooth `paint` layer (made by the script, as the shingles are: no source, no credit; every painted or plastered clean wall and ceiling, so a tint gives a clean wall, where the stucco and sidewalk layers had blotched it) and four of the town's (brick, sidewalk concrete, stucco, painted steel), so a room samples one pair of arrays. Its colour maps are 512 x 512 and its data maps 256 x 256 (a normal map's grain is finer than a floor shows at a metre), each layer states the metres its picture spans (the catalogue's for oak, our estimate from the picture for the others, marked `tileEstimated`) and its `mean` colour, which a tint is divided by (so an interior material's albedo is the colour the surface averages). The GPU holds (512 x 512 + 256 x 256) x 4 bytes x 12 layers x 4/3 for the mip chain = 21.0 MB (5.2 MB on the low tier, which halves both sides); the files are about 1.06 MB. **It is never part of the town's load**: only `insideParts.ts` imports `interiorTextures.ts`, which makes the two arrays and fetches the 22 files through the town's loader (`createLayerTextures`), and it does so the first time the local player starts the hold at a designed room's door (or is put straight in one), never for a room still drawn the old way (`design.legacy`). The arrays and the material that reads them (the town's indoor material on `INTERIOR_SET`, `townMaterial.ts`, with its own `townReady` and the town's other uniforms shared) are kept for the session. The room is built once they have landed, so `insideParts.ts` tells the session whether the room the local player is in is drawn (`game/insideReady.ts`) and `darkFor` (`doors.ts`) keeps the screen dark while the phase is INSIDE and it is not. A fetch that fails (a warning, once) lets the room be built on the town's arrays, as it was drawn before there was a set: the room is built once with each surface naming its layer, and `retargetLayers` (`insideLayers.ts`) moves the vertices' layer indices onto whichever arrays it is drawn on, laying a layer the set lacks on its nearest one with the UV scaled and the tint remade, and taking the wear off on the rooms' own set (it has no overlay: a room is out of the weather). A player is never left in the dark by a failed fetch.
- **What is textured.** Walls by the plan's material (`buildingSurfaces.ts`: wood is painted lap siding in the house's colour, one in four in shingle siding, sheds and the sheds on piles half in weathered boards, some vacant houses in peeling boards; brick, concrete, stone, stucco and metal to their layers), with the courses running along the wall from the building's base and the four walls end to end round the building; roofs by kind (pitched: shingles with their courses along the eave; shed and metal: metal roofing with its ribs down the slope; flat: bitumen); boarded openings in plywood and big doors in the shutter layer; roadways and junction pavements in asphalt, sidewalks, curbs, ramps and the blocks' concrete walks in the sidewalk concrete, alleys and gravel yards and road ends in gravel, by the flat colour they are laid in (`groundSurfaces.ts`), with the world's x and z as their UVs. Wear is a share of the surface: a little on every wall, more on vacant buildings and ruins, more at a wall's foot; on the ground, dirt (the `grime` kind, in the second wear slot, over moss in the first) and moss by cause (see "How the town is drawn": sidewalks, roadways and yards).
- **Short-lived memory.** The terrain's functions used to answer with small objects (a value and its slopes), and every reading of the ground made hundreds: a load made about 13 GB of them in its first half minute, and a page at rest about 50 MB a second, which is what swells the heap between collections. They now leave their answers in registers: one record with fixed fields that lives as long as its module and is written in place, read into locals at once after the call (anything may write it again: the same helper is called many times, and the engine's coast and the town's ground ask each other). A register is a record and never a module's `let`, because a `let` holding a double is boxed again at each write. The engine's noise, coast, massif and rock layer do this from v0.2.13, and the town's ground (`sim/town/`: `fill.ts`, `cover.ts`, `streetField.ts`, `ground.ts`, `shoreSpline.ts`, `clearing.ts`, `railGround.ts`, and `place.ts`'s `shapeD`, which makes the one record the engine is owed) with it; exported functions keep their signatures as wrappers. A load makes about 4.9 GB where it made 11.5, and a page at rest about 9 MB a second. The numbers are the same to the bit: `test/townGround/groundDigest.test.ts` and `coverDigest.test.ts` hold digests taken from the code before the change, and a digest that moves means arithmetic moved. Earlier, the engine's wildlife director was given a lattice of kept heights for its lines of sight (v0.2.12). What is left is the numbers a call passes (a double handed to a function that is not inlined is boxed), the mesh builders' own points, and one record at each crossing between the engine and the place.
- **Model textures are KTX2.** The vehicles' images (`client/assets/models/`) and, from v0.2.10, the engine's own models' are KTX2, read through `KHR_texture_basisu` and transcoded to the GPU's block format at one byte a texel; as WebP, JPEG and PNG they decoded to four (about 470 MB of GPU memory between them, now about 120 MB). `tools/models/test/manifest.test.mjs` holds the vehicles to it. The town's own texture arrays and the sign atlas are still four bytes a texel.
- **A builder's vertices are 32-bit numbers from the start** (`meshBuilder.ts`, `Run`). A builder kept its positions, normals, colours, UVs, surface records and indices in plain arrays, eight bytes a number, and copied them into typed arrays at the end: while a town was built the tab's JS heap stood at 1.4 GB. Each is now a typed array that doubles as it fills, and `townGeometry` takes each cell's arrays out of its builder (`take`), which lets the builder's storage go. The heap's peak while a town loads is about 640 MB.
- **A mesh's arrays are let go once the GPU has them** (`leanMesh.ts`). Lite keeps what a mesh was made from and its plugin's per-vertex data for as long as the mesh lives, which held every vertex of the town twice (96 bytes in the tab and 96 on the GPU, about 200 MB of the tab's memory). The game reads none of it back, so `townParts.ts` and `railParts.ts` drop each mesh's arrays as soon as its buffers are written (the plugin's is written by the first frame that reaches the mesh).
- **A vertex's surface record is 16 bytes** (`surfacePack.ts`, `townMaterial.ts`). The twelve numbers `MeshBuilder` writes a vertex are kept on the GPU as two 16-bit floats (the hours or a pane's tilt, and the sky or the rank: as they were, so they come back as they went) and three 32-bit words of bit fields: the tint's three numbers as their square roots in 12 bits each (1024 steps to a tint of 1, so 1 is exact, the largest is 16, and a tint is within 0.05 percent at 1); the first wear's amount and how clear (8 bits, 1/255); the glow (50 steps to 1, from -1); the layer (its index plus one, 5 bits) and the first wear's kind (4 bits of whole number and 7 of fraction in 126ths, so a half is exact and a pane's seed is within 1/252); and the second wear's amount (10 bits, 256 to 1) and kind (10 bits, 64 to 1: wholes and halves exact), which in a pane are its height and width. Four plugin attributes carry them (`float16x2` and three `uint32`, formats every WebGPU browser has) and the top of the vertex stage (`TOWN_UNPACK`) unpacks them into the names the rest of the stage has always read, so no shader code below it moved. It was 24 bytes (twelve 16-bit floats); with 2.15 million vertices that is 52 MB less 17. Ten bits of tint were tried first and moved the low tier's pictures by 0.4 of a level, all of it the tint. `test/townWorld/surfacePack.test.ts` holds each float's bound over two tiers of a whole town.
- **A vertex's normal and colour are smaller, and a small batch's indices are 16-bit** (`vertexPack.ts`, `createPackedMesh`; the renderer's `createMeshFromData` takes the formats). A town mesh's normal was three 32-bit floats and its colour four; the normal is now `snorm16x4` (four 16-bit values, the fourth 0: a unit normal is turned by at most 0.0015 degrees) and the colour `float16x4` (within 0.0005 of any value the town writes: the tint runs to 1.571 and the alpha carries codes, so 8 bits would not do for it). A vertex is 52 bytes with its surface record (position 12, uv 8, normal 8, colour 8, record 16) where it was 64, and a batch of fewer than 65,536 vertices (150 of the full tier's 155 batches, all 125 of the low tier's) has 2-byte indices where it had 4: on the medium tier at 1280 x 720 the town's geometry buffers fell from 118.0 to 87.6 MB. `snorm8x4` was tried first (`NORMAL_FORMAT`, one constant, the sizes follow): the low tier's picture of wet ground at the quay moved by 0.4 of a level on average (the unchanged build moves 0.15 of one between two runs there) where the 16-bit normal moves nothing past that. The town, the railway, the highway's cells and the rooms are made this way; the parked vehicles, the car and the marks are not (they come from models or carry thin instances and are small). A mesh made this way is never written in place or resized (the renderer refuses), and the arrays it keeps (`_cpuPacked`) are let go with the rest (`leanMesh.ts`). `test/townWorld/vertexPack.test.ts` holds the bounds over two tiers of a whole town.
- **A stand-in car is released when its model lands** (`townParts.ts`, `retireStandIns`). The code-built car that stands for a parked vehicle until its model is made (`props/vehicleStandIn.ts`) was only hidden when the model landed: its mesh and buffers stayed for good (3.6 MB in the town of "sorrow"). It is now taken out of the scene, its buffers released and its entry out of the list walked every frame; the stand-in of a model whose file fails stays, as it is drawn for good. What is left when the game ends is released once.
- **The ground's heights are remembered, but not without end** (`townGeometry.ts`, `heightMemo`). `townGround`'s `heightAt` keeps the height of each point to the millimetre in a table; the build asks for 720 thousand readings of 375 thousand points, nearly every repeat close behind the first, so the table holds at most `HEIGHT_MEMO_CAP` (32768) points and is emptied when full, which costs the build 0.6 percent more readings. After the build the walkers, the cars and the camera ask for new points every frame, and the table that kept them all grew by about 1,400 points a second, 69 bytes each. The height is a pure function of the point, so a forgotten point is read again as the same number.
- **Nothing is a flat colour: materials** (`materials.ts`). A polygon with no `Surface` of its own takes a material: a name (`"wood"`, `"boards"`, `"painted"`, `"steel"`, `"rusty"`, `"concrete"`, `"brick"`, `"cloth"`, `"plastic"`, `"rubber"` and the rest of the table) that stands for a layer and how it is laid. The frame is found from the polygon (level faces on the world's x and z, standing ones along themselves and up, a board's grain along its longest edge), and the builder's colour is kept: a paintable layer is painted it, any other layer is tinted to it over the layer's own mean colour. A builder names the material on the polygon (in the place of a surface), or round a block of code (`withMat`), or on a smooth grid (`GridLook.mat`). A polygon nobody named takes `"painted"` and is counted (`unnamed`); `client/test/townWorld/materials.test.ts` holds the count at zero and finds no opaque vertex without a layer in either tier. Only glass, wires and the sign atlas's faces carry no layer. The game has no layer for plastic, rubber, cloth, rope, galvanised sheet or smooth painted metal: those materials are stand-ins on the nearest layer (the fine grain of the sidewalk's concrete, the dark asphalt, the rust-and-paint layer), and are the first things a new layer would replace.
- **Doors** (`buildingKit.ts`: `doorIn`, `pairedDoors`, `glazed`). A door's leaf fills its hole from edge to edge and the hole's reveal runs exactly to the leaf, wherever the ledger put it, so nothing is seen round a door or past it. A house's or a hall's door carries its panel and its light on the leaf (glass over a curtain or the dark of the hall); a shop's is a kick panel under glass in a frame, with a transom or a rail to the head, so the room is seen through the glass alone. Nothing lies across a door: a house's foundation stops at its steps or porch, and a shop front's water table stops at every door. **A shop's door opens for the people who walk through it** (`openDoors.ts`, pure; `frontGeometry.ts`, `townMaterial.ts`). The door of every open unit has a leaf with a thickness (4.5 cm), an inner face, edges, its glass in two panes (one looking in) and a pull and a push plate, all tagged as the leaf's by the alpha of their corners' colour (`MeshBuilder.withLeaf`, `DOOR_ALPHA` 0.02, under every paint rank's); a pair of doors (an opening 1.1 m or wider) is two leaves, of which the right-hand one as you go in opens. Which door and when is the walkers' list alone (`doorsFor`): each unit a trip begins or ends at has a day of keyframes made by following its walkers in time order, and `angleAt(door, hour)` reads it, so a leaf's angle is a function of the hour with nothing kept, a second walker finds it still open or opens it again from where it is with no jump, and the door and the walker use one hour (`peopleParts.hourNow`). The leaf turns about its hinge edge into the room (80 to 95 degrees, opening 0.5 to 0.7 s, closing 1.4 to 2.2 s, eased both ends, the hinge on either side by a roll on the unit, the pull on the other); it begins to open as the walker (who begins 1.8 to 2 m inside the leaf's plane, clear of its sweep) begins, or when an arriving walker is 1.4 m short of it, and is let go 0.7 m after they pass. The vertex stage does the turning: the ten doors nearest the eye that are not shut ride in the town material's uniforms (`townDoors`, `doorA<i>`, `doorB<i>`, vertex-visible), and at the world matrix (`DOOR_VERTEX`) a vertex whose colour's alpha says leaf takes the turn of the moving door whose shut leaf it stands in, so its normal turns with it in every material of the town and a door that does not move costs nothing. A walker inside the room with the door shut is not drawn (`hiddenByDoor`), so they appear as the opening door shows them and are gone when it has shut behind them; a room with less than 1.8 m of clear floor beyond its door has no walkers. **An open doorway shows its room as the window does, with no glass** (`PaneLook.open`, `OPEN_SEED` and `OPEN_BEHIND` in `buildingKit.ts`; `frontGeometry.ts`; `townAlphaCode`): where the rooms are read through their glass (see "Rooms"), the opening of every door whose leaf swings has a pane of its own, fixed to the doorway (not tagged as the leaf's: it does not turn) and standing 5 cm behind the shut leaf's inner face, behind its pull's plate, so the shut leaf, its glass, its lettering plate and its handle are all in front of it and it is hidden by depth. It is a marked pane (the `through` layer, opaque, written after the break) with a seed of 6 to 7 where a glazed pane's is 4 to 5, and the glass's code makes it nothing of its own (alpha 0, no colour: no film, dirt, streaks or reflection), so it is the room as the blur reads it, out of focus by how far behind the doorway each place is (sharp at the threshold, soft from 0.25 m, whole by 1.3 m), with the same glow and haze, and it hides the lines behind it by how soft it read them, so the ink line fades the same way and is gone where the blur is whole. Because it writes depth, what is behind the doorway's plane is read through it and what is in front is not: the leaf as it swings into the room goes behind the pane (its own glass is a marked pane behind this one and loses to it by depth), a walker going in is sharp at the threshold and softens as they go deeper (and sharpens coming out), and a walker, a prop or a person on the street side is in front and untouched. The notice on a shop's door (its hours plate, in the lettering layer) is not the leaf's and does not swing: as before, it stays where it was hung, in front of the pane, so with the leaf open it hangs in the doorway over the soft room, sharp. Where there is no kept frame (the sheet path) the pane is not laid and the doorway is as it was. The low tier draws its doors shut (the leaf, its swing and these panes are the full tier's), so nothing of this is on it. The door does not open for the player, and nobody reaches for a handle: a player goes in at the door behind a dark screen to a copy of the room built again 60 m over the street (`sim/inside/rooms.ts`), and the town's building stays a solid to everyone, and the player on foot is held out of the building's hull, so the eye is never behind a doorway's pane (only a debugging free camera could be).

### People in the shops

The open shops have people doing what people do there (`game/town/people.ts`, `peopleParts.ts`; six bodies in the clothes of a wet working port, three women's and three men's, `client/assets/models/person.<name>.glb`, each with 32 clips (23 of what people do, the dive, the four falls, the shove, the run, `shield`, a hand held up between a torch and the eyes, and `cover` and `cover_left`, the hands or the left one over the ears), the heads its people wear and the two things a hand holds, listed by hand in `people.json`; the files hold the clips two and a half times too fast and a body plays them at two fifths of its rate (`CLIP_STORED`), so the table of bone matrices the clips are baked into holds twenty-four rows to a second of movement and is no larger than it was with twelve clips). They are the drawing's, not the simulation's: no part of the plan, drawn from a hash of the building's id, the unit's id and the person's index, so the same plan gives the same people on every machine, and `TOWN_GEN` does not move. Only a unit that is open has any, and they are in the front of the room, within `FRONT_ZONE` (about 2 m) of the glass, in front of the room's painted sheet (`roomBackdrop.ts`), which is the part of the room that is drawn and seen from the street. What each does follows the kind of room and what it holds there: staff stand behind the service point (the first checkout, counter or desk, on the long side with less clear floor to a wall, since the plan puts the counter so that the clerk sees the door) and work the till, a bartender wipes the bar, and a clerk and a customer at the counter talk about half the time; an office worker sits at a desk and types; customers of a dining room, a cafe or a counter service room sit at tables and booths and eat, and those of a bar sit on its stools, stand at a high table with a drink or lean on the pool table; in a shop they browse a shelf, rack, case or cooler, or wait at the till on the phone; in a laundromat they load a washer, fold at a table, wait on a bench or look at their phone; a workshop has someone at a bench. Where a room's service point is deeper than the front zone its staff work at something in it (stock a shelf, wipe a front table) or there is none. A standing person's spot is held to the floor (0.35 m in from the walls, 0.3 m from every furnishing, 0.4 m from a chair, outside the door's zone, 0.7 m from the next person) and never faces the glass unless the task is at something in the window; a person with no clear spot is not there. The hash also draws the model (a room repeats one only past six people), a standing person's facing up to 15 degrees off square, a height of 0.95 to 1.04, a clip rate of 0.85 to 1.1 and a start in the clip, so no two move in step. In the right hand a body holds a paper cup or a phone only when its clip does (`handHeld.ts`): `cup` the cup, `drink` the cup only in a cafe, a bakery, a diner, an espresso stand or a convenience store (a tavern's, a bar's or a restaurant's drink holds none), `phone`, `call` and `sit_phone` the phone, anywhere, and every other clip nothing. Each model carries the two as small primitives skinned to that hand (materials `prop.cup` and `prop.phone`, sharing one small picture); the engine would draw both on every body, so `peopleParts.ts` tells it not to draw them and draws each itself from a matrix array of its own, the size of the bodies' (the thing's instance k is body k, since a body's clip is read by its index): the body's own matrix where that body holds it, a matrix that draws nothing everywhere else. What is held stays in the hand through everything its body does (a fall, a shove, the run, an arm raised against a light, a step back): it is written with its holder's matrix and its holder's place in its clips whenever they are, as a head is.

**Where people sit is where the room is drawn with a seat.** The places chairs, stools, benches and a couch stand in are worked out in one place, `seatsOf` in `roomFill.ts` (a table's chairs, a booth's benches, a row of stools, a desk's chair, a couch, a bench, a window bar's and a high table's stools: each with its centre, the height of its top, which way a sitter faces and its family), and the drawing and `people.ts` both call it, so a sitter is on a seat that stands. A sitter's body is on the floor under the middle of the seat, raised by the seat's height less the one the clip was made for (0.46 m for a chair's clips, 0.75 m for the stool's). Seated people are not drawn on the low tier, which draws no chairs.

Each model is the engine's skinned model with its clips baked; a person is an instance with a matrix and a place in the clip of their activity, and the renderer's own clock plays them (a body that plays on costs nothing a frame). Every quarter second the people within 60 m of the eye (35 m on the low tier) are written and shown, and nothing is written in a quarter second in which the set is the same. The files are asked for once the town's geometry is made, as the vehicles' are; a model that fails to load is left out, said once. The material wears the town's air and its colour is darkened since the people stand indoors.

### People outside

The downtown's streets have people who stand or sit there for a reason (`game/town/outdoorPeople.ts`, pure, from the plan by hashes, as `people.ts` is). Those who stand or sit are slots, and those who walk are trips (below). Each slot is: a place, a reason, one of the clips the models carry (`ACTIVITIES`) and the hours they are there. `REASONS` is the table of reasons as data, a row each, to be read and changed: what the reason needs near it (an open cafe, bakery or diner in the morning; shop windows by day; the shopkeeper at their own door just after opening and before closing; a break outside an office, a bank or the post office from half past nine to half past four; a bench; a street corner's curb ramp; a tavern from early evening to closing; a restaurant or the theater in the evening; the convenience store or laundromat at night; a business that never shuts, in the dead of night; and the quay's apron at first light, by day and at dusk), where they stand against it, the clips and how often each, how many it puts at one place at once, and the bands of the day it holds with how long each stays. A slot's start, length and edges are its own by hash. A slot tied to a unit is inside that unit's hours (`unitHours`); the places are the core, dock and waterfront districts' lots, the benches and corners beside them and the quay's apron where they stand on it, and none on a house street, the highway strip or at the mill.

The clips say what a person is doing, and each reason uses the ones that say it. Waiting (lunch, a corner, errands, the theater, the quay) is `wait`, `arms`, `phone` or `call`, `idle` rarely; a break outside an office is most often a pair, else `lean`, `phone`, `call` or `cup`; a morning coffee is a pair, one of them or both with a cup; a window shopper `look`s; a shopkeeper at the door stands with `arms` or `idle`, and `wipe`s only at their own glass, an arm's length from it; a bench's sitter is `sit_rest` or `sit_phone`; the tavern's people are mostly two or three who talk, with now and then a smoker at the wall or one on the phone, and so are those outside a restaurant or a cafe (below); the night shop's and the round-the-clock business's are `phone`, `call`, `lean` or `cup`, the cup only at a convenience store or a gas station; the quay's crews at first light are waiting at the rail, with arms folded, on a call or a pair with a cup each; by day the quay has two or three who talk and one at the rail looking at the water. Nobody drinks on the sidewalk: a paper cup is a morning coffee's, a break's, the quay's at first light, or at night only at a convenience store or a gas station. A pair is one who talks (`talk`) and one who listens (`listen`, or over a morning coffee sometimes `cup`), which of the two by hash; they stand 0.9 to 1.1 m apart, turned to each other and each opened 15 to 30 degrees toward the street. Three who talk (`threeOf`) are one who talks and two who listen, which one by hash: one nearer the wall (or, on the quay, the land) and two out from them either side, each 0.9 to 1.2 m from the others, so that they make an L or a loose circle open toward the street (or the water), the whole turned a little; each faces the middle of the three, opened 6 to 17 degrees toward the street. A leaner (`lean`) needs a wall: `leanStretches` finds, on a unit's front, the wall between its openings (a bricked-up window is wall), its door, the stair's door and a sign at a person's height, each with a quarter metre to spare and the unit's own ends, and keeps a stretch of 0.9 m or more; the leaner's back is to it, their body `LEAN_OUT` (0.345 m, which is how far the models' hips and shoulder blades stand from their origin) from its face, facing straight out a few degrees off square. Where a unit has no such stretch nobody leans there. Only a front is read: a side wall is not known as an opening or a blank, so none is leaned on.

People gather where people are: a few places are busy and the rest quiet. At one place at once: one at a shop's window (a display window; never a row), at most three on a break at one office (two or three together, or 2.5 m apart), five outside a cafe, a restaurant, a tavern or the theater (two pairs and one, or three and a pair), three outside the grocery, the post office or the bank (`GATHER`), two on a bench (it is 1.76 m long: one near its middle, or one on each half, side by side), one at a corner, and two at any other unit (`unitCap`); the grocery's, the post office's and the bank's reasons try half as many stays again as another unit's. Stays are half an hour at the least (a real minute: a game hour is two), mostly 0.6 to 1.5 hours; a bench's one to three hours, a corner's 0.3 to 0.5, so a place has fewer people in a row, each there longer. The whole downtown is held at every moment under `ceilingAt` (40 in the late morning to late afternoon, 17 at 08:00, 3 from 01:00 to 05:00, 17 again at 20:00, ramps between, scaled by the town's open downtown units against `REFERENCE_UNITS`, and two at the least): the bands' means are set under it, and a last pass drops whoever would take it over (the two or three of a company together), the people of the places that do not gather first (all but the cafes, diners, restaurants, the tavern, the grocery, the post office, the bank, the theater and the quay), in the order of a hash. A small town has a floor (`DAY_FLOOR`: from half past seven to eight at night one person, from ten to five two, about six in ten of the ceiling from half past ten): where the day leaves too few out, a person waits at an open business, a corner or a bench, if one has room. At the peak of the day the reference town has about 13 to 15 people outdoors, standing, sitting and walking, within 60 m of its busiest point, and a side street none to two.

A place is clear when it is on the sidewalk or the apron, out of every roadway (the streets' own widths and the curb returns' triangles), out of every building and out of every door's way, at least 0.4 m from any prop's box (the plan's solids, the benches but their own, the sidewalk's signs, the harbour's lights, the quay's bollards, and the posts of the junctions' signs: `junctionSigns`, the list they are drawn from), at least 1.6 m from anyone there at the same time but those who talk together and two on one bench, with a metre of a wide walk left to pass, and no neighbour at the same time is the same model. **Nobody stands alone in the open.** One alone stands at an edge (`ANCHOR`, 0.7 m: `anchorDist`): with their back near a front, 0.4 to 0.62 m from it, at the wall between its openings, a display window or the jamb of its door (beside the door, never in its way); about one in four who wait, phone or hold a cup by a pole, a sign, a bin or a post within 7 m of the door instead, half a metre off it; at a corner on the curb's ramp, 0.5 to 0.75 m in from the curb, and 0.7 m to one side of the corner's middle where a post stands on it (`CORNER_ASIDE`: the street-name blades' post is half a metre behind the curb there); on the quay at the bull rail on its edge, 0.4 to 0.62 m from it, between the bollards. Never in the middle third of a walk's width (`midWalk`). Two or three who talk may stand further out, to 1.3 m from the front (`GROUP_OUT`), so long as a metre of the walk is left to pass on its street side, however narrow the walk (`groupPasses`); on the quay they stand 3.4 to 4.3 m out on the apron, a little in from its edge. Everyone's height is the town ground's (the apron's deck on the quay). The player is not stopped by them.

Which way they face is set with the place. Nobody stands facing a blank wall or with their nose at a pole (`facingClear`: a metre ahead is clear of a wall, a prop's box and a post); a person who waits faces the street, turned 20 to 50 degrees off square toward the way someone would come (`WAIT_TURN`), never squarely along the walk; a person on a phone or with a cup anywhere but into the wall; a window shopper the glass of a display window from 0.55 to 0.7 m; a leaner straight out from the wall; a corner's waiter one of the crossings; one at the quay's rail the water; and a bench's sitter as the bench does, with the back of the hips on the bench's back (the origin 0.14 m in front of the back's face, `BENCH_BACK` and `SIT_BEHIND`), near its middle (`BENCH_MIDDLE`) or 0.4 to 0.48 m along it on one half (`BENCH_HALF`); a second at the same time takes the other half, and nobody sits by one in the middle.

`peopleParts.ts` shows a person outside by their slot's hours and not by their unit's, within 110 m of the eye (60 m on the low tier; those of the rooms keep 60 and 35). So that nobody is seen to pop, a change of who is shown is taken only when the person is farther than 35 m from the eye or behind or beside the view (80 degrees either side of the way the eye looks; the field of view itself is not known to the parts); until then they stay as they were, so a smoker can outstay closing by a minute. The first time they are worked out everyone is set at once.

Outside they share the models, and so the material, of the people in the rooms (darkened by 8 percent, `INDOOR_DARKEN`, which is slight enough that a second set of models for the street was not made), and at night the town's lamps' light (`peopleLight.ts`): a body is an instance with a matrix and a place in a clip, with no colour of its own to add the lamps' sum to, so a plugin on the people's material adds it per pixel from the same list of nearest lamps (`lampLight.ts`), with the same falloff and wrap as the town's surfaces take it (the list is written by `townParts.ts` once the eye or the hour moves, and the day, with no lamp lit, skips the loop).

#### People who walk

Some of the people outside walk from one business to another (`game/town/walkers.ts`, pure and by hashes like the standers; counted beside them, not out of their ceiling). A **trip** is out of the door of one open business, along the sidewalks, across a street at a corner if it must, and in at the door of another open business; a walker is one end of a trip, or one of two who make it together (`PAIR_CHANCE`, by why they go: three evenings out in four, more than half the lunches, half the coffees, about one errand in seven), side by side or, where a walk has no room for two abreast, one a pace behind the other on the one line. Where a walker is at an instant is a function of the day's clock alone: the trip leaves at game hour `t0` and the walker is `(hour - t0) * HOUR_S * speed` metres along a path made once, at the person's own speed, 0.95 to 1.7 m a second of real time (a trip of 150 m is about a game hour, which is right). When the console moves the hour they move with it.

`WALK_REASONS` is the table of why they go, as data: a coffee in the morning and on from the coffee to work, errands in the middle of the morning and in the afternoon between the bank, the post office, the pharmacy, the hardware store and the shops, lunch out and back, an evening at a restaurant, the tavern or the theater and on from one to another, the late convenience store, gas station or motel, and the rare one in the night. A reason says what it goes from and to and how many trips an hour the reference town has of it in each stretch of the day (a town of fewer open downtown units has fewer). Both ends are open at leaving and at arriving; a trip is 30 to 220 m of walking, the nearer ends likelier; no two trips leave one door within 20 real seconds; the whole town is held under `walkCeilingAt` (thirteen in the day, seven at eight and at eight at night, one in the small hours) by dropping a trip that would go over it. People moving read as a town's life more than people standing, so the reference town has about eleven walking at noon.

They are not a matched set. Each walker's **speed** is their own (`speedOf`: bell-shaped about 1.31 m a second, most between 1.15 and 1.5, about one in eight a slow walker under 1.1 and one in eight brisk over 1.55), and two who are out at once and come within 60 m of each other differ by at least 0.12 m a second (the later trip's speed is moved by its hashes). Each has a **line** of their own: an aim across the walk (some hug the shop fronts, some the curb, most in between), a slow wander of 0.12 to 0.25 m over 8 to 20 m about it, a way of taking a corner (a turn radius of 0.9 to 2.2 m) and a bow of up to 0.6 m across a roadway; all of it comes in over the first and last six metres, so the door's own way out and in is the usual. A faster walker who catches a slower one takes a line round them (a move of 0.9 or 1.5 m to either side) or the trip is given up. No two trips out at the same time (30 real seconds either side) share a destination or an origin, and each end has a share of the day's trips about 6 percent (`END_SHARE`); the trips are spread over every open unit that takes customers or has staff, weighting toward the ends with fewer trips. Where a town's few reachable doors cannot keep to that, a trip falls back to keeping its end a quarter of a game hour from the last trip to it (`Walker.relaxed`). A pair is two people: the gap between them breathes between 0.6 and 0.9 m, the second drifts up to 0.25 m ahead or behind over tens of seconds, and its clip rate follows its own ground speed.

The path is made through a small net (`walkNet`): a node at each curb ramp of a corner (the one the people who wait at corners stand on, or, where a corner has none, the end of the sidewalk beside it), a sidewalk edge from a corner to the next along one side of a street, a crossing edge straight across a street from the corner on one side of a leg to the corner on the other, and a short link round a corner that has no ramp. A trip is the shortest way through it from the foot of one door to the foot of the other. Along a sidewalk a walker keeps to a lane 0.35 m to the right of the middle, moved sideways by a search (`lateral`) where a pole, a bin, a bench or a person who stands is in the way, and the trip is dropped where there is no way round. Where a sidewalk was never poured they walk the strip of the right of way beside it. The polyline's corners are turned over about a metre and a half of path, and it begins 0.4 m inside the door's plane at the door's middle and ends the same way: a walker comes out through the door's leaf and goes in through it, and the doors do not open. At every instant a walker is clear of every building (0.3 m) and every prop's box (0.45 m), 0.15 m from the post of a junction's sign (`WALK_POST`: a thin post, passed by a shoulder's width), 0.6 m from every stander there at that hour and 0.65 m from every other walker but their partner; a trip that cannot keep that is moved in time by its hashes or dropped. The height is the ground's under them, averaged over 0.4 m of path each way, so that nobody drops 15 cm the moment they step off a curb with no ramp. Anyone outside who is moved off their place (knocked back or down, fled, or held where they stand, angry, while their trip's place goes on up the street and in at a door) stands on the ground where they now are (`groundMoved` in `peopleParts.ts`: the same mean, along the way they were moved, coming in over the first 0.4 m), and not at the height of the place they left, which on a street that climbs is chest deep in the pavement or in the air; what they say is over their head there. **A walker the player has stopped has a clock of their own** (`walkerTime.ts`, the screen's own as the reactions are): where a walker is is a function of the hour, so a trip went on without one who was knocked down, made angry or dazzled, the place their schedule had moved up the street while they stood, and at its door they were gone in front of the player. Now the hour a walker is placed and drawn at stands still from the frame anything holds them off their path (moved, down, angry, a torch in their face, on their way back to it) and runs again, late by as long as that was, the frame nothing does: they stand where they were stopped (drawn standing, `STILL_CLIPS`, while they are held and not being moved, and not walking on the spot), walk on from there when they are let go, and go in at their door late, where the door, which opens by the day's clock, is shut and they are gone at its threshold. The lateness is forgotten with the trip. A walker holds nothing.

**What making them costs.** The trips are planned on the page's thread, as idle work of the engine's scheduler (`planWalks`, `townParts.ts`): it has what the jobs leave of a frame's share, the vehicles' and the car's models among them (a patient job ahead of those would hold them back until the last trip was planned), and each step of `walkerJob` makes one path at most. The work is counted (`WALK_WORK`) and held to bounds by a test on three worlds. Three things keep it small and change no walk: two walkers as far apart as they are cannot meet for some seconds, so `collide` and the two checks like it skip the moments before then (`apartFor`); a door no path has ever come through is given up after `DOOR_TRIES` (24) that failed at it, though it is still drawn as an end so that the other draws stay as they were (in 60 worlds every door that works let its first path through, and about half the worlds have a door that never does: a forecourt deeper than a walk's lead may be, or a thing in front of it); and a route that crosses no roadway is made once, not three times over.

They are drawn as bodies of the same six models playing `walk` (`peopleParts.ts`), after the standers in each model's matrices: their matrices are written every frame they are shown, and their clip floats once, when the set shown changes, at the rate that makes the file's stride (`walk` in `people.json`: the seconds of a cycle and the metres of a stride at the model's own size) agree with the walker's speed. A walker is shown from leaving the door to arriving at the other, within the same reach as the standers, and the no-pop rule does not hold them at either end. Their soft dark on the ground (`peopleShade.ts`) is written every frame with their matrices, under one key for all the walkers, at the walker's place and heading with a standing person's size and strength, and taken away the frame the last of them is not shown; the parked cars are no part of this, and what a walker does about the car that is driven is below ("How people answer the player").

#### Who is with whom

At midday a little more than half the people outside are alone, about a third are two together and six or seven in a
hundred are one of three (three need a wide walk: a metre left to pass outside them); in the evening fewer are alone. Outside a bar, a restaurant or a cafe most are two or three who talk (`SOCIAL` in
`outdoorPeople.ts`), and at most one stands alone there at once (a smoker at the wall, one on the phone waiting for the
rest; the shopkeeper at their own door aside): whoever else is put there, for whatever reason, is one of two who talk.
A break outside an office and a look at the water from the quay are often two or three, and the trips that are not
errands are often made by two together. Alone are the ones who are shopping: at a shop's window, outside the grocery or
the hardware store, on an errand between the shops; and the shopkeepers, the one who waits at a corner, the one at the
quay's rail and a bench's sitters (two on one bench are strangers, side by side). Each person outside knows everyone they
are with (`company`) and has one `partner`: two are each other's, and three are round (the one who talks to the last,
the last to the middle one, the middle one to the first), so that whoever is with someone is found by it from either
side and the three have one talk among them. In a bar's, a restaurant's or a cafe's room the customers come two together
as well (`people.ts`): an even number, the second of each two put where the first is (the same table, the next stool,
behind them at the counter), and where the second finds no place within 1.7 m of the first, neither is there.

#### How people answer the player

The people are a schedule: where each is at an hour is fixed, and nothing changes it. How they answer the player is the
screen's own (`game/town/peopleReact.ts`), worked out each frame from the people as they are drawn, the cars and the
local player, as what a car knocks down is. It keeps, for each person it has cause to, a small move off their schedule
and back, a turn of the body, and what they say.

- **A car.** A person in the way a moving car is going (inside the strip its body will sweep, wider when it slides, and
  less than 0.8 s ahead of its nose, at 1.2 m/s or more) throws themselves out of it, sideways, to the nearer side that
  has room: a dive, a roll and back to their feet (below). Where neither side has room for the whole dive (a wall, a
  parked car) they hop aside instead, 0.7 m clear of the strip, in 0.36 s. On their feet they turn on the driver, where
  the car has got to, and say something mean (`MEAN`), then run from the player (below). One in a
  room, behind its wall, does not; nor one who is seated.
- **The player on foot.** A person the player walks into (within 0.78 m, closing at 0.5 m/s or more) is knocked back a
  step along the player's way, leaning away, turns to them and is annoyed (`BUMPED`). Walked into again they are pushed
  further, to 1.7 m in all, and then go back. The player is stopped too, and thrown back a little (below).
- **A wall is a wall to them.** Every move a person is made to make is tried along its way a tenth of a metre at a time
  (`clearAlong`) and stops short of the first place that is in a building, a thing that stands or, in a room, its walls
  and what its design holds (`fitsInRoom`): a person is knocked up against a wall and not into it, a hop out of a car's
  way goes as far as there is room, and a dive or a fall is taken only where there is open ground for the whole of it
  and for the body lying at its end.
- **Pushed too far** (`game/town/peopleTemper.ts`). Run into at a sprint (closing at 6 m/s or more: a walk tops out at
  5.25) a person is knocked off their feet the way the player was going: onto their back if hit from the front, onto
  their front from behind, onto a side from the side, the body turned (by an eighth of a turn at the most) so the clip's
  own way is the way they are thrown. A fall is a clip played once that carries the body along the ground by the
  manifest's distances, as the dive is (`acts` in `people.json`; `ACTS`); with no room to fall they are thrown against
  the wall and stay there stunned. Back on their feet they either run from the player (11 m, round what stands in the
  way, at the `run` clip's stride) or stand their ground, which is the person's own (a hash of their key; one in a room
  always stands, and so does whoever works there). One who stands their ground is angry: turned to the player, saying
  so now and then, and shoving the player off (the `shove` clip) whenever they come within 1.35 m, until the player has
  kept 9 m away for 8 s. Whoever is with them is angry too, whether they run or not: the one or two they stand or walk with,
  and, where it happens in a shop, whoever works there, who tells the player to leave (`STAFF_ANGRY`). A person walked
  into for the third time within 45 s has, more likely than not, had enough, and is angry from then on (`provoke`, which
  any other cause may call).
- **Into the harbour** (`game/town/peopleOverboard.ts`). Where the ground a fall needs (its own way, and 0.9 m for the body
  lying at its end) is water before it is a wall, the person goes over the edge instead: knocked down by a sprint,
  diving or hopping out of a car's way, or stepped back off it by being walked into. Water is where what one would stand
  on, the made ground or a deck, is at the sea's level or under (`waterAhead`, `isWater`). They are carried to the edge,
  drop, go under, float crying for help (`IN_WATER`) with the fall's clip held still where it lies (`Mind.hold`) and the
  feet at a height of their own (`Nudge.wy`), and after 7 s sink; once they are no longer drawn they are back where their
  day has them. The splash (`splashParts.ts`) is one draw of thin instances: a ring, a column and drops.
- **Scared** (`scareAround` in `peopleTemper.ts`). Whoever is outside, on their feet and calm within 12 m of a fall into the
  water, or of someone getting out of a car's way, starts back, turns to it, and after a beat runs 14 m from the player
  and keeps away for 20 s; so does the one who got out of the car's way, once they are up. A flight takes water for a wall.
- **The player's own body** (`game/town/playerPush.ts`). The people are the screen's own and no part of the simulation,
  so a person cannot be a wall in the rules every peer runs. What stands in for it is the player's own input: each
  tick's command is shaped before it is sent (`SessionSide.command`), so the host and every replay move the player by
  the shaped command and agree. Within 0.92 m of a person the part of the wish that goes toward them is taken out, and
  nearer than 0.78 m a wish straight out of them is put in; and a throw (walking or running into someone, a shove's
  hands landing) replaces the wish with its own way for a tenth to a third of a second, with no sprint and no jump.
- **A greeting.** A person the player on foot comes within 3.4 m of, face to face or in passing, greets the detective by
  the hour of day (`greetingsAt`): 85 in 100 of those who walk and 40 in 100 of those who stand, the same ones each
  time; one who stands turns to them. Not the same person twice within a minute and a half, nor two people at once,
  and never from inside a building to a player in the street.
- **Talk.** Two who stand, sit or walk together, with the player within 8 m, say a line now and then (4.5 to 9 s apart),
  in turn, of the kind of place they are at (`CHATTER`: a bar, a cafe, a restaurant, work, a shop or the street). Of
  three, the one who talks and the one whose partner they are take the turns, and the third listens.
- **No caption comes through a wall.** A person in a building while the player is in the street says nothing that is
  read (`behindWall`, in `say`): no greeting, no talk between two of them. What the street gets of a room is its sound
  (`game/town/indoorLife.ts`): the people drawn behind a wall are taken by the unit they are in, a room of two or more
  is heard by a player on foot within 16 m of the nearest of them (whole within 5 m, louder the more people there
  are, the loudest room where there are several), as a murmur of up to five voices that say nothing
  (`game/indoorSound.ts`: each a saw through two formants, spoken in syllables scheduled a little ahead on the audio
  clock, the lot behind two low-passes that are the wall, on the world's bus with the car's voice: `game/sound.ts`).
  As it comes into earshot a closed caption says what it is at the foot of the view (`LIFE_CAPTIONS`,
  `WalkHud.setHeard`), for 4.5 s, and not again for the same room until the player has been out of its earshot 20 s.

- **A torch in the face.** A person the player's torch (see "The hand and the flashlight") is shone on is dazzled
  (`game/town/peopleDazzle.ts`): the torch is lit and the player is on foot, the person's head is inside the torch's
  cone (half of `TORCH_ANGLE`) within 9 m, with no wall or standing thing between (the same test of a place that a jump
  uses, tried every half metre along the beam), they face within 100 degrees of the player (a light on the back of a
  head dazzles nobody), and the light has been on them for a third of a second. A person in a room seen through its
  glass from the street does not react; one in a room the player is in does. At most the four nearest react at once, and
  only people within 9 m are looked at, only while the torch is lit. They stop (one who walks is held where they stood
  and walks home to their path afterwards), turn their body a little, 20 degrees off facing the player and always to their own right
  (`DAZZLE_TURN`, `SHIELD_SIDE`), and put the left hand up in front of their eyes (the clip `shield`, mixed into their
  own by the clip table's cross-fade of two clips, so it comes up in a quarter of a second and goes in under half a
  second; a model without it would take `call`, a hand at the ear, which hides nothing). The clip holds the palm 20
  degrees to the left of straight ahead, at the height of the eyes and about a quarter of a metre from them, so that
  turned so the hand is on the line from the torch to the eyes and the light does not reach them; the turn is kept on
  the player while the pose lasts, as they walk round and for one who is angry too. The right hand stays low, with the
  cup or the phone in it. They say a line, marked mean (`DAZZLED`), chosen by a hash of
  them and the moment and never one another person is saying. They hold it while the light is on them and a second
  after, lower it, look at the player for 1.3 s and go back to what they were doing. One dazzled again within six seconds
  goes straight to the pose with no wait and is ruder (`DAZZLED_AGAIN`). **Once too often:** each time the light makes
  them put the hand up counts against the player, and so does every four seconds it is then kept on them
  (`DAZZLE_KEPT`); a count is forgotten 45 s after the last. At the third they have had enough seven times in ten, and
  at the fourth or later nearly always (`DAZZLE_ENOUGH`): they are angry from then on, as one walked into once too
  often is (`provoke` in `peopleTemper.ts`, handed to `stepDazzle` by the town's part), with a word of that kind, the
  one they are with angry too, and a shove for a player who comes near. The car's headlights dazzle nobody: the beam
  is the torch's only. Nothing is on the wire: each player sees their own.

What is said is not voiced: a line is a caption over the head of the one who says it (`game/town/speech.ts` places it
on the frame's view, `hud.ts` shows it), no more than four at once, fading with distance to nothing at 26 m. The words
are `game/peopleWords.ts`, tables to be read and changed, a line chosen by a hash of who says it and how many they have
said. No clip is made for a hop or a stumble: the body is shifted, hopped, leaned and turned by its matrix as it plays
the clip it was playing (`PeopleParts.setNudge`, `writeNudged`), and what it holds goes with it.

**Each person has a look of their own on a few models** (`game/town/peopleLook.ts`). A model costs memory (its clip
table, its pictures, its mesh); a look costs twenty floats for a body drawn. A model's base-colour picture says in its
alpha, which nothing else uses, what each texel is: five times the alpha is 0 for a shoe, 1 for what is worn on the
legs, 2 for what is worn on the body and arms, 3 for skin, 4 for hair and 5 for what is never recoloured, in the order
they meet on a body, so where the picture's filtering blends two neighbours the colours blend and no third shows
between them. The manifest gives each region's mean colour (`look.regions`). The shader draws a region in the look's
colour times the texel's luminance over the region's mean, so folds, seams and wear stay; a texel brighter than the
mean counts for less than in proportion (to 1.8 times at the most), or fair hair made of dark hair and a white shirt
beside a black waistcoat would burn out. A look is a function of the person's key and of what the model's manifest says
of the person the model is (`lookOf`): colours from tables of what people of a wet northern port wear (what is worn on the body never the colour of the legs: `topFor`), each moved a
little in lightness and warmth by the person's own draws, and a breadth within six parts in a hundred of the model's, so
the same person looks the same every time and on every screen, and of 1,500 people no two look alike. A look does not
change who a model is: the skin keeps the picture's tone but for a few parts in a hundred, hair is grey or white as
often as it is at the model's age (`GREY_AT`), and a model whose hair is dark is never made fair. The town's mix of
ages and backgrounds comes from which heads there are and how often each is worn, not from repainting a face (below).
The floats ride beside the bodies' matrices as an instance attribute of the body's mesh; a model whose manifest has no
`look` is drawn as its picture is. What it does not do: two garments in one region take one colour (a waistcoat stays
darker than its shirt, but of its hue), a pattern keeps its pattern, and there are still only as many faces as models.

**A body wears one of several heads** (`game/town/peopleHeads.ts`). A body's file carries seven or eight heads of its
own sex, each a primitive of its own (material `head.<id>`, one 512 px picture, under 3,000 triangles, skinned to the
head, the neck and the upper spine), and the manifest says who each head is: a sex, a background and an age (`heads`
in `people.json`). A person wears one for good, by their key alone, so fifteen heads on six bodies are forty-five people
before a look recolours what they wear. **How often a head is worn is the town's mix of people**: the weights
(`headWeights`) make the people drawn follow the adults of the small ports of the Pacific Northwest coast (the American
Community Survey of 2020 to 2024 over sixteen port towns, weighted by their people: `GROUP_SHARE` by background,
`AGE_BANDS` by age). A background's share is split between the sexes as the bodies are where both have a head of it and
goes whole to the one sex that has one where the other has none; among the heads of one background and sex, each stands
for the ages nearest its own (the adult ages cut halfway between one head's age and the next). The few in a hundred the
survey counts as of two or more backgrounds have no head and fall to the others in proportion. The engine draws a head
only for the bodies that wear it (`SkinnedPart.own`, as the cup and the phone are): `peopleParts.ts` gives each head
bodies of its own, copies the matrix and the clip floats of each body that wears it, stander and walker, whenever those
are written, and writes that person's look beside them. A head's skin is its picture's, lightened in linear light by the same three numbers for every head (`SKIN_LIFT`: the heads' pictures hold their makers' light and came out darker and redder than skin is, so out of doors every face was dark against its coat; one correction for all keeps each head's tone against the others), and its hair is its picture's own (the look's hair
is the mean of the head's, so the recolouring draws it all but as it is), and the body's hands are drawn the head's
skin: the tone the body's skin region is multiplied by is the head's mean skin over the mean of the hands, channel by
channel (`writeLook`'s `skinOf`). The fingers have no joints (the hands are still, curled as a resting hand is, the
right one about what it holds), so a body's table of clips is 22 joints wide and not 52.

**The dive is a clip and a list of distances made together.** Each model's file holds `dive`, played once: a crouch, a
dive onto the hands, a roll over the back, a crouch on both feet and a stand that ends as `idle` begins. The clip stays
over the model's own origin; the manifest (`people.json`, read by `game/town/dive.ts`) says how long it is and how far
along its way the body has gone at each thirtieth of a second of it, and `peopleReact.ts` moves the body by those
distances from where in the world the dive began (one who walks goes on along their path only when it is over, and
catches it up at a walk). So a planted foot or hand stays where it is put: the distances are the ones the clip's feet
were made for, and changing either without the other makes them slide. The body is turned the way it dives while the
clip crouches (0.16 s), `peopleParts.ts` starts the clip the frame the dive begins and writes the body's own clip back
the frame it is over, and the dark under the body goes with it. A model without the clip slides as it stands, said
once on the console.
`globalThis.__portAshtonPeople` answers a measuring tool with who is drawn, what is being said and how far a person is moved,
and can provoke a reaction by the frame's own rules.

### Buildings from the plan

`plan.uses` (units, rooms, signs, window records) is drawn by `game/town/`, in this order for each building: the walls are cut around their openings (`buildingKit.ts` `cutWall`: a window is a hole with a reveal), each opening is filled, then the roof, the parts and the signs.

- **Fronts** (`frontGeometry.ts`). A commercial building's street wall is its units: each opening where the plan puts it (a widened one in the frame of its remodel's decade, a bricked one filled in newer brick with its lintel showing, a papered one with the paper and a corner down, a boarded one in plywood), its door where the plan puts it (recessed with returns and a step when the plan says), a bulkhead (a panel on a front of before 1960, a granite base after), pilasters between units of an old brick front, a corbelled cornice in one of four shapes by the building, the stair door, awnings (canvas in a few colours, a third faded, some torn, some only the ribs) and canopies, and the upper storeys' windows from the plan's records (some of them the vinyl of an owner's remodel).
- **Rooms** (`roomGeometry.ts`, `roomShell.ts`, `roomLight.ts`, `roomDressing.ts`, `roomKit.ts`). Behind each unit's glass the plan's room is built and lit by its own lights, baked into vertex colour. `roomLight.ts` makes a field over the room's plan (a lattice of colours, 0.75 m on the full tier): the plan's lights that are on (a tube's cool white, a pendant's and lamp's warm, neon's own colour, with a falloff and an exposure that brings the sum of a full set to one mean), a failed tube (one in about ten in a room with many tenants behind it, from the unit's record) leaving a dim patch, the day coming in through each opening (less through paper, blinds or a display) and fading with depth, a small ambient, a lamp spilling from the back room; and the furnishings' shadows on the floor. `roomShell.ts` builds the floor, ceiling and the three walls as grids of quads (about 1 m on the full tier, 2 to 5 m on the low) whose corners take the field's light (`MeshBuilder.litGrid`, glow 1: the baked light is the whole light), on the town's scanned layers where one fits (plank floors, concrete, painted plaster, panelling) tinted by the unit's own record (a vacant unit keeps its last tenant's paint, faded and stained; a seventies remodel has panelling; an old building has plank floors; the trade picks the colours), a baseboard, a wainscot or a stripe where the trade has one, and a doorway at the back (open on a lit back room or a shut door). `roomDressing.ts` hangs what each trade has on its walls (a menu board and clock in a cafe, a pegboard in a hardware store, bottles against a mirror and a lit beer sign in a tavern, a calendar and a licence in an office, a price list over the washers, rods in a tackle shop), the window's plant, the display window's goods on a low backdrop by trade, and a vacant unit's ghosts (the pale patches and brackets of shelving that came down). The furnishings (`roomGeometry.ts`) are lit by the same field at each corner: shelf runs with packages on their long faces, counters with a till, tables with chairs, booths, stools, display cases, coolers with lit fronts, washers with round doors, desks, racks, crates, a ladder, paint cans, a lift with a car. Only the faces a person outside can see are built. The low tier keeps its rooms coarse (a grid of a few quads a face, no doorway, no dressing). What stands round and on the furnishings is denser in the band too (a coat over a chair's back, a newspaper and cups on a table, clutter at a counter's street end, boxes by a tall shelf, a broom, a bucket, a hand-written sign on a stand, hours or a flyer taped inside the glass at the door's end). The back is not drawn at all: a room is seen only through its glass, so only its front is there. The lights are on to the back wall and the room is bright, but from 1.1 m behind the glass everything runs to a veil, the room's own light as one even tone, and by 2.2 m it is whole (`roomLight.ts`: `veil`, `VEIL_FROM`, `VEIL_TO`, the field's `veil` colour, laid on every lit colour by `roomKit.ts`'s `shade`). At 2.4 m (`BACKDROP_AT`) the room as drawn ends at a flat sheet (`roomBackdrop.ts`) that carries the rest of the room as a picture out of focus: a coarse lattice of colours, 0.3 m apart, painted in one-point perspective with the floor, the side walls, the ceiling and the back wall, each furnishing that stands further in as a soft block of its own colour (a shelf run's is speckled with its trade's goods) and each working lamp as a glow, laid mostly into the veil and wholly into it at its edges, on a material whose grain is magnified to a soft mottle. Between the glass and the sheet the room's air is drawn too (`roomHaze.ts`): nine see-through sheets across the room (four on the low tier), each the veil's colour and each taking a little more of what is behind it than the one before, thin at the glass and thick at the back, 58 percent in all by the sheet. They are what makes the front, the veil and the picture one thing: a floor's grain, a chair's edges and the people go by degrees with depth, and the painted sheet is met with no line. The sheets are a layer of their own (`haze`), blended and drawn before the lettering and the glass (`townParts.ts`, `HAZE_ORDER`), the furthest first; they use the glass's material, told from a pane by a seed of 2, with their colour in the floats a pane's size and tilt use (`townMaterial.ts`). Nothing has an edge on the sheet, which is what a steamed pane does to a lit room; it is there so that a room need be furnished only at its front and still read as lit and full. A furnishing wholly behind the sheet, anything on the back wall, the back wall and its doorway are not drawn; a box that stands through the sheet is drawn to it; a small furnishing takes the veil at one depth, so that two of its faces that lie over each other are one colour. **Where the renderer keeps the frame the opaque draws left, none of that is drawn and the room is read through its glass out of focus** (`townBlur.ts`; the engine's `RenderMakeLate.behind`, which the high tier has for its water and the medium and low tiers keep because the town's side says `keepsFrame`: the low tier, which has no post chain, breaks its scene's pass itself and its own line pass reads the kept depth): the room is drawn whole to its back wall with its lights on, with no veil, sheet or haze (`townGeometry`'s `through`, down to `RoomIn.through`), and each pane with a room behind it is marked (`PaneLook.through`, a seed of 4 to 5). A marked pane is an opaque draw in a layer of its own (`through`, beside the blended `glass` that the other panes keep), drawn first in the half of the frame after the break (`afterBreak`): it writes its own depth, the plane of the glass, and does not blend over the room: it reads the room from the kept frame, 28 reads of the colour over a disc whose radius is 0.45 m at the place read, by how far behind the pane that place is by the kept depth (sharp at the glass, soft from 0.25 m, as soft as it gets by 1.3 m). A read counts by how soft the place it lands on is itself, so a sharp thing at the window does not smear into the room, and a read in front of the pane's own plane (the frame, the wall) does not count. The disc is turned by another angle at each pixel and each frame, which the renderer's blending of frames in time smooths. What is read is brighter the deeper it is and takes a little haze, both by the room's own brightness; the pane then lays its film, dirt and reflection over it and writes the whole pixel, so the lettering is drawn after the glass on this tier (and stands in front of the pane's plane, which the depth now holds: the OPEN sign hung in a window keeps its box 2 cm behind the pane and has its lit lettering on the pane's face, since anything behind the plane is seen only through the pane, `shopSigns.ts`). Every pixel of a marked pane is composed from the kept frame (the glass's own code makes every one of them glass; a pixel that was not would be the kept frame's own, sharp, and hide nothing). The pane also writes, into the frame's alpha, how much of the lines behind it it hides, by how deep behind the glass the place is: none at the glass and all of them at 3.9 m (`LINE_FULL`, three times as deep as the blur is whole), eased so that little is hidden at first (`LINE_EASE`), which lightens the line all the way into the room and thins it out to its end (a line is a pixel wide; one drawn lighter is one drawn finer). **That is what tells the ink line** (the engine's `finish.lineThrough`, set in `look.ts`): the line is drawn from the depth, and the depth at a marked pane is the pane's own, so the far softening also reads the depth the first half left (the room's) and the pass's own, to find where a surface covers what the first half drew, and draws the room's edges there by what the nearest of them leaves of them: a thing at the glass keeps its full line, a thing deeper in the room has less by degrees (a counter, a shelf run and whoever stands at them keep an outline where their colour is already soft), and one at the back of the room has none, while the window's frame, the wall's edges and a person in front of the glass are not behind the pane and are drawn as before. The tier with no kept frame draws the line from the depth alone, as before. All three tiers read the room this way. The opening of a shop's door whose leaf swings is read the same way with no glass over it: it has a marked pane of its own that is nothing but the read (see "Doors": `OPEN_SEED`). The low tier differs in two things: it reads the frame 16 times a pixel, not 28 (`TAPS_LOW`), over a smaller disc (`BLUR_M_LOW`, `BLUR_MAX_PX_LOW`: its reads are wider apart), and it lifts what it reads (`ROOM_GAMMA_LOW`, `ROOM_GAIN_LOW`: that tier's kept frame is the display's colour, tone mapped, not the chain's linear one, so a lit room read from it came out darker than the other tiers' at noon and far darker at night), and it turns the disc by the pixel alone, since it has no blending of frames in time and a disc that turned every frame would shimmer; its rooms are the low tier's coarse ones (the largest few furnishings, a grid of a few quads a face, no dressing), drawn whole to the back wall. The veil, the haze sheets and the painted sheet are what a renderer with no kept frame draws (no texture arrays, `through: false`): they stay in the code, and no tier of the game draws them now. A vacant unit has no veil and no sheet: its bareness is the point, and there a furnishing whose centre is deeper than `PLAIN_FROM` (6.5 m, `roomFill.ts`) is still its big shape only; `seatsOf` gives no seat to a plain furnishing, so what is drawn and what people sit on stay one thing.
- **Hours** (`hours.ts`, `townMaterial.ts`, `people.ts`). Each unit with a tenant has opening hours from its trade's line in a table authored there (a tavern 11 to 2, a bank 9 to 17, a bakery 6 to 15; a gas station, motel, hotel, rooming house, lodge, bail bonds and self storage are always open, and so is any unit of a building that is never shut for the day), its opening and closing each moved by an hour either way by a hash of the unit's id, so that a street does not go dark in one minute. A unit the plan has shut for the day or vacant has none and stays unlit at every hour. The hours ride into the shader as one number in float 10 of every layered vertex of the unit's room (`MeshBuilder.withHours`, laid by `roomGeometry`; 0 is none, 600 always, otherwise `1 + open * 24 + close`, exact in a 16-bit float). The engine's hour of day (the console's `time`) reaches the game's render side with the view each frame (`side.wildlife.look`), and `townParts.ts` writes it to the town's materials as `townHour` when it has moved by a hundredth. Where a layered vertex has a code, the shader keeps its glow (a room's baked light) by how open the unit is, and hands the rest of the colour back to the scene's light at a share (`SHUT_LIGHT`, a little blue): a shut room is lit by the day or the night outside and not by itself, so it is dim at noon and as dark as the street's shadows at midnight (a share of its own glow would stand as bright at midnight as at noon, and brighter to the eye, since the frame's exposure follows the sky into the dark). The lights come up and go down over a sixth of an hour either side of the hour. A pane's reflected sky and its film, authored at a noon's brightness, follow the sky's own at the hour (the air's far colour over `NOON_SKY`), so a dark room's window is dark and a lit one's shows. `people.ts` gives each person their unit's hours, and `peopleParts.ts` shows only those whose unit is open at the hour (`isOpen`), worked out again on its quarter-second step and at once when the hour moves. The low tier's haze sheets keep their colour in the floats the code would use, so on that tier a shut room's haze stays lit.
- **There from both sides** (`bothSides.test.ts`, `openFaces.test.ts`). The town's materials cull back faces, so a sheet laid once is gone from behind. A board or a wall a player can go round is given a back (`Fx.back`: corners of its own, lit by their own side). A see-through sheet with a colour of its own and a thin post's face are laid with their triangles again the other way round on the same corners (`Fx.both`: no vertices; a chain-link's mesh, a fence post's end), each panel keeping its corners to itself. The room behind a shop's window draws its own side of a recessed entry (`entryBack`, `roomShell.ts`), as tall as the door's head, on every tier: the street's side (`reveal`) is not there from inside.
- **The sky a wall sees** (`skyShade.ts`, `footShade.ts`, `meshBuilder.ts`, `townMaterial.ts`). The town has no shadows and no pass that darkens a corner, so the builders work out where a wall's corner stands and the corner carries it. Each corner of a wall has two numbers in the two floats a textured corner had to spare: its height over the ground (float 10, kept under a half, a metre of it 1/256: the float is also a room's hours, which are 1 or more, and the material tells them apart by that) and its depth under its roof (float 11, which the flat ground uses for its depth rank and does not read as a code). The material turns the two into the share of the sky's light the pixel takes: 45 percent at the ground rising to all of it 0.8 m up, and the same under the roof over 0.9 m. It scales the sky's fill light (every light but the sun, at `CUSTOM_FRAGMENT_LIGHT`), its ambient light and its reflection by that share, and leaves the sun's light and the surface's own colour alone. A wall under two roof planes (a gable end) is cut along the line where they meet, so each piece's depth is one plane's. A pitched roof has an underside, which sees none of the sky, and a board along each eave and up each gable. **A nook** (the inside of an opening) takes less of the sun as well as of the sky: its corners carry a negative second float, `-(1 + k)`, `k` the share of all the light it takes, which the material applies to the sky's light, its reflection and the sun's alike. An opening's reveal (`reveal`, `buildingKit.ts`) is as light as the wall at its mouth and darkens with depth by its own lie (`nookAt`: a jamb loses up to three quarters, a head more, a sill less, half of it at a depth of 0.3 of the opening's smaller side), so a recessed entry is dark at its back and a window's reveal only a little; a door's jambs are darker at the threshold, and a recessed door's leaf and all that is on it stand in the recess's nook (`MeshBuilder.withShade`). This is in the vertex data, so every tier has it. On the ground the same contact is a see-through sheet (`footShade.ts`): a strip along every wall that has open ground before it, one dark colour covering most (`FOOT_DARK`, 0.88) at the wall and for the first 12 cm out (`FOOT_CORE`: what stands at a wall's foot, a plinth or a bulkhead, hides that much of it) and nothing about 1.1 m out, with a fan at each outer corner, its reach and depth the building's own by a roll on its id. **Where other things meet** the sheet is laid by `contactShade.ts` (a seed of 3.25, whose cover is a tight core at the crease and a long faint tail, `CONTACT_CORE`, and whose strips may fade out at their two ends): on each tread of a flight of steps along the riser over it and up the foot of each riser, on a landing or a porch's deck along the wall, on the ground along a flight's foot and out from its ends (`flightContacts`: a door's steps, a house's stoop and porch steps, and the town's public stairs), along the floor of a recessed entry at its returns and its back, and in a ring round a utility pole's foot (whose post is darker at its foot too). (the ring's twelve segments share their corners: 24 a pole). **What there are many of has a form of its own that costs few corners.** A **box** (`contactBox`, a seed of 3.35) is one quad a thing, nine corners where the ground bends under it: a corner carries its place in metres from the thing's middle and the thing's footprint, and the material works out how far a pixel is from that footprint, a rectangle with rounded corners. A side that would reach over a curb or into a building stops there. It lies under every bin, pallet, crate, drum, can, hydrant, mailbox, crab pot and sign post, under what stands at a building's or a house's walls (`buildingAttach.ts`, `seamWall.ts`) and under each piece of litter but the cigarette ends (`props/propShade.ts`: the reach is the thing's height's, 17 cm for a can on its side, 57 for a crate, 71 for a bin). A **ribbon** (`contactRibbon`, a seed of 3.45) lies along each run of fence, two corners at its ends and wherever the ground between leaves the straight line by 3 cm, and the material draws the fence's line and a spot at each post: boards and pickets have a line, a chain-link's is faint and a wire fence's is its posts alone (`FENCE_SHADE`). On a wall (`contactWall`) the box is cut round the wall's openings, so a lit room is never behind a dark sheet: it is the dark under a fire escape's landings, whose iron is also darker toward the wall (a nook). **Porches, columns and posts** have the same (`porchShade`, `columnFeet`, `standing`): the ground round a porch's deck, the deck along the house, the wall over the deck and under the porch's roof, each post on its deck (`footOn`: a sheet a centimetre over a plain face, which stops at the face's edge), portico and canopy columns, a lean-to's walls and a carport's posts, flagpoles, lamps, signs and a public stair's handrail posts. A dark is whole for a hand round a thin post, which covers its own middle. What runs down into the ground (`IN_GROUND`) takes the ground round it however it slopes; what stands on it stops at a curb. A builder whose things stand in many cells is given the sheets by place (`Sheets`). These things' own sides are darker at their foot by the walls' code (`MeshBuilder.withShade`), which costs no corner and is on every tier. A thing a car moves takes its dark along: its sheet is tagged as the thing is, its normal leans the way the thing looks, and the vertex stage finds the thing's middle from that and the corner's uv; a shoved dumpster's slides with it, and a felled thing's is gone (`KNOCK_VERTEX`). A sheet's number in float 10 stays under a half, over which the material reads a window's blinds and cuts stripes (`PANELS_MOST`). The frame's grade takes a light cover almost away: half a cover reads as a tenth darker, so a contact is 0.85 and more at its crease. The building's drawing sets the cell's sheet for the time it builds (`withContact`), so a builder deep in it lays a strip and lays nothing on the low tier, where there is no sheet. The walls' strips use the contact's cover as well. The ground under a wall may be a sidewalk, a yard or the engine's terrain, so the strip is laid over it and not cut into it: the sheets are a layer of their own (`shade`, in `townGeometry.ts`, marked by a seed of 3 in the float a pane keeps its seed in), drawn blended before the haze and the glass and a little ahead of the flat ground in depth (`townParts.ts`). The low tier has no strips. **What else stands on the ground has the same dark under it.** A parked vehicle (`props/vehicleShade.ts`) has one sheet of shared corners in the same `shade` layer, a rounded rectangle of its footprint in six rings: full under the body and falling smoothly (v from 1 to 0, so the sheet's alpha is `dark * v^2`) to nothing 0.35 to 0.7 m past the sills and bumpers, so it has no edge and no seam. Its reach and depth are its kind's and its lift's, moved by a roll on its id (a sedan 0.42 m and 0.94; a pickup 0.54 and 0.82; a work truck 0.58 and 0.78; a car on blocks wider and lighter, a derelict on flat tyres narrower and darker). The ground's height is asked at each corner (the road's crown and a slope are followed); a corner more than 35 cm off the plane under the vehicle (the end of a deck, a ditch) is held on the plane and is clear, so it never hangs over a drop; at a curb the sheet climbs the curb's face in the one ring that crosses it. It is written for what the plan parks, model or stand-in alike, with the town's geometry (about 120 vertices a vehicle, 0.5 percent of the town's vertices); a vehicle that moves would need the kind a person has. A boat trailer (`plan.props.trailers`, with or without a boat) has the same sheet (`trailerShade`) on its own footprint, with a pickup's numbers (reach 0.54 m, depth 0.8) because its bed stands high and open, and lighter for a bare one (0.5 m, 0.64). The ragged stain a vehicle always had stays under it, in the flat layer. A person (`peopleShade.ts`) is not town geometry, since people are shown and hidden by the hour and by distance and will come to walk: one draw of thin instances of one quad, a place a person shown (`ShadePlace`: where, which way they face, two half sizes, a strength) written by `peopleParts.ts` whenever it writes the set of a model (`PeopleShade.write`, a key for each writer), so a body that moves later writes its own place each frame. Its material is the walls' feet's in effect (the same colour, blended, never written to depth, drawn at `SHADE_ORDER + 0.5` among the see-through draws and `SHADE_AHEAD_UNITS` ahead of the ground in depth), with the falloff worked out in the pixel from where it is on the quad and the strength carried in the instance's data. A standing person's is 0.9 by 0.7 m across its rim and 0.62 deep at the middle (mostly under the feet and the legs), a sitter's larger. People indoors have it too: the glass is drawn after it. Like the walls' feet it is one colour at any hour (the air's fog over it makes it the night's), and the low tier has none of the three.
- **Accent colours** (`accents.ts`, used by `frontGeometry.ts`, `openingsGeometry.ts`, `shopSigns.ts`, `props/vehicleLook.ts`). The town spends colour on about a tenth of the picture and keeps the rest quiet. There are three families, each a faded paint and never a fresh primary: a faded red, a mustard and a harbour blue. Of the things that can carry one (a door, a sign's ground, an awning, the base of a shopfront, a vehicle) 28 percent do, rolled from the thing's own id; the family is its block's own three times in four, so that one family leads a block; and each use is faded a further 10 to 35 percent toward its own grey and never shown at more than 0.6 saturation. The saturated colours that were there before (canvas, sign grounds) are taken 45 percent toward grey, so that the accents are what holds colour.
- **Relief** (`windowGeometry.ts`, `frontGeometry.ts`, `buildingParts.ts`, `buildingKit.ts`). The look's ink line (`look.ts`) is found from depth: a step is drawn when it is deeper than about a hundredth of the distance it is seen from. So the parts a real building has deep are deep here. A window's opening is 24 cm deep in a wall of brick, stone, stucco or concrete and 16 cm in one of boards or sheet metal (`revealOf`), with the glass 9 cm short of its end (`glassOffOf`), and everything hung in a window or stood in a shop's window is set from the glass, so it moves with it. A sill stands 16 cm out, the lintel over an upper brick window is a block 12 cm deep, a pilaster 16 cm, the water table 12 cm, and a cornice's bands 14 to 26 cm under a cap of 34 cm (38 cm under a pitched roof, to clear the roof's edge board). A house's corner boards are 6 cm, the one at a wall's far end wrapping the corner so that two boards never share a plane, and a door's casing 6 and 7 cm. The low tier keeps its shallower windows and trim.
- **Windows and glass** (`windowGeometry.ts`, `windowDressing.ts`, `townMaterial.ts`). Glass is a quad in a separate blended layer drawn after the opaque ones (a shop's panes, where the renderer reads the frame behind its glass, are an opaque layer of their own instead: see Rooms). It reflects by direction: the eye's ray is turned off the pane's normal (the wall's, tilted by a small fixed turn each pane has, more on old glass), and above the horizon the pane shows the overcast sky (paler toward the horizon), at or below it the dark, uneven band of the street's far side; how much it reflects is a floor (more for the sky) plus Schlick's fresnel, so a shop window seen from the sidewalk shows its lit room, an upper window the sky with the room faint behind it, and glass along its length is a mirror. Grime (a band at the foot, the lower corners, streaks) is laid over it from the pane's `dirt` and own `seed` (per vertex: the pane's uv, size and tilt ride in the floats a flat vertex does not use). House and upper windows are holes with trim, a sill, glass and a shallow box behind it lit by a gradient (a lamp now and then), with the plan's treatment: curtains in folds, blinds of separate slats part way down (one end sagging, a slat bent), vertical blinds, a lit room, a dark one, boards, or broken glass; a plant or a lamp on the sill, and now and then a sheet of cardboard in a pane, a window air-conditioner or a box fan. A vacant unit's paper is sheets with seams, tape, a torn corner, faded toward the top. Every layer of a front lies on a step of depth 2.5 to 3 cm from the next (the ladder: 3, 6, 9, 12 cm out from a wall; behind the glass 2.5 cm a layer), because the depth buffer (24 bits, near 0.05 m) holds two faces apart only when they are 4 steps apart at 60 m (2 cm); `test/townWorld/depthSeparation.test.ts` fails when two faces that look the same way overlap, 0.25 m^2 or more, closer than 2 cm. House and upper windows on side and back walls are the low tier's (no trim). A wall that stands within 0.7 m of another building has no opening.
- **Signs and lettering** (`shopSigns.ts`, `signStyle.ts`, `signAtlas.ts`, `signPaint.ts`). Each `Sign` is a backing of solid geometry (board, box, post, bracket) and a face: a quad in the sign layer mapped to a rectangle of a lettering atlas (4096 wide; 2048 on low), a plan of shelf-packed rectangles each with a `SignSpec` (the plan's lines, style, decade, condition, lit, colours, a seed). The atlas is only as tall as what it holds: signs are placed while the town is built in a space as tall as the tier's atlas (2048; 1024 on low), and when every sign is placed `SignAtlas.fit` packs the same rectangles again, tallest first, into the fewest rows (a multiple of 64 texels, never more than the tier's own height; `place` never refuses, taking shelves below the space when it is full, and only if the packed rows would pass the height are the smallest faces dropped, last placed first among equals, and their quads taken out of the batches), (leaving room around a face that is drawn past its rectangle, a banner's sag, found by `reach`) and `carry` moves the UV of every sign quad (their sign layer's batches are held until then) to the packed place. The texture, its paint surface and the pixels uploaded are made at that height, after the town's geometry and before the sign batches become meshes, so no sign is drawn before its lettering; the surface and its pixels are let go when the upload is done. The renderer paints the atlas with a 2D canvas (`signPaint.ts`) in slices of the build and uploads it once; with no canvas the requests are the record. The face, weight, case, layout and colours are rolled from the sign's own seed and its style and decade (`signStyle.ts`: generic font stacks with fallbacks, never a file). Kinds: fascia, banner (sagging, a corner loose), blade on a bracket, lettering on the glass (gold leaf on an arc on an old front), paint on a wall, ghost signs, poles (the gas station's price rows), sandwich boards, OPEN, FOR LEASE, civic boards. Condition fades, peels, runs rust and dirt, kills neon letters and drops those of a box, yellows plastic and cracks or removes a panel. A lit box glows evenly, lit neon only in its tubes. Small faces (a notice, the hours plate on a door, a sticker: up to 64 texels tall) have a strip of their own at the foot of the planning space, so that they do not break the big signs' shelves; the packing then puts them with the rest. Beyond the plan's signs each unit's glass carries the hours on the door (OPEN, or CLOSED and when it is back), flyers and community notices taped crooked at the edges of the glass or onto the boards of a boarded front, and stickers by the door, painted at 2 to 2.5 times the atlas's density (`windowLife`); faces that would fall on one another each stand a step in front of the last.
- **Wear by cause** (`buildingWear.ts`). The foot of a wall is a band of its own (dirt splash and algae on the shaded side), above it a wooden wall peels on the south-west faces, masonry greens on the north ones and metal rusts in streaks; dirt runs from under the eave and in a streak under each sill (a decal in the wall's material); roofs are mossy on the north slope and rust in streaks where metal. A per-building roll scales the dirt (an owner who washed the front).
- **Parts** (`buildingParts.ts`). Houses: foundation, corner boards, steps or a porch (one in six closed in), a chimney, gutters and downspouts, a meter and conduit, a heat pump or propane tank, a lean-to or carport of another siding and roof, a patch of newer siding, a patch of new roof or a tarp weighed with tires. Flat roofs: a hatch, vents, air handlers, a fire escape on old brick blocks. By kind: a gas station's canopy and pumps, a motel's covered walkway and doors, a church's bell cote (a landmark church has a steeple instead: a tower of the church's own walls entered by a pair of doors at its foot, with louvres at the bells and a shingled spire, `buildingGeometry.ts`), a fire hall's hose tower, a portico on a bank, courthouse, lodge hall, school or hotel, a warehouse's ridge vent.
- **Tiers.** The low tier draws a unit's furnishings as the six largest simple forms (no goods, chairs or garments), windows without reveal-trim or sills or a room box, no corner boards, meters, gutters, repairs or sill streaks, and a smaller atlas (36 texels a metre). Authored, not researched: every size, colour, glow, chance and roll in these files; each says in a comment which named thing a roll stands for.

### The day, the dark and the lamps

- **The day's clock** (`client/src/game/dayClock.ts`, wired in `game.ts`). The hour of day moves on its own: the console's hour (`SessionHost.base.hour`, set by `/time`) plus the world's ticks since it was set, at `HOUR_S = 120` real seconds to a game hour (a 48 minute day), wrapped to 0 up to 24. It counts ticks (`state.tick`, which every peer shares, with the engine's `TICK_DT`), never wall-clock time, so every player sees one hour; a new console hour restarts the clock from it at the tick it is first seen. The game's half of a session (`walkSide`, made from the host) does it in `beforeSync`: only when the hour is more than a hundredth of an hour (round the circle) from `host.appliedHour` does it set that and call `renderer.setView`, which recomputes the sky.
- **Night codes** (`hours.ts`). A second band of codes above the shops' (`ALWAYS_CODE` 600), 601 to 2000, for what follows the dark: an on-step (50 of them, four minutes apart, from half an hour before dusk) and an off-step (the quarter hours from 20:00 to 02:30, and the last, dawn). `nightCode` makes one, `nightShare(code, hour)` reads it (0 by day, 1 between its times, a two minute fade each side; a pair whose off is before its on is never lit), and the shader's decode (`HOURS_CODE` in `townMaterial.ts`) is the same arithmetic from the same constants. Dusk and dawn (`DUSK_HOUR`, `DAWN_HOUR`) are where the engine's own sun (`sunAltitudeDeg`) crosses -2 degrees, and a test fails if the engine's sun moves them. The code rides in float 10 of a layered vertex, as a shop's hours do (a flat vertex's float 10 is a wire's radius or a pane's tilt); `MeshBuilder.withHours` lays it and `withGlow` gives a polygon a glow where the builder (a box, a cylinder) cannot say it. A surface with a night code and a glow under 1 is lit from within only at night (a window's cloth); one with a glow of 1 or more is a lamp's lens, dull grey glass by day.
- **Street lamps** (`sim/town/port/props/poles.ts`, `game/town/props/poleGeometry.ts`, `props/lamps.ts`). The plan puts a light on a pole at every junction of the highway, an avenue or a main street (a pole of its own where none is near), at about half of the other street junctions, and along an avenue or main street wherever the next light is over about 70 m off. Which lamp is dead (one in twelve), white (one in five of the rest) or sodium orange is the drawing's, from the pole's seed (`lampKind`), and each lamp comes on at its own step like a photocell and stays on until dawn. The highway's own poles are the world's power line (`powerLine.ts`) and carry no lights, so a stretch of highway between junctions is dark. A harbour light and a pier light shine too; a day beacon does not.
- **The light they throw** (`lampLight.ts`, `townMaterial.ts`, `townParts.ts`). `lampSites` lists every lamp (position of the lens, colour, range, strength, night code): the street lamps, the harbour's lights and each home's porch light (range 5 m). Once a frame, when the eye or the hour has moved, `fillLamps` takes the nearest `MAX_LAMPS` (24; 12 on the low tier) lit lamps to the eye, each with its strength times its `nightShare`, and fading to nothing as its distance nears the cut-off (the lesser of 130 m and the distance of the first lamp left out), so no lamp pops in or out. The list is written as uniforms (`lampP<i>`, `lampC<i>`: a vec4 each, since the material's buffer takes no array) with `townLamps` the count, and the fragment code adds to a layered surface's glow its own colour times each lamp's colour and strength, a falloff (full to a quarter of the range, then smooth to nothing) and a soft wrap of how much it faces the lamp. With no lamp lit (the day) the loop is skipped. It lights the street, the sidewalk, the pole and the walls near it; it does not light people, vehicles, trees or the engine's own ground outside the town, and it is not shadowed (a wall is lit by a lamp on its far side only through the wrap). The exposure follows the sky into the dark, so the strengths (`LAMP_GAIN`, `LENS_GLOW`, the windows' glow) were set by looking at the town at night.
- **Homes** (`windowNight.ts`). By day no home window glows from within. In the evening each occupied home lights some of its curtained and blinded windows, each with its own night code (on from half an hour before dusk to two hours after; off about the household's bedtime, 21:00 to 01:00; a few until dawn); the household decides how many (an old couple one, a family most) and the room they live in faces the street. A window that is not lit has a code that is never lit, so no covering glows at night by itself. A vacant, boarded or ruined house lights none, and nor do an office's upper windows. A home without a porch of its own has a porch light by its door (a lens with a night code, and a lamp of the list).
- **Shop signs** (`shopSigns.ts`). A lit sign follows its unit's hours: an OPEN sign only while the unit is open; another lit sign while it is open and, for about half the shops, one to three hours after it shuts if that is in the evening, never in the small hours; a trade that never shuts keeps its sign on; a unit that is shut for the day has none. The sign layer's vertices are flat, so its material (`townSurfaceCode(low, true)`) decodes the same hours on them, and not the blinds' stripes.
- **The dark night** (`look.ts`). The night's grade is a third of what it was, so an unlit street is barely read and the town is dark away from its lamps. The grade darkens everything, a lit window with the rest, so the town's glows are multiplied back by `litGainAt` and stay as bright as they were tuned; a glow with no hours code (paper in a vacant shop's glass, an office's blinds) fades with the daylight (`DAY_GLOW_CODE`) and so is not seen at night.
- **The harbour's lights** (`sim/town/port/harbour.ts`, `game/town/harbourGeometry.ts`, `props/lamps.ts`). Besides the headland light, the day beacon and the longest pier's light, the plan gives the port the lamps a small working port has, as more kinds of `Light` drawn last by the harbour's stream: a lamp on a post at the edge of every pier and the wharf every 18 to 26 m (alternating or one side, and one at the head), a taller post along the quay's apron every 28 to 40 m, a low dock light at the head of each gangway and every 12 to 18 m along the main float, two to four flood masts (14 to 18 m) at the terminal's yard edges looking in (one if it stands idle), and one or two yard lights by a running mill's log pond. A light carries its post, a direction and a drawn seed, from which the drawing decides which are dead (one in ten, never a flood), which are the old orange-yellow and which white, and each one's own step near dusk (`workLook`). A flood reaches 45 m and is strong, a float light 6 m and dim. Every one that works is in `lampSites` and lights the decks, floats, quay, sheds and hulls (the sea is the engine's and takes no lamp's light). About one working boat in four has a lit cabin until its crew's bedtime. The props stage runs after the harbour and keeps a box clear round every light (`keep:harbour`); it cannot see the harbour's lamps against its own street lamps the other way, so a quay lamp is only kept off the streets and the piers, not 15 m from a street lamp.
- **A lit shop lights its sidewalk** (`props/lamps.ts`, `lampLight.ts`). For each open unit with a room the street can look into, `lampSites` adds a lamp 0.5 m outside the glass at the middle of its windows, 2.3 m up, reaching 8 m: cool white, warm for a tavern, a restaurant or a lodging. It carries the unit's hours (`Lamp.hours`) beside the dusk-to-dawn night code, and its share is the unit's `openShare` times `nightShare`, so it is on only while the unit is open and it is dark; a vacant or shut unit has none. `fillLamps` filters on that whole share, so the no-pop rule holds: the list keeps the nearest lit lamps and each fades to nothing at the cut-off.

### Faces the depth buffer cannot tell apart

The depth buffer is 24 bits with the near plane at 0.05 m, so a step of depth is z * z / (0.05 * 2^24) metres at a distance z (1.1 mm at 30 m, 4.3 mm at 60 m, 12 mm at 100 m, 27 mm at 150 m). Two faces that look the same way and overlap flicker as the camera moves unless they are held apart: **2 cm** (four steps at 60 m) for what is within reach of the street, **2.5 cm** above 4 m over the ground or the sea (more than one step to 145 m). Layers on a wall stand on a ladder from the wall's face: 3, 6, 9 and 12 cm (2.5 cm a layer behind glass); a sign's lettering is 3.5 cm in front of its board; a board's front is 3 cm behind the face on it and clear of any other face on the wall (`stepOff` in `shopSigns.ts`, which every sign's face, board front and banner goes through). Where two volumes meet (a box against a wall) one is sunk into the other, or the hidden face is not drawn (a quay's face stops under its cap; a run of fence along a building's wall is not drawn; a patch of paved ground is cut out under the buildings, so a room's floor is not drawn over by ground the flat layer pulls forward). What is dropped at random (a ruin's rubble, the hatch, vents and air handlers of a flat roof) is tried again clear of what is there, and given up after a few draws. `MeshBuilder.finish` leaves out a triangle that repeats one already laid with the same look, and the corners nothing uses.

`test/townWorld/depthSeparation.test.ts` holds the whole town to this (`nearPlanes.ts` finds the pairs: faces grouped over a 3 m grid, their planes compared where they overlap along the normal; `townFaces.ts` builds the town and joins pairs into patches of 25 cm^2 or more). The town's materials cull back faces (none is `doubleSided`), so faces that look opposite ways are no pair. Two flat faces of one colour are not counted (they cannot be told apart). Nothing is left: every count is 0 on five seeds on the full tier and one on the low. **The flat ground is ordered by rank, not by millimetres.** The flat layer is drawn a fixed number of depth steps ahead of the terrain (`ahead`, `townParts.ts`), which is nothing between two flat faces. Each flat vertex carries a depth rank (`RANK` in `groundSurfaces.ts`; float 11 of the vertex's plugin data), and the flat material's vertex stage draws a vertex of rank r `RANK_UNITS` * r (6 * r) steps further ahead (`townMaterial.ts`): steps of depth, so the order holds at every distance (a step is z * z / (0.05 * 2^24) m at a distance z), with no mesh and no draw added. Base surfaces are rank 0; marks, cuts, seams, cracks and paint are 1 to 5; the dark under a vehicle 7; shoulders tucked under the asphalt -1. `Surface.lay` cuts a mark off the marks of its rank (the first laid keeps its ground), so no two overlap at one rank. That step is the same number of depth units at every distance, so a flat face is pulled forward by about 1.4e-4 * z^2 metres (1.4 cm at 10 m, 13 cm at 30 m, 1.4 m at 100 m): a solid face that lies within 2.45 cm of the flat ground is held apart by the finder, and one that lies 2.5 to 5 cm over it is covered by the flat ground beyond about 100 to 200 m. The wall faces of a building (the trim, plates, frames, stickers and signs) are held 2.45 cm apart by a ledger (`faceLedger.ts`) that moves a face laid over another's place a step (3 cm) out. **Paint on a standing face is ordered by rank too, and lies flush.** A wall's tone (the dark lower third, patches, a ghost sign's rows), the streak under a sill, a patch of siding, a painted sign, the marks on a foundation and the moss on a roof have no thickness, so they are not laid off their face on the ladder: each lies 2 mm a rank off the face it is painted on (`paint.ts`, `PAINT_STEP`), with no step of depth for the line the ink effect draws to outline, which would read as a board fixed to the wall. A painted face carries its rank of paint in the alpha of its vertices' colour (`Fx.paint`; 1 for everything that is not paint, `1 - rank / PAINT_RANKS` for rank 1 to 15, 16 ranks; the town opts in to no vertex alpha, so nothing else reads it), and the vertex stage of every town material that is not the flat ground's draws a vertex `PAINT_UNITS` (2) steps per rank further ahead (`PAINT_CODE`, `townMaterial.ts`: the same form and sign as `RANK_CODE`, with `K = PAINT_UNITS * PAINT_RANKS / 2^24` on `1 - color.a`), which is nothing for rank 0. Two steps are 2.4 cm at 100 m, under the 6 cm that trim stands proud of its wall, so a rank-1 sheet is never drawn through trim. The ranks run outward from the face: the wall's tone 1, a sill's streak 2, a patch of siding 3, a painted or ghost sign 4 (its lettering is in the one face of the atlas, and a sign painted over another is one rank above it); on a foundation the pours and a skirt's dark 1, the lines (courses, cracks, the vent, a skirt's boards) 2, algae 3 and mud 4; on a roof the first patch of moss 1 and the second 2. A sheet of paint is no face of the ledger: it neither notes itself nor is pushed out by one, and it is left out where a face of the ledger already stands over its place (`PROBE` in `wallTone.ts`) as a real thing is. A painted sign over a board on the wall (the plywood over a window) lies on that board, 2 mm a rank off the board's own face (`faceUnder`, `faceLedger.ts`). What stands off a wall as a thing stays as it was (a sheet of plywood nailed over a repair, plywood over a window, boards, trim, sign boxes, the crawl-space hatch). The finder reads a face's rank of paint from its alpha, and two faces of the standing layers whose ranks of paint differ are held apart by the rank and are not a pair; two of one rank that overlap are, so no two sheets of one rank overlap (a sheet looks for the room it takes before it is laid).

### How the town is collided with

The engine's colliders are axis-aligned boxes and the old plat's grid is turned, so `townConstrain` (`sim/town/solid.ts`, the
rules' `constrain`, which runs on every machine after a player's move) collides a hull of 0.4 m radius in plan with each
building's exact oriented rectangle: out along the direction of least penetration (a corner pushes along the line from the
corner, a centre inside is taken out by the nearest side), the velocity's part into the wall removed so a walker slides, a fixed
eight passes for two walls meeting. A grid of 16 m cells, built once per world seed, names the few buildings near a place. A
building is a column from the ground to the sky; nothing reads the player's height. Buildings of no lot (the piers and the sheds
on piles) are not solid.

### How the steps are walked

The steps at the buildings' doors, the houses' porches, the loading docks and the public stairs are sized and placed by the simulation
(`sim/town/steps/entries.ts`, with the heights a building stands at in `levels.ts` and the plan of a wall's openings by its `profile.ts`), and the
drawing lays what it answers: what is seen is what is walked on, and a change to a flight is one change. `steps/field.ts` makes them ground for a
person on foot. Each is a **stand**, a rectangle on a wall's frame whose top is a line out from the wall: level on a landing, a deck or a dock, and
down a flight a slope along the treads' lips, so a walker neither hops nor catches at a riser and stands within a riser of the tread that is drawn;
past the lowest tread it runs on into the ground. Beside a side no more than 0.25 m high a skirt runs down to the land; a higher side is a wall to a
hull whose feet are under it (`constrainSteps`, which `sim.ts` calls before `townConstrain`, so the buildings have the last word), and a hull over a
stand may walk off its edge and fall. A porch's rail, a closed-in porch, a church's steeple and a public stair's handrails are walls of their own (no
handrail where it lies over another street). `world.ground` is the ground with the steps (`sim/footGround.ts`); **the car's is without them**
(`world.carGround`, which `sim.ts` hands the car's rules), so no car climbs a house's steps, and a car still passes over what it passed over.
The stands of a building are worked out when a walker first comes within a cell of 8 m of them and kept; they are a pure function of the seed, so
every peer has the same, and `STEP_TUNABLES` is in the level id. A public stair's treads follow the land, each as long as the ground under it keeps
within a step's rise. Not walked on: fire escapes, and the tsunami refuge's stair (a single steep slab to a platform railed all round), which is solid.
The town's people walk on the ground without the steps. `test/townWorld/steps.test.ts` walks every flight of three towns with the game's own rules.

### Where the player starts

The plan's `spawn` is on the street side of the municipal building's door, 2 m out, facing away from the building (`port/landmarks.ts`).
`townStart(worldSeed)` (`start.ts`) is that place in world coordinates, the site's anchor plus the spawn, with its yaw. The
session's `startOf`, the world's worker and the rules' spawn all name it, so every peer agrees with nothing exchanged, and the
rules search out from it for the first place a hull stands free. The map page (`client/town.html`, `client/src/townMap/`; see
`AGENTS.md`) draws plans and a contact sheet of consecutive seeds in development, and is not part of the build.

### The railroad and the power line

The railroad's main line runs the whole coast, beside the highway on its seaward side (`rail.ts`: the highway's centre less `RAIL_OFFSET`, 16 m), and the power line runs beside the highway on its inland side. Neither begins or ends at the town: the town's own tracks leave the main line, and its streets cross it.

- **The bed** (`railGround.ts`, composed into the place's `shapeD` after the town's ground). The engine lays the highway's corridor over a place's ground within 30 m of its centre, which takes in the line, so the bed answers `staged + k (g - staged)`, `g` the grade line and `k` the bed's weight: the corridor's own weight then cancels and the ground the engine draws is `(1 - k) N + k g`. The bench is exactly the highway's grade line for that z (`RAIL_BENCH_HALF` 2.75 m either side, flat across, the grade line's slope along), falling or rising to the land over a bank whose width grows with how far the grade line stands from the land (2 m on level ground, up to 30 m, cubic ease), so a cut or a fill is never needlessly steep. The gradient is exact (tested against finite differences) and a sample farther than `RAIL_REACH` (33 m) of the line returns the town's answer as the same object after one comparison. Measured on ten seeds along 6 km: the bench differs from the grade line by under 4e-15 m; the shaping stage costs 0.07 us far from the line (as before), and 0.16 us on and beside it against 0.05 to 0.07 before, of a whole terrain sample of 1.2 us.
- **The sea** (`railSpans.ts`). Where the ground at the line's centre, as the engine would leave it with no railroad, is under 0.4 m, a run of such points (merged across gaps under 24 m) is a span, cached in chunks of 256 m so a terrain sample does not scan the coast: a causeway (the bench as fill, drawn with riprap) where it is under 2.5 m deep and 60 m long, otherwise a trestle (the ground is left, the bed's weight is taken away over 10 m at each end, and the track is carried on a deck: `railDeck.ts` makes the deck floor, like the harbour's, and holds a walker inboard of its guard rails). The natural coast does not reach the line: over 400 seeds that plan a town, along 18 km of coast each, the lowest ground at the line is 1.5 m, so no causeway or trestle stands on it; both are tested with spans laid by hand.
- **Nothing grows on it** (`railClearing.ts`, composed into the place's `featureMask`). Trees are shut within the corridor's 5 m and a tree's jitter of 3.5 m (a trunk stands up to that far from its cell's centre), opening over 3 m; ground cover within the corridor and 1.5 m, opening over 2 m; loose rock and driftwood as trees (a rock's cell is wider).
- **The track drawn** (`railGeometry.ts`, `railParts.ts`). Cells of 128 m along z, each a pure function of the seed and the cell's index, in three levels: the full cell (ballast with sloped sides and a skirt into the bench, gravel shoulders, ties every 0.55 m as boxes, rails with foot, web and head, crossings, trestles, poles with crossarms and wires), the plain one (no ties, 16 m cuts) and the far one (a ballast strip and poles, 32 m cuts). A rail's head is 0.36 m over the bench, its gauge 1.435 m, so a spur can meet it. `railParts.ts` is a part of the renderer's side that `townParts.ts` makes: each frame it wants every cell within 4300 m of the camera (the fog is 4000 m in clear weather) at the level its distance gives (full within 260 m, plain within 1300 m, with 60 m of room before a level changes), begins a job of the engine's scheduler for each (one owner a cell, at most four begun at once, nearest first, held for the engine's streamed upload budget), culls by the view's planes as the town does, and releases cells past 4700 m. At the town's start that is about 68 cells, 88 meshes, 67 thousand vertices and 33 thousand triangles (the town's own is 80 batches, 210 thousand vertices, 105 thousand triangles); the slowest cell takes under 2 ms to make.
- **Crossings** (`railCrossings.ts`). The plan finds them once (`plan.rail.crossings`, where each street and road out meets the line, a way meeting it at under about six degrees included) and `crossingsFor(plan, seed, anchor)` is that list in the world, put on the line's own centre at the plan's z: a panel carries the roadway over the rails flush with their heads on ramps either side, crossbucks stand on posts on the right of each approach, and a stop line crosses the lane that comes to the line. What is drawn is what the plan names (a test holds the two to each other for forty seeds).
- **The town's spur** (`railSpur.ts`, `spurGeometry.ts`). The plan's spur (`plan.rail.spurs`) in the world with the heights of its bed: the main line's grade line at its start, easing (over 45 m, or 40 m for each metre the made ground stands off it 100 m on) to the made ground's height along the track, held to 3.5 percent and smoothed; it ends where the bed would stand more than 2 m off the ground, and it stands on the made ground (a strip of the plane, 6 m held and 24 m of fall, laid along it in the cover, so the tideflat is level under the track). It is drawn in the town's batches as track with the main line's cross section (its ballast with a deeper skirt, ties, rails with foot, web and head at the gauge, the rail's top `RAIL_TOP` over the bed), a switch stand at the turnout, where its curve takes it off the main line (they are one track at the start, the same bed height), and a trestle (`trestleOver`, the main line's) over each stretch that crosses open water, off the fill and off the harbour's decks. A trestle's deck is ground a player walks on, `TRESTLE_TOP` over the bed at the apron's level, the top rising from the bed over 3 m at each end, with its guard rails holding a hull inboard (`spurTrestleTopAt`, `constrainTrestle`, the same mechanism as the main line's). The main line's bench and bank are laid over the town's made ground, and blocks keep clear of the bank.
- **The power line** (`powerLine.ts`). Poles every 45 m (nudged by a hash of their index) at 9 m inland of the highway's centre, moved along the line to the nearest place clear of any street's roadway; each carries a crossarm with three insulators and three wires to the next pole, as sagging ribbons. Structures only.

### Known limits

- One kind of town (the large port) and one site, at the engine's cove. The recipe structure is there for others; none is written.
- The names (the town's, the streets', the founder's, the hotel's, the mill's) are authored placeholders in ordinary English, Scots, Scandinavian and Spanish-looking words, not sourced. The building mixes and their shares are authored, and so is the order of uses along the working waterfront (lumber docks and warehouses, the terminal, the wharf street and depot, warehouses, then the canneries and the rough dock end): the research found no source for either. The history's dates and shares follow the research on Washington ports; the rest of the numbers are authored.
- The harbour is plan data and structures: boats do not move or bob, no lamp is lit, bollards, fenders, ladders and boats are not solid, a gangway is not a ramp the rules know beyond its floor, and the depth under a boat is estimated from the shore alone, so a sea stack can stand under one now and then. The mill's pond sits on the coast's shallow flats, where the logs lie near the bottom. The boat names, colours, slip classes, the yard's items and the share of terminals idle are authored, not sourced.
- No lamps and no interiors: buildings are shells, and a door is drawn, not opened. Barricades, bumpers, headstones and tanks are drawn, not walls; a fence holds a walker and a slow car and gives way to a fast one ("What gives way").
- The made ground holds the highway's grade line and the quay's height, so its relief is modest on the flats and rolls on the hill; its edge, where it meets the coast's own hill, fades over 160 m. A building 60 m wide on the hill's grade spans up to 4.5 m of height. The ground is still graded to a plane (4 to 8 percent on the hill) under the town: the land decides where the blocks are, within 4.5 m of the plane, and not the ground's shape under them.
- Between the highway's edge and the main line's bench the ground dips by up to half a metre (the ditch of a real line) where the highway's grade line stands over the made ground; inside the town a street crossing the line has its roadway carried over it on the crossing's panel, and the strips drape over the dip. Where the grade line stands tens of metres over the ground (a highway on a headland) the bank is steep and blocks keep 50 m off.
- A stair is judged on the coast's own ground, and the made ground under the town is graded to a plane, so in the world a stair stands on gentler ground than it was judged on (its flight is drawn at the world's heights, between its ends, and is short where the grading has flattened the slope); none is judged on the quay's fill. A few street tiles beside a rocky shore are steeper than the 8 m grid shows.
- The buildable rule's height test is 0.5 m (the coast's own flats are 0 to 2 m, and the made ground lifts them). The land is judged on the coast's own ground read at 8 m, so a stretch narrower than that is not seen. The spur crosses the cove's head from one quay end to the next shore strip over water for up to 180 m (a trestle, not drawn as one). The outlying buildings' reasons and kinds, the budget's numbers, the cost of a cell and the bay's ranges are authored, not sourced.
- Yards have few trees: a trunk keeps 3.5 m from a building, and a tree stands up to 5 m from its cell's centre, so only a yard's open middle bears one. 
- A road along the shore's flats is planned but no tested seed has room for one; the destinations are crude and stand on the ground as it is, not graded.
- The railroad: on the coast's cliffs the line, 16 m seaward of the highway and at its grade line, sometimes stands on a ledge over the land's own steep face (a fill of 9 m at the worst of ten seeds along 6 km), where the bank saturates and a wall of the land's own steepness shows; the line is drawn level across, with ties and rails that do not follow a bank. A crossing's panel spans the whole right of way and is flat shaded (no joints), its crossbucks are two boards on a post with no lights or bells, and a tie is a box that does not tilt with the grade (under 2 cm). A trestle and a causeway are built and tested but the natural coast has none. The power line's poles are straight and unlit.
- No Native places or people are generated, by decision, until they can come from the nations' own sources; no name in the generator is a Native word.
- Junctions: signals are none and no small triangular island is made at a sharp crossing (a planter closes a leg); a ramp has no flared sides; the text on a blade is capitals from a 5 by 7 pixel face, the suffix as ST, AVE or HWY; a crossing of streets within 26 degrees is not drawn as a junction but as the lesser street held back along the other's roadway, its legs closed with planters; the surface of a junction on a hillside follows the ground and so tilts with it, where WSDOT would hold 2.1 percent across a stop-controlled crossing; the highway's crosswalks lie on the town's paving of the highway at the lift of the streets' marks (`highwayGeometry.ts`). What the research found none of is authored and said in `junctions.ts`: how two crowns meet, the gutter pan, inlets, old corners' radii, how far short of a crosswalk the centre line stops, alley widths.
- The ground: the sidewalk's slabs are planes between four corners, so on a hillside of over 6 percent across a 3 m sidewalk a slab stands a few centimetres off the ground's curve in its middle; the curb's top is drawn flat at the lots' level while the walking's ramp is 30 cm, so a person on a curb's top stands up to a few centimetres under it; the lawn near a sidewalk's back edge is cut 0 to 5 cm lower than the lot (invisible under grass) and the walker walks on its level; paved blocks (the core's concrete, the dock's gravel) are tiles of 8 m with a tint, dirt and moss each and a crack or two, not slab by slab; a sidewalk's tree-root heave follows the lot's yard kind (mossy and brush yards), not the engine's actual trunks; a street has no gutter pan or crown beyond the cut and the ground's own fall; the dark overlay's patches are the shader's noise, not painted stains.
- Props: on the low tier the vehicles are generic shapes of their type, lofted coarsely (about 700 vertices a car), so a close look shows facets (the full tier draws real models, see "Parked vehicles as models"); a code-built vehicle is drawn level on the plane of the ground under its four ends, so on a steep street its wheels can stand a few centimetres off it; the grass the engine grows is not cleared under a prop, so blades can show through a trailer or a derelict; the additions an owner made to a house (a lean-to, a carport) are drawn by `buildingParts.ts` and not known to the plan, so yard props keep 3.6 m from a house wall; piers have gear only along their edges and no vehicles but the apron's; the wires cross no street and end at a line's last pole.
- The town is an unreleased generator: `TOWN_GEN` is 26, and its digests are replaced when it changes until a first release.

## The car

One car can be driven: a sedan that stands at the curb of the street nearest the municipal building's door. `carStart(seed)`
(`client/src/sim/car/start.ts`) finds it, a pure function of the world's seed like the town's start: the nearest street
of kind main, street or avenue to the plan's spawn, then the first place along it, at 0, +6.5, -6.5, +13 m and so on to
78 m either way, where the car's three circles touch no building and no prop and its footprint stays a hull's radius from the spawn. The car lies 1.2 m inside the curb on the
spawn's side with the curb on its right; if no place is free it stands at the spawn's foot on the street's centre line.
The world holds the cars in `state.cars` (`createWalkWorld` makes one, with id 1), and the wire, the rules and the
drawing all take a list, though the game has one.

The code is `client/src/sim/car/` (the simulation, which every machine computes alike and which the rules of
`AGENTS.md`'s "The simulation's rules" hold), `client/src/game/car/` (what is drawn, heard and shown), and the car's
lines in `sim.ts`, `net.ts`, `game.ts`, `hud.ts` and `townParts.ts`.

### The engine's hook, and why the car runs everywhere

The car rides on the engine's `Rules.move` (`sim/tick.ts`): a game's own move for a player, which the engine calls first
for every player and every command, and which, when it answers true, stands in for the walking step, the `constrain` and
the lakes' walls. The engine's tick also lets a game say a player is `held` (it takes its command's look and moves no
further) and gives the host a `hostStep` after every player has moved. The car needs an engine that has `Rules.move`.

`carMove` (`sim/car/rules.ts`) is that move. For a player who is seated it drives the car from the command if the player
holds seat 0, and puts every seated player at their seat; for anyone else it answers false and the player walks. Because
the engine runs a player's move on the host, on a client's own predicted copy of its player and in a client's replay of
the commands the host has not yet acknowledged, the car's step runs there too. A joined player's driving is therefore
predicted at once and replayed on a correction, never waited for from the host; this is why `driveCar` is a pure
function of the world's seed and the car, and why nothing under `sim/car/` reads a clock, a random number or a
collection's order. `carHostStep` and `carPressed` run on the host alone.

A host tick that has no fresh command from a joined driver passes the engine's standing command (one with the sequence
number of the last one taken), and the car steps on it as a walker does, on the driver's last controls. The car records that it did: `owed`, a count from 0 to `OWED_MAX` (6, a tenth of a
second) of steps taken in advance. The command that comes late is fresh, and while the car is owed a step it only sets the
controls and pays one back, without stepping again. So a driver's N commands step the car N times however the ticks fell,
and the host's car and the client's prediction come to the same place. A client's replay of its unacknowledged commands
swallows the same steps, because `owed` is part of the car it is corrected to. Once the car is owed `OWED_MAX` steps a
silent driver's car is braked (the handbrake, no throttle) instead of repeating the last controls, so a driver whose tab has gone to
the background leaves a car that comes to rest and stays there; when commands come again, at most `OWED_MAX` are swallowed
and then the car answers. A new driver, or none, owes nothing.

### The state and the ride

A `Car` (`sim/car/types.ts`) holds its place on the wheels' plane (`x`, `y`, `z`), its heading as a unit vector (`hx`,
`hz`), its velocity as its speed along the heading and its slip to the right of it, its turn rate (`yaw`, radians a
second, positive to the right), the steering as a tangent, the controls last taken (`throttle`, `turn`, `handbrake` and
`boost` and `horn`), its drivetrain's record (the gear, 0 for reverse and 1 to 3; `rpm`, the engine's revolutions a minute; and
`shift`, the ticks left of a gear change), its lights, the steps it owes (`owed`, above) and four seats holding a
player's id or 0. Seat 0 is the driver's (front left), 1 the front right, 2 and 3 the rear. The turn rate is the one
thing about the heading's motion the car keeps besides its velocity: the step reads it back each tick. The gear and the
change's ticks are read back by the next tick's gearbox. `rpm` is worked out afresh each tick from the speed, the gear and
the controls and nothing reads it back but the gauges and the sound, but it is on the wire so that a screen that draws
another driver's car shows the engine as the host has it.

The command's controls are the keyboard's: `moveZ` is the throttle (W forward, S brake and reverse), `moveX` the turn,
the jump bit (Space) the handbrake, the sprint bit `boost`, which is Sport (the pedal to the floor, and each gear held: see "Drive and Sport"), and bit 64 (`HORN_BIT`) `horn`, the
horn held. Like the lamp bit, the horn bit comes from a seated driver only. `CarControls` holds the five.

A player carries a `Ride` beside the engine's record (`Walker` is the engine's `PlayerCore` with a `ride`): the car's
id, a seat and a phase, which is on foot, getting in, seated or getting out, with the ticks that phase has left. A
player getting in or out is held still (`carHeld`); a seated player is put at the seat's place every tick, 0.5 m over
the wheels' plane.

### The step

`stepCar` (`sim/car/step.ts`) is one tick of the car on its own, reading no world: the ground arrives as a `CarEnv` (the
grip under each axle and their mean, the traction the driven wheels have, the rolling resistance, the drag of soft
ground, how much more the right wheels are held back than the left, and the slope along the heading). The heading is a
unit vector turned by adding its right-hand perpendicular times the turn rate and making it a unit vector again, so there
is no trigonometry and no angle is held. The car's velocity is its own: a turn of the heading leaves it where it
pointed, and it is taken apart again along the new heading and across it.

**Along the heading** the car is pulled by its drivetrain (`sim/car/engine.ts`) and held back by its brakes, the air
(`AIR_DRAG` times the speed squared), the ground's rolling resistance and soft drag, and, with the throttle shut, the
engine. Nothing caps the speed by the ground: off the road the car goes as fast as the pull and the resistance leave it.
The drivetrain is a V8, a torque converter and a three-speed automatic, with the numbers of a 1980 Chevrolet Caprice with
the 5.0 litre V8 (155 hp at 4,000 rpm, 240 lb-ft at 1,600, about 3,680 lb with a driver, gears 2.52, 1.52 and 1.00, an
axle of 2.41). `drivetrain` is one tick of it:

- The engine's torque at full throttle is a table by revolutions (`TORQUE_RPM`, `TORQUE_NM`), straight between its
  points. The engine's revolutions are not kept: they are the stall speed the pedal asks for (from `IDLE_RPM`, 650, to
  `STALL_RPM`, 1,900) while the gearbox turns slower than that, and a little over the gearbox (`CONVERTER_SLIP`) once it
  has caught up. While the gearbox is slower than 0.85 of the engine the converter multiplies the torque, by 0.8 more at
  rest. The pull is the torque times the pedal, the gear and the axle, over the driven tyres' radius and the car's mass
  (a little more in a low gear, for the wheels and shafts that are spun up too).
- The pedal is the throttle. Without `boost` it is `NORMAL_THROTTLE`, 85 percent of it, and the gearbox changes up early:
  at 1,800 revolutions of the gearbox with no throttle, rising to 2,700 at all of it, and down below 900 rising to 1,900.
  With `boost` it is all of the throttle, each gear is held to 4,700 (in the red, which begins at `RED_RPM`, 4,500) and
  the box kicks down to the lowest gear that would turn under 3,800.
- The gearbox decides by the revolutions the wheels would turn it at, never by the engine's own, so spinning wheels change
  no gear. A change takes `SHIFT_TICKS` (21) and the pull is `SHIFT_PULL`, 0.3, of itself while it lasts. The gear and the
  ticks left are all the drivetrain keeps (`car.gear`, `car.shift`), so a client's replay needs nothing more than the
  car's record.
- The driven (rear) tyres put down no more than `tractionLimit`: the ground's traction for their share of the weight, and
  what the pull itself moves back onto them. What the engine pulls beyond that is wheelspin: with `boost` the car keeps
  `SPIN_HOLD` (0.9) of the limit and the engine runs up toward the red line; without it the driver eases off, the car
  gets the whole limit and the engine shows 0.4 of the spin (`NORMAL_SPIN`). A climb is held on the engine's pull, not
  the tyres', so ground the engine can climb is climbed whatever it is made of.

The pull is eased to nothing over the last `SPEED_EASE` (2 m/s) below `FULL_SPEED`, 30 m/s, which is the one limit on
speed, everywhere; a car over it, which only a hill can make it, is brought back at `GOVERNOR` (6 m/s^2). The brake takes
`BRAKE_HOLD` (0.975) of what the ground's traction allows, with 0.7 of it at the front wheels (`BRAKE_FRONT`) and no
anti-lock; a car at rest in reverse gathers 5 m/s^2 to 6 m/s; with the throttle shut the engine holds the car back at
0.7 m/s^2 in first gear and less in a higher one, by its ratio; the handbrake locks the rear wheels, which slow the car by
the traction on their share of the weight. The slope along the heading adds `GRAVITY * slope`; a slope steeper than the
climb limit (0.45) only slows a car that is moving forward, and a car at rest with no throttle stays at rest.

With the pedal down on pavement the car reaches 30 mph in 4.4 s and 60 mph in 11.6 s (the real car's road test: 10.9 s,
Car and Driver, 1980) and 29.5 m/s in 15 s, with one gear change at about 26.8 m/s, in the red at 4,700 rpm. Without it,
5.1 s, 17.8 s and 25 s, with changes at about 15.4 and 25.5 m/s and 2,200 rpm in third at 30 m/s. From 30 m/s the
car stops in about 59 m on pavement, 88 m on gravel and 118 m on open ground.

**The steering.** The driver's turn input sets a target for the front wheels, the lock `STEER_LOCK` (a tangent, 0.625)
divided by one plus the square of the speed over the ground (the slip counted in) over 14 m/s; the wheels turn to it at
2.2 per second and return to centre at 3.5. The lock is narrowed by how fast the car travels, sliding or not, so a slide
that turns the car's speed sideways opens no lock. The steering helps, as a keyboard driver's hands cannot: above 3 m/s
forward, and with the handbrake off, the front wheels are turned toward where the car is going by 1.2 times the slide's
tangent (the slip over the speed; `COUNTER_STEER`), less 0.3 of the car's turn rate once the slide is a fifth of a
tangent (`COUNTER_YAW`, `COUNTER_SLIDE`), by no more than a tangent of 0.625, and the wheels turn at up to 6 per second
while they have it (`COUNTER_RATE`). This is what lets go of a slide when the wheel is let go, and keeps one when the
turn is held.

**Sideways** the car has two axles and a turn rate. Each axle's tyres push against their own sideways slip: gently while
they grip, most at a slip of about 7 degrees (`PEAK_SLIP`, a tangent, reached later on loose ground by up to `PEAK_LOOSE`
more), and less once they slide, down to `SLIDE_GRIP`, 0.85, of the most, at the rate `SLIDE_FADE`. A slide, once begun,
is easier to keep than it was to start. The front tyres' slip is measured from where the steered wheels point, which is
what turns the car; the two axles' pushes, ahead of and behind the car's centre of mass, turn its nose. The weight on
each axle is the front's and rear's share at rest (`REAR_SHARE`, 0.45 on the rear) moved by what the tyres do along the
heading, by `CG_HEIGHT` over the wheelbase: the pull moves it back, the brakes forward, and neither axle is left with
less than `LOAD_LEAST` (0.15) of it. Each axle holds the car by its share of the weight times the grip of the ground
under its own wheels, less what its tyres are already spending along the heading. From that one rule come the things a
driver can do:

- **The car pushes wide.** The rear holds `REAR_BIAS` (1.2) of what its weight alone gives it, so the front gives way
  first. At full lock the car pushes wide with a slide under 6 degrees and is steady, with a circle of about 18 m at
  10 m/s, 59 m at 20 and 111 m at 30 on pavement (25, 78 and 149 m on gravel).
- **Braking has no anti-lock.** Braked as hard as it goes, the front wheels lock and keep `FRONT_LOCKED` (0.25) of their
  sideways hold, so the car pushes nearly straight on with the wheel turned and turns again when the brake is eased; the
  braked rear keeps at least `REAR_BRAKED` (0.6). Lifting off the throttle in a turn steps the tail out very little.
- **The handbrake locks the rear.** The rear holds `HANDBRAKE_GRIP` (0.4) of its sideways grip. Pulled for 0.7 s at full
  lock and then everything let go, on pavement, at 15 m/s the slide peaks at about 30 degrees and the car is straight a
  second later; at 25 m/s it peaks at about 60 degrees and takes nearly 3 s; at 30 m/s it spins. On gravel and open
  ground the same pull gives 15 to 30 degrees at any speed and is caught. Held for 1.5 s it spins the car on any ground.
  The throw grows with speed; at 8 m/s the pull is a tight turn with hardly any slide.
- **Power spins the rear.** With the pedal down a spinning rear keeps `SPIN_SIDE` (0.55) of its hold, and a driver without
  `boost` spends no more than `NORMAL_USE` (0.5) of the rear's grip on the pull, so without the pedal the car only
  pushes wide on every surface. With the pedal down at full lock from 15 m/s the car holds a slide of 12 to 18 degrees
  on gravel; on open ground it grows to about 45 degrees in 3 s; on pavement a 155 hp engine cannot break the rear loose
  except from a near standstill.
- **Uneven ground pulls the car.** Ground that holds the right wheels back more than the left (`env.pull`: the rolling
  resistance and the soft drag at the car's speed, wheel by wheel) turns the car toward the softer side while it moves.

Under `CRAWL` (3 m/s) a tyre's slip is taken over that speed, so the car is steady at a walk and at rest; a car at rest
along its heading, with under `REST_SLIP` sideways and `REST_YAW` of turn, is at rest altogether. The sideways motion is
worked out in two steps a tick.

### What is under a wheel

`surfaceAt(seed, x, z)` (`sim/car/surface.ts`) answers paved, gravel, tracks or open for a place; the first match wins.
A deck of the harbour is paved; so is the highway's bed (`ROAD_BED_HALF` of its centre). Within half a street's roadway
of its centre line the ground is paved, or gravel for an alley (paved wins where the two meet), and a stair or a rail is
no road. Within half the width of a road out, it is the surface of the nearer end of that road's segment. Inside a paved
ground polygon it is gravel on the dock end, the mill's site and the industrial flats and paved elsewhere. Anything else
is open ground. A grid of 16 m cells over the streets, roads and polygons, made once per world seed, names what is near
a place, so a lookup reads one cell.

What a surface gives the car (`tuning.ts`), each a number to turn:

| Surface | Grip, sideways (m/s^2) | Traction, along (m/s^2) | Rolling resistance (m/s^2) | Soft drag (per second) |
|---|---|---|---|---|
| paved | 7.6 | 7.8 | 0.15 | 0 |
| gravel | 5.4 | 5.4 | 0.3 | 0.004 |
| two wheel tracks | 4.9 | 4.9 | 0.5 | 0.037 |
| open ground | 3.9 | 3.9 | 0.8 | 0.041 |

`carEnv` (`sim/car/body.ts`) reads the surface under each of the four wheels. The grip is the mean of the two front
wheels' and of the two rear wheels' (`front`, `rear`: each axle holds with the ground under its own wheels) and of all
four; the traction, the rolling resistance and the soft drag are the means of the four, and the difference between the
right wheels' resistance and the left's, at the car's speed, is the pull to one side. These, with the engine's pull and
the air, and not a cap, set how fast the car goes off the road: it settles, without and with the pedal down, at 30 and 30
m/s on gravel, about 21 and 26 on wheel tracks and about 15 and 19 on open ground. The wheels' surfaces also drive the
tyre noise and what is drawn of the ground's roughness and of the wheels' marks.

### What stops the car

The footprint is three circles of 0.92 m along the car's axis, at -1.58, 0 and +1.58 m (`sim/car/body.ts`). `driveCar`
is one whole tick: the environment, `stepCar`, then each circle is moved out of everything solid, up to four passes. The
town's buildings and props are pushed out of by `constrainCircle` (`sim/town/solid.ts`), which reads every grid cell the
circle reaches and so meets what a circle wider than a walker's hull overlaps; the forest's boxes that stand as walls
(its trees) are pushed out of as boxes, and the harbour's rails and the railroad's trestle guard rails hold the car as
they hold a walker, each circle at its own radius (`constrainRails` and `constrainTrestle` take the hull's radius, which is
the walker's by default), so the body stops at a rail and the outer wheels stay on the deck. A push moves the whole car, takes the part of its velocity that points into the wall and halves its turn rate (`yaw`), so a car held against a wall is not left turning. A box whose
top is no more than 0.35 m over the ground at the circle is driven over, and so is one that begins above the car's roof.

Two rules undo the tick whole: a move that leaves a wheel deeper in water than `WADE` (0.3 m) and deeper than the
deepest wheel was where the tick began, and a move on to ground steeper than the climb limit along the heading, in
either direction, and steeper than where the tick began. The car is then put back as the tick found it, at rest, so a
car somewhere it should not be can always move toward gentler ground or shallower water. The car's height is the mean of
its wheels' ground. Walkers are pushed out of every car's footprint (`constrainByCars`, a rotated rectangle) first, and then
the town's own `constrain` (the props, then the walls) puts them out of whatever they were pushed into, as props are
pushed out before walls: a walker pinned by a moving car against a wall ends the tick outside the wall. A car is not
stopped by a walker.

### What gives way

Some of what stands in the town is not a wall to the car: a fence's panels, at speed (below), the signs at the junctions (STOP, DEAD END, PAVEMENT ENDS and
the street-name blades, but not the sign on a planter), a sidewalk's trash cans that stand, its newspaper boxes, its
sign posts and its benches, the wheeled carts that stand, the drums, the stacks of pallets, and the mailboxes, on a
post or in a cluster. `knockablesFor(seed)` (`sim/town/knockables.ts`) lists them for a town, each a point in the world
with a radius (0.1 to 0.34 m) or, for the long ones (a bench, a stack of pallets, a cluster of mailboxes), the oriented
box the props' solids hold of it, and a place in the list that is its id, in a fixed order (the signs, then the
furniture, the bins and the mailboxes, each in the plan's order, then the fences' panels after every other), with a grid of 16 m cells over them. Where the
junctions' signs stand is one list, `junctionSigns` (`sim/town/junctionSigns.ts`), that the drawing builds each sign
from and the knockables are read from, so the two cannot disagree. A hydrant, a planter, a dumpster, a parked vehicle,
a utility pole and everything larger stop the car as before, and so does a fence under 7 m/s.

The car is not pushed out of one. The carts, drums, pallets, benches, mailboxes and fence panels are boxes of the props' solids, which
a walker is still held out of; the car's own grid of solids (`carPropSolids`, `propSolid.ts`) leaves them out. On the
tick the car's body (its rectangle, against a round thing's circle or a long thing's box) comes to touch one it did not
touch as the tick began, and the car is going 0.5 m/s or more over the ground, it is slowed (`knockCar`,
`sim/car/knock.ts`, the last thing `driveCar` does before it stands the car on the ground): it keeps a share of its
speed and loses a little more, along its heading and across it alike, so a hit throws its line no way but back.

| What | Share of the speed taken | And then (m/s) |
|---|---|---|
| a bench | 0.18 | 0.9 |
| a cluster of mailboxes | 0.15 | 0.8 |
| a stack of pallets | 0.14 | 0.7 |
| a junction's sign | 0.12 | 0.6 |
| a sidewalk's sign post, a newspaper box, a drum | 0.10 | 0.5 |
| a mailbox on a post | 0.08 | 0.4 |
| a trash can | 0.06 | 0.3 |
| a wheeled cart | 0.05 | 0.25 |
| a panel of fence | 0.25 | 1.2 |

The rule keeps nothing. The hit is read from the car as the tick found it and as the tick leaves it, so `driveCar` is
still a pure function of the world's seed and the car, the same on the host, in a client's prediction and in its
replay, and nothing was added to the wire. What it does not keep is whether the thing still stands: a car that comes
back over what it knocked down is slowed again.

**Fences.** A fence's panel is a knockable of kind `fence` (`fencePanels` in `knockables.ts`: one for each panel of the mesh's own division of a run, 2.4 m, 3 m for wire). At `FENCE_BREAK` (7 m/s) or more over the ground, or while one of the car's circles already stands in a panel, the car goes through: `breaking` in `settleCircle` (`sim/car/body.ts`) skips `constrainFences` and the car is slowed by a quarter of its speed and 1.2 m/s on the tick its body first touches the panel. Under that speed and outside a panel the panel is a wall (`constrainFences`, `insideFences` in `sim/town/propSolid.ts`). The rule keeps nothing: whether a panel stands is not in the world, so a car that comes back over a felled panel's line at speed is slowed again, and a slow car meets a wall there. The panel is drawn falling across its own line, away from the car, and lies 45 s (`LIE_SECONDS`, `knocked.ts`) before it stands again. The dark at a fence's foot is a sheet of its own and is not laid over; the fragment stage takes it away under a panel as the panel falls and gives it back as it stands (`fenceFadeCode` in `townMaterial.ts`, in the fence ribbon's own arm: the moved things' uniforms are read there too, a panel's move marked in `knockD<i>.z`, and only while something is moved). A person on foot is held by a fence, felled or not. A panel's box is as wide as what is drawn for it (`panelFits` in `props/fenceGeometry.ts`: a board panel that leans or is down, a post that leans, a wire fence's post leaning along the run), so all of it falls together; where a leaning board panel meets another fence at a corner, the corner's pieces that stand in its wider box go with it. A gate has no knockable and stops no car: the screen keeps its own list (`knockedDrawn.ts`: the simulation's knockables, then the leaves of the gates that are drawn, `props/fenceGates.ts`), and a car's body that touches a leaf lays it down as a panel is, its two posts left standing.

That the thing lies down is the drawing's (`game/town/knocked.ts`), worked out each frame on each screen from the cars
as they are drawn: a thing a moving car's body touches goes down away from the car (along its velocity, turned outward
by the side of the car it was met on), tipping over its own edge in 0.42 s (a long thing over whichever of its edges is
toward the fall), lies for 12 s (a fence panel 45 s), and stands back up over 0.9 s, but not while a car is on it. No more than eight are
down at once; one more, and the one that has lain longest stands at once. A hit is heard as a thud, louder the faster
the car (`side.ts`).

### What is struck

A building, a dumpster and a parked vehicle stop the car as they always did, and the simulation keeps nothing of the
blow. What is left to see is the drawing's (`game/town/struck.ts`), worked out each frame on each screen as what is
knocked down is. A car that loses more speed over the ground than its brakes could take (22 m/s^2), while one of its
three circles is within 0.15 m of a solid's face that it was moving into, has struck it; a stop that is drawn over two
frames or three is added up and lands once, as hard as the whole of it, and under 0.6 m/s lost is no blow.

- **A mark.** Where the car touched, 0.55 m over the ground its wheels stand on and 3 cm off the face, a mark of damage
  is left: a dark bruise with pale cracks running out of it, the pale scrape of the bumper across it and a scatter of
  pale chips, 0.9 m across for the least blow to 1.8 m for 8 m/s lost. It lasts 25 s and then closes up over 1.5 s; no
  more than sixteen show at once. The marks are one small see-through mesh drawn as thin instances
  (`game/town/damageParts.ts`), each laid flat on the face that was struck.
- **A shove.** A dumpster or a parked vehicle is also moved: slid the way the car was going, 2 cm for each m/s lost, no
  more than 12 cm in a blow and 30 cm in all, and rocked, leaning away from the blow by up to 4 degrees and back, dying
  out in about a second. It stays where it was pushed for 25 s and is then eased back over 2 s to where the world has
  it, since the simulation's box of it never moved. The marks on it move with it. No more than four are shoved at once.

### How the town's batches move

The things that give way, the dumpsters and the parked vehicles that are built as geometry are part of the town's
batches, which are not rebuilt. As a door's leaf is, each is laid with a tag in its vertices' colour alpha (`withKnock`,
`KNOCK_ALPHA` 0.05, between a leaf's and the least a rank of paint has), and the town's vertex stage (`KNOCK_VERTEX`,
`townMaterial.ts`) moves a tagged vertex that stands in a moved thing's box: it is turned about the horizontal line
through the edge the thing leans over, at the ground, and then slid, by uniforms the frame writes (`writeKnocked`: up to
twelve things, a knocked one's fall or a shoved one's rock and slide). `knockMatrix` is the same arithmetic as a matrix,
for what the stage does not draw: a parked vehicle that is a model is drawn moved by its own instance matrix
(`VehicleParts.moved`), and a mark on a shoved thing is carried by it.

### Seats, doors, getting in and out

A door is the place 0.5 m outside the body beside a seat (`sim/car/seats.ts`); a walker within 1.2 m of one can use it.
Getting in takes the driver's seat if it is empty, else the seat of the door used, else nothing, and needs the car under
2 m/s over the ground, along its heading and sliding across it (`LEAVE_SPEED`, `slowForDoors`), and the walker's feet within 1 m (`DOOR_HEIGHT`) of the car's wheels' plane, so no one gets in from
under a pier the car stands on, and no one gets in beside a moving car and is carried off from the door (`boardSeat`; the
line at the door reads the same function, so it offers a seat only where a press would take one). Getting in takes 60
ticks, getting out 36. Getting out needs the car under 2 m/s and a free place to stand at the seat's own door or the one
across: clear of buildings, props, cars and rails, in no more than wading water, and on ground within 0.6 m (`RAIL_JOIN`,
the decks' own join) of the car's height, so a car beside a railed deck edge puts its rider out on the deck, or keeps
them seated, and never on the ground metres below.

The host alone decides these (`carPressed`, `carHostStep`, from the engine's `pressed` and `hostStep`). A press of the
interact bit on foot at a door takes the seat that tick, so two players cannot share one; the countdown, the completion
of getting in, the placing of a walker at the door, the emptying of a seat whose player has left the game and the car
with no driver (held at rest by the handbrake) are the host's, and so are the lamps (the lamp bit from the driver flips
the car's lights) and the command that brings the car back. If a player leaving finds the car moving again or no place
to stand, they stay seated.

### The wire

`net.ts` is the game's `NetGame`, at wire version `WALK_PROTOCOL` 7. A snapshot is a header (the message type, the tick,
the last input taken and the count of players, 10 bytes), the players (31 bytes each: the engine's id, place, velocity,
look and grounded flag, then the ride: a car's id, a seat, a phase and its ticks, then the room: its id, a phase and its ticks, see "Walking into a building"), a count of cars and the cars (39
bytes each, at these offsets: the id 0, the place 1 to 12, the heading as two 16-bit integers 13 to 16, the speed and the
slip 17 to 20, the steer 21 to 22, the throttle 23 and the turn 24 as bytes, a flags byte 25 (the handbrake in bit 0, the
lights in bit 1, the gear in bits 2 and 3, `boost` in bit 4 and `horn` in bit 5), the four seats 26 to 33, the steps the car owes 34, the engine's
revolutions in steps of 25 in one byte 35, the turn rate as a signed 16-bit integer scaled by 4,096 at 36 to 37, and the
ticks left of a gear change 38). Headings are made unit vectors again after they are read.

The host's snapshot is the truth the client is corrected to: `correct` sets the local player's ride and replaces every
car of the predicted world with the snapshot's, and the client's replay of its unacknowledged commands then drives the
car as the host did. A snapshot comes from another machine, so a read checks what it takes in (`decodeWalkSnapshot`):
the length must be exact, a ride's phase must be one of the four, a rider must name a car and one of four seats, and no
two riders may hold one seat, a car's heading must not be zero, the steps it owes must not pass `OWED_MAX` and the ticks
of its gear change must not pass `SHIFT_TICKS`; a snapshot that fails throws. A rider whose car the snapshot does not hold is on foot. For
drawing, `blend` blends the cars between two snapshots (the place, and the heading made a unit vector again), and `view`
gives the car the local player drives from the predicted world, every other car from the blended pair, and puts a
passenger at their seat in the car as it is drawn.

### How it is drawn

`client/src/game/car/carParts.ts` draws the real sedan (`vehicle.sedan_a`, the parked sedans' own file and material) on
every tier, including the low tier whose parked vehicles are code-built. Each role of the model is a mesh of thin
instances rewritten every frame, up to four cars. The engine's loader puts a mirror of x on a model's root, which leaves
the sedan's nose at the tail, so the car is drawn from the model's vertices turned half a circle about its up
(`halfTurnAboutY`, `carPose.ts`); the manifest's wheel places hold after it. The `tyre` mesh is cut into four wheels by
the manifest's wheel centres (`splitWheels`), so each rolls with the speed and the front pair turns with the steering.
The body is stood on the plane fitted through the drawn ground under its four wheels and raised by whatever the worst
wheel is sunk under it. The simulation's car is rigid, and the body that is drawn rides on springs over it
(`bodySway.ts`): how the car's velocity changed since the last frame is the acceleration the body felt, whose part
along the heading pitches it (the nose dips under the brake, 2.3 degrees at 9 m/s^2, and lifts under the engine) and
whose part across rolls it (out of a turn, 4.3 degrees at the pavement's grip), and the rise and fall of the wheels'
height carries it up and down after them, slower back up than down. Off the pavement the body is shaken as well, by a nod,
a rock and a ride that come from where the car is (so the same stretch shakes it the same way, and a faster car is shaken
quicker), as large as the surface is rough (`ROUGH`: none on pavement, 0.3 on gravel, 0.7 on wheel tracks, 1 on open
ground) and the car is quick, up to 8 m/s. The roll and the pitch are underdamped, so a car
that stops short nods once; a change of velocity too sudden to be the tyres' (over 22 m/s^2) is a hit, and throws the
body toward what it struck. Only the body's meshes are moved: the wheels and the dark patch stay on the ground, and
nothing the rules read changes. The car the local player drives is drawn `alpha` of the way between the last two ticks, as the
eye is, so car and camera move as one; a car further than a jump from its last place is not blended. A dark patch of the
ground's under the car is a see-through mesh drawn where the town's own dark at the walls' feet is. A model that does
not load leaves no car drawn and one warning, and the camera follows all the same.

### The camera

While the local player is in the car (getting in, seated or getting out) the eye is `stepChase` (`chaseCamera.ts`): a
chase view 3.25 m behind and 1.95 m over the car at rest, aimed 1.5 m over it, on a point that trails the car at a rate
and snaps to it where the car jumps. The mouse looks around it; after two seconds without the mouse it eases back behind
the car. The camera eases between the walker's eye and the chase over how far the player is
into the seat, which follows the ride's countdown at a bounded rate, so getting in and out is a smooth move and a
refused leave eases back.

"Behind" is behind where the car is going, part of the way. In a slide the velocity points to one side of the nose, and
the camera comes round toward it by 0.55 of that angle, so the car is seen turned in the frame and the road it slides
along stays ahead. A car that has backed for 0.7 s is followed from its nose, looking the way it goes, until it goes
forward or has stood for 0.6 s. C, held, turns the view half a circle at once. The speed over the ground, as a share of
the fastest the car goes (`CHASE_FAST`, the lesser of the pavement's top speed and `FULL_SPEED`) and eased over about
half a second, widens the lens by up to 0.15 rad and stands the camera up to 0.7 m further back. A fall in speed too
sudden for the brakes (over 22 m/s^2) is a hit and shakes the view for about half a second.

It is stopped short of what it would pass through: a building, a prop's box that is at least 0.6 m across, another car,
and the drawn ground (a sample of the sweep under the ground, with 0.1 m to spare, is blocked, so a crest between the
camera and the car pulls it in; and it stays 0.4 m over the ground where it stands). It goes in at once and comes back out at 4 m/s, and never nearer than 1.5 m to
the aim point.

V switches the cinematic view on and off for a seated player (`cineCamera.ts`, `viewKeys.ts`): a run of shots cut from
one to the next, with the chase stepped under it so the view comes back to a camera already behind the car. A roadside
camera stands still ahead of the car (12 m and 1.5 s of its travel, to 60 m), beside its line, low or at head height or
on a pole, turns to follow it and holds it at one size by its lens (0.3 rad while it is far, to 1 as it passes), until
the car is 26 m past, out of sight for 0.3 s, or 7 s are up. Between roadside shots come one fixed low beside a front
wheel looking forward, one from above and behind (which stands only where no building is in the way), and one ahead of
the car looking back; a car that stands is turned round slowly; and where nothing else stands, a low shot behind the
car, drawn in as the chase is. Every shot reads the chase's own `blocked`, so none stands in a building, a vehicle or
the ground and none looks at the car through one. The run is drawn from the count of cuts, so it is the same for the
same drive. The keys are the screen's own and no part of the command the simulation is sent: they are read only while
the pointer is locked to the game and not typed into a field, and a touch player has neither.

### The hand and the flashlight

On foot, F (and a touch player's lamp button) switches a torch, and the player sees their own right hand hold it up at the
lower right of the view. The sim has no lamp for a walker (`carPressed` flips the car's lights from the driver's seat and
does nothing else), and nobody else sees a walker's torch, so the switch is the screen's own and not on the wire:
`game/hand/handSwitch.ts` holds it (read by `side.lampOn` for the page's button and by the renderer part's `lampOn`),
and F flips it from the keyboard itself (`game/hand/torchKey.ts`, as the view's keys are: a key-down that is not a repeat,
while play has the controls, the key is not being typed into a field and the player is on foot), because the command's
lamp bit is a level the sampler raises for anything that asks and is the car's switch too; a touch player's lamp button
still arrives as the bit, which `side.command` reads for a touch screen only. Nothing else flips it. In a car F is the
car's, as it was, and the torch is left as it was.

- **The models** (`game/hand/handModels.ts`; `tools/models/buildHands.py` writes them, `previewHands.py` draws them): the arms are real models, `client/assets/models/hand.right.glb`
  (the right forearm and hand in a black leather sleeve and fingerless glove, gripping a 24 cm tactical torch, four fingers wrapped round the knurled grip and the thumb along it toward the
  head, which stands clear of the fist) and `hand.left.glb` (the left forearm and hand in the same sleeve and glove, a loose half fist, with a watch on the wrist: a black case, a glass over a
  plain black screen, and a brown leather strap of our own, two bands round the sleeve that meet underneath under a keeper), with `hands.json`, their manifest. Each is a static mesh: the
  source's skin is baked in the build (the fingers and the wrist posed, by linear blend skinning), and a file is a few parts, a part a material, told apart by its name (`arm`, `torch`,
  `torch_glass`; `arm`, `watch_case`, `watch_back`, `watch_glass`, `watch_screen`, `strap`). The right file's frame is the torch's (origin at the middle of the lens, +z the way it points, +y up as
  held); the left's has its origin at the screen's middle, +z out of the screen, +y toward twelve and the fingers toward +x (`RIGHT_FRAME`, `LEFT_FRAME`); both are right handed, and the loader
  mirrors x. The sleeve is cut at its natural end and carried on as one closed tube on the forearm's own line (`forearm_cut`: where, which way, how far), because the model's arms are short and ended in view on a narrow window: the right run-on is 45 cm; the left sleeve comes toward the eye and is cut 4 cm from its elbow and capped at once, so that none of it reaches the near plane. The watch is sized from the wrist: its case is 0.68 of the sleeve's width where it sits in the file, which is 4/5 of the arm's width as the eye sees it (the case stands nearer the eye), about a 56 mm case; the lit circle is 0.88 of the case, and the strap's bands follow the case. `hands.json` gives the numbers the game places things by: the lens, the axis and the torch's length, the
  screen's four corners and diameter, and the sleeves' cut ends. Textures are KTX2 (`KHR_texture_basisu`, as the vehicles': a byte a texel on the GPU): a 1024 colour map and 512 normal and
  occlusion-roughness-metal maps for the arms and for the torch, and a 128 normal tile of the arms' own for the strap's grain. The arms' three maps are the same bytes in both files, so with
  `shareTextures` (`modelTextureOptions`) they are one GPU texture each between them. Fetched on the first F (1.57 MB) and the first G (0.86 MB, of which the arms' maps, 0.50 MB, are fetched
  again and not held twice); 4.2 MB of GPU texture with every mip level for both arms and the torch, and about 1.5 MB of geometry (22,500 vertices, 26,500 triangles in all); three draws for the hand and torch
  (the glass is drawn only while the lamp is on) and six for the left arm. `client/test/hand/armModels.ts` reads the files for the tests.
- **The pose** (`handPose.ts`, pure): the hand is down, out of the view, with the lamp off; it rises over 0.25 s to the
  hold and lowers over 0.2 s, straight up from and down to 0.55 m below it (the same depth and place across the screen,
  so it drops out of the bottom of the view and is under it on any window from 4:3 to 21:9, and is not drawn at all
  then). The hold is worked out from the window's aspect: the lens (the head's front, the file's origin) 0.58 m ahead of the eye (the arm is held out ahead of the body), at 68 percent across and 72 percent down the screen. The arm is drawn `handScaleFor()` times life size about the lens (`HAND_SCALE` 1.2; the right forearm just behind the wrist is about 1.4 times the left arm's width on the screen, and the test asks for 0.9). The torch points straight along the camera's z axis (`DRAWN_YAW` and `DRAWN_PITCH` 0: its forward part is 1.0, the test asks for at least 0.99) and is 1.5 times as thick as the catalogue's (`TORCH_GIRTH`). The grip is the owner's reference's (`reference.png`; `match-reference.png` of the previewer draws our hand beside it from a camera that reproduces the reference's view, `MATCH_VIEW` in `previewHands.py`): the wrist is straight (`GRIP.cock` 0: the hand's line is within 2 degrees of the forearm's), and it is the barrel that crosses the hand, diagonally, `GRIP_OBLIQUE` 45 degrees from the knuckle line, so 46 degrees from the forearm's line (the reference's is about 48; the test asks for 8 degrees of it). Each finger is turned that way at its knuckle (all four stacked, no gaps) and the per-finger solver (`fit_finger`: the three curl angles that bring the finger's segments onto the barrel's surface) curls it round the barrel; the thumb lies along the barrel toward the head. The hand is turned about the barrel by `HOLD_ROLL` (-2.4 rad) so that it is under the torch and to its outer right on the screen (the tests ask that most of the hand's area near the barrel lies below its middle and right of it: about 83 and 77 percent) and the forearm leaves through the right edge, in line with the hand; the barrel shows 10.6 percent of the view's height ahead of the fist (the test asks for 5), the head's rim 9.9 percent across, and the fingers' near-side tips show below the barrel as in the reference. `hands.json` gives the lens and the axis it ends with, which the lamp, the dazzle and the beam's aim start from (`lensOffset`, `holdLens`); it is 0, 0 now, as a turn past about 30 degrees cannot be gripped cleanly. The head is no farther left than 52 percent across and no higher than 50 percent down, nothing is above 46 percent down or left of 48 percent across, and the forearm leaves through the bottom right
  (`client/test/hand/handScreen.test.ts`). The torch and hand are turned -2.4 rad about the torch's axis (`HOLD_ROLL`; the owner turned the hand 30 degrees clockwise from -0.75), and it has two axes: the beam's (`aimAngles`: from the lens, below and right of the eye, through the middle of the view `AIM_DISTANCE` (8 m) ahead and `AIM_DROP` below it, because a beam level at eye height never meets the ground, so the light goes where the player looks) and the one it is drawn along (straight ahead). The beam
  leaves the lens's place along the first, and is not scaled; the torch's glass is part of its file and faces along the
  second, and glows (its plugin adds a warm white and makes it opaque) while the lamp is on. The arms' motion grows continuously with the ground speed (`gaitFor`, smoothed in time so that it fades in and settles when the player stops): at a run the torch arm bobs twice as high as at a walk, sways sideways with each stride (the watch arm the other way, in counter-phase), pumps a little forward and back and is carried lower, and the part a run adds is scaled by the view-bob setting (`HandInput.bob`, the setting as a share of its tuned strength; at 0 the beam keeps its resting aim). The arm is one rigid body: the arm, hand, sleeve, torch and its glass are placed by one transform every frame, and the arm turns about its elbow (`ELBOW`, low and behind) by the turn lag, the stride's swing and the breath's drift, so the hand is carried round the elbow as the end of an arm is; the beam's axis is the resting aim held fixed in the torch's own frame (`aimLocal`, `beamAxis`), so it is carried by the same basis (the tests: the torch's points stay fixed to the hand's to 0.1 mm and the beam to the torch's axis to 0.1 degree over a walk and a run), and the pool on the ground moves with the hand: it drifts about 3 cm at 8 m standing, sways about 0.4 m at a walk and 1.1 m at a sprint, and settles back to the resting aim when the player stops; the dazzle and the rooms' flash term read the same torch record. All of it is view only. A walking bob follows the ground speed, a slow breath sways it when still, it lags a quick turn on a spring by 4
  degrees at most, sits lower and steadier when sprinting, rises a little when the view looks steeply down, is drawn in toward
  the eye by a wall ahead (a probe along the view with the town's own test of a place; none in a room), and is never nearer the
  eye than 14 cm. It is hidden while seated, getting in or out and under the dark screen at a door. Both arms are drawn with a
  shift toward the eye in the depth buffer (`HAND_AHEAD_UNITS`, the engine's `ahead` plugin: 0.4 of the
  buffer's range, so no arm is sunk into a wall that the player stands against); the retract above stays as well, and setting
  the units to 0 takes the shift off.
- **The left arm and the watch** (`hand.left.glb`, `watchPose.ts`, `watchParts.ts`, `watchSeen.ts`): G raises the map on the
  player's left wrist, as the torch rises on F. The lit screen is a circle 48 mm across (0.88 of the case) in the glass: black in the mesh, and the page draws the map
  onto it, by `WATCH_SEEN.quad`, which each frame holds the four corners of the square that bounds the circle (`hands.json`'s `screen_corners`, projected by `watchQuad`), in the view (x across
  0 to 1, y down 0 to 1; top left, top right, bottom right, bottom left as the wearer reads it). The arm is drawn `ARM_SCALE` (1.4) times life size and low in the bottom left corner of the view (the lit circle's middle at about 22 percent across and 85 percent down), so that the circle is 16 to 17.5 percent of the view's
  height across its longest way; the screen is at about 22 percent across and 85 percent down, the face within 15 degrees of facing the eye and the top edge within 12 degrees of level, the forearm
  coming in from the lower left and the hand continuing in line with it, a loose half fist with the back of the hand to the eye, ending at about 43 percent across (48 on a window of aspect 1.2). The
  pose's forearm axis and roll are stood on the mesh's axes by `watchMeshBasis` (the file's x runs to the fingers, which the mirror makes the mesh's -x). It rises from below in 0.3 s and drops in
  0.25 s, bobs and lags as the right arm does, and is not drawn in a car. On a view taller than it is wide (a phone held upright) the framing is not a share of the width, which would put most of the face past the left edge: the circle's middle is held `WATCH_TALL` (0.18) of the view's height from the left edge at half as wide as tall and narrower, rising to the square view's 22 percent, so that the whole face stands in the bottom left corner just right of the touch layer's lamp and map buttons. G flips it (`watchKey.ts`: a key-down that is not a repeat, the pointer locked, not aimed at a field, on foot and in a car); M stays the mute.
  The console's `watch on|off` raises and lowers it.
- **How the arms are lit.** The engine's own lighting does it, as it does the people's and the vehicles': each part keeps the loader's PBR material (the file's maps) with the town's air, the
  street lamps near the player (`peopleLampPlugin`, whose uniforms `townParts.ts` writes with the lamps the town's surfaces take) and the depth shift, so an arm is lit by the day, dark at night, and
  takes the street's lamps. The torch's lamp is behind the lens's plane for the hand that holds it, outside its cone, so it does not light its holder; the rooms' own-lit surfaces take the beam from `FLASH_CODE`. In a
  room the engine's light is the outdoor day's, not the room's: nothing darkens the arms there (the old arm-level scaling went with the code-built arms).
- **The meshes** (`handParts.ts`, `handModels.ts`) are loaded and made once, when the torch is first switched on (the first F, or `hand on`; the left arm on the first G), or before that, in play and never on the title page, once the town has stood `AHEAD_AFTER` (20 s) with nothing waited for, the torch's arm and then the watch's (`armLoad.ts`): the file is fetched, and the arm
  is raised when its parts are ready (a file that does not load is said so once on the console and its arm is not drawn). They are placed each frame from the
  camera's pose and the hand's by the meshes' own position and rotation, in the opaque draws with the depth buffer, never in the ink line's mask or the rain's cover.
- **Joining without a stall** (`armJoin.ts`). Once the world is in, the engine's scene makes the pipelines of whatever joins it at once, in the frame that lists it (`syncPipelines`). The arms bring two and three that nothing
  else has, and the first F and the first G each stalled on them. The scene's passes are let wait while an arm joins: its parts join one at a time, their pipelines are compiled off the page's thread, and the arm is handed on, still
  hidden, when they are in. Anything else that joins in play with a material of its own has the same cost and can join the same way.
- **The models that join late** (`town/lateJoin.ts`): the parked cars, the car that is driven and the people are asked for once the town stands, and on some loads they land after the world is in. From then until the last has joined, the
  scene's passes wait for their pipelines (the switch is held by the property itself: the library lists what joins between two frames). A model is shown, and its stand-in let go, only when its meshes are in the scene's
  draw list and their pipelines are in, or after `JOIN_WAIT_MS`. Made at once, some sixty pipelines held the browser's GPU thread for up to 8 s (a GPU trace on a rig, 2026-12-03). A vehicle model's own measurements are
  uniforms (`vehicleUniforms`), never written into its shader: a role's shader is one for every model.
- **While the arm loads** (`createWarmUp`, `handLight.ts`) the torch is a dim light with two soft dips every 1.6 s (none with reduced motion), and it gives way as the hand comes up. It never shows where the arm was ready.
- **The light.** The engine's one lamp, while the player is on foot with the torch on, is moved to the lens and along the
  torch's axis, as the car's headlights move it to the car's nose; it is a spot light (a cone, not a point) whose full
  angle is 1.0 rad (the car's is the engine's 1.5), reaching 22 m, 6 times the walker lamp's brightness at night and about 2 times by day (the headlights'
  gain at night: the night's grade, exposure 0.28, darkens what the scene's lights light and the engine's lamp is tuned for
  its own exposure; the gain falls with the hour's lit gain, `torchGainFor`, never over 6), in a warm white, and coming on as the hand arrives. Moving with the hand, it moves with the bob and the lag. A second real light
  is not possible in this renderer without every lit material paying for it (the scene's lights are in each material's
  shader loop); and the glove and sleeve are behind the lens, outside its cone.
- **Rooms.** The engine's lamp lights only what the scene lights, and a room's surfaces are lit by themselves (a glow
  of 1: the scene's light is taken off them), so in a dark shut cafe it lit almost nothing. The indoor materials (the
  rooms' and the designed rooms': those the plugin builds with `night`) add the torch to the glow from the
  surface's own colour (`FLASH_CODE` in `townMaterial.ts`): inside the beam's cone, to a range, with a falloff and a soft
  wrap, and a short point spill (0.9 m) round the lens; three `vec4` uniforms (`flashP`, `flashD`, `flashC`) written while
  the torch is on, read only when `flashC.w` is above zero. The street's materials do not compile it in.
- **The console**: `goin cafe counter left` (seed 20261121; the cafe's design names `counter`, two metres from the person
  behind the bar, and the word is the way to look) stands the player facing them, for the torch in a face. `hand on` raises the hand and lights the torch, `hand up` raises the hand alone, `hand off` lowers it
  and puts the torch out (`HAND_COMMANDS`, applied by `side.applyOwnView`).

**The view's answer to an arm.** A raised or lowered arm moves the eye a little, as the walk's bob does (`armSway.ts`, pure and Babylon-free, tested in `client/test/hand/armSway.test.ts`). Each arm's `raised` (the hand's `pose.raised`, and `WATCH_SEEN.raised` for the watch) is differentiated each frame and its rate drives a spring (natural period 0.28 s, damping ratio 0.5): raising gives a reach that peaks about 0.15 s into a 0.25 s raise and settles in under 0.4 s with a slight overshoot, and lowering gives half of it the other way, so an arm held up adds nothing. At the tuned strength the right arm (the torch) dips the eye 1.5 cm, pitches it 0.8 degrees down and rolls it 0.5 degrees toward the right; the left (the watch) dips it 2 cm, pitches 1.2 degrees down and rolls 0.5 degrees toward the left; the two add, held to 3 cm, 2 degrees and 0.8 degrees. The roll's sign is the engine's (a positive roll tilts the head to the left). It is added to the pose in `townParts.ts` `shot`, the last thing done to the eye before the arms are placed from it, so the arms, the torch's lamp and the watch's quad ride it and the beam meets the ground where it did once the sway has settled. It is the view's alone: it never touches the sim's aim or `interact`. It is nothing while the arms are hidden (in a car, while a door holds the player) or the game is paused, and is scaled by the bob's scale (`/bob`; 0 is off, 0.5, the engine's default, is the tuned strength). The engine keeps that scale to itself, so `car/side.ts` sees it as the engine sets it on the renderer (it wraps `setBobScale` once per renderer); a scale given in the address before the first renderer is made is not seen until it is set again (a small engine change, handing the scale to `shot`, would make this exact).

### The lamp

The engine has one lamp, the walker's own. While the local player is seated in a car (any seat) with its lights on, that
lamp is the car's headlights (`headlights.ts`): moved to 2.3 m ahead of the car's centre and 0.65 m up, pointing along
the heading a little down, reaching 40 m, and six times the walker lamp's brightness. The page's lamp button, and F,
switch the lights when the player drives; the button reads lit while the car's lights are.

The HUD's lamp hint and its Pause button are Day Hike's, to the pixel (their rules in `hud.ts` repeat those of Day Hike's HUD): the Pause button is a round faint button at the top left, under the page's mute button, with the pause bars and a key cap that shows Esc, brighter under the pointer and on focus; the lamp hint is at the bottom left, with the lamp's icon and a key cap that shows F, lit with a yellow ring while the lamp is on. The shell asks for the hint (`setLamp`) and the game says which lamp F switches (`setLampKind`, from `car/side.ts`): the hand torch (the engine's icon) on foot, the car's headlights (drawn as a housing with three beams) while the local player drives (F switches the car's lights for the driver only, `carPressed`), and no hint where F switches no lamp (a passenger, a player getting in or out). Both are hidden on a touch screen, where the engine's touch layer has its own buttons.

### The sound

`carSound.ts` is the game's part of the engine's audio bus: an engine note whose pitch follows the simulated engine's
revolutions (`car.rpm`, from 40 Hz at idle to 110 Hz at 5,000, where it stops rising) and whose loudness follows the
throttle the driver gives (all of it with `boost`, `NORMAL_THROTTLE` of it without), tyre noise
whose colour follows the surface under the car and which rises to its loudest and brightest as the car slides (5 m/s
sideways), a thud when a car's speed over the ground falls hard in one tick, and a door when a
player gets in or out, all synthesised, on the bus the page's mute, hush and muffle already reach. The nearest car
within 80 m that has a driver or is moving is the one heard; a car with nobody at the wheel has tyres and no engine.

**When it starts** (`game/playSound.ts`). A browser lets sound start only from a person's action, and the engine unlocks a
session's bus at the first pointer press after the session is made, which is after Play's own press. So the page makes the
session's bus inside Play's press, under the page's mute and the look's weather, and the session Play starts takes it: the
wind and the rain are heard from the click, through the load. That bus comes in from silence over `FADE_IN_S` (2.4 s) on
the scene's gain, which leaves the master to the volume and the mute. A context the browser stops (a phone's call, another
app) is asked to run again at every press, key and touch and at the tab's return, and fades in again. A Play that starts the
cold open makes none: that session has its own bus and unlocks it itself ("The cold open"). The detective's session after the
scene, which no Play started, has a new bus that comes on by itself, since a keyboard player may never press a pointer in it:
silent under the title card, even where a press unlocks it (`hold`), then unlocked and faded in as Play's is at the card's cut
(`on`, the one call `handOff.ts`'s `cutTo` makes for it); where the scene ended for a party with no card, at that session's
first frame. Any other session no Play started is the engine's, locked until a pointer press.

### The gauges and the units

While the local player drives, a panel stands at the foot of the screen (`gauges.ts` places it and points its needles,
pure; `gaugesDraw.ts` paints it on a canvas that `hud.ts` makes, `setDrive`): a tachometer of the engine's revolutions to
6,000 with a red zone from `RED_RPM`, a speedometer of the car's speed over the ground, and the gear selector with its
letter lit and the gear's number. The selector reads P R N D S: R is lit in reverse, D going forward and S in D's place in Sport (`GaugeFeed.boost`, `SELECTOR`, `gearShown`). The dials' faces are painted once for each size and
unit and kept; a frame lays the kept face down and draws the needles, which ease toward their targets. The panel is
moved aside for the stick on the left and for the dash unit on the right, is smaller on a phone, and is put away in the
cinematic view and when the player does not drive. The tachometer shows `car.rpm` and the speedometer the car's speed
over the ground, so a wheel that spins shows in the first and not the second.

The panel has the shape of the driven car's own dashboard: the hood over the instruments of `vehicle.sedan_a`, as it is seen from
the driver's seat, wide and flat on top under a padded lip, its sides leaning in to the foot (`HOOD` and `WELL`, `gauges.ts`).
It is drawn soft: dark padding with a little of the light above it along its lip, a well in its shade, scales lit from behind
in a warm white with no rims round them, an amber needle, and some of the road let through.

### Drive and Sport

Shift changes between Drive and Sport, and so does a switch in the HUD; the mode is kept until it is changed or the driver leaves the seat
(`game/car/sportMode.ts`, `SPORT`). In Sport the driver's command carries the sprint bit all the time, and in Drive never: a seated driver's
bit is the mode's and not Shift's, held or not (`side.ts`). The simulation knows no mode, only the bit. The switch (`hud.ts`, `setSport`) shows
the selector's D and S with the one in force lit, just under the headlights' control: for a keyboard a pill at 14 px from the foot, where the
map's button stands on foot (that one goes to 152 px, over the horn's); on a touch screen a round button at 154 px, and the touch layer's lamp
button, the horn's and the map's each go up by one, to 208, 262 and 316 px. On a screen under 490 px high the horn's and the map's
stand beside them instead.

The speedometer reads miles an hour on a dial to 85, with a mark at 55, or kilometres an hour on a dial to 140. Which is
decided by the browser's languages (`game/units.ts`, `speedUnit`): a language names a region ("en-GB") or leaves it to
be the likeliest one ("en" is the United States), and the regions whose road signs are in miles (the United States and
its territories, the United Kingdom and those that follow it, Liberia, Myanmar and a few of the Caribbean and Pacific
states) read miles; every other region, and a browser that names no language, reads kilometres. The simulation's own
units do not change: it works in metres and seconds everywhere.

### The horn

H sounds the horn while it is held (`game/car/hornKey.ts`: read from the keyboard, only while play has the controls and the key is not being typed into a field; `HORN_HELD` holds the key's state and the HUD button's). `side.ts` makes the command's horn bit from it for a seated driver and for nobody else. Space remains the handbrake. A control stands above the lights button in both HUD styles (`hud.ts`): beside a keyboard a pill with the horn's icon and its key, 106 px from the foot of the screen; on a touch screen a round button at 262 px, over the headlights' button. Either is a hint and a button, and is lit while the horn sounds.

The sound (`carSound.ts`) is two sawtooth notes at 420 and 525 Hz through one low-pass at 2,200 Hz, silent until a horn sounds and peaking at `HORN_PEAK` (0.22) of full scale. The nearest honking car within earshot is the one heard (`side.ts`), by its distance, so a joined player's horn is heard by the others from the car's flags byte.

The town's people hear it (`game/town/peopleHorn.ts`, the screen's own, from the cars as drawn). Everyone outside in the street within `HORN_HEARD` (28 m) of a honking car, and within `HORN_LEVEL` of its level, stops and looks at it while it sounds and for `HORN_LOOK` (2.2 s) after; one who stands turns to face it, one who walks is held where they stand and walks home to their path afterwards. One within `HORN_NEAR` (9 m) of the car's nose, ahead of it, in a cone of 35 degrees about its heading (`HORN_CONE`) covers their ears: the clip `cover`, both palms over them and the head down, or `cover_left`, the left palm alone, for one with a cup or a phone in the right hand, mixed over their own through `setCover` in `peopleParts.ts` (`COVER_CLIPS`, `COVER_HELD_CLIPS`), easing in and out and held a little after the horn stops. `tools/models/addCover.py` makes both clips on each body from its own ears, palms and arms. That person is also angered, whenever they are in front of a horn that sounds and not only at its start, with a line of `HONKED` (`peopleWords.ts`): not again within `HORN_AGAIN` (6 s) and not while already angry, so a blast held on them angers them once. Whoever they are with is angry too, as the temper makes a friend angry for its own causes (`angerOthers` in `peopleTemper.ts`). The limits: one who is diving, falling, running, scared, in the water, seated or in a room is left alone; and nothing here sets a dive, so no one is frightened.

### People and a felled fence

The town's people answer a fence a car takes down (`game/town/peopleFence.ts`, the screen's own, from what lies knocked down as drawn). A panel falls
as far as it is tall (`FENCE_HEIGHT`); whoever stands in that ground as it lands is knocked down the way it falls, gets up and runs, and everyone
within `SCARE_NEAR` (12 m) flees with a cry of `FENCE_TERROR`. If it lands on nobody, those outside within `FENCE_SEEN` (14 m) who can see it
stop and are shocked (45 in a hundred), angry (30) or scared (25), by a hash of who they are and which fall it was: the shocked look between the fence and whoever did
it and then go on, the angry look at the fence and then turn on the player, and the scared hurry off. While a panel lies, a walker whose
way comes to it (`FENCE_BLOCK_NEAR`, 2 m) stops and does the same, and then walks on over it. Panels of one drive through are one event, and nobody reacts
again within `FENCE_AGAIN` (8 s). Anger is for the local player's own doing; another player's car is stared at. No schedule and nothing in
the simulation changes: a walker's clock is held, as for the horn.

### The touch driver's handbrake

A touch screen has no Space, and the stick's double tap is a handbrake no longer than a tap. `driveButtons.ts` puts a handbrake
(64 px) by the right thumb while the local player drives on a touch screen. What it holds is read when the command is made
(`side.ts`) and goes to the simulation as the jump bit, as the key's would. It stands over the dash unit's place when the unit is up.

### The wheels' marks

The wheels leave marks on the ground off the road (`game/car/wheelMarks.ts`). They are drawn only: nothing of the
simulation reads them, and nothing of them is on the wire. Every screen works them out for every car it draws, from the
car's own record (where each wheel was and where it is now, the speed and slip, the controls and the gear), and stamps
them into where the renderer keeps ground marks: a grid on the CPU that follows the eye, uploaded only where it changes.
Two things are kept for each mark, how pressed the ground is and how torn. Only open ground and wheel tracks take a mark;
pavement, gravel and the decks take none, so a street stays a street. The weight alone presses grass, from 0.45 at a
crawl to 0.85 at 15 m/s and over; earth is torn by the driven wheels spinning (the pedal down, in first gear, under
14 m/s), by the brakes hard on (over 3 m/s), by the handbrake's locked rear wheels and by any wheel going sideways in a
slide (most at 5 m/s sideways). A wheel moved further than 4 m between two frames was put somewhere, not driven, and joins
no mark to its last place. A car seen for the first time only has its wheels' places noted.

The car's body pushes what grows aside as well (`pushBody` in `wheelMarks.ts`, set each frame in `carParts.ts` after the circles are taken away): three circles along the body (`CAR_CIRCLES`), each with a reach of `BODY_PUSH_REACH` (1.5 m) and a push of `BODY_PUSH` (0.85 m), where the renderer keeps ground marks and takes such circles; a renderer that takes none gets none, and a car past the renderer's count is left out. Bushes, ferns, tall grass and the rest of the understory bend away from the body and are pressed down under it while it is there, and stand again as it leaves; they also lie down in the wheels' marks there. Like the marks, the push is drawn only.

### The words and the command

`words.ts` holds what the game says at a door: "Click to get in", "Click to get out", and "No room to get out here",
which stands for 1.6 s in place of Get out when a click on a seated player in a slow car changes nothing for 0.3 s. The
line is `hud.ts`'s prompt, which is also pressable for a touch player. The command `carhome` (`/carhome` in the command
bar) puts the car back at its start, at rest with its lights off, and sets its riders on foot beside it; only the host
can say it, and a joined player is told so.

### For measuring tools

While the town's part lives, `globalThis.__portAshtonCar` (`carDebug.ts`) answers with copies, never the game's own records:
`cars()` (each car as it was drawn), `self()` (the local player and ride), `camera()` (with the cinematic shot held, 0 for the chase), `knocked()` (the things this screen draws lying knocked down now, each with the angle it has fallen by and how long ago it was hit), `struck()` (the blows so far, the marks of damage that show and the things that stand shoved), `doors(id)`, `prompt()`, `lamp()`
(the one lamp as the last frame wrote it) and `sound()`.

### The car's limits

- The car has been made to go 30 m/s everywhere (`FULL_SPEED`, the one limit), the town's streets included. Its handling
  is tuned and measured by `client/test/car/step.test.ts` and `engine.test.ts`, but the town drawn at 30 m/s on its
  streets has not been measured for frame rate on a phone.
- The car that is simulated is rigid: on a curb it tilts and a wheel can hang in the air. The suspension is drawn
  only (the body leans, rides over wheels that stay where the rigid car has them and is shaken by rough ground), and the
  wheels do not travel in their arches.
- No hit turns the car: a wall met at a steep angle stops the car until it is steered or reversed, and the push at a
  corner of the car changes its heading by nothing.
- The model takes the footprint's centre as the centre of mass, and gives each axle its weight's share by the wheelbase
  alone; the sedan's real mass is not placed.
- The differential is open in life and is not modelled: the two driven wheels are taken as one, so a wheel on soft ground
  does not spin alone; the car is pulled to the softer side by the ground's resistance only.
- A fence is a wall to a car under 7 m/s and to a person on foot at any speed. A felled panel is not in the world's state: a car that crosses where one lay, slowly, meets a wall again, and a panel's vertices that stand outside its box stay up.
- The body's push on the understory exists only where the renderer keeps ground marks and takes circles; the push is not a collision and the car goes through what it bends.
- The wheels' marks are drawn only and each screen makes them from what it sees: a player who joins later sees the ground
  without the marks that were made before, and a renderer made again (a window resized) clears them.
- The drivetrain's and the tyres' numbers (the torque curve's shape, the shift points, the converter's stall speed, the braking distances, the
  skidpad grip and the drag) are this game's estimates, checked only by the model reaching the real car's road test
  (`docs/car/2026-11-27-driving-feel.md`).
- The view's keys (C and V) are the keyboard's: a touch player has no look behind and no cinematic view; the horn has a button on a touch screen.
- What a car knocks down, shoves or marks is drawn by each screen from what it sees: it is not in the world's state, so
  a player who joins later sees it as it was built, a walker is not stopped by a fallen sign or can (and is still
  stopped by a fallen cart, bench or mailbox, as by a standing one), and the car is slowed again by a thing it runs
  over while it lies there. A renderer that is made again (a window resized) stands everything up and clears the marks.
- A thing falls as one stiff piece and lies where it fell: nothing rolls, bends, breaks apart or is carried along by
  the car. Two things that stand within one another's box move together (under one tagged vertex in twenty-five is in
  two boxes: a cart against a parked car, a can beside a bench).
- A shoved dumpster or vehicle is moved on the screen only: the box the car is stopped by stays where the world has it,
  up to 30 cm from what is drawn, until the thing is eased back.
- A mark is flat, on the box of what was struck: on a vehicle it stands a little off a curved body, and on a wall it
  may lie over a window or a door as over brick. Trees, utility poles, fences and the harbour's rails take no mark.
- On the low tier a newspaper box and a sidewalk's sign post are not drawn, and still slow the car.
- The camera's sweep treats a building as a column to the sky and a prop's box as a column 4 m over the ground (they
  carry no heights), so a low bin or wall pulls it in as a tall one would.
- There is one lamp: only the local player's own car lights the road for that player, and the lights of other cars are
  not seen.
- The door sounds for the local player only, and the voice keeps sounding with the pause menu up.
- The "no room to get out" line is decided by a timer on the player's own machine, so it can show wrongly to a joined
  player on a slow link, before the host's answer has come back.
- `?cmd=carhome` in the address does nothing; the command typed in the command bar works.


**The municipal hall.** `designs/hall.ts` makes the hall from the building's frame (`municipalFrame`): storeys of 3.6 m (3.0 m in a hall under 12 m deep, so that the stair's run, which starts a step in from the front wall, is no steeper than a hull climbs), a timber stair with glass sides along the left wall to a gallery on floor 2 that runs along the back and down the right wall behind a clear glass rail, three glazed offices on floor 1, five rooms off the gallery on floor 2 (the player's office, INVESTIGATIONS, EVIDENCE shut, DEPUTIES, SHERIFF), and on floor 3 the MAYOR and the COUNCIL seen across the hall with the flight to them behind a barrier (`Design.display`: drawn, never walked). Clear glass has no blended layer, so a pane is a thin dark frame, a pale edge line just inside its top and bottom and two diagonal glints (`furniture/glass.ts`). The old whole-room path and `municipalDecor.ts` are gone. Marks: hall, floor3, stair, gallery, room, counter (`goin office gallery`).

**A room's windows seen from inside, and its light at every hour.** Every pane of a designed room (the front wall's windows and its door's glass, the hall's three storeys of them, the lodging room's and the player's office's window in a back wall: `Design.windows`, where the wall is cut away) is a pane of the same marked glass as a shop's seen from the street (`roomGlass.ts`, `townBlur.ts`): a sheet set `PANE_SETBACK` (10 cm) back into the wall's thickness, with the reveal drawn round it and the frame bars, blinds and curtains in front, laid in a layer of its own (`MeshBuilder.marked`, `RoomArrays.through`, made by `insideParts.ts` as a second mesh drawn with the town's `through` material first after the break). It reads the kept frame, which is the sky and the far land as the engine draws them from where the room is, at full blur, with the ink line at its edge, so its colour is the hour's and the weather's by itself. All three tiers keep the frame (`keepsFrame` in `townParts.ts`), so there is no opaque fallback sheet; where the renderer has no textures at all the windows are the bright sheets they were. The room's light is baked twice from one design, DAY (the lamps and the full daylight term) and NIGHT (the lamps alone and a faint ambient floor), and the vertex carries both: the day colour as it always was, and the ratio of the night's to it in red and in blue in the two surface floats a textured room corner leaves unused (the second wear's kind and the rank, as 2 + the ratio, green read between: no byte more a vertex). The indoor material mixes them each frame by how bright it is outside, the mean of the air's far colour (`atmFarColour`, which a pane's reflection reads too): 0 below 0.045 and 1 from 0.55, smooth between, which is 0 at night, 1 at clear noon, 0.78 under the game's bright weather, 0.45 in rain and 0.9 at clear dusk (`ROOM_NIGHT_CODE`). The panes and the room's light agree because both follow the same sky.

**Outside the windows, hung things, closed stairs.** Every designed room has an outside seen through its panes (`roomOutside.ts`, `RoomArrays.outside`, a mesh of its own on the room's material): a sidewalk 3 m deep against the wall, a curb, a roadway 9 m wide, a far sidewalk and plain ground out to 90 m, a row of muted fronts across the road, poles and parked cars (a yard behind where the design has a window in its back wall); no glow and no baked light, so the scene's own light and the air colour it, and the room's night mix never touches it. What hangs from a ceiling hangs from the underside of what is actually over its place (`underside` in `designGeometry.ts`), never from the room's height. A stair that is shut goes on up through a stairwell (the lodging's flight into a shaft over the corridor with a lit landing; the hall's staff flight through a well in floor 3's slab to a landing) and is closed at its foot by real mass in layers (`furniture/closure.ts`: a plywood hoarding with a door, signs, tape, cones, an A-frame, a work light and what a crew leaves, or a glazed screen with a card reader, a rope between brass posts and a directory).

**What hangs on a wall, and faces that stand together.** A wall's face is a plane, and everything that meets it (a slab or a gallery's edge, a flight and its rail, a partition or tall furniture against it, a window, the door, a glazed front, a leaf) is a rectangle in it (`sim/inside/wallSpace.ts`, pure). `DesignBuilder.build` settles every hanging with it (`settleHangings`): a picture, board, sign, clock or mural on an outer wall or a partition stays if it is a hand's breadth (0.15 m) from every rectangle and from every other hanging and wholly inside one storey's clear height (over a floor that holds all of it in front of the wall, under the slab that meets the wall over it); else it goes to the nearest place along the wall and up it (centres 1.4 to 1.8 m over a floor first), shrinks (to 85 or 70 percent for a picture, a board or the mural), or is left out. `conflicts` is the same measure for the test (`test/inside/wallSpace.suite.ts`). In the drawing, no two faces of a room that look the same way lie within 3 mm over a place both cover: boxes, frustums closed at both ends, slabs, walls, the shell and a flight's faces are solids only where really closed (`MeshBuilder.solid`: every outward face drawn, no backs, since the inside is never seen and a back would lie in the plane of what the solid stands on: a slab with thickness has its top, underside and edges, a flight its steps, risers, soffit and stringers 3 cm in from its edges, a box all six faces); a sheet (a slab of no thickness, a wall, a riser, a stringer) keeps its back, and `test/townWorld/roomOpen.ts` holds the rooms to it: from every standable cell, at 1.0 and 1.75 m, in 362 directions (straight up and down included), no face whose back is seen with nothing drawn there (zero on the heavy seeds), and a room's builder keeps a ledger of the faces it has laid (`MeshBuilder.stacked`) so that a face laid within 3.2 mm of one it overlaps stands 3.5 mm out of it. A wall's end is not capped where it stands in another wall or the shell (`endsOn`). The test is the town's own finder (`townWorld/nearPlanes.ts`, `roomFaces.ts`, `roomFaces.suite.ts`) on each room's mesh, its through glass and its outside together, with zero findings on the heavy seeds, at a gap of 3 mm and an area of 25 cm2 (the town holds 2 cm: a step of the depth buffer is z * z / (0.05 * 2^24), 1 mm at 30 m, the longest line in the hall, so four steps are 4 mm there and less in every smaller room; the nearest a hull stands to a face, 0.4 m, is the finest case, not the coarsest).

**The console's `goin` and the light's pools.** `goin <place> [spot] [face]` puts the hull at a design's named place (`Design.marks`, plus `door` and `back`; `spotOf` picks the nearest free place within 2 m) and turns the view `front`, `back`, `left` or `right` (`faceYaw` in `game/doors.ts`). A fixture that throws its light down (`DesignLight.beam`, the exponent of the cosine from straight down) makes a pool a metre across on the floor and a halo of about a metre on the ceiling round it; the bake's floors and ceilings are on a 0.5 m grid (the bar keeps 0.75 m), so a pool is two or three vertices wide. Tests measure the pools on open floor (a hull of 0.6 m clear of any block): under a fixture at least twice midway between two, and the front third of a day-lit room at least 1.6 times the back third.

## Walking into a building

The bar, the cafe, the lodging and the municipal building (where the player's office is) can be walked into: the first three are rooms of the plan, the fourth is made from the building's frame (below). A click
at a building's street door holds the player still while the screen goes dark, the host then moves the player into a copy of
the room, and a click at the room's own door fades back out to the street. The buildings stay solid to everyone outside: no
one in the street ever sees a room, and no one in a room sees the street.

### The hidden room

A room a player stands in is not the shop behind the street's glass. It is the same room, as the plan furnished it
(`Unit.interior`), built again `LIFT` = 60 m over the street at the same place on the map, so the room's frame is its
unit's front wall in the world and its floor is the walked ground at its street door plus 60 m. It is 60 m up for three
reasons. Nothing of the town reaches that high, so no roof, tree or crane stands in a room. The engine's rain cover
reaches 100 m up, so a roof over the room still stops the rain there. And it is not under the ground, where the engine's
height fog and its water line would be wrong for a player below the sea. The rooms are `insideRooms(seed)`
(`client/src/sim/inside/rooms.ts`), a pure function of the world's seed: ids 1 the bar, 2 the cafe, 3 the lodging, each with
its door, its design and the blocks of its design as rectangles (below).

### The phases

A player's place by the rooms is `Inside`: the room's id (0 in the street), a phase and the ticks left of a hold. The phases
are `OUTSIDE`, `GOING_IN`, `INSIDE` and `GOING_OUT`. It follows the car's pattern (`sim/car/rules.ts`): the interact bit is a
press on the host (`insidePressed`, from the `pressed` hook, which gives a player in the street to the car first and to the
door only if the car did not act); a held phase counts `DOOR_TICKS` (27, 450 ms) down in the host's step (`insideStep`),
during which the engine holds the player still (`held`); then the player is moved: to `arriveIn(room)` for going in, and
for going out to `arriveOut(room)` moved clear of what stands there by the town's own constraint, on the walked ground.
A player in a room moves by `insideMove` (`walkInRoom`), the engine's own walking step on the ground the room's design has under the hull, with no jump (the eye would go
through a low ceiling), then `constrainInRoom` keeps the hull in the walls and out of the blocks of the design that act at its height; where two pieces
of furniture stand closer than a hull is wide, the player stays where they were (see "Walking on levels"). It runs on the host, in a client's
prediction and in its replay, so it is deterministic from the room and the command. The line at a door ("Click to go in",
"Click to go out") asks the same `streetDoorAt` and `roomDoorAt` as the host's press, and shows nothing during a hold. The
screen's black cover (`WalkHud.setDark`: 200 ms to black, 450 ms to clear) follows the phase in the snapshot, going dark
in `GOING_IN` and `GOING_OUT`, never the click, so the screen is black before the player is moved. In `INSIDE` it stays dark while the room is not yet drawn (`darkFor` reads `insideReady.ts`, which `insideParts.ts` sets: a designed room waits for its own textures on the first entry, see "The town's textures").

### On the wire

Three bytes more for each player after the ride: the room's id, the phase and its ticks (`MOVER_BYTES` is 31, `WALK_PROTOCOL`
7). A read refuses a phase outside the four and a room's id that is 0 unless the phase is `OUTSIDE`. The host's word
corrects the local player's `inside` as it does the ride. `view` leaves out of the frame every other player who is not where
the local player is (the room's id for `INSIDE` and `GOING_OUT`, else the street), since a player in a room is 60 m up and
must not be drawn to someone in the street, nor the reverse. The console's `goin bar`, `goin cafe`, `goin lodging` and
`goin out` put the host's player in a room, with no hold, for looking at one; from an address it waits for the world and
the player.

### A room as a design

Every `InsideRoom` has a `design` (`client/src/sim/inside/design.ts`): one pure description of the room, made in the simulation from the world's seed and the place's own measures, from which both the
walking and the drawing are derived, so that they cannot disagree. Everything in it is in the room's frame: `s` along the front wall from the room's left end as the street sees it (the design's own `s` 0 is
the unit's left end, and `InsideRoom.s0` is where that is in the building's frame), `d` into the building (the front wall's inner face at `FRONT_WALL`, the back wall's at `depth`), and `y` up from the room's
floor (`floorY`). It is plain data: material names, kinds of furniture and activities are strings that the drawing and the people's part give their meaning to (the simulation imports nothing of `game/`).

- **What it holds.** The outer box (`width`, `depth`, `height`), the street door (`doorS`, `doorWidth`, `doorHead`), where a player arrives, `surfaces` and `blocks` (what the walking reads), and what is drawn:
  `walls` (a run with a thickness, a height range, two faces' materials and doorways, some of them shut), `slabs` (floors and ceilings with their edges), `stairs`, `rails`, `items` (furniture and
  fixtures by kind: a place, a facing and a few numbers), `decor` (what hangs on a wall: a television, a guitar, a poster, a sign or a board with words), `lights`, `people` and the outer walls' finishes and the room's mood.
- **A thing is stated once.** `DesignBuilder` takes a wall, a rail, a stair or an item and makes its blocks from the same numbers that are drawn: a wall gives a block for each stretch between its doorways, a header over each
  doorway that a standing hull's head clears, and a thin block across a shut one; a rail a thin block along it; an item the footprint its kind has in `kinds.ts` (a stool 0.4 m across, 0.76 m high; a bar counter 0.7 m deep, 1.07 m high);
  a stair its ramp and the blocks under and beside it. `DesignBuilder.item` refuses an item that would stand outside the room, on a reserved zone (the street door's, the way in) or on another item, so a design written against
  any width and depth drops what does not fit and keeps the rest.
- **The converter.** `convert.ts` makes a one-floor `legacy` design from the plan's record of a room (`Unit.interior`): its furnishings as blocks on a flat floor, nothing drawn. The cafe and the lodging use it for now, and the
  municipal building's layout is made a design the same way (`designs/municipal.ts`: its layout and its people unchanged). A `legacy` design is drawn by the street's room builder in its `whole` mode, as before; the others by `designGeometry.ts`.
- **The cafe** (`designs/cafe.ts`) is the second: a marble-topped counter with a slatted timber front down the left wall (a return at its far end, the aisle open at the front), woven bistro stools, a back counter with open shelves, an espresso machine and a brass rack, blue and white diamond tile behind (`tile_wall`), a marble floor with its joints, a white ceiling with a row of round flush lights, slatted booths with navy cushions along navy panelling on the right wall (small marble tables in a room under 5.5 m wide, none under 5 m), loose round tables at the back, a picture and an air-conditioning unit. It is a bright room (exposure 0.7, a bouncing ambient); the bar is dim (exposure 0.38, warm bulbs). A design's finishes and slabs carry a `tint` (a multiplier of the material's albedo) so that a room sets its own brightness without changing the shared table, and a wall can be laid as upright `boards`.
- **The lodging** (`designs/lodging.ts`) is the third, and the first with floors. In a building of two storeys or more: the lobby (a reception desk before a wall of timber slats with the lodging's name in lit letters, a ceiling of battens, pendant lamps, a lounge, dining tables, a wall of shelves, curtains), a stair of two flights and a landing at the end of the lobby farthest from the street door (the layout is written with the door in the left half and reflected, `mirrorDesign`, when it is in the right), rising through a slot in the floor slab to floor 2: a corridor 1.8 m wide with shut numbered doors on both sides, an ice machine in a niche, and the player's room (about 4.25 by 6.5 m: a short entry, a bathroom block with a shut door, a king bed on the teal wall, a dresser with a television, a desk, a window with a heater). The lobby's ceiling is the corridor's floor slab: a lobby is not open to floor 2. At three storeys the corridor's far end has the flight above, eight steps and a barrier across it at the third (a step ladder, paint cans, a dust sheet, a sign), and the dark behind. A building of one storey (a motel) has no stair: the office, an open doorway, the corridor and the room, all on the ground. Walls and rooms stand on the cells of the half-metre walking grid, so that a doorway is passable in the test. `Design.cuts` divides the light into storeys, `Item.y` stands an item on an upper floor, and `Design.marks` names a point in the room and one past the barrier for the tests.
- **Fuller rooms, and the light.** A design is meant to be full: the bar and the cafe fill every stretch of their long walls at eye height (`DesignBuilder.fillWall` hangs boards, signs, shelves, mirrors and pictures on whatever is bare for more than 1.4 m; `wallGaps` is what a test measures), the ceilings have beams and fans, every table and counter carries small things (`tabletop`). The light is uneven by construction: little ambient, a tight falloff, the day falling off with depth, shadows baked from each light over a coarse grid (`designLight.ts`), and a contact darkening under and beside everything that stands. A test holds the floor's 90th to 10th percentile of brightness to 4 or more and each wall's to 3 or more.
- **The bar** (`designs/bar.ts`) is the first designed room: a function of the unit's width, the building's depth less a metre and the door. The depth is made from the width (8 to 15 m, or what the building has less a metre); a bar down the
  left wall from near the front (further in where the way from the door reaches its side) to about two-thirds of the depth, a bartender's aisle, a back bar of three shelves of bottles with two televisions, stools; high-tops with stools along the brick
  right wall where the room is 5.7 m wide or more; a column where it is 7 m wide or more; lower round tables with chairs toward the back where the way beside the bar is wide enough to leave a clear lane; a banquette with tables along the back wall,
  an archway with a shut door and a sign over it, a board with the tavern's name, guitars and posters, bulbs on strings, and its people.

### Walking on levels

A design can have floors at different heights, so the walking (`designWalk.ts`, used by `rooms.ts` and `rules.ts`) reads heights.

- **The ground under a hull** is the highest of the `surfaces` that hold its (s, d) whose height there is no more than `STEP_UP` (0.45 m) over its feet. A surface is a `floor` (a rectangle at one height) or a `ramp` (a rectangle whose
  height runs linearly along `s` or `d`: a flight of stairs is a ramp to the walker). If none holds the place the move is refused and the hull stays where it was, so nobody walks into a void, and nobody comes up through a gallery's
  floor from below, since its height is far over their feet. A hull that steps off an edge finds only the surface below it, and falls to it under the engine's gravity (the ground field answers from the hull's feet at the start of the tick).
- **What a hull is pushed out of** is a `Block`: an oriented rectangle over a height range. A block acts on a hull only where its range meets the hull's own, from 0.3 m to 1.7 m over its feet: a rail on a gallery is nothing to someone
  on the floor below, a stool is something, a dust sheet (under 0.3 m) is stepped over, and a header over a doorway is above a head. `rooms.ts`'s `solids` are the blocks that act on a hull on the floor.
- **Stairs.** `stairSurface` is the ramp; `stairBlocks` makes, where the ramp's headroom over the floor under it is under 1.9 m, a block under it in slices of 25 cm, each as high as the ramp's own low edge over it (a hull on the ramp,
  whose feet are at or over that edge, is never held by it, and a hull on the floor is stopped at the low end of the flight and walks under the high end); and, along each side that has a handrail, a thin guard in slices that follow the
  ramp, so that nobody walks off the side of a flight. The engine is told the ground's normal is straight up, so it never slides a walker down a flight.
- **Open edges** have a rail: a rail is a block (`railBlock`), and a design puts one at every open edge of every upper surface. `client/test/inside/` holds this: it flood-fills a 0.5 m grid from the arrival with the same rules and asserts that
  every surface is reached, that a step outward from an upper surface's edge is refused or lands within `STEP_UP`, that a deterministic walk of 3,000 ticks never leaves the box, ends in a block or stands on nothing, and that the bar
  and the test-only design (a hall with a stair, a gallery and a room under it, in `designHelpers.ts`) hold to it on every test seed.

### How a design is drawn and lit

`designGeometry.ts` (`designMesh`, `designGeometry`) builds a design into a `MeshBuilder(true)` (every face's back is laid, so the room is seen from every side) at the room's frame (moved along the wall to the unit's left end) and `floorY`;
the drawn floor's surface is at `floorY` exactly (the old whole-room path lifts its floor 8 cm). `insideGeometry.ts` calls it for a room whose design is not `legacy`, with the unit's own windows (moved to the design's `s`), its era and its hours
(`withHours`, so a room shut for the night is dark), and the old path for the rest.

- **Parts.** Slabs and the outer walls are lit grids (cells of at most 75 cm, in bands: skirting, wainscot, wall); the front wall is the street side's own `frontWall` (`roomShell.ts`, now exported): the wall cut round the unit's openings and door, a bright
  pane in each window (the day, no street), the door in its frame. Inner walls are faces in cells round their doorways with casings and, where shut, a leaf. A stair is real steps, 17.5 cm risers, each tread's top at the ramp's height over its middle, so
  the walker is within half a riser of the tread under the foot, with a stringer each side, a soffit and a round handrail on posts. A rail is a top rail and a channel on posts, with bars or a timber panel; clear glass has no panel drawn (the inside
  mesh has no blended layer). Each kind of item has a builder in `furniture/` (`ITEMS` by kind; `DECOR` for what hangs), through `furniture/kit.ts`: `Geo` puts a polygon given in the room's frame into the world, lit at its corners, and `Local` is an item's
  own frame (forward, right, up) with `box`, `frustum`, `disc`, `tubeR` and `tube`. Every builder varies a little by the item's id (a tint a few percent off, a stool turned, a bottle a different height). The words are the town's stroke font as quads.
- **Materials.** Surfaces are named by interior material names (`marble_tile`, `carpet`, `oak`, `dark_wood`, `cloth`, `glazed_tile`, `cane`, `brick`, `concrete`, `plaster`, `steel`, `painted`, and a few more) and `interiorMaterials.ts` is the one table that
  maps each to the town's material (a texture layer and how it lies) and an albedo. When the interiors' own textures arrive, only that table changes.
- **Light.** `designLight.ts` bakes the light into the vertices' colours: an ambient term, each light's inverse-square falloff in its own reach with a facing term (a face turned away keeps a third), the day through the front's panes, a darkening in corners, at the
  foot and head of a wall and under what stands on the floor, and the whole brought to an exposure by the brightest place on the floor (the bar's is dim, pooled under its bulbs). The same object is the `RoomField` the room kit's `frontWall` reads. No shadows.
- **Cost.** The bar is 5,900 to 27,800 vertices over the test seeds (21,100 on the world the game opens on) and the cafe 1,550 (a room 2.8 m deep) to 21,700 (18,800 on the world the game opens on), each built in a few milliseconds to a few tens; a test holds each under 30,000 and every vertex inside the box.

### How it is drawn

**The fourth room, the municipal building's** (id 4, name "office", `unit` -1), has no plan record to be built from, and the plan must not change (its digests are pinned), so its inside is made by
`sim/inside/designs/municipal.ts` from the building's front frame alone (`municipalInterior(seed)`, a pure function of the seed): an `Interior` in the plan's own types (type "lobby", the building's whole front wide,
`min(14, frame.depth - 1.5)` deep, 3.6 m high) with the street door (the place's pair of doors, 2.3 m, at the middle `C`), the city clerk's counter on the left and the sheriff's on the right with desks and
cabinets behind, a partition across at d 7.2 with two doorways (into the player's office at `C - 2.4`, and a shut door, solid, at `C + 3.0`), the player's office behind it (a desk, a couch, cabinets, a plant, a table
and a lamp), benches, plants, a water cooler, a low table and a flag in the hall, tube lights, the fixed places and activities of its people (a clerk, a deputy, one or two visitors), and the stations of the front windows as the
street side lays them out. Nothing in the hall, the way from the door to the office's doorway and the door's zone is built on (a test holds it). Nothing in it names an outside service. `rooms.ts` makes the room from it as
for the others (a partition and the shut door are solids). Its drawing is the same whole-room path with a neutral trade for its dressing (the bank's wooden floor and wainscot, and what an office hangs), hours "always", and
`municipalDecor.ts` for what the kit has not: boards over the counters lettered "SHERIFF" and "CITY CLERK" and a plate "ROOM 3" by the office's doorway (in the town's stroke font, `signFont.ts`, laid as quads), the doorways' frames and
the shut door's leaf, a notice board, a clock, a flag on its stand and a cork board with a map in the office. The windows are the street side's stations (`plainFront`) at its sill and head heights, in the look the street rolls for each; the street side
leaves out a window the ground stands too high for, this does not.

The hidden room is drawn by `insideGeometry.ts` and `insideParts.ts` (`client/src/game/town/`). What follows is how a room whose design is the converter's (`legacy`: the cafe, the lodging and the municipal building for now) is drawn,
by the street's room builder; a room with a design of its own (the bar) is drawn by `designGeometry.ts` (above), and shares the lifecycle, the material, the rain and the people of the rest of this section.

- **Built whole, from the same record.** `insideGeometry(g, room, detail)` calls `roomGeometry`, the builder of the room behind the street's glass,
  with the unit's own `Unit.interior`, state, hours and finish (so a shop shut for the night is as dark inside as it looks from the street), the
  building's own frame (`buildingLevels(...).xf`, which a test holds equal to the room's frame to a centimetre) and a floor height such that the drawn floor (the shell draws it
  8 cm over its `floorY`) is `room.floorY`, where the player's feet stand. `RoomIn.whole` builds it as `through` builds a room (to its back wall, with no painted sheet and no haze)
  and leaves nothing out for being unseen from the street: `fbox`, `cbox`, `fcyl`, `wallBox` and the shelves' goods draw every side, a box held off the floor has its
  underside and a ceiling thing its top, a face that lies in a wall's own plane is left out (it would fight the wall), and a front wall is built on the inside at 15 cm from the unit's openings and door
  (`frontWall` in `roomShell.ts`): the wall's bands cut round the holes, each window a bright pane with its frame bars (slats, paper or boards where the plan covers it) and the door shut in its frame with a pull. A pane glows
  with the day and is dark at night (the hours code 0, the day's glow: `DAY_GLOW_CODE` in `townMaterial.ts`); it shows no street.
- **Every face has its back.** The builder given `new MeshBuilder(true)` lays the back of everything it lays (the same corners wound the other way, normals reversed, look unchanged), so no
  face is see-through from any side whichever builder laid it; the hidden room is built in that mode and its triangles come in pairs. The street's build is not (`MeshBuilder()` is as it was).
- **Its own material.** `insideParts.ts` makes the room one mesh in the town's solid material without the wet look (a floor indoors is not wet); the engine's air stays on it, since on the tiers with
  no post chain it also carries the display curve and the grade. The room is built when the local player is `INSIDE` or `GOING_OUT`, or in `GOING_IN` once the hold is past 12 ticks (the screen is dark), at once for a
  player who is simply `INSIDE`, and let go the frame the phase is `OUTSIDE`: a room is never kept while the player is in the street.
- **Rain and sound indoors** (`game/insideWeather.ts`, from `walkSide.beforeSync`). The engine knows nothing of indoors, and two of its rain draws ignore a roof. The lens (the droplets the post chain refracts the frame through) is a
  function of the weather's rain and the view's pitch alone, with no cover in it. The drips are drawn *under* hard cover (alpha is covered x (1 - canopy) x the canopy's water, a state a minute of rain fills and ten of dry drain),
  so a roof over the room would show them. So the room is not registered as cover, and from the start of the hold at the street door to the start of the way out the local view's weather is the real weather with no rain
  (`setView`, at once; a console `weather`, a renderer made again and the clock's pushes of the hour keep it), the world's beds are cut by half (`setHush`) and put back going out. Only the local view changes, and the street's
  wetness is not touched. The lens eases out over its own second (`lensSmooth`), so a little of it is left when the screen clears.
- **The town is hidden while inside.** While the phase is `INSIDE`, `townParts.seen` shows none of the town's own batches (they are below the floor), nor to the rain's map; in `GOING_OUT` they are drawn again so the street is there when the screen clears.
- **People.** `insidePeople` stands copies of each room's unit's people in the hidden room (`roomPeople`, `people.ts`: the same placement as the street's, over the whole room to the back wall less a margin
  and not the front 2 m), tagged with the room's id; `peopleParts` shows a person with a room only while the local player is where that room is (`setInside`), and then shows nobody else, walkers and the
  street's people included. Their bodies are part of the people's capacity.
- **Seen close.** In a whole room the things that read as lit screens from the street are drawn as what they are: a television is a dark frame round a dim picture, a jukebox or a vending machine a
  coloured panel with darker bars and buttons (or lit goods behind dark glass), a dartboard has its wedges, rings and bull at a real size, a beer sign a label with lettering, the kitchen's pass-through a dim warm back, a lobby's lamps
  stand (a foot, a stand and a shade) in place of a glowing box at the height of the shade. The street's build is as it was.
- **Limits.** The deeper part of a room keeps what the street's build puts there (no chairs past `PLAIN_FROM`, and the clutter the front 4 m have); a pane's glow is a flat sheet, not the day's light
  falling in; the room is lit by its own baked light only.

## The map

The map is a street map of the town drawn in the corner of the screen while play has the controls, and large over the right of the screen while the game is paused. It is the game's own interface and a reader of the simulation: `client/src/game/map/` reads the town's plan and its site, and nothing of `client/src/sim/` reads or imports it. It costs nothing where it cannot be seen (no local player, the title page) and never throws into the game's frame: its one entry, `Minimap.frame` in `minimap.ts`, catches a fault, logs it once and hides the map for good.

### The data

`mapData.ts` (`mapDataFor(seed)`, made on first asking and kept) turns the plan into what a street map draws, in world metres (the plan's frame with the site's anchor added): the shore as a line carried straight on due north and south to 3 km (`shoreExtended`), the sea west of it, made ground, woods, blocks, decks, the junctions' pavements (`pavementPolygon`), every street, stair and road out as a segment with its roadway width and class, the highway carried on to 3 km north and south by the world's own line for it (`roadCenterX`), the railroad and its spur, each building's footprint with a kind (ordinary, one of the four places, a landmark), the landmarks' names, and the street-name labels (one for each 250 m of each run of one named street, in the middle of its share, turned along the street). Each feature is in a grid of 64 m cells, and a feature that crosses cells is in each. The four places (`places`: the bar, the cafe, the lodging and the municipal building, ids 1 to 4 as the rooms have them) carry their names (the unit's tenant, the landmark's name for the office) and their door points, which are the plan's street doors moved 0.9 m out, the point `arriveOut` gives; they are made from the plan alone, because building the rooms' designs for it would cost a hundred milliseconds. The data for a town takes 1 to 4 ms to make from a plan already made.

### Routes

`mapRoute.ts` makes a street graph from the data's segments (`graphFor`): a node where two streets cross, where one meets another, and at their ends, and an edge along a street between two nodes with its length, class and name. A street that ends at another's right of way (the stem of a tee, an alley's mouth) opens on the other's centre line. A route (`planRoute`) is the shortest way, by Dijkstra, from any world point to any other, for a person on foot (every street, stairs and alleys and the wharf included) or in a car (no stairs; alleys and wheel tracks cost half as much again): each end is snapped to the nearest point of an allowed street in the graph's main connected piece, the route runs between the two along the streets, and the last stretch is straight from the street to the goal (a door). A start farther than 60 m from every street goes straight to the nearest (`offStreet`). `mapNav.ts` keeps what the player means to do: the destination (a place or a waypoint) and at most five waypoints, in the module for the session, and the route to the destination kept up to date: made again when the goal or the profile changes, when the player is more than 15 m off it (at most once a second), with the part already travelled dropped as the player moves along. Reaching the destination (within 8 m) clears it. A player in a room starts from that building's street door.

### The looks, the view and the drawing

`mapStyle.ts` has two looks, each with a day and a night palette: on foot, north up and about 180 m across the minimap (streets white with a grey casing, buildings a warm grey with a faint edge, the four places' buildings warm, a route as a line of blue dots, a facing cone on the player's dot), and driving, turned so that the car's nose is up and the car's arrowhead a third of the way up from the bottom, about 420 m across (the highway and the avenues wide and yellow with an amber casing, buildings fainter and without edges, names for the bigger streets only, a route as a blue band). Night is from 19:00 to 6:00 by the day's hour, crossed over in half a second; the change between the looks eases scale, turn and the mark's place over 0.6 s. `mapView.ts` holds that state and its maths (`worldToScreen` and back, the large map's own centre and scale with the limits 0.25 to 8 m a pixel); `mapDraw.ts` draws the data through a view on a `MapCtx` (`mapCtx.ts`, a small interface that a canvas fills and a test fakes). The grid's cells index the data; the paths are made for a tile of 4 by 4 cells, once, in world metres, one for each class of feature, so a frame is about a dozen drawing operations for each of the few tiles it shows (a minimap shows four tiles on foot and up to ten driving, 90 to 145 operations a frame with its route, labels and marks). The marks (`mapMarks.ts`) are drawn in screen pixels: a place's pin in the colour of its kind with a glyph drawn in code, a pin on the border with its distance in metres for a place off the edge (pins on one border are slid apart along it, and where there is no room the farther loses its label), the waypoints' blue flags, and the player.

### On the screen

`minimap.ts` makes one canvas in a container in the game's container and lends it to three places, by what the player is doing: **on foot** it is the watch's screen (`WATCH_SEEN.shown`; see "The watch"), and nothing is shown while the arm is down; **in a car** it is the corner tile when the watch's switch (G, or the page's map button) is on, in the driving look, 220 px square (148 px under 520 px wide), bottom right in a navigation unit's frame (see "The car's unit"); **paused** it is the large map, which is the phone (below). The party stands at the top right (see "The party"). The corner and watch forms are redrawn only when something they show has changed by a pixel, and at most 30 times a second. Tab (on a keyboard) or a tap on the corner map (on touch) calls the HUD's pause hook, and Esc and the Pause button pause as they did. The pause panel is moved aside by a style rule on the engine's `.pausemenu.open` while the container is marked `capemap-open` (it keeps to the left of a phone at the side, and above one at the bottom of a narrow window); `client/test/map/screen.test.ts` reads the engine's source and fails if the class names that rule leans on are gone. Its pointer events never reach the canvas behind it, where a click would resume play. `hud.ts` makes the map and hands it the frame (`setMap`); `car/side.ts` builds the frame each frame (`mapFeed.ts`).

### How present the small map is

The small map sits back. Its palette is the soft one (`paletteFor(e, night, true)`: the ground, the drawn streets and buildings, the lettering and the pins desaturated and drawn toward a haze, a soft grey-cream by day and near the scene's own dark blue by night; the four places' buildings, the player's mark, the route and the flags are left as they are, and the tests hold their colour difference from the ground above a stated threshold in all four looks), its lettering is lighter and its pins 15 percent smaller. The large map is not soft. With no destination and no waypoint the corner tile's canvas is at opacity 0.5; with either, the canvas carries the class `active` and is at 0.9, faded over 0.4 s by CSS alone; the large map and the watch are at 1. (The soft palette is the corner tile's; the watch uses the full.) Reaching a destination (within 8 m) clears it and takes down a waypoint that was reached.

### The watch

On foot the map is the screen of a round watch on the player's left wrist. The hand's part (`hand/`) draws the arm and the watch and writes where the lit face is each frame into `WATCH_SEEN` (`hand/watchSeen.ts`: the switch `on`, `shown`, `raised`, and `quad`, the four corners of the square that bounds the round face, as fractions of the view); `watchScreen.ts` lays the map's canvas on it. The canvas is 180 px square in its own space, clipped to the circle inscribed in it (`clip-path: circle(50%)`), and a CSS `matrix3d` carries its four corners onto the quad's (`quadMatrix`, the projective map of a square onto a quadrilateral): the matrix is made every frame and written only when a corner has moved more than 0.2 px (`createPlacement`). The screen fades in as `raised` goes from 0.6 to 1 (`fadeFor`) and is not drawn below 0.6, not while paused and not in a car. It has no rest or active dimming and no border of its own (the 3D watch is its frame). Its backing follows the face's size on the screen times the device's pixel ratio, at most 512 px, and is made again only when that changes by more than 10 percent (`watchBacking`). The watch's map is the on-foot scale (180 m across), full palettes, turned so that what the player faces is up, with the player's mark a little below the middle (`watchView`); a short slim line near the top inside the circle (backed faintly by the face's own colour, not a white lozenge; the distance after the name is kept whole and a long name is what ends in an ellipsis), the game's clock (HH:MM) at twelve o'clock, pins for places off the map on a ring just inside the edge (`ringSpots`: kept apart, out of the top arc of about 25 degrees either side of twelve where the clock is, and each distance inside the ring on the side of its pin away from the route's dots), and a thin dark vignette at the rim. `map watch` in the console puts the screen on a made-up face (`WATCH_FIXTURE` in `mapCommand.ts`) with no arm, for looking at it; `map unwatch` takes it away. `map dash` shows the car's unit on foot (the corner tile in its frame, in the driving look, as if seated with the switch on) and `map undash` takes it away. The drawing cost is the minimap's: drawn only when something moved, and the per-frame work for the watch is one small matrix and at most one style write.

**Made before it is wanted** (`mapReady.ts`). The streets' graph, every tile's paths and the phone's elements are made one bounded piece a frame from the start of play, so that no key press makes them. A map opened sooner
draws the tiles it has, the nearest to the player first, on a faint survey grid, and the watch shows its starting face (`drawWatchStart`) until its tiles are made. Neither is drawn once they are. The watch's and the phone's lit screens have
one dark veil over them (`VEIL`, `mapCss.ts`), less by night.

**Adding the next app.** `watchScreen.ts` defines `WatchApp`, an interface of a name and a `draw(ctx, w, h, dpr)` on the 180 px square screen. The map is the first and only app (`mapApp` in `minimap.ts`, a thin `WatchApp` over the map's drawer, whose view state lives there); there is no app switcher yet. To add another, write a `WatchApp` in its own file that draws its screen on the `MapCtx` it is given, keep the screen's state in its own module, and have `minimap.ts` (or the switcher that replaces its single call) draw it in the map's place while the watch is the active surface; the status line, the rim, the placement on the face, the fade and the backing are the screen's and come for nothing. The page's map button and M are the watch's switch (`toggleWatch`), not the map's, so a later app's own button joins them rather than replacing them.

### The car's unit

In a car there is no arm (the hands are on the wheel), and the switch shows the corner tile instead, as a navigation unit stuck to the dash. `minimap.ts` makes the unit's frame once (`div.capedash`, drawn entirely by CSS in `mapCss.ts`, with no lettering, logo or maker's name): a dark moulded bezel round the screen (8 px at the sides and top, 14 px at the bottom, softly rounded, a faint top highlight), the screen inset behind a 1 px dark lip and a thin inner shadow, a dim 3 px green power light and three small flush buttons on the bottom bezel, and a stalk and a foot behind it that reach 28 px under the screen, inside the page's 12 px margin (`cornerRect` puts the screen up to leave room). By night the bezel is nearly black. The rest and active levels dim the canvas alone (`canvas.active`), never the bezel or the mount. The unit slides up from the bottom edge when the switch comes on and back down over a quarter of a second when it goes off. The driver's gauges ("The gauges and the units") stand beside it at the foot of the screen, moved aside by the unit's box while it is up.

### The phone

Pausing is the player taking out their phone: the large map is the phone's screen. `phoneShape.ts` (pure) holds its proportions, all from constants: a body 150.0 by 71.9 (aspect 2.086), a slim even black border of 1.7 percent of the body's width, a corner radius of 17 percent of the width with the screen's corners concentric (the radius less the border), and a pill cutout 30 percent of the screen's width wide and 8.5 percent tall with its top 3 percent of the width below the screen's top (the display's own proportions are 2622 by 1206). `phoneLayout(vw, vh)` puts it, upright, with the body 88 percent of the view's height and its middle at 64 percent across on a wide window (so the pause panel keeps the left), and on a window under 720 px wide as tall as the width allows at the bottom, centred, with the pause panel above it (a narrow window's choice: the panel is not reached from the phone). It slides up into place over 0.3 s when the game pauses and down when it resumes (a fade where motion is reduced). The canvas is the one canvas of the map: while paused it is put in the phone's screen (sized to the screen, at the device ratio capped as the large canvas was, 9.5 MB at the most) and given back to the root when the phone has slid away; the phone's body is CSS and a few inline SVG marks, made once and shown only while paused, so nothing costs a frame otherwise.

`phoneScreen.ts` builds it with DOM calls and carries its look (`PHONE_CSS`): a thin titanium-grey frame (a lighter rim and a faint highlight), the buttons on the edges (a long one in the upper third and a short flush one lower down on the right; two volume buttons and a short one above them on the left), the cutout, and the phone-style map app laid over the canvas inside the screen's rounded corners: a status bar either side of the cutout (the game's clock at the left; signal, wireless and battery marks at the right, drawn simply), a search-like field under it that holds the destination's name and distance (a tap clears it), round floating buttons for zoom in, zoom out and centre on the player on the map's right edge, a bottom sheet (a handle and the nearest place, opened to all four by a tap or by a drag of the handle of 18 px: `sheetAfter`) and a home indicator. By night the app is dark. The map in it has the full palette, no slim line on the canvas (the search field has the words), names no smaller than 11 px, and all the large map's behaviour: drag to pan, wheel and pinch to zoom, a double click or tap to zoom in, a click on a place's pin or a tap on its row sets the destination, a click elsewhere drops a waypoint (five kept), a click on a flag removes it. Pointer positions are mapped through the page's own box for the canvas (`pointerOnCanvas`, which carries the slide or any scale), so a click lands on the map point drawn there. The party's full roster stays at the bottom left (the top left on a narrow window), clear of the phone and the panel. `map open` shows the phone without pausing and `map close` puts it away. The phone shows no maker's name, logo or wordmark: nothing in the game calls it anything but "the phone", and `client/test/map/words.test.ts` fails if the maker's or a model's name appears in the map's files.

### The party

The engine's roster (`.roster` on the page's body: a panel with a heading, an invite and a row for each player) is the party. While the game is played the engine marks it `subdued`, and `partyLook.ts` restyles it from the game's stylesheet into bare rows: right aligned at the top right corner, one row a player, the name with a small connection mark at its right, in small type with a soft shadow, at about half strength, with no panel, heading, invite or border. Paused, the full roster shows as the engine draws it, moved to the bottom left (on a screen 720 px wide or more; the top left on a narrower one) so that it does not lie under the phone. The mark is the game's own: four rising bars filled by the round trip (4 under 60 ms, 3 under 120, 2 under 200, else 1). The game can read only the local player's own round trip (`stats.rttMs` of a joined session; 0 for the host), so another player's row shows its bars unfilled: the host keeps every peer's `rttMs` privately, and the roster's rows carry only a name, a host flag and a self flag. A build with no server has no roster, and then there is nothing to restyle and nothing is shown. `client/test/map/party.test.ts` reads the engine's source for the class names the rules lean on.

### The console's `map`

`map open` shows the large map as if the game were paused, without pausing it (and with the pause panel where it is only if it is open); `map close` puts it away; `map to bar|cafe|lodging|office` makes a place the destination. They are kept in the address (`close` is the default and is left out), so `?cmd=map open;map to bar` opens on a route.

### For measuring tools

`globalThis.__capeMap` (`mapDebug.ts`) gives `draw()` (the last and the mean time of the last 120 draws in milliseconds, the draws in the last second, the operations and tiles of the last), `canvas()` (its size in pixels and bytes), `data()` (the feature counts, the build times, the graph's size) and `nav()` (the destination, the flags and the route's length).

## The creature's motif

The creature has an instrument of its own: a phrase of three chords climbing over about 3 s, a pause, and three chords
falling to a chord that is not the one it began on, so it never comes home. Every chord is a close cluster on a minor
second and a tritone, with no major triad in it. It is all code and no sample, in `client/src/game/coldOpen/`:

- `motif.ts`, the notes and times as data, and its variants: the omen (very soft), five appearances (each a semitone
  higher and louder, the pause shortening 3, 2.5, 2, 1.6, 1.2 s), and the rise's top chord alone for the catch. The cold open
  plays the first four appearances (`a0` to `a3`), one at each of its first four visits, and the catch's chord; the omen and the
  fifth appearance are rendered last and not played. (The title card has music of its own: "The title card's music", below.)
- `motifVoice.ts`, the instrument as pure arithmetic from a score and a sample rate to stereo samples, the same every
  time: bowed steel, plate and beam, of three slightly detuned fundamentals under a plate's and a bar's inharmonic
  modes in slowly beating pairs that bloom with the bow, a scraping bow hair, a stick-and-slip roughness shaking the
  note's level, the octave below the lowest note, the voices' sum softly saturated so the close notes grind, and a long
  dark reverb (an eight-line feedback delay network damped in its loop). The header comment has the design and every
  number, and the tests pin its sound by a portable fingerprint (length, peak, RMS and 64 window RMSs a channel, within 1e-6 of the render's RMS: `client/test/coldOpen/fingerprint.ts`, the pins in `client/test/coldOpen/pins/`), not by hash, since the arithmetic's rounding differs across machines.
- `motifSound.ts`, the game's player: a variant rendered at the context's rate into an AudioBuffer once, then played
  through a gain into the bus's `scene`, beside the world, so the volume, the mute and `fadeWorld` reach it and no muffle
  or hush does. `gameSound` wears its `prepareMotif`, `motif` and `cutMotif`. A render takes a few hundred
  milliseconds, so a scene prepares the variants it plays while it loads. The cold open plays it ("The cold open", the
  beats).

`node tools/audio/motif.mjs` renders every variant to 48 kHz 16-bit WAV files on the lab disk (`ENGINE_LAB`'s
`sound/motif`, or `--out`), with `motif-sequence.wav`, the omen and the five appearances about 10 s apart, to be heard
and tuned before it goes into a scene. It reads the client's TypeScript straight through Node's type stripping.

## The title page

Built in `client/src/game/` in the visual language of Day Hike's title page (the same dark ground and vignette, the
monospace type, the filled and hollow buttons, the panel slide, the focus and `inert` handling), with no background still
or loop and no downloads, join box or update banner, since there is no desktop app.

- `words.ts` holds every word the page says that is the game's own, as constants.
- `landingModel.ts` decides what the page shows, as data, so the decisions are tested without a DOM: Play,
  `Loading…` while the world builds, or
  `Waiting for the host…` for a follower. Play is offered whether or not the build was given a signaling address: with no
  server the game is played alone, and the engine's shell shows no party.
- `landing.ts` paints the model with DOM APIs only (`textContent`, never `innerHTML`) and slides between the home panel and
  the Settings and Credits panels. Settings and Credits are the engine's screens (`renderSettings`, `renderCredits`).
- The panels have addresses, `/settings` and `/credits`, which the shell routes: `showPanel` slides the page to the panel,
  so the browser's Back closes it.
- In the title panel's bottom left corner, and before Play in the page, stands on every visit the warning of flashing images and sudden sounds, small, an amber triangle beside its words in a faint panel that thins into the film, with an amber line down its left, with a checkbox
  for the calm version (or, where the device asks for reduced motion, a line saying it already has it). `flashing.ts` keeps
  the choice; anything that flashes asks its `calm` first.
- `filmTurn.ts` turns the load's footage: from level to 20 degrees counter-clockwise over 20 s, eased at both ends, then
  held. It begins at Play on the opening's layers, the title's frame among them; the title page's own film does not turn.
  The picture is scaled by what the window's shape needs at each angle, so no corner is ever empty. It is a transform
  animation, the compositor's own; the readout does not turn; under reduced motion nothing does.
- Where the build has a server, the engine's party box stands in the opposite corner, restyled by the title page's own
  stylesheet to the warning's softness; on a narrow window the two stand in one left-aligned column, the
  warning above.
- `credits.ts` merges the repository's `CREDITS.md` (no entry yet) with the engine's `ENGINE_CREDITS`, in the order of the
  ids, then the engine's display pass.

## The title film

The title page plays a 30 second loop of the town seen from the sea at dusk, recorded by the engine's film mode on a
rented GPU machine and committed as `client/assets/video/title.mp4` with a still, `title.still.webp`. The game holds the
settings that make it, and none of them changes play.

- **The look and the windows are settings.** `client/src/titleLook.ts` (the title's, which the cold open is played in too, with its own plainer rain;
  `client/src/film/titleLook.ts` hands it on to the films) is Port Ashford's look held at one hour a little
  after sunset (the sun at -0.07), with one palette and no grades, a glow, and teal ridges that grow paler with distance.
  `TITLE_WINDOWS` is the lit windows' light: red, and the only warm colour in the frame. The town draws it through
  `townPartsWith({ windowLight, look })` (`client/src/game/town/townParts.ts`); `townParts`, which play uses, is
  `townPartsWith({})`. The window light is a branch in `shaders/townWindowLight.wgsl`, gated on the gain in the
  `townWindowLight` uniform, which is 0 in play, so play's shader does what it did. The same file multiplies every night
  glow that is not a lit window (lamps, porch lights, harbour lights, boats) by `townOtherLight`, 1 in play and 0.25 in the
  film. The glow gain, `litGainAt`, reads the look it is given.
- **The path comes from the plan.** `client/src/film/titlePath.ts` finds the longest wet stretch of the quay, its seaward
  normal and the downtown's centre, and places the camera's keys from them, so the path follows the town when the town
  changes. `client/test/film/titlePath.test.ts` checks it on three seeds against the engine's speed and clearance limits.
- **The hour is held.** The film's game has a side whose clock does not run (`walkSide(host, true)`), so every frame is
  drawn at the look's hour; the day clock would otherwise push later hours into a sequential take.
- **One flash of lightning.** `TITLE_LIGHTNING` in `client/src/film/titleLook.ts` puts one sheet-lightning flash at 14 s, at
  strength 0.75. It is the engine's `FilmDefinition.lightning`: a double flicker of about 0.35 s that lifts the fill light
  and the grade toward a cold white-blue, while the red windows stay red. It is placed clear of frame 0 (the still) and of
  the loop's blend, and tuned with `?tune={"lightning":{...}}`. A test requires that flashes start at least a second apart.
- **The page is in film mode only.** `client/title.html` is an input of the build only under `vite build --mode film`.
  Nothing under `client/src/film/` is imported by `main.ts`, so production's bundle holds none of it. The deploy refuses
  `--mode` without a preview channel and refuses the channel `live`, and `deploy:verify` checks that production's
  `/portashford/title.html` is not the film's page.
- **One command records it.** `npm run recording:take` publishes the film's channel, records the page and encodes the
  frames. The film's digest covers the look, the windows, the lightning, `TOWN_GEN` and the engine's version, so a new town or engine
  refuses frames recorded under the old one.
- **The street film** is a second film page, `client/street.html` (`src/film/streetFilm.ts`, `streetPath.ts`), an input of the
  film build only, in the title's world, look, windows and weather. A push of about 8 m along a town street away from the
  coast, at an hour from the address: `street.html?shot=<id>&hour=<h>` (shots `twelfth`, `frances`, `thirteenth`,
  `underhill`; defaults `twelfth` and 18, the title's dusk). Every key is the ground's height plus a 2.4 m eye, over the engine's 2 m
  clearance.
- **The creature in the street film** stands still far down the street, facing the camera (`src/game/coldOpen/creature.ts`, shared with the cold open): an
  original figure about 9.9 m tall, thin, with a stoop, a lower left shoulder, arms that hang past its knees, a small head
  pushed forward and two shoulder blades standing up beside it, built as a few hundred triangles of tubes lofted through
  rings, and broad enough (1.3 m at the shoulders, limbs 0.35 m and more) to read as a shape 100 to 150 m off at the film's
  lens. The light that leads the eye to it is the film's own, since at dusk there is no glow of the sun's inland
  (`src/film/streetStage.ts`, its shape and light in `src/game/coldOpen/glow.ts`, shared with the cold open): a glow card 35 m behind it down the street, facing the camera, its middle low over the street
  where the eye sees it behind the creature, fogged by its distance. Its light is a bell with a long faint tail brought to
  nothing at its rim, so it fades into the air at its top and sides: the film's grade holds a light over about 0.25 level,
  and a flat-topped falloff read on the rig's stills as a lit patch with a hard top. Beside it, off by default (it showed no
  difference), the engine's one lamp can be set 14 m over the street just behind the creature, aimed down at the road
  behind its feet. The recording's defaults are the owner's picks: the creature in the Corbin St crossing, a glow of 0.7,
  cold, no lamp.
  `src/film/streetParts.ts` wraps the town's renderer part to add them (the creature near black, rough, and in the air's
  fog; the card lit only by itself), to light the lamp each frame, and to hand the town each frame's state without its cars,
  so the player's car parked at the camera on 12th St is not drawn. The address tunes them: `?at=<x>` (the creature's world
  x along the street), `?glow=<0..2>` (the card's strength, 0 none), `?tint=cold|amber`, `?pool=0|1` (the lamp). Play's part is
  `townParts`, which none of this is, and no file outside `src/film/` imports one under it; the creature's and its glow's own
  files are reached only by the film and the cold open, never by play's game or play's town part (`client/test/film/streetFilm.test.ts`).
  The look digest folds in the shot, the hour, the creature's geometry, its place, every light setting and the card's and
  the lamp's shapes.
- **The street film's take.** `npm run recording:take -- --film street [--shot <id>]
  [--hour <h>]` encodes it to `opening.drift.mp4` and `opening.still.webp`. `deploy:verify` checks that production's
  `/portashford/street.html` is not a film's page either.
- **The loop behind the title page.** `createPortAshtonPage` (`client/src/page.ts`) makes the engine's title loop over the
  still and the video (`client/src/game/titleAssets.ts` finds them by glob; with no files it adds nothing). The video is
  fetched after the page has loaded, never on save-data, a slow connection or reduced motion, and it stops at Play and
  when a visitor is turned away.

## The cold open

A device's first Play, alone, starts a scene before the game proper: someone walking home from the bar at dusk in the
rain, in the title's look. She steps out of the bar and speaks, then walks home toward a light while a creature comes seven times,
each nearer and quicker than the last, until the last holds her and catches her. Its session is a game of its own; its end hands the page to the detective's ordinary session on
the same town. The code is `client/src/game/coldOpen/`.

- **Which game.** The shell reads the page definition's game at each launch, and `PORTASHTON_PAGE.game` is a getter
  (`page.ts`). `coldOpen.ts` decides: the cold open's game from a Play on a device whose `capesorrow.coldOpen.seen` is not
  set (`seenFlag.ts`; kept in memory where the page has no storage), with no party, until the scene ends or the page goes
  back to the title; the detective's (`EMPTY_GAME`) at every other launch. The party is read at each read, and the rule is
  one: a party is answered with the detective's game and clears the cold open's due, so a party never consumes the scene
  (no flag is written) nor leaves it due behind it, and the next Play alone, once the party is left, decides. A lobby that
  appears during the scene (an Invite, made from the pause screen where the host is shown the link) ends it, with no
  catch and no flag, on the first of: the host plays again (the title card goes up, the street opening ended as on every
  other road); a peer in the session (the session's own players); or 20 seconds after the party was first seen
  (`PARTY_WAIT_MS`). The last two end it with no card and no black, so the host's screen is not covered while the invite
  is shown: the detective's session starts and its own opening covers its load, as on an ordinary Play. A party cannot form in production, which has no signaling address.
- **Playing it again.** The Settings panel on the title page has one row of the game's own, "Play the opening again"
  (`landingModel.ts` builds it, `landing.ts` paints it between the mode's select and Apply and Back). It is shown only on a
  device that has seen the opening and not in a party. Pressing it clears the seen flag through `seenFlag.ts`
  (`coldOpen.ts`, `again`), the line under it says "The opening plays on your next Play.", and the next Play alone is the
  cold open, once; pressing it again changes nothing. A first-timer has no row and cannot skip the scene.
- **No interface in the scene** (`coldChrome.ts`). Two corner buttons show over every session: the sound button, which
  is the engine's (`.mute`, with its "M" key cap), and, for a keyboard, the Pause button, which is the game's own HUD's
  (`.walk-hud .pause` in `hud.ts`, with "Esc"). While the cold open's session or its title card is up the body carries
  `cold-open-bare`, and a style rule under it hides both on a device with `(hover: hover) and (pointer: fine)`: a mouse
  and a keyboard. The keys still work (M mutes, Escape pauses, and the pause panel is the engine's); on a touch device the
  buttons stay, since the pause button is the only way to pause there. The page puts the class on when the scene's
  session starts (`started`) and takes it off when the card lets go, on Back, on a turned-away visitor, on a failed
  start, on `coldopen` and when another session starts in the card's place, so the detective's play shows the buttons as
  it always has. The engine is not edited; tests read its source for `.mute` and the game's `hud.ts` for `.pause`.
- **The game** (`coldGame.ts`) is the empty game in the title's look (18:00, rain), its town drawn with the title's red
  windows and no people (`townPartsWith({ ..., people: false })`: nobody outside or in the rooms, no walkers, so no
  captions and no murmur) and with neither arm loaded ahead (`armsAhead: false`: the scene shows none), and a side whose
  clock is held (`walkSide(host, true)`).
- **Home** (`home.ts`): the house the walk heads to, chosen from each town's plan: an open house whose light can be
  seen from the start. In sight is the 2.5D test below, from the door or the street's middle beside it, to the light
  or its glow; that test knows the buildings only, not the trees, the ground or the fog, so it is trusted only within
  260 m in a straight line (`SIGHT_REACH`): a light the test passes 360 m off was the tree line in the fog on the
  screen, one 241 m off a visible point. A light in sight counts only with an honest way to it: no longer along the
  streets than 1.6 times its straight distance (`ROUTE_STRETCH`), so that the goal the player sees is one they can
  walk to, not a light across water or a hill with the streets going far round. The rules, in order (`HOME_RULES`,
  `pickHome`): of the houses whose light is in sight within the reach with an honest way, the one furthest off in a
  straight line (ties to the shorter way along the streets, then to the first in the plan); where none is, the nearest
  in sight beyond the reach with an honest way; where no light in sight has one, a hidden one 300 to 700 m off along
  the streets, then 180 to 420 m, then 120 to 600 m, the one whose way is nearest straight and whose length is nearest
  500 m; and where none of these is, no home. Within its bound the way's length does not steer the choice: at play's
  walk such a home is under a minute off, and the scene goes on at the porch. Its porch light stands a metre out from
  the middle of its front, 2.4 m up; where the porch is hidden but an upper window of a house of two storeys or more
  would show over the low fronts, the light stands at that window instead, 1.2 m under the eave. The route there on
  foot is the map's (`planRoute`). Over the first 24 world seeds the light is in sight within the reach with an honest
  way in 16 and in sight at all in 19 (`homeSight.test.ts` pins both); the game's own seed's is 254 m off in a
  straight line, 273 m along the streets. Seeds 1, 7 and 20 take a light beyond the reach (455, 288 and 266 m off).
  Seed 16's lights in sight are all a long way round (the furthest 253 m off and 1316 m along the streets), and in
  seeds 5, 6, 8 and 22 no house's porch or upper window is in sight from the bar's door, the downtown's fronts closing
  the view: those five take a hidden home. A player who reaches the porch finds nothing opens (no press is acted on),
  and the visits go on.
- **The world and the wire** (`coldWorld.ts`): the walk's, with the walker started in the bar's doorway facing out (`coldSpawn`;
  the opening below walks her onto the sidewalk, and under the calm choice she starts there, facing along the route home, toward its
  point 25 m on, `FACE_ALONG`; a town with no house faces up the bar's street, the way the ground climbs); no car in the world; and no press acted on, so no car's door and no building's door opens. The renderer's first build is centred there too (`startOf`). The world's worker still prepares
  the ground around the municipal building, which is downtown with the bar.
- **The side** (`coldSide.ts`) has none of the detective's things: no hand, torch or watch (put down, and F and G not
  listened for), no map (so Tab opens none), no line at a door, no lamp, and the interact and lamp bits taken out of every command;
  the only captions are her lines'. Once the opening has ended the scene walks as play does: W walks at the engine's 5.25 m/s and
  Shift sprints at 7. It steps the visits once a frame after the sync, hands their beats to the scene's listeners, runs the opening,
  the view, her voice, the twitch and the smoke, and begins the catch when the last's hold ends. Its time is played time, at most
  `FRAME_MAX` a frame; a pause stands all of it still (the opening, a turn, the hold, her line, cut and spoken again from its start
  on play).
- **The opening** (`barExit.ts`, pure, with `coldWorld.ts`'s `openingFor`; played by `coldSide.ts`). The scene begins with her stepping
  out of the bar, looking about as she speaks, and the controls are the player's only once her line has ended.
  - **The steps.** She starts in the bar's doorway, `START_OUT` (0.45 m) out of the wall's line and facing out
    (`coldSpawn`). The script walks her `OUT` (2 m) onto the sidewalk over `STEPS` (2.4 s), starting and stopping softly. Her line
    begins at `LINE_AT` (3 s), when she has stopped. Under the calm choice she starts where the script ends, 2 m out and facing
    home, and has no steps and no looks.
  - **The looks**, each reaching its target in `TURN` (1.2 s) on a smoothstep, on the sounds of her line (its marks, 0.90, 4.75 and
    8.59 s into the file, `HER_LINES`): to the nearest red window in sight across the street ("What?"); up to the sky, `SKY` (0.5 rad)
    over the level ("And why"), then down along the empty street away from home `STREET` (1.6 s) later; and to home, pitched to
    its light's height ("Something's"). Where no red window is in sight across the street, the look goes to the nearest one toward home, and with no red
    window at all to the fronts across the street (`ACROSS`, 18 m out and 4 m up). The red windows (`redWindows`, within 60 m) are
    the front windows of homes (and of the flats and hotel rooms over them) that the evening lights in play and the town keeps red
    (all of them within its reach: `sceneRedFor`), and the windows or shop rooms the town lights red for the scene, never home's own,
    0.4 m out of their walls, in sight by the skyline. Where none is across the street within 60 m, the look goes to one on the way home.
  - **The zoom on home** (`openingZoom`, `zoomLensAt`, `widenLensAt`, `stage.lens`). From the turn to home's end at the third mark
    ("Something's") to her line's end, the lens narrows on it, a slow push in on a smoothstep from the game's lens (1.4 rad) to one
    that frames `ZOOM.frame` (40 m) at its distance, never narrower than `ZOOM.lens` (0.45 rad), by the line's clock as the looks are,
    so a pause holds it and a part spoken again eases it back as it does the look. Then, as the controls are hers, it is widened back
    to the game's lens over `ZOOM.widen` (1.5 s) of play. The renderer's part hands it to the engine as the shot's lens. The last
    look is pitched to home's light (`barExitStop`), so the narrow lens keeps a house up or down a slope in the frame. Where home is
    out of sight, "home" for the last look and the zoom is the end of the way's first stretch (`stretchEnd`: walking the route from
    25 m on, the last point within `STRETCH_TURN`, 0.12 rad, of the way to the first and in her sight by the skyline, no further than
    `STRETCH_MOST`, 160 m), at an eye's height over the ground there: the way she is to walk, with no building in the zoom's middle;
    where even its first point (25 m along) is hidden from her, her look ends level along the way there and nothing is framed. Under
    the calm choice, or in a town with no house to go to, there is no zoom.
  - **The side walks her.** Each frame the side hands the engine commands toward the script's place `WALK_LEAD` (0.25 s) ahead
    (`WALK_GAIN`, 4 a second) and sets her look (`setLook`). Jump, sprint and the keys are zeroed, and the mouse, the stick and the
    keys do nothing until the hand-over. The look the script left is then the player's, written once more as it is handed over, so
    nothing the mouse moved meanwhile is kept.
  - **Her line's own clock.** Once her line has begun, the script's time is `LINE_AT` plus the line's clock, so the looks keep to her
    words through a pause, a part spoken again and a stall. The file is cut once at its marks into four parts under one caption
    (`herParts`); a pause cuts the part under way and play speaks it again (at most about four seconds back), and the look eases
    back onto her words over `RESUME_EASE` (1 s). The hand-over is at the later of the script's end and the line's last word
    (`openingEnds`: its length less the quiet at its end), or when the line has ended.
  - **The bar's door** (`doorLeaves`, `doorOpenAt`, `stage.doors`). Its leaf is drawn on the stage: a flat dark slab the doorway's
    width and `DOOR_LEAF_HEIGHT` (2.1 m) high, swung flat out over the sidewalk (`DOOR_OPEN`: a quarter turn, its edge at the side of
    her view), a pair of leaves hinged at the two jambs where the doorway is over `DOOR_PAIR_FROM` (1.4 m). Once she stands farther from
    every hinge than its leaf and `DOOR_CLEAR` (0.5 m) it turns shut over `DOOR_SHUT` (0.8 s), so it never passes through her or her eye.
    The bar's murmur (`indoor(MURMUR_LEVEL, MURMUR_VOICES)`: 0.8 of the room's own level, five voices) is heard through it while it is
    open, in proportion to how far, and goes as it shuts, its close heard once (`door()`). The leaf is gone at the hand-over.
- **The visits** (`visits.ts`, pure, stepped by the side once a frame after the sync, with the player and the eye as the camera has
  them: `cameraView`, the renderer's `project` on the canvas). The creature comes seven times, each nearer than the one before, and
  the seventh is the last. Time is played time (the controls engaged, the player standing, and not held by the loading cover, a menu or
  the console's bar), at most `FRAME_MAX` (0.1 s) a frame.

  | Visit | Comes at | Distance | The view's turn | Its voice | Leaves |
  |---|---|---|---|---|---|
  | 1 | 20 s | 110 m | 1.2 s | a far laugh | in silence |
  | 2 | 38 s | 80 m | 1.0 s | "Almost home now..." | in silence |
  | 3 | 53 s | 55 m | 0.9 s | a dry laugh | with a tick |
  | 4 | 64 s | 35 m | 0.7 s | "I see you." | with a tick |
  | 5 | 72 s | 20 m | 0.6 s | a low laugh | with a tick |
  | 6 | 77 s | 12 m | 0.5 s | "I always see you, little one." | with a tick |
  | 7, the last | 80 s | 6 m | 0.4 s | "Found you." | stays to the catch, 4 s (`DIRECTOR.catchWait`) on: the hold |

  (`VISITS`.) **A visit stays until it leaves her view**: on no timer, from its beat (the view's turn ended: the view is on its head)
  it stays while its figure is in the frame (any of it: its head, its chest, its pelvis or its feet, `stage.inView`, so one looked at
  low, its legs and its pool in the picture, stays) and goes on the first frame all four are out of it,
  the figure and its glow together; one of the first two in silence, a later one with a tick of static (below). The next comes at its
  own time all the same: where the one before still stands, the next's turn begins and the old figure is kept on the stage until it
  leaves the frame (the turn carries the view off it); the new one is stood then where its own place is out of the frame, else at its
  own beat, so it never pops in mid-turn. Where the old one is still in the frame at the new one's beat (at once under calm where the
  new one stands in the frame, with no turn), it goes then, with its own leaving. The stage holds one figure (`stage.figure` says which visit). The beats the visits bring are `visit` (its number,
  place, head, distance and the view's turn), `leave` (how), `hold` (the last, in the frame it comes) and `catch` (4 s of played time
  after the last came, so the hold is the last's whole stay; the creature stays on the stage through the finish). A visit 1 to 6 for which no place in sight is found in time, in the frame
  or out of it, is skipped, and the last always comes.
  - **Where each stands** (`VISIT_PLACE`). In plain sight of the eye: none of the buildings between the eye and its head (1.15 m
    toward the eye of its feet, `VISIT_BODY.headForward`, 9.6 m up) or its chest (7.8 m), by the 2.5D skyline (`skyline.ts`, the
    plan's footprints raised to their eaves), and within `DIRECTOR.seenRange` (170 m). The view is turned to it, so the frame does not
    count. Under the calm choice each step wants its head in the frame of the look the player has, with no turn, and only where none
    has it is the same step tried out of the frame: the view is then turned to it over `CALM_TURN` (2 s), softly as any turn, and its
    stay, its voice and her reaction follow as for any visit (a calm player facing a wall is turned to each visit rather than shown
    none). The search runs from the
    visit's time as that visit grows older, step by step (`VisitHow` records the step that placed it): `rule`, to `searchFor` (2 s):
    within `tolerance` (15 %) of its distance and nearer than the visit before by at least `GAP` (0.5 m), on a spot of the town's street
    graph (`coldTown.ts`) or off the spots on open ground (no building footprint within 1 m of its own, ground no lower than the sea),
    visits 1 to 3 (`aheadUntil`) within `aheadCone` (70 degrees) of the way the player faces; `nearer`, from 2 s: any distance nearer
    than the visit before, down to where the next can still stand within its own tolerance; `anyBearing`, from 4 s, visits 1 to 3:
    the cone let go (the turn finds them); and `skipped`, 6 s (`SKIP_AFTER`) past its time: a visit 1 to 6 with no place, in the frame
    or out of it, is not played,
    and the next keeps its own time. One attempt tests at most `SIGHTS` (512) lines of sight and weighs at most `PLACES` (1,024)
    places, in a fixed order, retried every `RETRY` (0.25 s) and gone on from where it stopped while the player stands as they did.
  - **The last** is never skipped. `lastOpen`: 6 m (`VISIT_PLACE.lastOpen`, within the tolerance) on open ground whose height is
    within `STEP` (1.5 m) of the player's, in sight, the bearing nearest the facing first; `lastNearest`: the same at the nearest
    distance to 6 m, from `LAST_LEAST` (3 m) out in steps of `LAST_STEP` (0.5 m), less than the visit before; and `lastWalkable`,
    from `searchFor` (2 s) into its search: 6 m on the nearest walkable open ground at any bearing, in sight or not, and at the very
    last 6 m straight ahead. Its list is built and sorted once and weighed again about the player each frame. Under the calm choice
    the first two want its head in the frame, and only where none has it is it tried out of the frame: the view is then turned to it
    over `CALM_TURN` (2 s), as for visits 1 to 6, and the last held `CALM_HELD` (1 s) past the turn's end, never less than its stay, and
    until her scream has sounded `SCREAM_HEARD` (1 s) after its spoken words end (`VOICE_DELAY`, 0.15 s, after the turn, and its words). Where the frame
    is wanted, calm stands the last at the nearest distance to 6 m that shows its head (10 to 11 m on the game's seeds): a 9.6 m head
    is in the frame at the game's lens only from about 9.5 m.
  - **The stage** (`Stage`, `director.ts`, written by the visits and read by the renderer's part): the creature facing the eye every
    frame, `fade` 1 while shown, its glow placed as below, its joints (`stage.joints`), its smoke (`stage.smoke`) and the bar's
    door's leaves (`stage.doors`).
  - **Its glow** (`placeGlow`) stands behind it on the line from the eye, at the height the eye sees its middle against, facing the eye,
    and fades in over `cardFade` (1 s). It stands `CARD_BEHIND` (35 m, the street film's card) behind where that line is clear; where
    a building stands nearer on it, which would hide the card and leave a dark figure on a dark front, `CARD_MARGIN` (1.5 m) short of
    the building's face (one line of sight a frame), and never nearer than `CARD_NEAREST` (3 m). Nearer than 35 m it is scaled to cover
    on the screen what it would at 35 m and dimmed to half its light (`CARD_DIM`) at 3 m, so it reads as mist lit on the wall and not
    as a lamp; it comes nearer at once and goes back out over `CARD_EASE` (about half a second).
  - **What stays of the director** (`director.ts`): the stage and its types, `placeGlow`, `figureShows` (whether a figure's points
    show to the eye) and `DIRECTOR`, the numbers the scene's earlier placement was tuned with. Of them only four are read: `seenRange`,
    `cardFade`, `ladder` (the creaks' renders' nearnesses, read by `coldRenders.ts`) and `catchWait` (the last's hold and the swell's
    longest span, `coldMix.ts`); the rest are read by nothing. The street film (`client/src/film/`) has its own stage and shares only the creature's geometry
    (`creature.ts`, whose single mesh it still draws) and its glow card (`glow.ts`); it reaches neither `director.ts`, the visits nor
    the smoke, and the street film's test holds that play's game reaches none of them.
- **The view** (`lookSteer.ts`, pure: no engine, no clock). The side hands it each frame's seconds and whether the frame is played, and
  writes the look it returns with the engine's `setLook`. A **turn** goes from one look to another over its seconds by the shorter
  way in yaw, on a smoothstep (starting and stopping with no speed); its last frame is the target, and the frame after it the view is
  the player's again. A **follow** eases toward a target read each frame (a head that twitches) with a time constant of `FOLLOW_EASE`
  (0.12 s) rather than snapping to it, and holds until released. While either runs the player's own look is dropped, never kept for
  later, and a frame not played (a pause, the loading cover) changes nothing, so a turn goes on along the same curve when play
  resumes. A turn's length that is no number or not over zero is taken as none, and a followed target that reads no number holds
  the look where it is. `aimAt(eye, at)` is the engine's eye ray inverted, the pitch held within the engine's limit.
  - **At a visit** the view is turned to the creature's head over the visit's turn, her feet stopped, her breath held; as the turn
    reaches the head (at once, after `BREATH_CATCH`, 0.12 s, where the visit has no turn, as under the calm choice in the frame) its voice comes
    on the next frame, the one in which that look is drawn: what of the voices is under way cut, then the creature's line, in that
    frame, and her reaction as its line ends. The controls are then the player's again, still facing it.
  - **At the last's hold** the view follows its head (or, where no turn went before it, holds the look the player has) and she can neither
    look away nor move, through any pause, until the catch, when her scream is cut.
- **The voices** (`herLines.ts`, `creatureLines.ts`, `herVoice.ts`, the drive in's cue player, `client/src/game/driveIn/cues.ts`).
  Her eight lines in `client/assets/audio/` with their manifest (`coldline.lines.json`; ids `her.01` to `her.08`, which the
  translations key on): the opening, as she steps out, and one at each visit (`v1` to `v7`, her reaction before its words inside the
  same file; `v1` "Oh my God. What is that?"). The creature's seven, one a visit, recorded sound files with their own manifest
  (`coldvoice.NN.mp3`, `coldvoice.lines.json`; ids `monster.01` to `monster.07`), captioned with their words or "(laughs)". At a visit
  one cue player runs both (`visitLines`): the creature's line from the beat, on the scene's own bus (`coldVoice`), played to its last
  sound and `VOICE_RING` (50 ms) after it, faded to nothing there as it is loaded (the last's to its spoken words' end, its room's
  ring faded to nothing over her scream's lead, 0.13 s, so it is gone as her first sound comes); hers on the engine's voice, from the moment its line
  ends at visits 1 to 4, at visits 5 and 6 (`OVER_FROM`) `OVER_AT` (1 s) after the beat, over its line, as panic, and at the last
  (`WORDS_FROM`) as its spoken words end (its manifest's `voiced`, where the file falls under an eighth of its peak, before its room's
  ring), so each of her reactions is heard a second and more before anything cuts it, the scream about a second before the catch.
  Each has its own caption line: the creature's on the HUD's `setHeardThey`, a line of its own over hers in its own colour, up from its
  first word to its line's end, and taking no room and keeping no old words while it has none; hers on `setHeard`, from her first word to her last; neither sized to its words. Both are cut under a
  pause and spoken again on play as the drive in's lines are, fetched and
  decoded as the side is made (`loadHerLines`: hers handed over as soon as they are in; the creature's put in their places as they
  come). The next visit cuts whatever of them is under way (`cutLine`: the smallest call that cuts it, at once), and a party or the
  catch ends them and their caption.
  - **Their levels** (`voiceLevel`, `herLevel`, `coldMix.ts`): the creature's line at its visit's peak (`visitVoice`, -14 dBFS, at the
    first, rising `visitVoiceRise`, 1.5 dB, a visit to -5 at the seventh, never over `VISIT_VOICE_MOST_DB`, -3), hers at full, each
    brought down where at their peaks its sum with what sounds with it would pass `SUM_CEILING_DB` (-1 dBFS) less `SUM_MARGIN_DB`
    (0.5 dB): the motif's phrase at visits 1 to 4, both breaths at their sprint's lift held `BREATH_HELD_DB` (-20 dB) down, the
    creature's rattle at its loudest, the tick of static a figure leaves with (`LEAVE_TICK` of the crackle, `CRACKLE_PEAK`), the build's
    frames (`mix.burst`) from visit 6 (whose voices may still sound as the hold begins), and under the last's hold the swell at its
    loudest before the line's end (or the catch, which cuts it). Where hers comes in over the creature's line, she is spoken at no less
    than `HER_OVER_LEAST` (0.4) of her file where the creature's line can be eased down under her to make the room (`overLevels`,
    `coldVoiceTo`), never more than `EASE_MOST_DB` (10 dB) under its own level, her line taking what room is left; the creature's line is
    given its level back as hers ends. The master has no limiter, and a limiter there would change the finale. Her breath
    is held from a visit's coming to her reaction's end (`coldHoldBreath`, time constant `BREATH_HOLD_TAU`).
- **The visits' sounds** (`coldRenders.ts`, `coldSound.ts`; the voices are above).
  - **The snaps** (`sound/snap.ts`): four renders, three dry snaps (pops a few milliseconds apart ringing a bone's body from 1.9 to
    4.7 kHz over a low knock) and one wet creak, played in turn (`coldSnap`) each time a joint begins to snap, mono and panned like the
    creak, `snapUnder` (-18 dB) under the voice of the visit whose voice came last, at the louder ear.
  - **The motif** plays at visits 1 to 4, with the creature's voice: the phrase `a0` to `a3` of that visit, `MOTIF_UNDER_VOICE` (12 dB)
    under the voice's peak (`visitMotifLevel`), the one before taken away over `APPEARANCE_CUT` (0.8 s) first. From visit 5 the voice
    comes alone.
  - **The leaving.** A visit from the third leaves with a tick of static, the crackle at `LEAVE_TICK` (0.4) of its mix level.
  - **The creak.** Only the first visit creaks, far off at its place (`creak1`, `VISIT_CREAK`), panned by its bearing and darkened
    by its distance; the nearer visits have the creature's voice. The frightened breath comes in at the first visit (equal-power over `breathFade`,
    2 s) and never gives way to the settled again.
- **The body** (`creatureSkeleton.ts`, `twitch.ts`, `creature.ts`). The creature near is drawn as a skeleton of fourteen segments
  (`creatureNearParts`: the pelvis the root, then the chest, neck, head, each arm's upper arm, forearm and hand, each leg's thigh and
  shin with its foot; 3,296 triangles, the street film's single mesh 688), cut at the joints, each cut inside the body domed past it so
  that a turned joint shows a knuckle and never a hole, at rest the outline of the street film's figure within 2 %.
  - **The pose** (`poseSkeleton`, `posePlaces`): each joint's angles turn its segment about its pivot as the creature's frame stands
    at rest (yaw about up, pitch about its right, roll about its facing) after the segment it hangs from. The head is carried by the
    neck but faces the eye from its own pivot (its turn within `HEAD_TURN_MOST`, 1.9 rad, of the body's facing and its tilt within
    `HEAD_TILT`, -0.6 up to 1.4 rad down), and only then takes its own twitch. Nothing is posed under the soles' ground: a leg or arm
    whose angles would put a corner of its mesh under it is posed at the most of them that does not (`holdClear`). It poses into
    records made once for each skeleton, and nothing is made in a frame.
  - **The twitch** (`twitch.ts`): pure numbers, each joint on a clock of its own drawn from the scene's seed and the visit, stepped by
    played time in fixed steps of `TICK` (1/240 s) so that the same seed twitches alike at any frame rate. A **snap** turns a joint 10 to 60
    degrees (`SNAP_LEAST`, `SNAP_MOST`) within 30 to 80 ms, fast at first and settling, holds, and snaps back to rest or on to another
    angle. A visit starts afresh at its voice (every joint at rest and its draws its own), and with none on the stage nothing begins. The
    nearer the visit the more joints move at once and the shorter they rest (`BY_VISIT`): one at a time and two joints at least at the
    first, a snap drawing others with it from the fifth, several at once by the sixth with no rest over 0.5 s; the first snap comes within
    0.1 s of the voice at every visit. The head snaps out and back within `HEAD_BACK` (0.3 s). A leg turns only outward, so its sole
    lifts, and only while the other leg is at rest, so a foot is always down.
  - **Calm** (the calm choice or the device's reduced motion): smaller snaps (`CALM_SIZE`, 12 to 24 degrees), eased in and out at
    `CALM_SPEED` (20 degrees a second, so no frame shows more than 25), the head does not snap, and a snap is heard at
    `CALM_SNAP_LEVEL` (0.12) of its level.
  - **In the side**: the twitch is stepped after the frame's beats by the frame's played time, at the visit whose voice has come (until its
    figure leaves the stage, whatever visit comes meanwhile), its angles
    written to `stage.joints`, and each snap's heard (`coldSnap`, at most `SNAPS_A_FRAME`, 3, a frame) panned by the bearing from the
    eye to the joint (`jointAt`). It starts over whenever the stage's figure is another object.
- **Its smoke** (`smoke.ts`, `shaders/smoke.wgsl`). Three thin black streams run down from the creature's shoulders and its head to the
  ground and make a pool under it, both growing with each visit: the pool from 1 m across at the first (`SMOKE.poolFirst`) to 5 at
  the seventh (`poolLast`), a stream's half width at its foot from 0.025 to 0.16 m. Near black (`SMOKE_COLOUR`), never lit, drawn
  with the air over it.
  - **Two meshes, made once** at the scene's making (`SMOKE_TRIANGLES`, 778): the streams, ribbons of 16 rings of two vertices
    (`streamGeometry`), and the pool, a 21 by 21 grid over its disc (`poolGeometry`). Every triangle is wound by the engine's rule
    (the pool's fronts up, each ribbon's toward the eye).
  - **The streams are written in place each frame** (`streamPositions`, 96 vertices sent with `updateMeshPositions`): each runs
    through eight points held on the posed body, down the front of the chest, the pelvis and the legs (from the shoulder's top or
    under the jaw), to its foot on the ground inside the pool's solid part, joined by a curve, so it bends with the twitching and stays
    clear of the body, each ring a ribbon turned square to the eye.
  - **The pool is laid on the ground** (`drapePool`): its heights read once at each of its points from the drawn ground, in the frame
    after the figure stands somewhere new (never the frame it appears in), each vertex at the highest of the points about it, 2 cm
    (`SMOKE.lift`) above, so no triangle goes under a slope or a curb.
  - **Moved by its shader**: the streams' pattern runs down them and the pool's edge drifts by a clock the side runs by played time
    (`stepSmoke`: still in a pause, at `SMOKE.calmDrift`, 0.15, of its speed under calm), written to the two materials with the
    pool's radius (`smokePlugin`). The edges waver where the pattern is thin and the middle of a stream is solid at any range; the
    pool is solid to `SMOKE.solid` (0.4) of its radius. The noise's hash uses no `sin`.
  - **Drawn** in two blended draws held at `SMOKE_OPACITY` (0.999) from the scene's making, so no fade crosses 1 and asks for another
    pipeline; it fades and goes with the figure. Its sort point and the body's and the glow card's are the world's origin, so from every
    view they draw in the places card, body, smoke, then the motes, the mist and the rain.
- **The last's hold** (`hold`). In the frame the last comes, the finale's build begins under it: the scare is anchored at its
  first section's start (`scare.anchor("lull")`, the section's name in the score), the low swell (`coldSwell`) rises under it where the scare
  plays its full variant, the world's beds drop and the echo's send closes (a `lull` beat is heard, `hear({ kind: "lull" })`), and
  the player is held. The build's 107 frames (3.6 s) run over the 4 s of the hold, and the catch comes when it ends. Where the clip is not
  shipped there is no scare, so no build and no swell: the beds still drop, the echo still closes, the player is still held, and the
  catch comes after the same 4 s.
- **The creature in play** (`creatureParts.ts`): the cold open's renderer part wraps its town's with the creature (a mesh a segment,
  one in its own frame each, placed each frame from the stage's joints, opacity the stage's fade through Lite's `setMeshOpacity`,
  which leaves its material as it is and below 1 draws it in the sorted blended pass without writing depth, after its glow card; the
  fade is every segment's together, and where the renderer refuses any, shown whole from half its fade), its glow (the street film's
  card built in its own frame, turned to the eye, its opacity the stage's fade), its smoke, the bar's door's leaves (one unit slab
  scaled, `COLD_DOOR_MESH`), and the lens the stage asks for (`stage.lens`, the opening's zoom on home) handed to the engine as the
  shot's. Home's light is no card: the town's part washes the house in it (below, "The cold open's light"). They read the stage the
  visits write, one record for the game's life. Play's
  renderer part has none of them.
- **The cold open's light** (`coldLight.ts`). The town is dark but for the sky, a third of the title's red windows and home.
  `COLD_WINDOWS` (`coldWindows.ts`) is the title's red with `shops` 0, `others` 0, `litSteps` 10 and a third of its `darkWindows`,
  which each town's own keep replaces (below). `shops` darkens
  every glow with a unit's hours by its share (the room behind a shop's or an office's glass and its lit signs, lit then by the
  scene as a shut unit is, `hoursCodeFor`), every lit sign with no hours, and every glow the day alone keeps (`DAY_GLOW_CODE`: a
  vacant shop's paper, an office's blinds, a motel's windows, a pump); at 0 the light a shop's window throws on the street is
  dropped from the lamps (`lampsLitBy`). `others` 0 puts out every other night glow (the street lamps' and the harbour's lenses,
  shown then as unlit glass, the porch lights, the boats' cabins) and the light the lamps throw, which is then not written at all.
  `litSteps` keeps a window lit in play red only where its night code's on-step is under it (`townWindowLight.wgsl`, and `litKept`
  in `windowNight.ts` for the same choice on the CPU; a home's are 0 to 29): a scatter. Each town's own keep (`sceneRedFor` in
  `coldWorld.ts`, handed to the town's part as `sceneKeep` and written by `writeSceneKeep`): every window lit in play within 60 m of
  her stop (the reach of the windows her first look finds) stays red, and the never-lit ones the title lights red keep its share there
  (`townKeepAt`: a circle of 70 m and its share); over the circle's last 10 m (`KEEP_TAPER`) the keep falls smoothly to its thinning
  past it (`keptSteps`, the same on the CPU), so the circle has no hard edge and no ring; past it the on-steps kept are chosen so the
  town's red windows are a third of its lit ones overall (none past it where the circle alone holds more), and the never-lit ones'
  share is the title's times the same. Where no window lit in play is red in sight across the street from the bar, the nearest windows
  or shops' glass across the street in her sight are lit red for the scene, up to three, each a box in its front's own frame
  (`townForceA0` to `C3`; `windowBox`, `upperBox` and `glassBox` lay them as the drawing lays the windows, from the building's floor,
  not the street's ground; `inForced` tells them on the CPU): a window's surfaces in its box glow red as a lit window does, and the
  room behind a shop's glass, between the glass's ends and from its sill to its head, is lit red by its own light, as the film's
  rooms do (`townForcedRed.wgsl`), reaching no neighbouring window, unit or storey; where nothing stands across the street (a bar facing the water) and nothing red is
  in her sight toward home, the nearest in her sight, those toward home first. Over world seeds 1 to 24 and the game's, her first look
  finds a red window in sight in every town, across the street in the 11 where anything stands there in sight. In play and the title
  film the keep is everything (`townKeep` 1, 50; no circle; no place lit).
  Home is washed whole in a soft white by the town's material (`townHomeWash.wgsl`, gated on its gain in `townWashC`, 0 in play):
  a box on the plan's own axes about the house (`homeBox`: its footprint, 0.6 m about it for the eaves, 4 m out over its porch and
  steps, from under its walls' base to 1.5 m over its roof), inside which every surface is lit by the wash (its own colour raised to
  a floor of 0.35, a little less toward the top) and every window (never lit, or lit with a window's glow) glows the wash's colour
  whole. Past the box, out to 2 m, only the ground before it catches the spill (a surface facing up, at most 3 m over the box's foot):
  no neighbour's wall, window or roof is washed. The town's part reads it each frame at the eye (`townPartsWith`'s `wash`, handed the
  frame's lens too), and writes it in place, telling its materials only when a gain moves. The gains follow the eye's distance
  (`washGainsAt`): walls 5.3 and windows 3.95 from 200 m out, the house the town's one bright white thing; down to 1 and 1.45 by
  40 m, where a middling wall stays under the halation's threshold (0.5) and the house does not swell into a ball of light at the
  porch. While the lens is narrowed (the opening's zoom on home, which frames it as large as at the porch) the windows keep their
  gains, so home's light never dims, and the walls are eased toward `ZOOM_WALLS` (1.75) by the share of the way the lens has gone
  to the zoom's narrowest (`zoomWalls`): the house is not veiled in its own halation, its windows read brighter than its walls, and
  every gain stays within the halation's bound (2.62). Through the game's own lens the lens is no part of them. Its colour, `HOME_WASH` (1, 0.395, 0.39), is a warm salmon so that the grade's teal pull leaves it white: a
  middling wall and the windows reach the screen with red, green and blue within 0.03 of one another at the porch and within 0.055
  on the way there, a dark roof and the palest paint within 0.06 (`coldLight.test.ts`, through the engine's own arithmetic of the
  grade). Its glow measure is its red over the rest (0.605); the far windows reach 2.61 of it, under 2.62, past which the halation's
  taps throw copies of a source this small.
- **The beats heard** (`coldCues.ts`): every beat (each visit, its `voice` as the view reaches it, its leaving, the last's hold as a
  `lull`, the catch, the catch's sting, which says whether the scare's finish plays from it, and, only where it played, the `black`
  at the finish's end) is handed to the scene's listeners. The motif's cues are one: at the voice of visits 1 to 4 its phrase (`a0` to
  `a3`, higher, louder and the pause shorter each time), silence in the hold (what sounds goes over `LULL_FADE`, 1.5 s), the top chord
  struck at the catch and cut by the sting, each at the scene's mix's level for it and skipped where it is not yet rendered. The scene's
  own sounds are the other (`coldSoundCues`): see "The cold open's sound", next.
- **The cold open's sound** (`coldSound.ts`, `coldStride.ts`, `coldMix.ts`, `coldQueue.ts`, `coldPageAudio.ts`; the
  instruments, pure arithmetic from parameters and a rate to stereo samples, under `sound/`). The scene's own sounds are worn
  by the cold open's own bus (`coldBus.ts`: the game's sound with the scene's beside it, made only by `coldGame.ts`; play's
  game loads none of it, which `test/film/streetFilm.test.ts` holds), and make nothing, not a node, until the cold open's
  side starts them (`coldStart`). At its first frame the side starts them and unlocks the session's bus itself
  (the Play click that took the mouse came before the bus was made, and the engine unlocks it only at a click in the
  session; where the browser holds a context made outside a gesture suspended, every key, click and touch asks it to run
  until it does). The
  graph, built once:

  ```
  steps ─┬────────────────────────────────────────────────┐
         └─ send (mono) ─ convolver (street echo) ─ echo ──┤
  breath settled ─┐                                        │
  breath frightened ┴─ breath ─┐                           ├─ out ─ the bus's scene
  gutter ─ level ─ mono ─ pan ─┴─ loops (held in pause) ───┤
  creak ─ low-pass ─ level ─ mono ─ pan ───────────────────┤
  swell ─ level (the hold's clock; cut at the silence) ─ loops ┤
  zip ─ level (the catch's bright swell, to the silence) ──┤
  tear, crackle ─ level (the scare's frame's) ─────────────┘   (the bus's scene held at `silence` before the sting)
  snaps ─ level (under the visit's voice) ─ mono ─ pan ──────────────────────────────────────────────┤
  hit (no finish) ─ level (its own) ─ the same shaper, its level after it whole ─ the bus's master
  hit (the finish's) ─ level (under the roar) ─┐
  crack ─ level ───────────────────────────────┤
  roar ─ hold (pause) ─ level ─────────────────┤
  air ─ hold (pause) ─ level ──────────────────┤
  shriek ─ hold (pause) ─ level ───────────────┴─ drive ─ shaper (the finish's curve) ─ level (the finish's frame's) ─ the bus's master
  ```

  - **Rendering.** Every buffer the scene plays is rendered once at its context's rate while the scene loads, from one queue
    (`COLD_RENDERS`, `coldQueue.ts`), what is heard first first. The arithmetic runs in the scene's own render worker
    (`coldRender.worker.ts`, `coldRenders.ts`, `coldRenderWorker.ts`), made at the bus's unlock and ended with the scene, asked for
    the whole queue at once and handing each render back as it is done with its channels transferred; the page only makes each
    buffer and fills it, a slice a frame (`renderSlices.ts`: no slice goes past `SLICE_MS`, 4 ms, of the page's clock, and a
    large buffer, `LARGE` samples or more, is made or filled first in a slice of its own). The worker says it is ready and
    that it is busy (every `BUSY_MS`, 250 ms of its own clock); a render waited on `RENDER_DEADLINE_MS` (2 s) with no word that the
    worker is on its way to it is rendered by the page and the worker goes on with the rest, and one that never says a word
    (`WORKER_LOAD_MS`, `WORKER_SILENT_MS`), errors or sends a reply that cannot be read is ended and the page renders the rest,
    a slice a frame. Every instrument is a generator of grains (`Work`, `GRAIN`, `dsp.ts`) that the page's slicer or the worker's
    whole run drives alike, so the samples are the same either way. The order: at its head the joints' snaps (ready long before the
    first visit, at 20 s of play), then the walk's first sounds (the street's echo, the steps at the walk's and the sprint's weight,
    the settled breath, the gutter, the frightened breath and the first creak), the motif's phrases `a0` to `a3` in visit order, then
    the finale (the scare's tear, crackle and
    swell, the hit, the roar, the bright swell, crack, air and shriek, the blast, the catch's chord and the title card's fall),
    and last what the walk does not play (the omen's creak and phrase, the fifth phrase, the creaks after the first). A sound
    whose samples are not ready when its beat comes is skipped, never rendered on the beat. Once the queue is done its frames are
    the session's after this one (`scene.spare`: the drive in's music, a slice a frame) until the catch begins.
  - **Steps** from the player's own movement (`coldStride.ts`): a step each time the ground covered passes the stride
    (1.25 m at the walk's speed to 1.45 m at a sprint's, by the speed), the feet in turn, never the same variant twice
    running, the sprint's samples at a sprint's speed; none standing, paused or in the air. Dry on the scene's bus, and
    through the street's echo (a convolver of the instrument's response, unnormalised, fed a mono send).
  - **Breath**: the settled loop from the start, giving way to the frightened at the first visit, equal-power over
    `breathFade` (2 s), and never back; a little louder and quicker at a sprint; held `BREATH_HELD_DB` (-20 dB) down from a visit's
    coming to the end of her reaction (`coldHoldBreath`).
  - **The snaps** (`coldSnap`, on the scene's own bus; see "The visits' sounds" above): a snap each time a joint begins to snap, panned
    like the creak, under the voice of the visit whose `voice` beat came last. One asked before its samples are whole is skipped, never
    played late, and none plays after the catch or the end.
  - **The creak**: the first visit's, far off at the place it stands (`creak1`, rendered at its nearness); none after it. Each frame it sounds it is summed to mono and panned equal-power by its bearing
    from the player's facing (3 dB given back before the panner, `PAN_LAW`, so the levels hold ahead and the side carries no
    more power), levelled by its distance through the mix's table, and darkened by a low-pass that opens as it nears, each
    written only when it moves. Never two at once: a new creak takes the last away over 0.15 s.
  - **The gutter** runs at the bar's downpipe (`gutterPlace`: the end of the bar's front nearer its door, 2 to 8 m from
    it), mono and panned as the creak is, fading with distance to nothing by 40 m.
  - **The world's beds** stand lower and duller in the scene from its first frame: half the world's bus (about -6 dB) under
    a 5 kHz low-pass (`worldShare`, `worldLowpassHz`), through the bus's muffle of the world (the game's `SoundHost.muffle`,
    which takes the world's every bed, the rain, the wind and the surf, and nothing on the scene's bus), so the rain's hiss
    sits under the rain the look draws. **The scene's rain** is drawn plainer than the title film's (`COLD_RAIN` in
    `coldGame.ts`: the title's rain with its streaks at alpha 0.7, width 0.6 and light 0.4, and everything else the title's: its fall, length,
    clear space, lens and splashes), in the cold open's own look (`COLD_LOOK`: the title's with that rain); the title film
    and the street film keep the title's. The engine bakes a look's rain into the renderer as it is made, so it is not turned
    while a session runs. **The last visit's hold** (the `lull` beat) takes them 6 dB under that over 0.8 s, the muffle asked each
    frame along the fade and at most once a frame, and closes the echo's send over the same. The muffle is opened fully as
    the scene ends.
  - **The catch**: its swell and its silence (`CATCH_STRIKE_MS`; below, "The cold open's scare's sound"). **The sting**: the
    hit at once on the bus's master; the scene's own bus down and every source of it stopped within 30 ms; and the world
    taken out with the black (`fadeWorld`, which takes the scene's gain and so the rain, the wind and the motif's chord,
    and not the master the hit is on).
  - **The scare's sound**: see "The cold open's scare's sound", under "The scare".
  - **Paused** (the controls let go), and under the opening's cover, nothing is triggered and the loops are held down
    within 100 ms; they come back with play.
  - **The title card's music** (`sound/strings.ts`) plays on the page's own audio (`coldPageAudio.ts`, made with the page):
    the session's bus is closed as the scene's session goes, and the detective's comes on at the card's cut with no press in it (`playSound.on`; see "The drive in"). It is a
    loud, screeching mass of strings that comes in with the title: fourteen high bowed voices in the motif's key (B flat, B,
    E, F and their neighbours) over three octaves, bright, with a wide uneven vibrato, the bow shivering 11 to 17 times a
    second, grit and a quick scoop up into the note, some sliding up five semitones and some down two over four seconds;
    five low bowed voices; low strings struck hard at 0 and 2.35 s and left to ring (stiff strings' partials, a thud, a
    scrape); the voices leaving raggedly about five seconds in, leaving four high, airy, shivering tones over a beating low
    ring; the strings' body (bumps near 2.9 and 4.6 kHz) and a small room of combs and all-passes. No melody, no rhythm but
    its two strikes. One render, 6.8 s long (the card's 6.3 s and the half second after its cut), held under a soft ceiling
    at -1.9 dBFS: measured at full volume, its first second -13.1 dBFS RMS under the rise below (-12.5 of the instrument alone)
    and 1 to 4 s -12.5 (the measured target's -12.3 and -12.8), each band from 250 Hz to 8 kHz within 2.1 dB of the target's,
    its peak -2.1 dBFS, its first 5 ms peaking at -28 (under the rise: the instrument's own are at -5.3, and the rise is the
    gain's, not the render's). It is about 0.4 s of arithmetic at 48 kHz, so it is the scene's render queue's last job and
    is rendered a slice a frame (about a millisecond or two of a frame, the first slices smaller), long before the card;
    nothing of the scene waits on it, and where it is not ready on the card's beat the card is silent rather than late. The
    page's context is opened at the scene's unlock and waits suspended once the music is rendered while nothing is owed; the
    sting runs it again (`cardAhead`, with the mix's `card` level); the card's first frame starts it (`handOff.ts`), rising in from 26 dB down
    (`CARD_IN_FROM`, 0.05 of its level) to its level over 200 ms (`CARD_IN_S`) as a straight ramp of its gain, written once on
    the context's clock, and under the page's volume (the engine's default, which every session starts at) and mute (read where the shell keeps it, while it
    plays); from the card's cut (6.3 s on) it is scaled to silence over half a second and stopped, all on the context's own
    clock; every way out of the card stops it at once. A scene played again on the same page has its music too. The mix's
    motif numbers are cuts only: the motif is the reference the rest is mixed under.
  - **The mix** is one record of named numbers (`COLD_MIX`, `coldMix.ts`), each with its reason: tuning by ear is changing
    numbers there, or live through `mix()` (below).
- **The catch** (`coldCatch.ts`) begins when the last visit's hold ends (the visits' `catch` beat, 4 s after the last came). It writes the seen flag as it begins, so a player who
  quits before it sees the scene again, holds the player, and tells the scare the sting comes in 0.77 s (`CATCH_STRIKE_MS`:
  the catch's swell, `CATCH_SWELL_MS`, 0.32 s, then its silence, `CATCH_SILENCE_MS`, 0.45 s); on the sting, in one
  callback, it goes black, the scare's finish draws its first frame and the scene's hit sounds. Where the finish plays it
  waits on the finish's end (frame 57, 1.9 s after the sting, after the patterned stretch; half a second under reduced
  motion), hears the `black` there, and ends the scene 1.6 s later (`CATCH_BLACK_MS`), counted on the scare's own clock
  (`afterEnd`: it stands still in a pause and runs through a stall), so the scene's end, the title card's beat, comes as the
  blast's fade over the black ends on the audio clock (within a frame), and whatever of the finish's sound is left is cut
  there at once; with no scare (the clip does not ship, or the page cannot draw it) it ends the scene 1.6 s after the sting. From the catch on the side holds the frame, so no renderer is swapped
  under it. **Calm:** `flashChoice.calm()` (`game/flashing.ts`), true where the browser says `(prefers-reduced-motion: reduce)`
  (`prefersReducedMotion`) or the player ticked the title page's checkbox, is read by the catch as it begins (its
  `reducedMotion` field) and by the scare as its first section starts (the last visit's hold, or the catch), which then plays its calm
  variant. The scene's sound goes by the scare's one reading (`scare.calm`), so picture and sound never differ.
- **The hand-off** (`handOff.ts`, `titleCard.ts`). The scene's end puts up a title card over black in the document's body:
  the title in the title page's type, up at once at full on the scene's end with its music, and "Click to begin" when the
  pointer's lock was lost. The card is a fixed length: its title is cut to black `CARD_MS` (6.3 s) after its first frame,
  the music scaled to silence over half a second from there, and the screen held black and silent for `CARD_BLACK_MS`
  (0.75 s) at the least. The card asks for the lock as it goes up, which moves a held lock off the old canvas, so the
  session's going does not lose it. Once the card has been painted the page renders the game's address again (a
  `popstate`, the router's own path): the shell lets the cold open's session go and launches the detective's (the drive in's, where the world has a run: "The drive in") on the same
  token, asking the page for its opening, which is the card. The card covers the session until it is ready; once the
  black's time is up and the session is ready (the black held, silent, until it is) the session's controls take the mouse
  (or, where the lock was lost, a click on the card or the black does, "Click to begin" showing on either), and then at once
  the cover lifts and the card leaves the page: a cut, no fade, made by one call (`cutTo`, which a scene put between them
  would take the place of). Reduced motion has the same card, cut, black and cut to the game. The page keeps the card until
  it ends by its own road, and ends it on every other road away, its music with it: back to the title, `coldopen`, or any
  other session's start.
- **`coldskip`, the switch for scripted pages** (`coldOpenCommand.ts`, `coldOpen.ts`, `page.ts`): on the **title page's** address,
  `?cmd=debug;coldskip` (any build) or `?cmd=coldskip` (a development build only), a Play does not play the opening: it is the
  detective's session. It is read when Play is pressed (Play drops `cmd=` from the session's address), writes no flag and changes
  nothing in storage, so the next first Play without it plays the scene. Without the debug rule (a production build with
  `?cmd=coldskip` and no `debug`) it is ignored. It changes nothing for a party, wins over a queued Settings replay (which stays
  queued), and leaves the console's `coldopen` alone; typed into a session it answers that it belongs on the title page's address.
- **The console's `coldstate` and `coldnext`** (a development build or `?cmd=debug`; answered once the session has had a
  frame): `coldstate` shows the visits' state in a line and writes the whole of it to the browser's console as JSON;
  `coldnext` brings the next visit at once (the one on the stage goes), in the last's hold the catch. Outside
  the opening they say it is not playing. Under the same rule, while the scene's session runs, a measuring tool has
  `globalThis.__portAshtonCold` (`coldDebug.ts`): `state()`, the scene's state, as a plain copy: its `phase` (`walk`
  before the first visit, `visits`, `hold` and `caught`), the visits' own (`step`, how many have come, the one on the stage and
  how far off it stands, its fade, how each was placed, `how` and `record`, whether the scene is calm) and the creature as it
  stands, with the player's place and facing, the eye and home's light; `next()`, what `coldnext` does, returning its line; and `route()`, the way home on foot from the scene's start as the scene plans it
  (`homeFor`'s route), points `{x, z}` in walking order from the bar's door to the porch, a copy, or none where there is no
  home; and `light(values?)`, home's wash to tune on the screen (`homeLight` in `coldLight.ts`, a knob made once per
  game in `coldGame.ts` as the stage is): with nothing, its values in force; with an object, any of `r`, `g`, `b` (its
  colour before the grade), the walls' gains far and near (`gain`, `nearGain`), the windows' (`windows`, `nearWindows`),
  all 0 or more, and `from` (metres, over 0) and `near` (metres, 0 or more and nearer than `from`) set, drawn from the next
  frame, and the values then in force; with them `thresholdGain` (the look's halation threshold as a gain of that colour),
  `tapStep` (the halation blur's step, drawn pixels), and `drawnGain` and `drawnWindows` (the gains on the latest frame);
  `mix(values?)`, the scene's
  mix (`COLD_MIX`): with nothing, its numbers in force; with an object, any of them set on the live scene and the numbers
  then in force; and `audio()`, a `MediaStream` of everything the page's sound sends to its output, for a recording made in
  the page: the session's bus tapped after its master (the world's beds through their limiter and the scene's bus, after
  the volume and the mute) and carried into the page's own context, with the title card's music; made on the first call and
  the same stream after, null before the bus is unlocked. The page's context is then kept for the page's life, so the
  stream goes on across the hand-off with the card's music in it; the scene's bus in it ends with the scene's session, and the
  detective's session's bus is not in it. With them, the scare's: `state().scare`, its section and frame on screen (null
  when nothing is), whether the clip's frames are all decoded (`ready`), how many are (`decoded`) and of how many
  (`frames`), and whether the game's picture in `picture` was lit when last read (`pictureLit`); `scare(score?)`, the
  score in use as a copy, or a score taken (validated, and refused whole, `{ refused }` with what is wrong, where it is not
  sound for the scene), which takes effect at a scare's first section (see "The cold open's scare"); and `picture(on?)`,
  a `MediaStream` (30 a second) of a canvas the game's picture (through its canvas's own stream) and the scare's layers
  are drawn on each frame as the screen blends them, made only when asked for and freed by `picture(false)`: the measuring machine records the game's canvas only, so these are
  how the scare is checked there. And `sounds(on?)`, a log of the scare's sound, one entry a screen frame (the time
  played and the audio clock's, the score frame, how many frames it passed, each sound played and its level, the duck,
  the swell's and the roar's gains), the last 300, kept only between `sounds(true)` and `sounds(false)`: nothing is made
  or kept otherwise. None of them shows anything else, and home's wash is as `HOME_WASH` has it
  until `light` is handed values.
- **The console's `coldopen`** plays it again, alone, whether or not it was seen, in a development build or under
  `?cmd=debug` (`coldOpenCommand.ts`, answered by `walkSide` in every session). It is never written to the address, and
  one written there by hand is ignored: it is answered only once the session has had a frame. It takes one optional
  argument, a named look for looking only (`coldopen plain`, `dry` or `plaindry`: `COLD_LOOKS` in `coldGame.ts`), since
  the engine reads a game's look once, when the game is made: `plain` is the picture without its finish's grain, edge and
  bands, its own glow and the drops on the lens, `dry` the weather's rain at 0, `plaindry` both. The replay's game is made
  with that look, a first Play's and the Settings replay never are, and `__portAshtonCold.state().look` says which.

## The drive in

The cold open's title card is followed by a second scene, in which the detective drives into town: a bright late morning on
the coast highway, south of the town and heading north toward it, in a car that steers itself while a voice goes over the
file of the woman the player has just been. After about 36.7 s the wheel is the player's, on the same road in the same
car, and play goes on from there. It is the detective's own session (not a game of its own, as the cold open is) with a
scene laid round it. The code is `client/src/game/driveIn/` (the game, the side, the cue player, the shots, the music, the
self-drive, the world's rules), `client/src/sim/driveIn.ts` and `client/src/sim/car/driveRun.ts` (the run, as simulation code),
`client/assets/audio/` (the recorded sound files) and `tools/audio/cutLines.py`.

- **When it plays.** At the one launch the cold open's title card is the opening of, and nowhere else (`coldOpen.ts`:
  `driveIn`). So it follows every cold open that ends with its card outside a party: a device's first Play, alone, the one
  after "Play the opening again", and the console's `coldopen`. A later Play, a party, a
  scene ended with no card (`endBare`), the title page's `coldskip` and a reload all start at the municipal building as
  before. The page hands the shell `driveInFor(seed, drive, EMPTY_GAME)` (`page.ts`), which gives the drive in's game where
  the world has a run and the detective's game, whole, where it has none (below).
- **The run** (`driveRun(seed, seconds)` in `sim/car/driveRun.ts`; a pure function of the world's seed and the scene's length,
  made once and kept; simulation code, `+ - * /`, `min` and `sqrt` only). It is the stretch of the highway's northbound
  lane, `RURAL_HALF / 2` east of the highway's centre line, that ends at the hand-over. The hand-over is `DRIVE_LEAD_M` (300 m)
  south of the town's southernmost block, and the start is as far south of it along the lane as the car goes in the scene at
  `DRIVE_SPEED` (22 m/s) for the scene's seconds, so with the scene's `HANDOVER_S` (36.73 s) the car goes about 808 m. The
  lane has to be clear (`clearAt`: paved, and nothing within `CLEAR`, 4 m, of its centre that is solid, knockable, or a
  railroad crossing), checked every `STEP` (1 m), from the start to `DRIVE_CLEAR_PAST_M` (270 m) past the hand-over. That is
  more than the car goes by itself where the hand-over comes as late as it can (a sentence spoken again after a pause, up to
  `REPLAY_BUDGET_S` = 8 s, is 176 m) plus the 4 s it keeps itself going after (88 m). Where something stands in the lane
  south of the hand-over, the start is moved north to just past it and the speed drops to keep the scene's length (`length` /
  `seconds`); where that speed would be under `DRIVE_LEAST_SPEED` (14 m/s), or where the stretch past the hand-over is not
  clear, the run is `null`. The run's heading is the lane's own direction at the start, not due north.
- **A world with no run** has no drive in. `driveRun` gives `null`; nothing throws. `driveInFor` then gives the page the
  detective's own game, so that session is exactly play's, at the municipal building, behind the same title card with
  no scene; `createDriveInSide`, `createDriveWorld` and `driveInStart` each answer `null`, the detective's side, or the walk's
  world on their own too. The page asks `driveRun` once while the cold open's session is made (`started` in `page.ts`),
  since the first ask takes a long frame; the answer is kept.
- **The day** (`driveInGame.ts`). The game's look is play's with the hour at 11 and clear weather (`DRIVE_LOOK`), behind a
  switch of its own, `BRIGHT_FIRST_SESSION`; its clock runs as in play, and later sessions have play's look. The start
  (`startOf`, which the engine's first renderer, the world's worker, `worldStart.ts` and the town's drawing all read) is the
  run's start, so what is built and drawn first is round the car; the town's cells are made nearest to a place `NEAR_M`
  (400 m) up the run, after the highway's and the railroad's.
- **The seated start and the rolling start** (`driveWorld.ts`, `sim/driveIn.ts`). The host's first player starts seated in
  the car, which stands at the run's start (`createDriveWorld`, `driveRules`); a joined machine's world, and every player after
  the first, is the walk's. The car is held at the start, where only the first throttle moves it (`atRunStart`): that
  throttle puts it at the run's speed at once, straight, in the gear the gearbox holds there (`startRolling`, `heldGear`).
  The host also holds the car's whole record whenever the scene's clock is paused (`holdCar`, since the engine has no
  pause of its own and the ticks go on), brings it to rest (`restCar`) and ends the wait (`endStart`) where a second player
  comes. What it keeps is on the host's world (`opening`) and never on the wire.
- **The self-drive** (`selfDrive.ts`). It is written into the driver's command where the game shapes a sample before a
  tick takes it (`SessionSide.command`, the last word on it, once for each tick of `TICK_DT`), so the simulation knows of
  nothing but a driver, and it is predicted and corrected like a human's driving. `steerFor` is a function of the car and the
  road alone: it steers for the lane's centre `LOOK_AHEAD` (12 m) ahead, and sets the throttle that holds the run's speed
  (the surface's rolling resistance and the air's drag, plus `THROTTLE_GAIN` = 0.5 for each m/s under); it never brakes. Its
  phases: `waiting` (the command is nothing, and the steering is live in the hold); `riding` (the self-drive's, with the
  buttons cleared); `carried` (the wheel is the player's for the asking, and the car keeps its lane and speed until they
  ask or `CARRY_S`, 4 s, is up; the horn, the lights and the door are theirs at once); `over` (the sample goes through).
  What a player held as the wheel was handed over is not asking: a throttle or turn counts once it has been at rest
  (within `REST_WITHIN`, 0.15) and is pressed again to `PRESS_FROM` (0.25), or `PRESS_BESIDE` (0.5) while the other axis
  is still held from before; a stick held off its centre counts when pushed `PUSH_FURTHER` (0.4) beyond the least it has
  been since, or to the stop (0.97) unless it was all but there already (0.9: a held key has to be let go).
- **One timing table** (`lines.ts`), read by the captions, the cue player, the shots and the hand-over; never the audio,
  so a missing file changes nothing else. The lines are the recorded files `drivein.01.mp3` to `drivein.09.mp3`, one for each
  sentence of `DRIVE_IN_SENTENCES` (`words.ts`), with `drivein.lines.json` (written by `tools/audio/cutLines.py`: each file's
  `seconds`, its quiet before the first word (`lead`) and after the last (`tail`), its `sha256`, and whether a blank line
  follows it), all found by glob, so until they are committed the table is empty and nothing fetches or fails. A manifest
  with the wrong count or a bad entry gives an empty table and one console warning, never a throw (`manifestProblem`).
  `buildLines` sets the first word `LEAD_IN_S` (2 s) after the cut, and the break heard between one sentence's last word
  and the next one's first at `SENTENCE_GAP_S` (0.5 s) after a full stop and `PARAGRAPH_GAP_S` (1.3 s) at a blank line,
  the files' own quiet counting toward it, so no file overlaps another. `HANDOVER_S` is `HANDOVER_AFTER_S` (0.5 s) after
  the last word ends. As the files stand it is 36.73 s, with the files starting at 2.00, 4.41, 8.84, 13.41, 17.29, 23.92,
  27.87, 32.03 and 34.14 s. Retiming a break is changing a number and cutting the files again.
- **The cue player and its replay rule** (`cues.ts`). One clock over the table. A line is spoken once at its `at`; its
  caption shows from its first word (`at + lead`) until the next line's first word, the last until its last word ends. A
  step that crosses two starts speaks both in order. A voice cannot be paused, only cut: a pause during a sentence cuts it,
  and the resume steps the clock back to that sentence's start and speaks it again, if the seconds stepped back, added to
  those spent already, stay within `REPLAY_BUDGET_S` (8 s). Otherwise nothing is stepped back or spoken and its caption
  stands until its own end. A pause between sentences cuts and replays nothing. The captions and the voice do not drift:
  if a file did not load, the clock, the captions and everything else go on unchanged and that sentence is silent.
- **The scripted view** (`driveShots.ts`, with `game/car/viewKeys.ts`'s `ViewScript`). The cinematic view (V) gains a script
  that cuts only at its times: `HIGH` at 0, `ROADSIDE` at the second sentence's first word, `NOSE` at the third's, `WHEEL`
  at the fourth's, `HIGH` at the sixth's, and the ordinary view behind the car (`"chase"`) from the eighth's ("Almost at Port
  Ashford now."), eased in over `CHASE_EASE_S` (1 s). Each is by line index, not by matching words, and a line that is not in
  the table leaves its shot out. The cameras that trail the car start settled at the run's speed. The scene seeks the script
  to the cue clock each frame, so the picture follows the voice through a replay. V and C do nothing from the side's making
  until the hand-over, with reduced motion too; with reduced motion preferred the script is the ordinary view alone
  (`ORDINARY_VIEW`), kept throughout with no cut, so that its camera starts settled too: behind the car at its resting
  height, as far back and as wide as the run's speed has it, and standing until the tick that rolls the car is drawn.
- **The side** (`driveInSide.ts`) wraps the detective's side (`createCapeSide(host, walkSide(host))`) and is the host's own
  session's alone. Before the cut the car waits and the session's sound is held silent beside the title card's hold
  (`playSound.hold`, with an owner of its own), so the card going does not open it. The lines are fetched and decoded as the
  side is made, on an offline audio context (the session's bus is locked, and a locked bus decodes nothing); a failed fetch
  or decode is a silent line. **The cut** (`hooks.onCut`'s `begin`, called by the card's `cutTo` after the sound is on): the
  self-drive rides, the view is scripted, the voice's clock runs, the voice plays on the engine's speech player at
  `VOICE_LEVEL` (1, of the page's volume and mute). A cut that never comes is made by the side itself once the player has
  had the controls for `SELF_BEGIN_S` (10 s) with no card up. The HUD's captions, gauges, hints, Drive and Sport's switch and
  door line are kept from the player until the hand-over (`cover`), Shift changes nothing before it, and the caption line is
  the game's own (`setHeard`).
- **The music** (`sound/guitar.ts`, `sound/convolve.ts`, `driveMusic.ts`) is one quiet fingerpicked guitar in G at 92 beats
  a minute, an eight-bar loop (`ROUND`, 20.87 s) at one level from the cut to after the hand-over: it does not rise between
  the lines. It is arithmetic alone, the same samples every time (a picked string is a loop of seeded noise averaged as it
  goes round; a box, thinned where a voice is; a small room), pinned by a fingerprint (`test/coldOpen/pins/driveMusic.json`).
  What rings past the loop's end is at its start, the notes placed and the box and room taken round the join, so it has no
  seam. The loop is `BED_DB` (-42.3 dBFS RMS) and is played at `MUSIC_LEVEL` (1.34) into the bus's master, beside the voice:
  under the page's volume and mute, and not under the world's fade in.
  - **Made ready** (`driveBed`, the page's one) in 358 slices and three for its buffer, one a frame, each about a millisecond
    on a laptop: from the cold open's frames once its own render queue is done and until its catch begins (`coldSide.ts`'s `spare`,
    where the session to come is the drive in, `page.ts`), and from the drive in's own frames before the cut, which go on with it, or begin it
    where the cold open's sound never ran or it was hurried through. It is rendered at 48 kHz whatever the context's rate.
    Some 22 MB are held while it renders; the loop is 8 MB. Not whole on the cut, it is let go and the scene has no music:
    never late. It is also let go at the title page, as a start under the card fails, as the cold open's session
    goes with no drive in to come, and as the drive in's scene ends or its session goes. One road keeps it: the address
    rendered again after the cold open's session has gone and before the drive in's is made starts the detective's, and
    what is made stays until the title page, or until the next cold open goes on with it or lets it go.
  - **Played**: in over `MUSIC_IN_S` (1.5 s) from the cut. A pause of the scene takes it away within `MUSIC_HOLD_S` (50 ms)
    and it goes on from the same place. After the hand-over it goes on for `MUSIC_AFTER_S` (8 s) and fades over
    `MUSIC_OUT_S` (4 s), on the audio's own clock, through any pause of ordinary play. Every other way out, and a party in
    those last seconds, fades it over `MUSIC_STOP_S` (0.3 s); a session that goes closes its bus, and the music with it,
    before that fade is heard. Where the context has not run a second after the cut there is none. No timer is used, and its
    nodes are let go as its source ends.
- **A pause** is every way the controls are not the player's: a lost lock, a menu, the command bar, a cover over a renderer's
  rebuild, a hidden tab, or a gap of over `GAP_S` (1 s) with no frame. The voice, the captions, the music, the view and the car stand
  and go on together (`run`). A **stall** (a frame of `STEP_MOST`, 15 ticks or 0.25 s, to `GAP_S`) is no pause: the clock
  and the car go on by `STEP_MOST` at most, and what follows comes later by the rest. A party, or a second player in the
  world, ends the scene at once with the hint, and the car stays held until a player is at the controls (at rest where it
  stands where a second player is in the world). Every way out gives the HUD, the view, the car and the sound back and
  stops the voice and the music.
- **The hand-over** is at `HANDOVER_S` on the cue clock: the wheel, the view and the HUD are the player's, the voice and
  script have ended, and a hint (`DRIVE_HINT`, or `DRIVE_HINT_TOUCH` on a touch device) stands for `DRIVE_HINT_MS` (5 s) or
  until the first driving input. The self-drive then carries on for up to `CARRY_S` as above.
- **Waiting for the world** (`handOff.ts`, `game/town/townParts.ts`, `game/town/away.ts`). This session is not ready until the
  town, the highway's cells, the railroad's and the car all stand, and the people's and the parked vehicles' models while
  they load (below), and have for `STANDS_FRAMES` (3) frames. The engine's word that its session is ready is waited for
  with it, but not once the bound below has come, nor where a renderer was made again (that word is its first renderer's
  alone). The card's black is `CARD_BLACK_MS` (0.75 s) at the least; past it the cut comes
  as soon as the session stands. The black is bare for `WAIT_LINE_MS` (3 s) more, then shows one quiet line,
  "Almost there..." (`STILL_LOADING`, `TitleCard.wait`), until the cut. `READY_BOUND_S` (25 s) after the title's cut, counted
  with the page shown, the road, the railroad and the car's meshes are enough, without the town and whatever compiles: the car is then shown as its
  own pipelines land. Before the bound the car is waited for with its own pipelines alone (`LateJoin.own`: the passes that draw the scene list it). At 60 s of the same count the cut
  comes whatever stands (the hand-off's own bound, its length the engine's `READY_MAX_MS`). A town whose making threw (`AWAY.failed`) starts the session again as the detective's,
  under the same black (`townFailed`).
- **The models** (the people's and the parked vehicles', `AWAY.models`). They are read from the session's start, under the
  card, and are waited for alone for `MODELS_WAIT_S` (4 s) at the most, once everything else stands (the car by its meshes, not
  its pipelines) and the card's own time is up. After that wait, or at the bound of `READY_BOUND_S`, or at the cut, whichever comes first, they are held, until
  `MODELS_AFTER_S` (3 s) after the hand-over (or after any other end of the scene): none is begun or drawn (one half read is
  finished first, and a file under way goes on over the network alone), so the first model frame is not in the scene; then they are free, as in play.
  They join as play's do (`town/lateJoin.ts`), and a model counts as in only with its pipelines. One that is in the scene whole as the hold begins
  stays, hidden, lands as its pipelines do, and is shown once the models are free with nothing read again; one not yet whole is let go of and read again then.
  `JOIN_WAIT_MS` is counted with the page shown. The scene's passes wait for their pipelines from the town's making
  until the last has joined after the hold, so nothing that joins in the drive makes its own at once. Neither arm is asked for before the models are
  free (`modelsFree`, `townParts.ts`), wanted or ahead; the 20 s of `AHEAD_AFTER` are counted from there. The driven car's model is no part of the hold:
  it is waited for with the road.
- **Fetched ahead during the cold open** (`page.ts`'s `fetchDriveModels`, `game/town/modelsAhead.ts`). The cold open's own
  streets have no people, so once its session has no render work waiting, no model load under way and its scare ready
  (`filesIn`, in `coldSide.ts`), the car's model and the people's files are queued, with any parked vehicle's the cold
  open's own town could not load. This is the network's part alone: one file at a time, at low priority, each once, the
  body read a piece at a time and let go, nothing parsed; the engine's loader then finds the file in the service worker's or
  the browser's cache. A file that brings nothing for `STALL_MS` (10 s) is given up and the next begins. It is not done on
  a slow line or with Save-Data (`slowConnection`), in a party, or in a world with no run. The file under way is not thrown
  away by the cold open's session going on to the drive in (`rest`), only where it is wanted no more (`stop`).

## The scare

A small system for a scene's scare (`client/src/game/scare/`): a score of timed cues, a player, and the DOM layers that
draw it over the game's canvas. It knows nothing of any scene: a scene hands it its clip, its score, whether to play it
calm, its tables of sounds and gains and its duck, and tells it its anchors as they come. The cold open's catch is its
first use.

    scene ── step(engaged) each frame ─┬─ clock (stands still in pause) ─ frames (one decoded a frame) ─ player ─ layers
          ── anchor / expect ──────────┘                                     └─ sounds, gains, duck ─ whenOver (the end)

- **The score** (`score.ts`) is plain records: named **sections**, each with an **anchor** (an event of the scene, by
  name) and its **cues**; a cue is a start in frames of a thirtieth of a second from its anchor (negative where the scene
  knows the anchor ahead) and a run of **states**, one a frame. A state is the game's picture as it is (`{}`), or any
  of: `tint` (the picture turned to a colour, keeping its light: the hue blend); `clip` (a position in the clip, 0 to 1)
  with `opacity`, `bright`, `scale`, `dx`, `dy` and `mirror`; `bright` with no clip, the picture's own light raised;
  `tear` (a few bands of the picture shifted sideways: the game's, and the clip's where it shows); `black`; `solid` (the clip on black); `static` (a full-frame field of white
  television static at a brightness, a new pattern every frame), with the clip screened over it or, with `dark`, drawn as
  darkness on it (the static times the clip's inverse); `pattern` (a position through the patterned static, 0 to 1, with its
  `turn`, the pattern's own frame count: `pattern.ts`, below), drawn alone over black; the picture distorted, the game still seen:
  `split` (its red moved one way and its blue the other by a share of the width), `snow` (white static screened over it at a
  strength) and `edge` (its edges darkened), a `tear` tearing the split picture too; `sound` (a name and a level, or a list of up to four, played in
  order); `duck` (the scene's own sound held at a share for the frame); and `gain` (a name and a level: a gain of the
  scene's own held at that level from the frame, and set to nothing on the next frame without one). The last cue of a section may be `held`: its state stays from its frame, which is the
  section's end. A section may `loop` (its frames from its anchor, its first cue at 0, over and over until a later anchor; it holds
  nothing and never ends of itself) and may have a `gate` (shown only while the scene holds that gate open: `scare.gate(name, open)`,
  its frames counted on all the same). Every score has a `calm` variant, for reduced motion or the player's choice of it. It is validated once (`checkScore`; `makeScore`
  refuses the whole of it) and resolved to a table: for each section a look for each frame, a run of the same state one
  look (a torn, static or patterned frame its own).
- **The player** (`player.ts`) starts a section when its anchor's event comes, or ahead of it where the scene expects
  it; when a later section's event comes every earlier one is over; on a frame where two have a state the later's is
  shown. It reads the score and the variant once, as the first section starts (and says the variant, `calm`). Each frame it
  reads its table, tells the layers only when the look or its image changes, holds the duck and the gain at the frame the
  clock is on (whatever the screen shows in its place, so a cut written as a level per state lands and holds at any frame
  rate), then plays the frame's sounds from the scene's table as it comes (after the duck, so a sound on a ducked frame is
  under it from its start), and says a section's end once: a handful of arithmetic and no allocation. A clip's frame is the state's
  position times the clip's last frame; one not ready is left out and the rest of the state shown. A section only
  expected shows only its frames before the expected time: its frame 0 comes with its event. **Below thirty frames a
  second** (or with a late frame), no score frame the clock passes is lost: the clock is read twice a score frame back to
  the last screen frame, every passed frame's sound is played in order, a name once a screen frame at the loudest of its
  levels (copies of one sound started together would add), a passed frame's duck is carried to the screen frame that
  passed it (its hole told for a score frame from there, its sounds under it), and a skipped frame is shown in place of the one the screen frame lands on where it matters more (black, or the game
  not seen (the patterned static too, so a frame of it passed over is never owed), over a tint, over the clip's glimpse, over nothing), or, where what lands looks as what is shown, where it
  looks otherwise (so red, nothing, red stays a flicker); what it puts off is owed to the next screen frame. So the
  build's flicker and the three warnings before the hit are seen and heard at 15 and 20 frames a second. An anchor's
  event (which may come in a timer, between screen frames) first hears the frames passed since the last screen frame
  under the old anchors, so a stall just before the sting, or under ten frames a second, loses none of the warnings'
  sounds; as a duck it passed over is not held there (the anchor's own frame sets it), each is heard at its duck's level,
  so a warning passed in a stall adds nothing to the sting. A duck is told with how long its run of frames lasts, and the
  scene gives the bus back on its own clock at that time or when the sounds started in the hole end, whichever is later, so
  no stall holds a hole and no tear outlasts its hole.
- **The clock** (`clock.ts`) counts only time played: Escape stands it still, and the layers keep the frame they show.
- **The frames** (`frames.ts`) are decoded once while the scene is young: the file in a `<video>` never put on the page,
  and one at a time, a frame a step, a seek to a frame's middle (the clip is all key frames), the frame drawn on a canvas
  at the budget's size and kept as a bitmap. The size is the file's own or the first of three quarters, two thirds, a
  half and so on that keeps the clip under 60 MB at four bytes a pixel (the catch clip's 52 frames of 1280x720 at
  640x360, 48 MB). A cue never seeks.
- **The game's picture** (`feed.ts`): a WebGPU canvas keeps its picture only until the task that drew it ends, so a
  `drawImage` of it from the scene's frame reads black. The scare reads it instead through the canvas's own captured
  stream (`captureStream(30)`), played in a muted `<video>` never put on the page, whose current frame is drawn, a frame
  or so late. While it runs the browser copies each new frame of the canvas into the stream (on the GPU, 30 a second)
  and keeps a frame or two for the element. It runs only while a torn frame lies ahead (from the first section where the
  variant has one) or the picture is asked for, and is let go with the scare.
- **The layers** (`layers.ts`) are seven elements. The picture's own three (the torn picture, the static over it and the edges) are put
  right after the game's canvas, with no stacking of their own, so they lie over the game and under the HUD and its captions; the other
  four are fixed over the page in its body, over the canvas, the HUD and the touch
  layer and under the pause panel and the title card (z-index 17), none taking a pointer or focus (`pointer-events:
  none`, `inert`, no `tabindex`) or read by assistive technology: the **torn picture**, 2D, the game's picture's size, laid
  as the game's canvas is, shown on a torn frame only: a few bands of the game's picture drawn back shifted sideways over
  a black sliver where each was, under the tint, so the bands are tinted with the rest (nothing of the game's picture is
  read on any other frame; where it cannot be read, the tint's own edge is cut in the bands instead); the **tint**, a
  colour with `mix-blend-mode: hue` (the compositor's own hue blend, with nothing read back from the game's canvas; an SVG
  colour matrix would be a filter on the canvas itself, which the browser runs over the whole canvas each frame it is set
  and which cannot keep the picture's own saturation as the hue blend does); the **light**, a grey dodged over the
  picture (`color-dodge`: the picture times 1/(1 - grey)); the **black**; and the **clip's canvas**, 2D, the frames'
  size, laid as `object-fit: cover` and screened over everything (`mix-blend-mode: screen`), so its black is nothing: on
  it the clip's frame scaled, shifted, mirrored, brightened (drawn again with `lighter`) and torn, or the static (four
  patterns of noise made once, picked and shifted by the frame's own number) with the clip screened over it or made dark
  on it through a second canvas off the page; or **the patterned static** (`pattern.ts`): white static mirrored four ways
  about the frame's middle (the top-left quarter's blocks turned over into the other three), its blocks coarse at first
  and finer as its position grows (10, 8, 6, 5, 4 and 3 px of a 1280-wide frame, by sixths), shown only where the product
  of two line gratings is positive (their angles turning with its `turn`, their pitches shrinking as it goes, both measured
  by the distance from the middle in x and y, so they are mirrored too) and dark elsewhere; flipped (static where it was
  dark) on every third pair of turns; and over its last seven frames' worth of position squeezed, as a picture tube
  shuts, to a band of the middle rows' brightened average across the middle, thinner each frame, then nothing. It is
  painted as plain arithmetic into the pixels of a canvas off the page half the frame's size (640x360: its finest grain is
  still whole pixels), made once with the static's patterns, and drawn from there scaled up over the clip's canvas
  without smoothing, over the black; a frame of it allocates nothing, and `composite` draws it as the screen does. On a frame that
  **splits** the picture, the torn picture is the whole of it again: three copies of the game's picture, each cut to one colour on a
  canvas off the page the picture's size (made the first time a frame splits), added onto it, the red moved one way by the split and
  the blue the other, its bands (where torn) then copied over themselves shifted, each sliver left black; **the static over the
  picture** (`snow`) is the static screened over the clip's canvas at its strength, with no black under it; and **the edges**, a sixth
  element over everything, are a radial gradient clear to 55 % of the ellipse through the edges' middles and as dark as the look says
  at 115 %. Hidden layers are `visibility: hidden`; every one, the black too, is
  shown once under the scene's opening cover (`warm`), and the finish's costliest frames (the static with the clip dark
  on it, and screened, mirrored and brightened over it, and a frame of the patterned static) are drawn once then, so no first use of a layer or a blend falls
  on the sting. The clip's canvas is sized, and the static's patterns
  made, on the scare's first frame (at 640x360 until the clip's own size is known), never on the beat. Nothing is
  allocated per drawn frame.
- **The scare** (`scare.ts`) holds them together. `endsIn(section)` says how long from now on its clock a section ends
  (once its anchor has come), so a scene can time sound after it. `whenOver(section, done)` says a section's end once: at its last frame,
  or, where frames stop coming, at its end and half a second more of play (`SCARE_GRACE_MS`), or as the scare is let go.
  Every way out lets it go: the scene's session going by any road, the page left (`pagehide`), the page hidden once a
  section that ends (not a loop) has begun; let go, its layers are off the page, its frames' bitmaps closed and its file let go, the duck given
  back, its listeners and its timer off, the game's picture let go, and nothing it does reaches a later session. Where the
  page has no 2D canvas nothing is made, and where its frames cannot be made its layers are taken off the page again. It
  waits on one section at a time: a second `whenOver` while one waits throws.
- **The picture** (`picture.ts`), for a measuring machine that records the game's canvas only: a canvas off the page, the
  game's picture's size, and its stream, which sends nothing on its own: each frame while it is asked for, the game's
  picture (through its stream, as above; black until it has a frame) is drawn on it and then the layers as they are
  shown, with the same blends (`composite`), the held black after the finish too, and a frame is sent to the stream
  (`requestFrame`) once a thirtieth of a second has passed since the last, changed or not: at most 30 a second, however
  fast the page draws (where a track cannot be asked, the browser's own capture at 30 a second). Drawing on a canvas off
  the page is carried out only when the canvas is read, so its context is kept in memory (`willReadFrequently`) and each
  draw ends with a read of one pixel, unused, before the frame is sent; without it the recording's picture hangs about
  once a second or its stream stops. Once a second it reads five pixels of the game's picture as drawn and says whether any was lit
  (`pictureLit` in the readout), so a measurement can tell at once whether its recording holds the game. Nothing is made
  or drawn until it is asked for.

### The cold open's scare

`coldScare.ts` makes the scare as each cold open's session starts (`makeColdScare`, handed uncalled by the page to the
game and called by the side, so nothing of it is fetched before), on the catch clip (`catchClipFile.ts`, the file by an
exact glob, imported by `coldScare.ts` alone; with no file nothing is made and the catch is the black it always was), with
the score in use (`coldScore.ts`) and the scene's sounds, gain and duck. Play's game and the title page reach none of it
(`client/test/film/streetFilm.test.ts`).

- **The distortion** (sections `seen1` to `seen7`, each a loop of 150 frames under the gate `seen`; visits 1 to 6 on their own anchors,
  `visit1` to `visit6`, said as each visit's figure is stood, and the last's on `lull`, listed before the build so the build's frames
  win): while she looks at the creature (the side holds the gate open while the figure is in the frame, shuts it 0.4 s after it leaves,
  `SEEN_LINGER`, and shuts it as the catch begins, so from the catch on the finale is as it was), the picture split red from blue, torn in the finale's bands, white static over it and its edges darkened, by the
  visit's strength (`seenParts`, `seenStates`): at the first a split of 4.5 pixels of a 960 wide frame, static 0.07, edges 0.14, its
  split and tear in bursts of 2 to 6 frames on about a quarter of its frames; at the seventh 12 pixels, 0.18 and 0.55, split on every
  frame and torn on most; from the fourth to the sixth single frames of bright static (0.6), never more than two in any second. The
  build's frames carry the last's split, static and edges, so the build lies over it with no jump. None of it under calm, and no split
  on the low tier or on a browser that is not Chromium-based (`splitsHere`: `navigator.userAgentData`'s brands; WebKit and Firefox get
  the tear, the static and the edges only). Calm is read once, as the scene starts, for the scare and the catch alike.
- **The build** (section `build`, anchor `lull`: in the cold open the start of the last visit's hold, which brings the scare's `lull`
  beat in the frame the last comes, 4 s, `DIRECTOR.catchWait`, before the catch; the anchor and beat keep their
  name): single red frames, then glimpses of the
  creature screened over red frames, coming faster, longer and brighter, some torn, the picture untouched between, to its
  frame 107 (3.6 s), every red frame with a tear rising from 0.3 to 1, over the hold's 4 s. A catch before then cuts it short.
- **The finish** (section `finish`, anchor `sting`, expected 0.77 s ahead as the catch begins): three silent black frames
  before the sting (10, 6 and 3 frames before it: in the scene's silence); then the clip dark on bright static, a frame of it screened on dim static; the
  patterned static on frames 5 to 10 (the pattern's frames 25 to 30 of a pattern of 60); the clip dark on
  static, cut up and shifted, a frame of it on black; mirrored on dim static; the clip on black through the mouth's
  opening; the patterned stretch on frames 30 to 56 (27 frames, 0.9 s: a whole pattern, its last seven frames shutting
  like a picture tube); and black held from frame 57. The held black and the end, and the title card after it, are timed
  from there: the end 1.6 s after it, 3.5 s after the sting, bounded where frames stop at its end and half a second of play.
  The pattern is more rapid full-frame flicker, and is never in the calm variant.
- **Calm** (reduced motion, or the title page's choice): no distortion, no build, no static, no pattern, no tear, no warning: one still of the clip on black for half a
  second on the sting, then black, and the end 1.6 s after that.
- **The game's picture** is read through its stream, made once as the scene starts (none under calm; a stream that copies a frame only
  when asked, `FEED_FPS` 0), so nothing is made on the scare's frame. Frames are asked for the distortion from each visit's coming (the
  side's `prime`, on the visit's beat, at its turn's start) until its gate shuts (at the catch at the latest, which shuts it though
  it never opened), and half a second after it shuts (`GATE_GRACE`); a visit's torn or split frame draws only a picture the browser
  delivered after the gate opened (counted by `requestVideoFrameCallback`, the feed's `delivered`), and with none yet it draws no
  picture layer, only the static and the edges, so no picture of a past visit is ever drawn. The build, under no gate, draws the
  picture on hand whatever the count says. Frames are asked too for the build's torn frames from the hold's start until the build's last
  torn frame has passed (its end, 3.6 s into the hold, or the sting where that comes first; the finish has no torn frame),
  and while the measuring hook's picture is asked for; never before the scene's scare starts and never on the detective's
  play. Where its stream cannot be played the tracks are stopped and there is no feed (the tear falls back to the tint's
  edge); nothing of making it throws into the scene's frame or the sting.
- **A score handed to the hook** (`scare(score)`) takes effect when a scare's first section starts (the first visit's, the last visit's hold, or the
  catch where a scene brings no hold): on this session's scare where that has not come yet, and otherwise on the next
  session's. A scare that has begun plays on with the score it began with.

### The cold open's scare's sound

All of it synthesized and pure (`sound/swell.ts`, `sound/crackle.ts`, `sound/roar.ts`, `sound/zip.ts`, `sound/crack.ts`,
`sound/air.ts`, `sound/shriek.ts`, beside the tear), rendered in the scene's queue (the crackle and the swell after the tear,
the roar after the hit, then the bright swell, the crack, the air and the shriek: one frame each, each some tens of
milliseconds), played by `coldSound.ts` and levelled by named numbers in `COLD_MIX`. Where it comes from: the score's states
for what is a frame's (the crackle, the tear, the roar's level), the scene's beats for what is one long gesture (the swell,
the catch's swell and silence, the finish's start). Its finish is held to a measured target: each run's RMS, its nine bands
from 60 Hz to 16 kHz, its ears' correlation and its peak (the table below), and its ending (the blast held through the
pattern and faded over the black, and the card's music) to the ending's own measured target.

| When (frames of a thirtieth) | Picture | Sound |
|---|---|---|
| Build 0 to 59 (the hold's first 2 s) | red frame 0, glimpse 34 | the tear on each red frame; the hold's thinned rain; no swell |
| Build 60 on | the third burst on | the swell from silence (over 0.25 s) at its floor, rising along u^1.5 to the catch |
| A glimpse (a red frame with the clip) | the clip screened over red | its tear and a crackle at its level (0.3 rising to 1) |
| The catch, its first 0.32 s | the player turned | the bright swell rising right to left over the low swell to its peak, the motif's top chord low in it: all cut off at once at its end |
| The last 0.45 s before the sting | build or nothing; black on -10, -6, -3 | the silence: the bus's whole scene 38 dB under itself, reached within 12 ms |
| Finish 0 (the sting) | static and the clip dark | the hit, the crack, the roar, the air and the shriek through the finish's shaper on the master; everything else of the scene cut in 30 ms |
| 0 to 4 / 5 to 10 / 11 to 17 | static / the pattern / the cut-up clip | the finish full / full: the roar, the air and the shriek held through the patterned black / full |
| 18 to 20 / 21 to 29 | mirrored / the mouth | a notch (0.3) / full, the shriek falling an octave |
| 30 to 56 | the patterned stretch | the blast held: joined to the last run over 8 ms as the roar's, the air's and the shriek's samples end, at the last run's level |
| 57 to 104 (1.6 s) | black held | the blast's fade, about 58 dB, closing from the top (12 kHz down to 200 Hz), to exact silence on the card's beat, where the finish's level is cut too |
| The card (6.3 s) | the title, cut in at full | the card's music rising in over 200 ms from 26 dB down (page's own audio, above); from the card's cut, scaled to silence over 0.5 s; then 0.75 s of black and silence, and the cut to the game |

- **The swell** (`sound/swell.ts`): a four-second loop, every frequency a whole number of its cycles, so it has no seam: B
  flat 1, the E a tritone over it and B flat 0 under, each a pair of tones a fraction of a hertz apart that beats slowly,
  over a low rumble; under the catch's chord (B flat 4, B 4, E 5, F 5). It is asked for at the hold's start where the scare plays
  its full variant (`coldSwell`, read as the build starts), runs under the loops' hold, and its level is `swellLevel` of
  its own clock, the audio clock's time while the scene is played (a stall's time counts, as the picture's build's does):
  nothing for `swellFrom` (2 s), then from `swellFloor` (-30 dB) along u^`swellCurve` (1.5, steepest at the end) to
  `swellPeak` (-8 dB) at the end of a full hold's catch's swell; the catch's swell takes it the rest of the way in its 0.32
  s along u(4 + u)/5 whenever the catch comes (no millisecond's step over 1 % of its peak, even from its floor), and alone
  where the catch comes before 2 s. At full volume its RMS is -42.8 dBFS as it comes in (2.25 s), under the hold's rain
  (-38.4), -37.5 at 3.0 s, -26.3 at 4.0 s and -21.6 at its peak. It comes in from silence over `swellIn`, is eased a frame at
  a time (20 ms), is cut to nothing at the silence (scheduled at the catch on the audio clock, and not written again), and
  is taken away over 5 ms on a way out.
- **The tear and the crackle**: the tear at `tear` (-12 dB: at level 1 it peaks at -16.8 dBFS at full volume, RMS -28.1;
  over the hold's rain by peak at every level the build plays, by RMS from about level 0.31: the first flickers are barely
  there, by design); the crackle (`sound/crackle.ts`: 80 ms of noise held on a 7 kHz grid and cut to seven levels, in
  bursts, band-passed at 3.2 kHz, with four clicks in it) on each glimpse beside its tear at `crackle` (-15 dB: peak -16.5,
  RMS -35, 7 dB under the tear). The black warnings before the sting carry neither: they fall in the silence.
- **The burst's ceiling**: the scare's one-shots one screen frame starts together (a frame's tear and crackle, or those
  of every frame it passed: one of each name) are levelled so their peaks' sum stays under `burst` (-16 dBFS at full
  volume), 14 dB under the finish's peak (-1.9 at either rate): the build's ticks are never as
  loud as the sting, and no batch of passed frames reaches over one loud frame. A glimpse's pair is levelled from about
  level 0.55 up (by 5.4 dB at level 1); a red frame's tear alone is never levelled.
- **The catch's swell** (`CATCH_SWELL_MS`, 0.32 s from the catch): the low swell takes its last rise, the motif's top chord
  starts on the catch at `chord` (-14 dB) under its own level, and, where the scare plays its full variant (the side asks,
  `coldZip`, as the catch begins), **the bright swell** (`sound/zip.ts`: noise from 4 to 11 kHz rising on a 70 ms time
  constant, moving from the right to the left, equal-power, 0.8 to -0.8) at `zip` (-1 dB: peak -6.4 dBFS), ending exactly
  where the silence begins (asked a little late, it starts part way into its samples so it still ends there), with no
  tail. The bright swell is the riser now: no other riser plays (the riser's instrument stays, unrendered). The low swell is
  cut there on the audio clock within `silenceEdge`, and the chord by its own cue (`coldCues.ts`, `cutMotif` with a time to
  come, over the live `silenceEdge`): all of the swell is cut off at once. On every way out inside it the bright swell is
  taken away over 5 ms and stopped. Alone it measures -29.9 dBFS RMS, its top bands -31.7 and -34.8 (the target's own bright
  swell: -28.8, -31.2 and -32.4). Measured as the target is (the low swell along its
  law from a full hold's catch, the bright swell, the chord and the frightened breath; the engine's rain is not in it), the
  stage is -23.0 dBFS RMS (target -22.5) with its bands -26.0, -32.5, -37.9, -36.1, -40.4, -36.0, -34.1, -31.8, -39.4 at 48
  kHz (target -25, -31, -37, -38, -37, -35, -33, -34, -37): each within 2.5 dB but 500 Hz to 1 kHz, 3.4 dB under (5.2 at
  44.1 kHz), where the chord's own spectrum leaves it once its 250 to 500 Hz band is in. At -14 dB the chord is a colour
  under the swells, some 13 dB under the stage's RMS, standing out of it only in its own octave.
- **The silence** (`CATCH_SILENCE_MS`, the last 0.45 s before the sting): the bus's whole scene (the engine's gain beside
  the world: the scene's own bus with every scare sound, the motif and the rain) held at `silence` (-38.4 dB, 0.012) from
  the swell's end, reached within `silenceEdge` (12 ms), to the sting. A creak still ringing is cut there on its own, as the
  low swell and the chord are (its tail, -17.6 dBFS RMS over 0.39 s at 32 m, would have put the silence at about -54), and
  no creak starts after the catch. What can still sound under it, each by its loudest 0.39 s (the
  stretch the silence is measured over) and added in power: the hold's rain, both breaths at a sprint's lift, the build's
  tear and crackle every two frames, the gutter at its downpipe and a step begun just before: -57.9 dBFS RMS at full volume
  at most; usually the rain and the breath, about -64. Nothing
  raises it once it has begun: a duck's giving back or a whole frame that would come within two edges of it is not written
  (a hole running into it holds its own depth), and the scare's own let-go leaves it; only the scene's being let go
  (`coldEnd`, the bus going) gives the bus back whole. The tests hold it at 60, 30, 20 and 15 frames a second, a catch at
  1.0, 2.0, 2.6, 3.3 and 4.0 s into the build at three phases, steady, paused across its start, stalled across it, with the
  audio clock ahead of the scene's, and the scare let go inside it. The duck (a score's, through the hook: the scene's own
  score ducks no frame) and the silence write the engine's `scene` gain, which the engine otherwise writes only in
  `fadeWorld` (from the sting on, when neither does): a coupling its contract does not promise.
- **The sting**: the hit and the finish's layers start at the sting, or a silence's edge before its time where the sting
  comes very early on the audio clock, never before.
- **The roar** (`sound/roar.ts`): a second of inharmonic low partials pulsed about 31 times a second (the floor between
  pulses 0.4: the body moves, its peaks some 6 dB over its level, and a trough is one 10 ms dip, never a thin stretch), with
  grit (the edge a small speaker still gives), driven into tanh (saturated), then levelled flat at 15 Hz (a sustained body,
  no stretch thinner than a growl's beat: the hit is the strike), jumping in over 6 ms and ending in exact silence at its own
  last sample. It carries the finish's density, into the shaper at `roarIn` (-1.75 dB: about 1.5 dB under where it stood
  alone, out of the shaper).
- **The crack** (`sound/crack.ts`): a 1.5 ms click and a 45 ms burst of noise from 1.5 to 16 kHz dying on a 9 ms time
  constant, the same in both ears, with the hit at `crack` (4 dB), under calm too: the strike's top.
- **The air** (`sound/air.ts`): a second of noise from 3 to 10 kHz, made rough by a gate 73 times a second and fluttering
  slowly (40 levels over the second), the same in both ears, with the roar at `air` (-10.5 dB): the top the finish lacked.
- **The shriek** (`sound/shriek.ts`): an inharmonic cluster (930, 1170, 1490, 1880 and 2370 Hz, four partials each falling
  as 1/k), each tone wavering 3 % at 9 to 14 Hz, the whole made rough at 88 Hz, bounded to 0.7 to 6 kHz, falling an octave
  over the last run (frames 21 to 29), the right ear 0.7 ms after the left (so it stands off the middle and the ears
  disagree), with the roar at `shriek` (-9 dB). It is not a voice: no vowel, no word (its voicing under 0.8).
- **The blast held** (`sound/blast.ts`): one render, 2.508 s: an 8 ms join, the patterned stretch's 0.9 s held, and the
  black's 1.6 s of fade. A body of noise with the last run's spectrum (its nine bands, made as windowed frames of random
  phase) and width (the right ear's phases drawn a little off the left's), rough at 73 Hz as the run is; the shriek's
  cluster an octave down where the last run left it (465, 585, 745, 940 and 1185 Hz), each tone in three copies an octave
  apart, each copy falling three octaves in 7.2 s and fading in and out as it goes, so it falls on and on (each tone
  replaced from above as it leaves the bottom), wavering, rough at 88 Hz, 9 dB under the body, the right ear 0.7 ms late;
  a comb sweeping from 0.8 to 3.4 ms of delay 0.9 times a second; the two ears beating against each other (one up as the
  other goes down, by 0.45) at a rate rising from 4 to 11 Hz over 1.8 s; the whole driven into a soft clip at its own level,
  through a gentle soft clip (its loudest peaks rounded, the rest left to ride the shaper's ceiling as the run's do); then
  over the fade 58 dB down along u^0.85 in dB (times the root
  of what is left of it), closing from the top through an eight-pole low-pass falling from 12 kHz to 200 Hz, to exact
  silence. About 90 ms to render at 48 kHz, one job of the queue after the shriek. It goes into the finish's shaper at
  `blast` (-3.3 dB: its peaks ride the shaper's ceiling, its crest 7.6 dB as the target's 8), under a hold of its own, and the finish's
  course after the shaper stays whole through the pattern and the black (the score's held gain), so the shaper's ceiling
  bounds it as it bounds the rest. **Its course** is timed from the finish's end (the sting's beat carries it, `end`, as
  the scare's score has it): the roar, the air and the shriek sound to their own end (frame 30) or the finish's, whichever
  is first; the blast starts a join before that, its fade beginning on the finish's end and ending 1.6 s later, on the
  card's beat, where the finish's level is cut to nothing as well. Where the finish ends before the roar's samples do
  (calm's half second), the roar is taken out over the join on its hold and the blast comes in over the same join on
  its own, part way into its samples, at its fade: no held stretch. All of it is scheduled on the audio clock as the roar
  starts, held in a pause with the roar and started again from where the course is, so the fade keeps its time from the
  sting; every way out takes it away with the roar over 5 ms. Measured at full volume (RMS of both ears; the bands the mono
  sum's), against the ending's target:

  | Stage (s from the sting) | RMS | Peak | L/R correlation | Bands to 60, 120, 250, 500 Hz, 1, 2, 4, 8, 16 kHz |
  |---|---|---|---|---|
  | the patterned black (0.19 to 0.35) | -9.4 (target -9.1) | -2.0 | 0.70 | -13, -17, -22, -30, -28, -21, -25, -26, -37 |
  | the patterned stretch (1.05 to 1.85) | -10.1 (-10.0) | -2.5 (-2.0); crest 7.6 (8.0) | 0.63 (0.59) | -13.3, -18.3, -25.5, -25.0, -26.3, -22.3, -27.2, -30.4, -41.1 (target -13.1, -19.0, -26.0, -25.9, -25.2, -21.9, -26.9, -30.3, -40.8) |
  | the black, 0 to 0.4 s | -16.0 (-16.4) | -2.4 | | top band -59 (-54) |
  | 0.4 to 0.8 s | -35.3 (-34.1) | | | nothing above 4 kHz |
  | 0.8 to 1.2 s | -51.4 (-50.8) | | | nothing above 2 kHz |
  | 1.2 to 1.6 s | -68.5 (-69.2) | | | |

  (48 kHz; at 44.1 kHz the stretch -10.1, peak -2.5, crest 7.6, its bands within 1.2 dB of the target's (at 48 kHz within
  1.1), and the quarters -17.5, -35.2, -51.5, -68.2.) Under calm its fade is the same, from the still's end, 6 dB less
  (-22.0, -41.3, -57.4, -74.5).
- **The finish** (the hit, the crack, the roar, the air and the shriek, and the blast held after them): where the finish plays they go
  together into one static shaper of their own on the master, under the page's volume and mute: the hit at `hitUnderRoar`
  (12 dB under the roar's samples), the crack at its level, the roar, the air and the shriek each under a hold of its own
  (the pause's) then its level. The shaper is a `WaveShaperNode` whose curve (`finishCurve`) is made once with the graph,
  driven by `finishDrive` (6.25 dB, the one number for the ear) over the curve's span (`FINISH_SPAN`, 8). The curve is a
  soft clip, y = x / (1 + |x / c|^8)^(1/8): straight up to about 0.6 of its ceiling c, bent over the top toward it and
  never past it (`FINISH_CEILING_DB`, -1.9 dBFS), odd, so silence stays silence. It has no oversampling: the ceiling is then
  a bound sample by sample (an oversampler's filters ring over a clipped peak, measured up to 0.6 dB over it driven hard).
  After the shaper only the finish's level: the finish's course times `roar` (0 dB, a cut only), less `calmDrop` under calm,
  at most whole, each change eased over `roarEdge` (5 ms); so the notch is the scored cut of the whole finish (the air and
  the shriek with it), and calm is the same sound 6 dB less. The course
  is the scare's held gain through the finish's states, told by the player as the sting's anchor comes (`gainPlans`: each
  step's time from the sting and its level, from the score in use), and scheduled whole on the audio clock as the roar
  starts, so no missing screen frame (a stall, a hidden page) holds or delays any of it. A pause cancels what is scheduled
  and holds the level where the plan has it; play schedules the rest again from the roar's place in its samples, which is
  where the picture's clock stands. Once scheduled, a screen frame's word for the roar is not taken, but for the scare's
  let-go, which cuts it at once. At full volume, measured as the target is (the mono sum's RMS, one Hann window a stage),
  against it:

  | Stage (s from the sting) | RMS | Peak | L/R correlation | Bands to 60, 120, 250, 500 Hz, 1, 2, 4, 8, 16 kHz |
  |---|---|---|---|---|
  | run 1 (0 to 0.16) | -9.2 (target -9.9) | -1.9 | 0.73 | -12, -18, -21, -25, -24, -19, -25, -27, -38 |
  | run 2 (0.38 to 0.59) | -9.9 (-10.2) | -2.1 | 0.70 | -13, -17, -21, -27, -25, -20, -25, -26, -36 |
  | run 3 (0.72 to 0.99) | -9.8 (-10.3) | -2.1 | 0.75 | -12, -18, -21, -31, -27, -20, -27, -27, -38 |
  | the notch (0.61 to 0.69) | -20.4 (-20.0) | -12.4 | 0.65 | |

  (48 kHz; at 44.1 kHz each run's RMS within 0.1 dB of these, and every band within 3 dB of the target's there too.) Every
  band from 60 Hz to 16 kHz is within 3 dB of the target's, where before the top two were 23 and 43 dB under it (-50 and
  -80). **The strike**: the finish's level is set whole at the sting (not eased up from nothing: nothing reaches the shaper
  before the hit and the curve maps nothing to nothing), so the crack's click is whole from the hit's first sample: its
  first 1 ms -1.95 dBFS peak, -6.3 RMS, -12.6 over 4 kHz, and its first 3 ms -1.95, -8.1, -12.5 (target -1.0, -4.75,
  -14.1 and -1.0, -6.6, -15.1; 44.1 kHz within 0.4 dB of these), the peak as near the target's as the shaper's ceiling
  lets it. Over 150 Hz alone, as a small speaker plays it, -13.5. Under calm its still is -16.0.
- **The card's beat**, at full volume: the card's music's peak (-2.1 dBFS at 48 kHz) and all the blast can still hold over its
  last 0.4 s (-55 dBFS peak), added sample by sample, under -1 dBFS at both rates: the card's music is on the page's own context,
  the blast on the scene's master, and they meet only there. The held blast adds nothing to the sting's sum: it starts 0.99 s
  after it.
- **The loudest moment**, the sting, at full volume, as the test sums it from the real instruments and mix: the finish,
  which nothing can raise over the shaper's ceiling (0.804 of full scale), plus everything of the bus's scene that can
  still sound under the silence, at its peak in its worst phase, all at once (the beds outside the hold with the world's
  bus at full scale, the one-shots at the burst's ceiling, the breaths at a sprint, the loudest step and its echo, the
  gutter at the pan law's lift, an earlier phrase of the motif at its loudest, and three more steps and echoes: 5.24 of
  full scale in all at 48 kHz, 4.65 at 44.1 kHz; the low swell, the chord and any creak still ringing are cut to nothing
  at the silence's start, none starts after the catch, and the bright swell's samples end there) under the silence
  (0.012): **0.866, -1.24 dBFS** at 48 kHz and **0.859, -1.32 dBFS** at 44.1 kHz by construction; sample by sample over the
  first 50 ms, -1.26 and -1.33. Through the hook every level into the shaper is held by its ceiling, and the silence can be
  set no shallower than -38.2 dB (0.868 at 48 kHz). **With no finish** (no clip, or the scare not ready) the hit alone goes
  through the same shaper at its own level, whole after it: -2.39 dBFS peak, -1.70 with the silenced scene (-1.81 at 44.1
  kHz; straight to the master it was over -1). The master has no limiter (the engine's limiter, -3 dBFS at 20 to 1, is on
  the world's bus alone), so this is held by the silence and the shaper.
- **Calm** (reduced motion, or the title page's choice): no swell, crackle or bright swell; the silence, then on the sting (whose beat says `calm`) the
  hit, the crack and the roar through the shaper and `calmDrop` (6 dB) less after it, held for the still's half second,
  the roar then taken out over the join and the blast's fade in over it for the 1.6 s of black, 6 dB less; no air, no shriek
  and no held stretch.
- **Pause**: the swell's clock stands still and the loops' hold takes it down within 100 ms; the roar, the air, the
  shriek and the blast are held within 100 ms and started again with play from where the finish's course had reached
  (never a negative place), as the picture's clock is (the held sources stopped then, so two never sound), and let go once
  the last of them ends. **Every way out** (`coldEnd`, the bus going) takes the swell, the roar, the air, the shriek and the blast away over 5 ms
  and gives the bus's scene back whole (no hole and no silence); the scare's own way out gives a duck back at once (but
  never raises the silence) and sets the roar's level to nothing.

## Hosting

The client is a static Vite build under the base `/portashford/` (`PORTASHTON_BASE`), published to its path on the shared
Firebase Hosting site `games.csarko.sh`, which Day Hike's repository owns. The deploy (`tools/deploy/client.mjs`) uses the
engine's shared-site tool, which merges this game's files and rules (`tools/deploy/site.rules.json`: a rewrite of every
address under `/portashford/` to its page, and an immutable cache header on `/portashford/assets/`, where Vite puts the
hashed files) into the live site without touching another game's. `tools/deploy/verify.mjs` checks the result from
outside, including that Day Hike is as it was. The map page is not in the build. There is no server deployed and no
infrastructure of this game's own, so the public page offers Play, played alone.

## What is still scaffold

`client/src/assets.ts` and `client/levels/yard.json` are the engine's empty game as its `tools/new-game.mjs` wrote them
and are unchanged: the engine's shipped trees, cliffs and sounds (the game has no shipped files of its own), and the
level a forest world must carry, with no brushes. `hud.ts` and `net.ts` are the scaffold's files with the car added:
the HUD is a line of status, the line at a car's door, the Pause button and the lamp's hint (as Day Hike's are, at the top left and the bottom left) and the map, the snapshot is the players' places and the cars. The walking
rules keep the engine's names (`WALK_*`, `EMPTY_GAME`), and `sim.ts`, `game.ts` and `world.worker.ts`, which now carry
the town and the car, are still the scaffold's files in shape. They are to be replaced by Port Ashford's own rules and
parts: there is no case and no people, the only sound of the game's own is the car's, and there is nothing to do in the
town but walk and drive the one car. Likewise the favicon is a placeholder, and `CREDITS.md` has no entry because the
game has no third-party work of its own yet.
