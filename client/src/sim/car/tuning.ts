/**
 * Every number the car's motion and its riding are tuned by. The body's are the sedan's
 * (`vehicle.sedan_a` in `client/assets/models/vehicles.json`); the drivetrain's are a 1980 full-size American sedan's
 * (the Chevrolet Caprice with the 5.0 litre V8 and the three-speed automatic: `docs/car/2026-11-27-driving-feel.md`), so
 * the car reaches 60 mph in about 11 s with the pedal down and 17 s without; it stops from 30 m/s in about 59 m, and
 * turns in a circle of about 4.3 m at a crawl.
 *
 * Simulation code: constants only.
 */

/** The body, metres. The axles' places are along the heading from the footprint's centre. */
export const CAR_LENGTH = 5.001, CAR_WIDTH = 1.834, CAR_HEIGHT = 1.349;
export const AXLE_FRONT = 1.434, AXLE_REAR = -1.218, WHEELBASE = 2.652, TRACK = 1.464, WHEEL_RADIUS = 0.303;

/** Sideways grip (m/s²), by `Surface`: the most the car can turn with when its tyres do nothing else. */
export const GRIP: readonly number[] = [7.6, 5.4, 4.9, 3.9];
/**
 * The most speed the car is let reach, anywhere: the world is not yet drawn fast enough for more. The engine's pull fades to
 * nothing over the last `SPEED_EASE` m/s under it, so the car eases into it, and a car over it (down a hill) is brought back at
 * `GOVERNOR` m/s², which is more than gravity gives on the steepest ground the car may be on.
 */
export const FULL_SPEED = 30;
export const SPEED_EASE = 2, GOVERNOR = 6;

/**
 * The drivetrain. The car's mass with a driver (kg); the driven tyres' rolling radius (m, a 205/75R15's); the gears, reverse first
 * then first to third; the axle; the share of the engine's torque that reaches the road.
 */
export const MASS = 1751, DRIVE_RADIUS = 0.33, AXLE = 2.41, DRIVE_EFF = 0.92;
export const GEARS: readonly number[] = [1.93, 2.52, 1.52, 1];
/** The engine's torque at full throttle (N m) by its revolutions a minute: 240 lb-ft at 1,600, 155 hp at 4,000, nothing by 6,000. */
export const TORQUE_RPM: readonly number[] = [600, 800, 1200, 1600, 2000, 2400, 2800, 3200, 3600, 4000, 4400, 4800, 5200, 5600, 6000];
export const TORQUE_NM: readonly number[] = [271.2, 291.5, 314.5, 325.4, 322.7, 317.3, 307.8, 296.9, 286.1, 275.9, 244, 203.4, 155.9, 108.5, 0];
/**
 * The torque converter: the engine idles at `IDLE_RPM` and at full throttle against a car at rest turns at `STALL_RPM`; while the
 * gearbox turns slower than `CONVERTER_COUPLED` of the engine the torque is multiplied, by `CONVERTER_GAIN` more at rest; once it has
 * caught up the engine turns `CONVERTER_SLIP` faster than the gearbox.
 */
export const IDLE_RPM = 650, STALL_RPM = 1900, CONVERTER_GAIN = 0.8, CONVERTER_COUPLED = 0.85, CONVERTER_SLIP = 0.95;
/** Where the tachometer's red zone begins, and the most the engine is shown to turn. */
export const RED_RPM = 4500, MOST_RPM = 5600;
/**
 * The gear changes, by the revolutions the gearbox would turn the engine at. Without `boost` the box changes up at `SHIFT_UP_LIGHT`
 * with no throttle rising to `SHIFT_UP_FULL` at all of it, and down below `SHIFT_DOWN_LIGHT` rising to `SHIFT_DOWN_FULL`. With it
 * each gear is held to `SHIFT_UP_BOOST`, in the red, and the box kicks down to the lowest gear that would turn under `KICK_RPM`.
 * A change takes `SHIFT_TICKS`, with `SHIFT_PULL` of the pull while it lasts.
 */
export const SHIFT_UP_LIGHT = 1800, SHIFT_UP_FULL = 2700, SHIFT_DOWN_LIGHT = 900, SHIFT_DOWN_FULL = 1900;
export const SHIFT_UP_BOOST = 4700, KICK_RPM = 3800, SHIFT_TICKS = 21, SHIFT_PULL = 0.3;
/** The share of the throttle a driver gives without `boost`, and the share of the wheelspin such a driver lets happen. */
export const NORMAL_THROTTLE = 0.85, NORMAL_SPIN = 0.4;
/** The air's drag for each (m/s)² (m/s² : half the air's density, a drag area of 1.1 m², over the mass), and the engine's braking in first gear with the throttle shut (m/s²; less in a higher gear, by its ratio). */
export const AIR_DRAG = 0.000377, ENGINE_BRAKE = 0.7;
/**
 * The ground along the heading, each by `Surface`: what the driven tyres can put down for each unit of the car's weight on them
 * (m/s²), the rolling resistance (m/s²), and the drag of soft ground for each m/s (per second). With the engine's pull these, not a
 * cap, are what set how fast the car goes off the road.
 */
export const TRACTION: readonly number[] = [7.8, 5.4, 4.9, 3.9];
export const ROLL: readonly number[] = [0.15, 0.3, 0.5, 0.8];
export const SOFT: readonly number[] = [0, 0.004, 0.037, 0.041];
/** The share of the car's weight on the driven rear wheels at rest, and the height of its centre of mass (m): under power the weight moves back by the pull times this over the wheelbase. */
export const REAR_SHARE = 0.45, CG_HEIGHT = 0.55;
/** What spinning tyres put down of what gripping ones would. */
export const SPIN_HOLD = 0.9;

