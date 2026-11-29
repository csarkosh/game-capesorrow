// The life of a building heard from the street: which room, how loud, of how many voices; its closed caption; the voices' syllables; and that
// nothing anyone in a building says is read from the street.
import { describe, expect, it } from "vitest";
import { LIFE_CAPTIONS } from "../../src/game/peopleWords.js";
import { AHEAD, LIFE_PEAK, VOICES, indoorSound, syllable } from "../../src/game/indoorSound.js";
import { gameSound } from "../../src/game/sound.js";
import {
  CAPTION_AGAIN, CAPTION_FROM, CAPTION_SECONDS, LIFE_FAR, LIFE_FEW, LIFE_FULL, LIFE_LEAST, LIFE_NEAR, LIFE_VOICES, indoorLife, indoorLifeNow, newLifeCaption, noLife, setIndoorLife, stepLifeCaption,
} from "../../src/game/town/indoorLife.js";
import { CHATTER, greetingsAt } from "../../src/game/peopleWords.js";
import { CHAT_GAP, behindWall, chance, newReact, stepReact, type ReactPlayer, type Seen } from "../../src/game/town/peopleReact.js";

const person = (key: number, x: number, z: number, over: Partial<Seen> = {}): Seen => ({ key, x, y: 0, z, yaw: 0, scale: 1, walking: false, seated: false, sheltered: true, partner: -1, venue: "cafe", place: 7, ...over });
const at = (x: number, z: number): ReactPlayer => ({ x, y: 0, z, vx: 0, vz: 0, onFoot: true });
/** A room of `n` people in a row behind a front at z = 0, the nearest of them `back` metres in. */
const room = (n: number, back: number, over: Partial<Seen> = {}): Seen[] => Array.from({ length: n }, (_, i) => person(100 + i, i * 0.9, back + (i % 2) * 0.8, over));

