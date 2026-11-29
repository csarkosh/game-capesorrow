/**
 * The life of a building, heard from the street. The people in a shop, a bar or a cafe are seen through its glass, and what they say to one
 * another is not for the street to read: nobody behind a wall is given a caption (`peopleReact.ts`). What a player standing near does get is
 * the sound of the room, as a wall lets it out: a murmur of voices (`game/indoorSound.ts`), and a closed caption that says what it is.
 *
 * - **Which room.** The people drawn who are in a building while the player is in the street (`Seen.sheltered`, and not one of a room the player
 *   has walked into: `fixed`) are taken by the unit they are in (`Seen.place`). A room with fewer than `LIFE_LEAST` people makes no murmur: one
 *   person alone is not talking. Of the rest, the room heard is the one that is loudest at the player: all of it within `LIFE_NEAR` metres of the
 *   nearest of its people, falling to nothing at `LIFE_FAR`, and louder the more of them there are.
 * - **The caption** (`stepLifeCaption`) is shown as the murmur comes into earshot (`CAPTION_FROM`), for `CAPTION_SECONDS`, and not again for the
 *   same room until the player has been out of its earshot for `CAPTION_AGAIN` seconds.
 *
 * Pure arithmetic over records. What the frame worked out is left here for the game's side of a session to play and to show.
 */
import { LIFE_CAPTIONS, type Venue } from "../peopleWords.js";
import type { Seen } from "./peopleReact.js";

/** How near the nearest of a room's people the murmur is whole (m), how far it is nothing, and how far above or below the player they may be. */
export const LIFE_NEAR = 5, LIFE_FAR = 16, LIFE_STOREY = 3.5;
/** The fewest people who make a murmur, how loud the fewest are (of the loudest), how many make it whole, and the most voices it is made of. */
export const LIFE_LEAST = 2, LIFE_FEW = 0.5, LIFE_FULL = 6, LIFE_VOICES = 5;
/** The level a caption comes at, how long it is shown (s), and how long the player must have been out of a room's earshot before it is shown again (s). */
export const CAPTION_FROM = 0.1, CAPTION_SECONDS = 4.5, CAPTION_AGAIN = 20;

/** What is heard: how loud (0 to 1), of how many voices, the kind of place and a number for the room (-1: nothing is heard). */
export type IndoorLife = { level: number; voices: number; venue: Venue; place: number };

export function noLife(): IndoorLife {
  return { level: 0, voices: 0, venue: "street", place: -1 };
}

const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

type Room = { place: number; count: number; nearest: number; venue: Venue };
const rooms: Room[] = [];

/** The room heard from where the player stands in the street, into `out`; `player` null (or in a room, or in no street) is silence. */
export function indoorLife(people: readonly Seen[], player: { readonly x: number; readonly y: number; readonly z: number } | null, out: IndoorLife = noLife()): IndoorLife {
  out.level = 0;
  out.voices = 0;
  out.venue = "street";
  out.place = -1;
  if (player === null) return out;
  rooms.length = 0;
  for (const p of people) {
    if (!p.sheltered || p.fixed === true || p.place === undefined || p.place < 0) continue;
    if (Math.abs(p.y - player.y) > LIFE_STOREY) continue;
    const d = Math.hypot(p.x - player.x, p.z - player.z);
    let room = rooms.find((r) => r.place === p.place);
    if (room === undefined) {
      room = { place: p.place, count: 0, nearest: Infinity, venue: p.venue };
      rooms.push(room);
    }
    room.count++;
    if (d < room.nearest) room.nearest = d;
  }
  for (const room of rooms) {
    if (room.count < LIFE_LEAST) continue;
    const near = 1 - smooth((room.nearest - LIFE_NEAR) / (LIFE_FAR - LIFE_NEAR));
    const crowd = LIFE_FEW + (1 - LIFE_FEW) * Math.min(1, (room.count - LIFE_LEAST) / (LIFE_FULL - LIFE_LEAST));
    const level = near * crowd;
    if (level > out.level) {
      out.level = level;
      out.voices = Math.min(LIFE_VOICES, room.count);
      out.venue = room.venue;
      out.place = room.place;
    }
  }
  return out;
}

/** What a caption keeps: the room it last named, how long it has been shown, and how long that room has been out of earshot. */
export type LifeCaption = { place: number; shown: number; away: number };

export function newLifeCaption(): LifeCaption {
  return { place: -1, shown: Infinity, away: Infinity };
}

/** One frame of the closed caption: the words to show now, or null. */
export function stepLifeCaption(state: LifeCaption, life: IndoorLife, dt: number): string | null {
  const step = dt > 0 && dt < 1 ? dt : dt >= 1 ? 1 : 0;
  const heard = life.level >= CAPTION_FROM;
  if (heard && life.place === state.place) {
    // The same room, still heard: a caption shown again only after a while out of its earshot.
    if (state.away >= CAPTION_AGAIN) state.shown = 0;
    state.away = 0;
  } else if (heard) {
    state.place = life.place;
    state.shown = 0;
    state.away = 0;
  } else state.away += step;
  if (!heard || state.shown >= CAPTION_SECONDS) {
    if (heard) state.shown = CAPTION_SECONDS;
    return null;
  }
  state.shown += step;
  return LIFE_CAPTIONS[life.venue];
}

const now: IndoorLife = noLife();

/** Leaves what the frame heard for the game's side to read. */
export function setIndoorLife(life: IndoorLife | null): void {
  now.level = life?.level ?? 0;
  now.voices = life?.voices ?? 0;
  now.venue = life?.venue ?? "street";
  now.place = life?.place ?? -1;
}

/** What was last left: one record, read in place. */
export function indoorLifeNow(): IndoorLife {
  return now;
}
