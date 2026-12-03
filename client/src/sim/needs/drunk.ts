/**
 * A drunk player's walk. From 4 drinks the move drifts sideways in a slow wave; from 6 the drift is wider and, for 20 ticks in every 600, the player stumbles (the move is a
 * third of what was pressed, with no drift). The wave is a triangle from integer tick arithmetic, never a sine.
 *
 * Simulation code: `+ - * /`, `sqrt` and the integer `%` only.
 */

/** Drinks at which the walk drifts, and at which it also stumbles. */
export const DRIFT_AT = 4, STUMBLE_AT = 6;
/** The drift's widest, as a fraction of the move's length, below and from the stumbling step. */
const DRIFT = 0.25, DRIFT_WIDE = 0.4;
/** The wave's period in ticks. */
const WAVE = 240;
/** A stumble lasts this many ticks in every `STUMBLE_EVERY`, and moves this fraction of the move. */
const STUMBLE_TICKS = 20, STUMBLE_EVERY = 600, STUMBLE_MOVE = 0.3;

/** A triangle wave from -1 up to 1 and back over `WAVE` ticks, zero at a quarter and three quarters. */
function triangle(tick: number): number {
  const u = tick % WAVE;
  return u < WAVE / 2 ? (u - WAVE / 4) / (WAVE / 4) : (WAVE * 3 / 4 - u) / (WAVE / 4);
}

/** The command a walker with `drinks` drinks is moved by. The drift is added to `moveX`, the command's strafe axis, so it is sideways relative to the facing. Below 4 drinks, or with no move pressed, it is `cmd` itself; otherwise a copy. */
export function drunkCmd<C extends { seq: number; moveX: number; moveZ: number }>(drinks: number, cmd: C): C {
  // Keyed on the command's own sequence number, which the host and the client's replay share; the world's tick differs between them.
  const tick = cmd.seq;
  if (drinks < DRIFT_AT || (cmd.moveX === 0 && cmd.moveZ === 0)) return cmd;
  if (drinks >= STUMBLE_AT && tick % STUMBLE_EVERY < STUMBLE_TICKS) return { ...cmd, moveX: cmd.moveX * STUMBLE_MOVE, moveZ: cmd.moveZ * STUMBLE_MOVE };
  const len = Math.sqrt(cmd.moveX * cmd.moveX + cmd.moveZ * cmd.moveZ);
  const amp = drinks >= STUMBLE_AT ? DRIFT_WIDE : DRIFT;
  // Drift added, then scaled back to the length pressed: a drunk walker is never faster than a sober one.
  const x = cmd.moveX + amp * triangle(tick) * len;
  const k = len / Math.sqrt(x * x + cmd.moveZ * cmd.moveZ);
  return { ...cmd, moveX: x * k, moveZ: cmd.moveZ * k };
}