describe("the life of a building heard from the street", () => {
  it("is a murmur from a room with people in it: whole near it, nothing far from it, louder and of more voices the more there are", () => {
    const four = room(4, 2);
    const near = indoorLife(four, at(0, 2 - LIFE_NEAR + 0.5));
    expect(near.place).toBe(7);
    expect(near.venue).toBe("cafe");
    expect(near.voices).toBe(4);
    expect(near.level).toBeGreaterThan(LIFE_FEW);
    expect(near.level).toBeLessThan(1);
    // Halfway out it is less, and beyond its reach nothing.
    const mid = indoorLife(four, at(0, 2 - (LIFE_NEAR + LIFE_FAR) / 2));
    expect(mid.level).toBeGreaterThan(0);
    expect(mid.level).toBeLessThan(near.level * 0.7);
    expect(indoorLife(four, at(0, 2 - LIFE_FAR - 0.5)).level).toBe(0);
    // Two are the fewest, at their own level; six or more are the whole of it, of the most voices there are.
    expect(indoorLife(room(LIFE_LEAST, 2), at(0, 0)).level).toBeCloseTo(LIFE_FEW, 9);
    const full = indoorLife(room(LIFE_FULL + 3, 2), at(0, 0));
    expect(full.level).toBeCloseTo(1, 9);
    expect(full.voices).toBe(LIFE_VOICES);
    expect(LIFE_VOICES).toBe(VOICES);
  });

  it("is nothing from one person alone, from people in the street, from the room the player has walked into, or from another storey; and of two rooms the louder", () => {
    expect(indoorLife(room(1, 2), at(0, 0)).level).toBe(0);
    expect(indoorLife(room(4, 2, { sheltered: false }), at(0, 0)).level).toBe(0);
    expect(indoorLife(room(4, 2, { fixed: true }), at(0, 0)).level).toBe(0);
    expect(indoorLife(room(4, 2, { place: -1 }), at(0, 0)).level).toBe(0);
    expect(indoorLife(room(4, 2, { y: 6 }), at(0, 0)).level).toBe(0);
    expect(indoorLife(room(4, 2), null).level).toBe(0);
    // A bar of six further off and a cafe of two near by: whichever is louder where the player stands.
    const bar = room(6, 9, { place: 9, venue: "bar" }).map((p, i) => ({ ...p, key: 200 + i }));
    const both = [...room(2, 2), ...bar];
    expect(indoorLife(both, at(0, 0)).place).toBe(9);
    expect(indoorLife(both, at(0, 0)).venue).toBe("bar");
    expect(indoorLife(both, at(0, -8)).place).toBe(7);
    // The record handed in is the one filled, and what a frame leaves is what the game's side reads.
    const out = noLife();
    expect(indoorLife(room(4, 2), at(0, 0), out)).toBe(out);
    setIndoorLife(out);
    expect(indoorLifeNow()).toEqual(out);
    setIndoorLife(null);
    expect(indoorLifeNow().level).toBe(0);
    expect(indoorLifeNow().place).toBe(-1);
  });

  it("has a closed caption that says what the sound is as it comes into earshot, for a few seconds, and not again until the player has been away a while", () => {
    const state = newLifeCaption();
    const heard = { level: 0.6, voices: 4, venue: "cafe" as const, place: 7 };
    const quiet = { ...heard, level: CAPTION_FROM / 2 };
    const dt = 0.1;
    expect(stepLifeCaption(state, quiet, dt)).toBeNull();
    let shown = 0;
    for (let t = 0; t < 12; t += dt) {
      const line = stepLifeCaption(state, heard, dt);
      if (line === null) continue;
      expect(line).toBe(LIFE_CAPTIONS.cafe);
      expect(line.startsWith("[") && line.endsWith("]")).toBe(true);
      shown += dt;
    }
    expect(shown).toBeGreaterThan(CAPTION_SECONDS - 0.2);
    expect(shown).toBeLessThan(CAPTION_SECONDS + 0.2);
    // A step out of earshot and back: not again.
    for (let t = 0; t < 3; t += dt) stepLifeCaption(state, quiet, dt);
    expect(stepLifeCaption(state, heard, dt)).toBeNull();
    // Away long enough, it is said again; and another room's is said at once.
    for (let t = 0; t < CAPTION_AGAIN + 0.5; t += dt) stepLifeCaption(state, quiet, dt);
    expect(stepLifeCaption(state, heard, dt)).toBe(LIFE_CAPTIONS.cafe);
    expect(stepLifeCaption(state, { ...heard, place: 9, venue: "bar" }, dt)).toBe(LIFE_CAPTIONS.bar);
    for (const line of Object.values(LIFE_CAPTIONS)) expect(line).toMatch(/^\[[^\]]+\]$/);
  });

  it("is made of voices that speak in syllables, three to five a second, with a breath after a few; and the sound is silent and harmless until the browser unlocks audio", () => {
    let seconds = 0;
    let count = 0;
    let breaths = 0;
    let said = 0;
    for (let i = 0; i < 4000; i++) {
      const s = syllable(chance(i, 1), chance(i, 2), chance(i, 3), chance(i, 4), said);
      for (const v of [s.gap, s.rise, s.hold, s.fall, s.loud, s.pitch]) expect(Number.isFinite(v) && v > 0).toBe(true);
      expect(s.loud).toBeLessThanOrEqual(1);
      expect(s.pitch).toBeGreaterThan(0.85);
      expect(s.pitch).toBeLessThan(1.25);
      expect(Number.isInteger(s.vowel) && s.vowel >= 0 && s.vowel < 6).toBe(true);
      if (s.gap >= 0.5) {
        breaths++;
        said = 1;
      } else {
        said++;
        seconds += s.gap + s.rise + s.hold + s.fall;
        count++;
      }
      // Never so long that one scheduled a little ahead would be late.
      expect(s.rise + s.hold + s.fall).toBeGreaterThan(0.1);
    }
    expect(count / seconds).toBeGreaterThan(3);
    expect(count / seconds).toBeLessThan(5.5);
    expect(breaths).toBeGreaterThan(4000 / 12);
    expect(breaths).toBeLessThan(4000 / 4);
    expect(AHEAD).toBeGreaterThan(0.1);
    expect(LIFE_PEAK).toBeLessThanOrEqual(0.15);
    // Before the unlock: the levels are kept and nothing is touched.
    const sound = indoorSound();
    sound.api.indoor(0.5, 9);
    expect(sound.api.indoorHeard()).toEqual({ level: 0.5, voices: VOICES });
    sound.api.indoor(Number.NaN, 3);
    expect(sound.api.indoorHeard()).toEqual({ level: 0, voices: 0 });
    sound.side.disposed();
    // The game's sound wears both the car's methods and the room's.
    const whole = gameSound();
    expect(typeof whole.api.car).toBe("function");
    expect(typeof whole.api.indoor).toBe("function");
    whole.api.indoor(0.3, 2);
    whole.side.disposed();
  });
});

describe("what people in a building say, with the player in the street", () => {
  it("is not read: two in a shop are not overheard and nobody in one greets, while the same two in the room the player has walked into talk", () => {
    const a = person(1, 0, 2, { partner: 2, yaw: Math.PI });
    const b = person(2, 0.8, 2, { partner: 1, yaw: Math.PI });
    expect(behindWall(a)).toBe(true);
    const set = newReact();
    for (let t = 0; t < CHAT_GAP[1] * 4; t += 1 / 30) {
      stepReact(set, [a, b], [], at(0, 0), 1 / 30, 12, () => false);
      expect(set.said.length).toBe(0);
    }
    // In the room with them (`fixed`), they talk, and what they say is of the place.
    const inRoom = newReact();
    const fa = { ...a, fixed: true };
    const fb = { ...b, fixed: true };
    expect(behindWall(fa)).toBe(false);
    const lines = new Set<string>();
    for (let t = 0; t < CHAT_GAP[1] * 4; t += 1 / 30) {
      stepReact(inRoom, [fa, fb], [], at(0, -4), 1 / 30, 12, () => false);
      for (const s of inRoom.said) lines.add(s.text);
    }
    expect(lines.size).toBeGreaterThan(0);
    for (const line of lines) expect([...CHATTER.cafe, ...greetingsAt(12)]).toContain(line);
  });
});