/**
 * The brakes. Full braking takes `BRAKE_HOLD` of what the ground's traction allows (7.6 m/s² on pavement: a 1980 sedan's, with no
 * anti-lock), `BRAKE_FRONT` of it at the front wheels. The handbrake locks the rear wheels: they slow the car by the traction on
 * their share of its weight, and hold `HANDBRAKE_GRIP` of their sideways grip.
 */
export const BRAKE_HOLD = 0.975, BRAKE_FRONT = 0.7, HANDBRAKE_GRIP = 0.4;
/** Reverse: its top speed (m/s) and its acceleration (m/s²). The acceleration must stay above `GRAVITY * CLIMB_MAX` (4.41), so that reversing always frees a car from any ground the climb limit lets it be on. */
export const REVERSE_TOP = 6, REVERSE_ACCEL = 5;

/** Steering: the tangent of the full lock, the speed (m/s) at which the lock has fallen to half what it is at rest (it is divided by 1 + (v / fade)²), the rate the wheels turn to a target and the rate they return to centre, per second. */
export const STEER_LOCK = 0.625, STEER_FADE = 14, STEER_RATE = 2.2, STEER_RETURN = 3.5;

/** Gravity (m/s²), and the steepest slope (rise over run) the engine can climb. */
export const GRAVITY = 9.8, CLIMB_MAX = 0.45;

/**
 * The tyres' sideways hold (`step.ts`). Each axle holds the car sideways by its share of the car's weight times the ground's grip,
 * less what its tyres are already spending along the heading. A tyre's hold grows with its slip (its sideways speed over its
 * forward speed) to its most at `PEAK_SLIP` (a tangent: about 7 degrees), reached later on loose ground by up to `PEAK_LOOSE`
 * more, and past that it slides and holds less: `SLIDE_GRIP` of its most in the end, lost at the rate `SLIDE_FADE`. So a slide,
 * once begun, is easier to keep than it was to start.
 *
 * The rear holds `REAR_BIAS` of what its weight alone would give it, which is what makes the car push wide before its tail steps
 * out. The car has no anti-lock: braked as hard as they go the front wheels lock and keep `FRONT_LOCKED` of their sideways hold, so
 * the car pushes straight on until the brake is eased, while the rear, braked less, keeps `REAR_BRAKED` at the least. A spinning
 * rear keeps `SPIN_SIDE`, and a driver without `boost` spends no more than `NORMAL_USE` of the rear's grip on the pull. Under `CRAWL` m/s a tyre's slip is taken over that speed,
 * so the car is steady at a walk and at rest. No axle is left with less than `LOAD_LEAST` of the weight.
 */
export const PEAK_SLIP = 0.12, PEAK_LOOSE = 0.12, SLIDE_GRIP = 0.85, SLIDE_FADE = 2, REAR_BIAS = 1.2;
export const FRONT_LOCKED = 0.25, REAR_BRAKED = 0.6, SPIN_SIDE = 0.55, NORMAL_USE = 0.5, CRAWL = 3, LOAD_LEAST = 0.15;
/** Under these (m/s sideways, radians a second) a car at rest along its heading is at rest altogether. */
export const REST_SLIP = 0.02, REST_YAW = 0.02;
/**
 * The steering's own help in a slide, which is a driver's hands on a keyboard: above `COUNTER_FROM` m/s forward the front wheels are
 * turned toward where the car is going by `COUNTER_STEER` of the slide's tangent (the slip over the speed), and against the car's
 * turning by `COUNTER_YAW` of its turn rate once it slides by `COUNTER_SLIDE` of a tangent, by no more than `COUNTER_MOST` of a
 * tangent in all. So letting go of the wheel in a slide brings the car straight, and holding the turn keeps it.
 */
export const COUNTER_STEER = 1.2, COUNTER_YAW = 0.3, COUNTER_SLIDE = 0.2, COUNTER_FROM = 3, COUNTER_MOST = 0.625;
/** The rate the front wheels turn at while that help has them (a tangent a second): a wheel let go in a slide whips round faster than hands turn it. */
export const COUNTER_RATE = 6;

/** Water depth (m) at which the car stops; ticks to get in and out; how near a door a player must be (m); the most speed (m/s) a car may have for a player to get out. */
export const WADE = 0.3, ENTER_TICKS = 60, LEAVE_TICKS = 36, DOOR_REACH = 1.2, LEAVE_SPEED = 2;

/** The most driving steps (a tenth of a second) the car takes ahead of a driver's commands, on host ticks that have none; it bounds how far a late command can lag and how long a silent driver's last controls are kept. Past it the car brakes. */
export const OWED_MAX = 6;

/** How far the walker's feet may be from the car's wheel plane for a door to be used, metres. */
export const DOOR_HEIGHT = 1;

/** The bits of a player's input that ask to use the car, to switch its lamps and to sound its horn. */
export const INTERACT_BIT = 16, LAMP_BIT = 32, HORN_BIT = 64;
/** The bit that orders at a counter from a seat; the item index (0 to 3) is `(bits >> 5) & 3`, from the lamp and horn bits, read only with this one and only for a player sitting (`needs/rules.ts`). */
export const ORDER_BIT = 128;

/** The speed over the ground (m/s) at which a car goes through a fence instead of being stopped by it (`body.ts`, `knock.ts`). */
export const FENCE_BREAK = 7;
