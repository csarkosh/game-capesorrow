/**
 * The saved game's half of a session: the outermost of the game's halves (`game.ts`). On the host's own world it puts the save back once,
 * on the first frame that has the host's own player, and then writes it every `SAVE_EVERY_MS` and as the page is hidden or left. A joined
 * player's screen is never the host (`hostStarted` is not called there), so it neither reads nor writes a save: the world is the host's, and
 * whatever persists is each player's own game as its host.
 *
 * A save is put back only into the world it was written in: the address's token is the save's, the seed is the token's (an address that
 * names another seed, `?cmd=seed`, is left alone and not saved) and the built world's level id is the save's. A save from another build of
 * the town is not put back: the line says why, and the game goes on as a new one, which the next write keeps.
 */
import { GEN_VERSION } from "@csarkosh/engine/sim/forest";
import { parseRoute } from "@csarkosh/engine/game/router";
import { seedFromToken } from "@csarkosh/engine/game/seed";
import { pageStorage } from "@csarkosh/engine/game/tierChoice";
import type { SessionSide } from "@csarkosh/engine/game/sessionGame";
import type { WalkClient, WalkHost, WalkRenderer, WalkSessionHost } from "../../game.js";
import type { WalkState, WalkWorld, Walker } from "../../sim.js";
import { PORTASHTON_IDENTITY } from "../../identity.js";
import { putCar } from "../car/carPlaces.js";
import { SPORT } from "../car/sportMode.js";
import { CLOCK_ASK, wrapHour } from "../dayClock.js";
import { HAND_SWITCH } from "../hand/handSwitch.js";
import { WATCH_SEEN } from "../hand/watchSeen.js";
import { nav, navFor } from "../map/mapNav.js";
import { tr } from "../../i18n/tr.js";
import { SAVE_STALE } from "../words.js";
import { PORTASHTON_PLACE } from "../../sim/town/place.js";
import { hoursAt } from "../../sim/needs/needs.js";
import { insidePut } from "../../sim/inside/rules.js";
import { FOOT } from "../../sim/car/types.js";
import { SAVE_EVERY_MS, clearSave, needsFrom, readSave, saveOf, steady, worldStamp, writeSave, type SaveStore, type SavedGame } from "./saveData.js";

type Side = SessionSide<WalkWorld, WalkState, Walker, WalkRenderer, WalkHost, WalkClient>;

/** How long the line that a save could not be put back stands, ms. */
const STALE_FLASH_MS = 5000;

/** This build's world stamp (`saveData.ts`): what the title page and a session hold a save to. */
export function currentStamp(): string {
  return worldStamp(GEN_VERSION, PORTASHTON_PLACE.tunables);
}

/** The browser's storage for the save, and the game's prefix. */
export function saveStore(): SaveStore {
  return pageStorage();
}
export const SAVE_PREFIX = PORTASHTON_IDENTITY.storage;

/** The token of the address the page is at, where it is a game's (`/game/<token>`). */
function addressToken(): string | null {
  if (typeof location === "undefined") return null;
  const route = parseRoute(location.pathname);
  return route.kind === "game" ? route.token : null;
}

/** Puts a save back into the host's own world and player, between its ticks. */
export function restoreSave(world: WalkWorld, p: Walker, localId: number, s: SavedGame): void {
  const tick = world.state.tick;
  p.vel = { x: 0, y: 0, z: 0 };
  p.order = { item: -1, ticks: 0 };
  p.needs = needsFrom(s.needs, tick);
  const car = world.state.cars[0];
  const at = { x: s.car.x, z: s.car.z, hx: s.car.hx, hz: s.car.hz };
  if (car !== undefined) {
    // The car where it was left, with the player at the wheel where they drove it (`putCar` seats a driver on foot; -1 is no player).
    putCar(world, car, at, s.driving && p.ride.phase === FOOT ? localId : -1);
    car.lights = s.car.lights;
  }
  if (!s.driving || car === undefined) {
    if (s.room.place !== 0 && insidePut(world, p, s.room.place)) {
      // In the room at its door, or where they stood in it (one on a seat, the bed or the shower gets up at the door).
      if (s.room.standing) p.pos = { x: s.player.x, y: s.player.y, z: s.player.z };
    } else {
      p.pos = { x: s.player.x, y: s.player.y + 0.05, z: s.player.z };
    }
    p.grounded = false;
  }
  p.yaw = s.player.yaw;
  p.pitch = s.player.pitch;
}

