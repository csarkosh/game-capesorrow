# How the car is made to feel like a car

The car is a 1980 Chevrolet Caprice, a full-size American sedan with a 5.0 litre V8 and a three-speed automatic, driven
on a keyboard. It has a simulated drivetrain, a sideways model of two axles with a turn rate, a different grip, traction
and resistance under each surface, a body drawn on springs and a camera that follows it. This records what the car is
modelled on and what that rests on, what open-world games and engines document, which of it the car does, what it does
not, the numbers to turn, and how the ground keeps the marks of its wheels.

## What the big games do

The handling of the Grand Theft Auto games is well recorded, because each car is a row of numbers (`handling.meta`)
that players have read and written about for years. Their cameras are not: no follow distance, lag, lens curve or shot
logic for the cinematic view is published, so the camera here follows general practice, and its numbers are this
game's own.

**Handling.** What the record shows a car is made of ([gtamods.com, Handling.meta](https://gtamods.com/wiki/Handling.meta),
[the Handling-Tools guide](https://eddlm.github.io/Handling-Tools/guide), [gtacars.net's glossary](https://gtacars.net/gta5/glossary)):

- **Grip that peaks and then falls.** A tyre has a peak grip (`fTractionCurveMax`) and a lower grip once it slides
  (`fTractionCurveMin`); the gap between them is why a slide, once begun, goes on. A sports sedan there has 2.5 and 2.25
  ([Sultan Classic](https://gtacars.net/gta5/sultan2)).
- **A handbrake that lets the rear go.** The rear's grip falls to the sliding value, the fronts keep theirs, and the car
  turns about its nose.
- **Grip shared between the ends, and drive at one of them.** A rear that grips a little more than the front is stable;
  a driven rear loses grip under power, which holds a slide.
- **A body on soft springs.** Spring force, compression and rebound damping (rebound about twice compression on that
  sedan: 1.4 and 2.75), anti-roll bars and roll centres: the body leans in a turn, dips under the brake and bounces.
  Grand Theft Auto IV is remembered for how far its cars leaned and wallowed; V made them flatter and quicker to answer,
  and writers still argue about which was better ([Kotaku](https://kotaku.com/15-small-things-gta-iv-does-better-than-gta-v-1753859687)).
- **Steering that the code shapes.** A lock in degrees (35 to 40) is in the numbers; how the lock narrows with speed, how
  fast the wheel turns and returns, and the counter-steer a keyboard player is given are in the code and unrecorded.

**Cameras.** What is known is thin: IV's chase camera is loose, slow to come round and not tied to where the car points
(players' complaints are the record: [gtaforums](https://gtaforums.com/topic/341831-camera-is-way-to-slow-in-tracking-vehicle/));
mods add a lens that widens with speed; racing games widen the lens and shake it a little near top speed
([Operation Sports](https://www.operationsports.com/why-is-speed-so-hard-to-capture-in-racing-games/)). The general
craft of smoothing and shaking a camera is Squirrel Eiserloh's talk, [Juicing Your Cameras With Math](https://gdcvault.com/play/1023146/Math-for-Game-Programmers-Juicing).
The practice those add up to: a camera that follows with a lag, aims between the car's nose and its velocity, goes
further back and wider with speed, shakes at a hit, comes back behind the car a moment after the stick is let go, and
is pulled in at once by a wall and let out slowly. The cinematic view is a run of fixed and car-mounted shots with hard
cuts, of which the roadside camera that watches the car go by is the one everyone remembers.

## The car that is modelled

The numbers of the drivetrain and the body are a real car's. What is documented, what is a player's observation and what is
this game's judgement is kept apart here, because the third is most of the handling.

**Documented.**
- The car: the [Chevrolet Caprice](https://en.wikipedia.org/wiki/Chevrolet_Caprice) of 1980, with the 5.0 litre V8
  (155 hp at 4,000 rpm, 240 lb-ft at 1,600). The gearbox is the three-speed automatic of the family the
  [Turbo-Hydramatic](https://en.wikipedia.org/wiki/Turbo-Hydramatic) article lists, with ratios 2.52, 1.52 and 1.00. The
  dimensions and weight are
  [ultimatespecs.com's](https://www.ultimatespecs.com/car-specs/Chevrolet/M14871/Caprice-3-Sedan-1980) for the 1980 sedan.
- The road test: Car and Driver's 1980 test (3,684 lb, an axle of 2.41, 0 to 60 mph in 10.9 s, the quarter mile in 18.1 s
  at 77 mph), as a forum
  [transcribes it](https://forums.edmunds.com/discussion/comment/6135542). It is a transcription of a magazine, not the
  magazine, and one test of one car.
- What a surface gives a tyre: the peak and sliding friction and the rolling resistance of Wong's *Theory of Ground
  Vehicles* and the Bosch *Automotive Handbook*, as [tabulated](https://hpwizard.com/tire-friction-coefficient.html):
  gravel 0.6 peak and 0.55 sliding, dry earth 0.68 and 0.65, grass about 0.35; rolling resistance 0.013 to 0.015 on
  pavement, 0.02 on gravel, 0.05 to 0.08 on earth, 0.1 and up on grass. The game's tables (`GRIP`, `TRACTION`, `ROLL`,
  `SOFT` in `tuning.ts`) follow the order and the rough ratios of these, not the values: grip is in the game's units and
  the car pushes wide on loose ground by design.

**Not found, so this game's estimates.** The torque curve's shape (only its two named points are the car's), the shift
points, the torque converter's stall speed, the braking distances, the skidpad grip and the air's drag. The one check on
them is that the model reaches the road test's figures: with the pedal down on pavement 0 to 60 mph takes 11.6 s against
10.9 s, and 0 to 30 mph 4.4 s. That fixes the pull on the whole, not the shape of the curve or the places of the shifts,
and says nothing of the brakes or the tyres.

## What recent games and engines document

- **A torque table by revolutions, gear ratios and a minimum rev.** Marco Monster's
  [Car Physics for Games](https://asawicki.info/Mirror/Car%20Physics%20for%20Games/Car%20Physics%20for%20Games.html) sets
  out the plain model: the engine's torque from a table by revolutions, the gear and the axle's ratios, a quadratic air
  drag, a clamp on the lowest revolutions and the weight moved between the axles by braking. The car's engine is that,
  with a torque converter put between the engine and the gearbox.
- **An automatic gearbox.** BeamNG's [automatic gearbox](https://docs.beamng.com/modding/vehicle/vehicle_system/controller/main/vehiclecontroller/shiftlogic-automaticgearbox/)
  has separate revolutions for changing up and down that depend on the throttle, a shift time and a cut of the throttle
  while it lasts. The car's box does the same: up at 1,800 to 2,700 revolutions of the gearbox by the throttle, down at
  900 to 1,900, 21 ticks to change with 0.3 of the pull while it lasts, and a kick-down with the pedal to the floor.
- **Ground by surface.** BeamNG's [ground models](https://docs.beamng.com/modding/levels/level_formats/groundmodels/) give
  each surface a static and a sliding friction and a drag. The car's surfaces give a grip, a traction, a rolling
  resistance and a soft drag, the first two for the tyres, the last two along the heading.
- **Grip that falls off the road.** The Grand Theft Auto V [handling guide](https://eddlm.github.io/Handling-Tools/guide)
  describes peak and sliding grip, and the loss of traction away from the road.
- **Drifts begun by hand.** [Cyberpunk 2077's 2.0 notes](https://cyberpunk.net/en/news/49060/update-2-0) describe
  speed-sensitive steering and drifts begun with the handbrake or a burn-out.

Nothing documented was found on how far a handbrake should throw a car at each speed, nor on a control that holds the
revolutions up (the pedal to the floor, Sport). Those are vehicle dynamics and this game's judgement.

## What the car does of it

| What the games and the car do | Here |
|---|---|
| Grip that peaks and falls | The tyre's hold rises to a peak at a slip of about 7 degrees (`PEAK_SLIP`, later on loose ground by `PEAK_LOOSE`) and falls toward 0.85 of it as it slides (`SLIDE_GRIP`, `SLIDE_FADE`) |
| Grip shared between the ends by the weight | Each axle holds by its share of the weight times the grip of the ground under its own wheels; the pull moves the weight back and the brakes forward (`REAR_SHARE`, `CG_HEIGHT`, `LOAD_LEAST`) |
| A car that understeers before it oversteers | The rear holds 1.2 of what its weight alone gives (`REAR_BIAS`): the car pushes wide, with a slide under 6 degrees, before the tail steps out |
| A handbrake that lets the rear go | The rear keeps 0.4 of its sideways grip (`HANDBRAKE_GRIP`) and its locked wheels slow the car by the traction on their share of the weight |
| A driven rear that slides under power | With the pedal down a spinning rear keeps 0.55 of its hold (`SPIN_SIDE`); without it the driver spends at most half of the rear's grip on the pull (`NORMAL_USE`) |
| Brakes without anti-lock | Braked as hard as it goes, the front wheels lock and keep a quarter of their hold (`FRONT_LOCKED`); the car pushes on until the brake is eased |
| Counter-steer for a keyboard | The front wheels turn toward where the car is going (`COUNTER_STEER`) and against its turning (`COUNTER_YAW`), which holds a slide small and ends one |
| A torque table, gears, a converter | `engine.ts`: the Caprice's table, a converter with a stall near 1,900 rpm, gears 2.52, 1.52 and 1.00 and an axle of 2.41 |
| An automatic that changes by the revs | Up at 1,800 to 2,700 and down at 900 to 1,900 by the throttle; with the pedal down each gear is held to 4,700 and the box kicks down |
| Surfaces that slow a car | Each ground has a rolling resistance and a soft drag (`ROLL`, `SOFT`), so the car is slowed by the ground and not capped; one limit, 30 m/s (`FULL_SPEED`), is everywhere |
| Ground that holds one side back | Uneven ground pulls the car to the softer side |
| A body on soft springs | Drawn only (`bodySway.ts`): roll, pitch and heave springs driven by how the car's velocity changed, underdamped, rebound twice as stiff as compression, a lurch at a hit, and a shake from rough ground |
| A chase camera that lags and aims at the travel | It aims 0.55 of the way to the velocity, and goes to the nose of a car that backs |
| A lens and a distance that grow with speed | Up to 0.15 rad and 0.7 m, at the fastest the car goes |
| A shake at a hit | A roll of up to 1.3 degrees for half a second |
| Look behind | C, held |
| A cinematic view | V: roadside, wheel, nose, high, orbit and tail shots (`cineCamera.ts`) |
| Tyres and an engine that are heard | The tyre noise rises and brightens with the slide; the engine's note follows the simulated revolutions |
| Gauges | A tachometer, the gear on a selector reading P R N D S (S lit in D's place in Sport, which Shift and a switch in the HUD turn on and off), in a panel shaped as the driven car's instrument hood and a speedometer in miles or kilometres an hour by the browser's region (`gauges.ts`, `units.ts`) |
| Marks on the ground | The wheels' marks on open ground (below) |

What it comes to at the wheel (`client/test/car/step.test.ts` and `engine.test.ts` hold each of these, with bounds):

- **Pavement, in Sport (the pedal to the floor):** 0 to 30 mph in 4.4 s, 0 to 60 mph in 11.6 s (the real car's road test: 10.9
  s), 29.5 m/s in 15 s, one gear change at about 26.8 m/s (60 mph), in the red at 4,700 rpm. Without the pedal: 5.1 s,
  17.8 s and 25 s, with changes at about 15.4 and 25.5 m/s and 2,200 rpm in third at 30 m/s.
- **Settling speeds off the road,** without and with the pedal: gravel 30 and 30 m/s, wheel tracks about 21 and 26, open
  ground about 15 and 19.
- **Stopping from 30 m/s:** pavement about 59 m, gravel about 88 m, open ground about 118 m.
- **Full lock, speed held:** a circle of about 18 m at 10 m/s, 59 m at 20 and 111 m at 30 on pavement; 25, 78 and 149 m
  on gravel. The car pushes wide (a slide under 6 degrees) and is steady.
- **The handbrake,** pulled for 0.7 s at full lock and then everything let go, on pavement: at 15 m/s the slide peaks at
  about 30 degrees and the car is straight a second later; at 25 m/s it peaks at about 60 degrees and takes nearly 3 s;
  at 30 m/s it spins. On gravel and open ground the same pull gives 15 to 30 degrees at any speed and the car is caught.
  Held for 1.5 s it spins the car on any ground.
- **Power:** with the pedal down at full lock from 15 m/s the car holds a slide of 12 to 18 degrees on gravel; on open
  ground it grows to about 45 degrees in 3 s; on pavement the engine cannot break the rear loose except from a near
  standstill. Without the pedal the car only pushes wide on every surface.
- **Braking in a turn:** braked as hard as it goes with the wheel turned, the front wheels lock and the car pushes
  nearly straight on; it turns again when the brake is eased. Lifting off the throttle in a turn steps the tail out very
  little.

## What it does not do

- **The handbrake throws a car further the faster it goes,** not less: 30 degrees at 15 m/s, 60 at 25 and a spin at 30
  on pavement. At 8 m/s a pull is a tight turn with hardly any slide.
- **Lifting off and braking into a turn give little or no slide.** With no anti-lock the front wheels lock, and the car
  pushes on rather than steps its tail out.
- **There is no power slide on pavement.** A 155 hp engine cannot break the rear of a 3,700 lb car loose on pavement; the pedal makes slides on gravel and open ground.
- **The suspension is drawn, not simulated.** The body leans over wheels that stay where the rigid car has them. A
  wheel does not travel in its arch, a kerb does not unsettle the car, and the lean changes no grip. A car that rides on
  four sprung wheels is a different simulation, and one every machine would have to compute alike.
- **No hit turns the car.** A wall met at an angle still stops it until it is steered or backed; a car that glanced off
  and spun would want the push at a corner of the car to turn its heading.
- **The footprint's centre is the centre of mass,** and the differential is open in life and not modelled: the two driven
  wheels are one.
- **It has been made to go 30 m/s everywhere, and driven fast only by its numbers.** The town drawn at 30 m/s on its
  streets has not been measured for frame rate.
- **No air.** The car never leaves the ground.
- **The camera's numbers are this game's.** Nothing about the big games' cameras was measured; if a view feels wrong the
  numbers at the top of `chaseCamera.ts` and `cineCamera.ts` are the place.

## The numbers to turn

All are in `client/src/sim/car/tuning.ts`, unless said.

| Number | What it does | Turn it to |
|---|---|---|
| `REAR_BIAS` | How much more than its weight's share the rear holds: the car's push before the tail goes | down for a looser tail, up for more push |
| `HANDBRAKE_GRIP` | The rear's hold with the handbrake on | down for a bigger throw |
| `SPIN_SIDE` | A spinning rear's hold under the pedal | down for a power slide that comes earlier |
| `SLIDE_GRIP`, `PEAK_SLIP` | How much a tyre keeps once it slides, and the slip it holds most at | down for slides that run on; up for a car more tolerant of slip |
| `COUNTER_STEER`, `COUNTER_YAW` | How small a slide the steering holds and how fast it ends | down for a car that holds a drift |
| `FRONT_LOCKED` | What the front keeps with the brake hard on | up for a car that turns while braking |
| `NORMAL_THROTTLE` | The share of the throttle a driver gives in Drive | up for a quicker car in Drive |
| `SHIFT_UP_LIGHT`, `SHIFT_UP_FULL`, `SHIFT_DOWN_LIGHT`, `SHIFT_DOWN_FULL`, `SHIFT_UP_BOOST`, `KICK_RPM` | When the gearbox changes | |
| `ROLL`, `SOFT` | The ground's resistance along the heading, by surface | up for slower going off the road |
| `TRACTION` | What the driven tyres can put down, by surface | up for faster getting off |
| `GRIP` | The sideways grip, by surface | up for tighter turns |
| `ROUGH`, `ROUGH_FULL` in `bodySway.ts` | How rough each surface is to ride over | |

## The horn, the fences and what grows

| Number | Where | What it does |
|---|---|---|
| `HORN_PEAK` | `game/car/carSound.ts` | The horn's greatest gain (0.22 of full scale; the notes are 420 and 525 Hz) |
| `HORN_HEARD` | `game/town/peopleHorn.ts` | How far (28 m) a person stops and looks |
| `HORN_NEAR`, `HORN_CONE` | `game/town/peopleHorn.ts` | How near the nose (9 m) and how wide about the heading (35 degrees) a person puts a hand to the ear and is angered |
| `HORN_LOOK` | `game/town/peopleHorn.ts` | How long (2.2 s) they keep looking after the horn stops |
| `HORN_AGAIN` | `game/town/peopleHorn.ts` | How soon (6 s) the same person can be angered again |
| `FENCE_BREAK` | `sim/car/tuning.ts` | The speed over the ground (7 m/s) at which the car goes through a fence |
| `KNOCK_LOSS.fence` | `sim/town/knockables.ts` | The share (0.25) of the speed and the flat loss (1.2 m/s) on the tick the body first touches a panel |
| the fence's lie | `LIE_SECONDS` in `game/town/knocked.ts` | How long (45 s) a felled panel lies |
| `BODY_PUSH_REACH`, `BODY_PUSH` | `game/car/wheelMarks.ts` | How far (1.5 m) from each of the body's three circles a plant is pushed, and how far (0.85 m) |

## The ground's marks

The wheels leave marks on open ground and wheel tracks: grass pressed down along the path each wheel took, and earth torn
where a wheel spun, locked or slid (`client/src/game/car/wheelMarks.ts`). Pavement, gravel and the decks take none. They
are drawn only: every screen works them out for every car it draws, from the car's own record, so a joined player sees the
same ruts behind the same car with nothing on the wire. The renderer keeps them in a grid on the CPU that follows the eye
and uploads only where it changes; a stamp is a line of a tyre's width from where the wheel was to where it is, with how
pressed and how torn the ground is there.

What other games document of the same thing:

- [Batman: Arkham Origins' snow](https://www.slideshare.net/colinbb/gdc2014-deformable-snow-rendering-in-batman-arkham-origins)
  is a small top-down height map for each surface, healed by subtracting a little each frame, in under a millisecond on a
  PlayStation 3.
- [Spintires: MudRunner](https://gamedeveloper.com/programming/mud-and-water-of-spintires-mudrunner) draws wheel
  primitives into a 128 by 128 texture for each 16 m block near the truck.
- [Ghost of Tsushima's](https://blog.playstation.com/?p=345372) grass is displaced through a buffer and springs back.

The car's grid is of the first kind: a map that follows the eye, written where it changes, and drawn only.
