/**
 * The lodging's front desk on the screen: a press at the desk plays the talk (`deskTalk.ts`), the clerk's lines as captions over the clerk (`SIDE_SAID`, which the
 * renderer's part shows with the people's lines) and the detective's at the foot of the view (`setHeard`), and the key's clinks (`keySound.ts`) once as the clerk
 * hands it over. The key itself is the host's (`sim/inside/checkIn.ts`): the press reaches it as any press does, and this half only plays what the screen shows.
 *
 * It is the inner half (handed in) with this added after each frame's sync. A player who leaves the room or walks off from the desk cuts the talk: its captions go
 * at once, and the keys are not heard after.
 */
import type { WalkSessionHost, WALK_SIDE } from "../../game.js";
import type { WalkWorld, Walker } from "../../sim.js";
import { INTERACT_BIT } from "../../sim/car/tuning.js";
import { FOOT } from "../../sim/car/types.js";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { deskAt } from "../../sim/inside/checkIn.js";
import { inRoom, INSIDE, isInRoom, roomOf, type InsideRoom } from "../../sim/inside/rooms.js";
import type { Said } from "../town/peopleReact.js";
import { SIDE_SAID } from "../town/speech.js";
import { againTalk, checkInTalk, clerkPoint, DESK_LEAVE_M, linesAt, type DeskTalk } from "./deskTalk.js";

/** The key of the clerk's line among the lines said: the people's keys are positive. */
const CLERK_KEY = -1;

/** How far a hull's centre is from a room's desk zone (m): across the floor from its rectangle, and up or down from its floor. Infinite for a room with none. */
function fromDesk(room: InsideRoom, pos: { x: number; y: number; z: number }): number {
  const z = room.design.desk;
  if (z === undefined) return Infinity;
  const at = inRoom(room, pos.x, pos.z);
  const s = at.s - room.s0;
  const ds = Math.max(z.s0 - s, 0, s - z.s1);
  const dd = Math.max(z.d0 - at.d, 0, at.d - z.d1);
  const dy = pos.y - PLAYER_HALF.y - room.floorY - z.y;
  return Math.hypot(ds, dd, dy);
}

/** The inner half with the front desk's talk added. `now` is the frame's seconds. */
export function createCheckInSide(host: WalkSessionHost, inner: typeof WALK_SIDE, now: () => number = () => performance.now() / 1000): typeof WALK_SIDE {
  // The talk playing, the room it is in, where its clerk's captions stand and when it began; whether its keys have been heard.
  let talk: DeskTalk | null = null;
  let talkRoom: InsideRoom | null = null;
  let clerkAt = { x: 0, y: 0, z: 0 };
  let began = 0;
  let keysHeard = false;
  // Whether the interact button was down at the last frame with a command, and the local player's key as the last frame had it (null: no frame yet).
  let wasDown = false;
  let lastKey: boolean | null = null;
  // The one record the clerk's line is put in the world as.
  const clerk: Said = { key: CLERK_KEY, text: "", x: 0, y: 0, z: 0, age: 0, life: 0, kind: "greeting" };

  const end = (): void => {
    talk = null;
    talkRoom = null;
    SIDE_SAID.length = 0;
  };
  const reset = (): void => {
    end();
    wasDown = false;
    lastKey = null;
  };
  return {
    ...inner,
    worldIn(...args) {
      inner.worldIn(...args);
      reset();
    },
    atRest(...args) {
      inner.atRest(...args);
      reset();
    },
    dispose() {
      inner.dispose();
      reset();
    },
    afterSync(world, state, localId, self, cmd) {
      inner.afterSync(world, state, localId, self, cmd);
      if (self === undefined || world === undefined) {
        reset();
        return;
      }
      const t = now();
      const down = cmd === null ? wasDown : (cmd.buttons & INTERACT_BIT) !== 0;
      const pressed = down && !wasDown;
      wasDown = down;
      // The key as it was before this frame's ticks: on the host's own screen the press has already given it by now, and the first exchange is still the one played.
      const hadKey = lastKey ?? self.key;
      lastKey = self.key;
      const room = standingIn(world as WalkWorld, self);

      // A player out of the room, or off from the desk, cuts the talk.
      if (talk !== null && (room === undefined || room !== talkRoom || fromDesk(room, self.pos) > DESK_LEAVE_M)) end();
      // A press at the desk starts one, unless one plays.
      if (talk === null && pressed && room !== undefined && self.inside.phase === INSIDE && deskAt(room, self.pos)) {
        const lock = room.design.lock;
        const next = hadKey ? againTalk() : lock === undefined ? null : checkInTalk(lock.number, lock.upstairs);
        if (next !== null) {
          talk = next;
          talkRoom = room;
          clerkAt = clerkPoint(room);
          began = t;
          keysHeard = false;
        }
      }
      if (talk === null) return;

      const at = t - began;
      if (talk.keysAt !== null && !keysHeard && at >= talk.keysAt) {
        keysHeard = true;
        host.ambient.keys();
      }
      if (at >= talk.seconds) {
        end();
        return;
      }
      const lines = linesAt(talk, at);
      SIDE_SAID.length = 0;
      // The clerk's line, aged from its own start as the people's are, so it fades in and out over the clerk.
      const said = lines.clerk === null ? undefined : talk.lines.find((l) => l.who === "clerk" && at >= l.from && at < l.to);
      if (said !== undefined) {
        clerk.text = said.text;
        clerk.x = clerkAt.x;
        clerk.y = clerkAt.y;
        clerk.z = clerkAt.z;
        clerk.age = at - said.from;
        clerk.life = said.to - said.from;
        SIDE_SAID.push(clerk);
      }
      if (lines.detective !== null) host.hud.setHeard(lines.detective);
    },
  };
}

/** The room a player on foot is in, if any (seated, asleep or washing in it as well as standing). */
function standingIn(world: WalkWorld, p: Walker): InsideRoom | undefined {
  if (p.ride.phase !== FOOT || !isInRoom(p.inside)) return undefined;
  return roomOf(world.forest.seed, p.inside.place);
}
