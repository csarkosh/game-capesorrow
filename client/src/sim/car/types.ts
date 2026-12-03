/**
 * The car's records: what a car is, what drives it, what the ground under it says, and how a player rides it.
 *
 * Simulation code: plain data only, with no behaviour of its own.
 */

/** What a wheel runs on: the car's grip, its traction and the ground's resistance come from it. */
export type Surface = 0 | 1 | 2 | 3;
export const PAVED = 0, GRAVEL = 1, TRACKS = 2, OPEN = 3;

/**
 * What the driver asks of the car in one tick. `throttle` and `turn` are in [-1, 1]; a positive `turn` is to the right. `boost` is
 * the pedal to the floor: the whole of the throttle and each gear held to the red line, where without it the throttle is held to
 * `NORMAL_THROTTLE` of itself and the gearbox changes up early.
 */
export type CarControls = { throttle: number; turn: number; handbrake: boolean; boost: boolean; /** The horn is sounding; it moves nothing. */ horn: boolean };

export type Car = {
  id: number;
  /** The footprint's centre, on the wheels' plane. */
  x: number; y: number; z: number;
  /** The heading, a unit vector in plan. */
  hx: number; hz: number;
  /** Along the heading, m/s; negative in reverse. */
  speed: number;
  /** Sideways, m/s; positive to the right of the heading. */
  slip: number;
  /** The tangent of the front wheels' angle; positive to the right. */
  steer: number;
  /** The turn rate of the heading, radians a second; positive to the right. */
  yaw: number;
  /** The gear: 0 is reverse, 1 to 3 the forward gears. */
  gear: number;
  /** The engine's revolutions a minute. Worked out each tick from the speed, the gear and the controls: nothing reads it back but the gauges and the sound. */
  rpm: number;
  /** The ticks left of a gear change, 0 when none is under way: the pull is cut while it lasts, and no other change begins. */
  shift: number;
  /** The controls last taken. */
  controls: CarControls;
  lights: boolean;
  /** The driver's commands the car has already stepped for in advance, taken in its place when they arrive: 0 to `OWED_MAX`. */
  owed: number;
  /** Player ids by seat, 0 for empty; seat 0 drives. */
  seats: [number, number, number, number];
};

/**
 * What the ground under the car gives it: the sideways grip (m/s²) as the four wheels' mean and under each axle (`front`, `rear`),
 * the slope along the heading (rise over run), what the driven wheels can put down for each unit of the car's weight on them
 * (`traction`, m/s²), the rolling resistance (`roll`, m/s²), the drag of soft ground, which grows with the speed (`soft`, per
 * second), and how much more the ground holds back the right wheels than the left at the car's speed (`pull`, m/s²), which turns
 * the car toward the softer side.
 */
export type CarEnv = { grip: number; front: number; rear: number; slope: number; traction: number; roll: number; soft: number; pull: number };

/** Where a player is in relation to a car: on foot, getting in, seated, getting out. */
export const FOOT = 0, ENTERING = 1, SEATED = 2, LEAVING = 3;
export type Ride = { car: number; seat: number; phase: 0 | 1 | 2 | 3; ticks: number };