export function createSaveSide(host: WalkSessionHost, base: Side, store: SaveStore = saveStore(), now: () => number = () => Date.now()): Side {
  let hostWorld: WalkWorld | null = null;
  let localId = -1;
  // The save to put back, until the host's own player is in its world; and whether this session's game may be written.
  let pending: SavedGame | null = null;
  let writing = false;
  let world: { stamp: string; levelId: string; token: string; seed: number } | null = null;
  let lastWrite = 0;

  /** The save of the host's own game as it stands now, where the frame is a steady one. */
  function take(): SavedGame | null {
    if (!writing || hostWorld === null || world === null) return null;
    const w = hostWorld;
    const p = w.state.players.get(localId);
    if (p === undefined) return null;
    const ridden = p.ride.phase === FOOT ? undefined : w.state.cars.find((c) => c.id === p.ride.car);
    const frame = {
      tick: w.state.tick,
      hour: wrapHour(hoursAt(w.clockBase, w.state.tick, w.state.clockShift)),
      player: p,
      car: ridden ?? w.state.cars[0],
      torch: HAND_SWITCH.on,
      watch: WATCH_SEEN.on,
      sport: SPORT.on,
      map: { waypoints: [...nav.waypoints], dest: nav.dest, next: nav.next },
    };
    return steady(frame) ? saveOf(frame, world, now()) : null;
  }

  function write(): void {
    const save = take();
    if (save !== null) writeSave(store, SAVE_PREFIX, save);
  }

  const onHide = (): void => {
    if (typeof document === "undefined" || document.visibilityState === "hidden") write();
  };
  const listen = typeof window !== "undefined";
  if (listen) {
    window.addEventListener("pagehide", write);
    document.addEventListener("visibilitychange", onHide);
  }

  return {
    ...base,
    hostStarted(h) {
      base.hostStarted(h);
      hostWorld = (h as { world: WalkWorld }).world;
      pending = null;
      writing = false;
      world = null;
      const token = addressToken();
      if (token === null || seedFromToken(token) !== host.seed) return;
      world = { stamp: currentStamp(), levelId: hostWorld.forest.levelId, token, seed: host.seed };
      const save = readSave(store, SAVE_PREFIX);
      if (save === null || save.token !== token) {
        writing = true;
        return;
      }
      if (save.stamp !== world.stamp || save.levelId !== world.levelId) {
        // Another build's town: not put back. The game here is a new one, and the next write keeps it.
        host.hud.flash(tr(SAVE_STALE), STALE_FLASH_MS);
        clearSave(store, SAVE_PREFIX);
        writing = true;
        return;
      }
      pending = save;
    },
    afterSync(w, state, id, self, cmd) {
      base.afterSync(w, state, id, self, cmd);
      if (hostWorld === null || w !== hostWorld || self === undefined) return;
      localId = id;
      if (pending !== null) {
        const s = pending;
        pending = null;
        const mine = hostWorld.state.players.get(id);
        if (mine !== undefined) {
          restoreSave(hostWorld, mine, id, s);
          host.input.setLook(s.player.yaw, s.player.pitch);
          CLOCK_ASK.hour = s.hour;
          HAND_SWITCH.on = s.torch;
          WATCH_SEEN.on = s.watch;
          SPORT.on = s.sport;
          navFor(s.seed);
          nav.waypoints = s.map.waypoints.map((p) => ({ ...p }));
          nav.dest = s.map.dest;
          nav.next = s.map.next;
        }
        writing = true;
        lastWrite = performance.now();
        return;
      }
      const t = performance.now();
      if (writing && t - lastWrite >= SAVE_EVERY_MS) {
        lastWrite = t;
        write();
      }
    },
    dispose() {
      // The last of the game, as the session ends (Back to the title page): its own world's, before the halves below forget it.
      write();
      if (listen) {
        window.removeEventListener("pagehide", write);
        document.removeEventListener("visibilitychange", onHide);
      }
      hostWorld = null;
      pending = null;
      writing = false;
      base.dispose();
    },
  };
}
