/**
 * The view turned and held: the cold open's turns of the player's look (the opening's looks, each visit's turn to the creature's head) and
 * the last visit's hold on its head. Pure: no engine, no clock. The side hands it each frame's seconds and whether the frame is played, and
 * writes the look it returns with the engine's `setLook`; while it is `busy` the player's own look is dropped, never kept for later.
 *
 * - **A turn** goes from one look to another over its seconds, by the shorter way round in yaw, on a smoothstep: it starts and stops with
 *   no speed. Its last frame is the target (in yaw, the target plus or minus a whole turn, so the yaw handed on never jumps), and the frame
 *   after it the view is the player's again (`step` gives null).
 * - **A follow** eases toward a target read each frame (a moving head) with a time constant of `FOLLOW_EASE`, rather than snapping to it,
 *   so that a head that twitches or jumps is followed smoothly. A follow given while a turn is under way starts where the turn ends; with
 *   no look of its own yet it starts on the target. It holds until `release`.
 * - **Never locked**: a turn's length that is no number, or no end, is taken as none, and a followed target that reads no number holds
 *   the look where it is.
 * - **A frame not played** (a pause, the loading cover) changes nothing and gives the same look again: the view is not handed back, and
 *   the turn goes on along the same curve when play resumes.
 *
 * Yaw and pitch are the engine's (`InputSampler.setLook`, the camera's `aimDirection`): yaw 0 faces +z and grows toward +x; a positive
 * pitch looks down.
 */

/** A look: the engine's yaw and pitch, radians. */
export type LookTarget = { yaw: number; pitch: number };

/** The engine's pitch limit (its input sampler's `PITCH_LIMIT`, not exported there): `setLook` clamps any pitch to it. */
export const LOOK_PITCH_LIMIT = Math.PI / 2 - 0.01;

/** The follow's time constant, seconds of play: the share of the way to its target it closes in a frame is `1 - exp(-dt / FOLLOW_EASE)`. */
export const FOLLOW_EASE = 0.12;

/** How near the end of its seconds a turn counts as there, so that frames summing to its length by floating point end it. */
const END_SLACK = 1e-9;

const clampPitch = (p: number): number => Math.max(-LOOK_PITCH_LIMIT, Math.min(LOOK_PITCH_LIMIT, p));

/** The signed angle from `a` to `b`, in (-pi, pi]: the shorter way round. */
function shortWay(a: number, b: number): number {
  let d = b - a;
  const turn = 2 * Math.PI;
  if (d > Math.PI || d <= -Math.PI) d -= turn * Math.floor((d + Math.PI) / turn);
  if (d <= -Math.PI) d += turn;
  return d;
}

/**
 * The yaw and pitch that make the camera at `eye` look at `at`: the inverse of the engine's eye ray, `aimDirection`
 * (`x = sin(yaw)cos(pitch)`, `y = -sin(pitch)`, `z = cos(yaw)cos(pitch)`), the pitch held within the engine's limit.
 */
export function aimAt(eye: { x: number; y: number; z: number }, at: { x: number; y: number; z: number }): LookTarget {
  const dx = at.x - eye.x, dy = at.y - eye.y, dz = at.z - eye.z;
  return { yaw: Math.atan2(dx, dz), pitch: clampPitch(Math.atan2(-dy, Math.sqrt(dx * dx + dz * dz))) };
}

export type LookSteer = {
  /** Turn the view from `from` to `to` over `seconds` of play (none: the target at the next step). Ends any follow. */
  turn(from: LookTarget, to: LookTarget, seconds: number): void;
  /** Hold the view on `target`, read each played frame, until `release`; after a turn under way, once it ends. */
  follow(target: () => LookTarget): void;
  /** Hand the view back to the player: no turn, no follow. */
  release(): void;
  /** The look to set this frame, or null when the player has it. A frame not played changes nothing. */
  step(dt: number, playing: boolean): LookTarget | null;
  /** Whether the view is steered: from a turn or follow given until the frame after it ends. */
  busy(): boolean;
};

type Turn = { fromYaw: number; fromPitch: number; dYaw: number; dPitch: number; seconds: number; t: number };

export function createLookSteer(): LookSteer {
  let turn: Turn | null = null;
  let target: (() => LookTarget) | null = null;
  /** The look last given, or null when the player has the view. */
  let look: LookTarget | null = null;

  const give = (): LookTarget | null => (look === null ? null : { yaw: look.yaw, pitch: look.pitch });

  return {
    turn(from, to, seconds) {
      target = null;
      turn = {
        fromYaw: from.yaw,
        fromPitch: from.pitch,
        dYaw: shortWay(from.yaw, to.yaw),
        dPitch: to.pitch - from.pitch,
        // A length that is no number, or no end, is none: nothing may hold the view for ever.
        seconds: Number.isFinite(seconds) && seconds > 0 ? seconds : 0,
        t: 0,
      };
      look = { yaw: from.yaw, pitch: from.pitch };
    },
    follow(fn) {
      target = fn;
    },
    release() {
      turn = null;
      target = null;
      look = null;
    },
    step(dt, playing) {
      if (turn === null && target === null) {
        look = null;
        return null;
      }
      if (!playing) {
        if (look === null && target !== null) look = target();
        return give();
      }
      const d = dt > 0 ? dt : 0;
      if (turn !== null) {
        turn.t += d;
        const u = turn.t >= turn.seconds - END_SLACK || !(turn.seconds > 0) ? 1 : turn.t / turn.seconds;
        const s = u * u * (3 - 2 * u);
        look = { yaw: turn.fromYaw + turn.dYaw * s, pitch: turn.fromPitch + turn.dPitch * s };
        if (u === 1) turn = null;
        return give();
      }
      const want = target!();
      // A target that reads no number holds the look where it is: the view is never sent to nowhere.
      if (!Number.isFinite(want.yaw) || !Number.isFinite(want.pitch)) return give();
      if (look === null) {
        look = { yaw: want.yaw, pitch: want.pitch };
        return give();
      }
      // Eased, not snapped: a share of the way closed each frame, by the frame's length over the time constant.
      const share = 1 - Math.exp(-d / FOLLOW_EASE);
      look = { yaw: look.yaw + shortWay(look.yaw, want.yaw) * share, pitch: look.pitch + (want.pitch - look.pitch) * share };
      return give();
    },
    busy() {
      return turn !== null || target !== null;
    },
  };
}
