import { afterEach, describe, expect, it } from "vitest";
import { SPORT, SPORT_KEYS, listenSportKey, setDriving, toggleSport, type SportKeyPress, type SportKeyTarget } from "../../src/game/car/sportMode.js";

/** A keyboard: what was listened for, and a way to press. */
function keyboard(): SportKeyTarget & { press(event: SportKeyPress): void; count(): number } {
  const listeners: ((event: SportKeyPress) => void)[] = [];
  return {
    addEventListener: (type, l) => void (type === "keydown" && listeners.push(l)),
    removeEventListener: (_type, l) => void listeners.splice(listeners.indexOf(l), 1),
    press: (event) => listeners.forEach((l) => l(event)),
    count: () => listeners.length,
  };
}

afterEach(() => setDriving(false));

describe("Drive and Sport", () => {
  it("changes with each press of either Shift and stays as it is when the key is let go", () => {
    const k = keyboard();
    const stop = listenSportKey(k, () => true);
    setDriving(true);
    for (const code of SPORT_KEYS) {
      k.press({ code });
      expect(SPORT.on, code).toBe(true);
      // Held, its repeats are the same press.
      k.press({ code, repeat: true });
      expect(SPORT.on, code).toBe(true);
      k.press({ code });
      expect(SPORT.on, code).toBe(false);
    }
    k.press({ code: "ShiftLeft" });
    stop();
    expect(SPORT).toEqual({ on: false, driving: false });
    expect(k.count()).toBe(0);
  });

  it("answers no other key, no shortcut, nothing typed, and nothing while play has not the controls", () => {
    let playing = true;
    const k = keyboard();
    const stop = listenSportKey(k, () => playing);
    setDriving(true);
    k.press({ code: "KeyW" });
    k.press({});
    k.press({ code: "ShiftLeft", ctrlKey: true });
    k.press({ code: "ShiftLeft", metaKey: true });
    k.press({ code: "ShiftLeft", altKey: true });
    k.press({ code: "ShiftLeft", target: { tagName: "input" } });
    k.press({ code: "ShiftLeft", target: { isContentEditable: true } });
    playing = false;
    k.press({ code: "ShiftLeft" });
    expect(SPORT.on).toBe(false);
    stop();
  });

  it("is a driver's alone, and goes when the drive ends", () => {
    toggleSport();
    expect(SPORT.on).toBe(false);
    setDriving(true);
    toggleSport();
    setDriving(true);
    expect(SPORT.on).toBe(true);
    setDriving(false);
    expect(SPORT.on).toBe(false);
    setDriving(true);
    expect(SPORT.on).toBe(false);
  });
});
