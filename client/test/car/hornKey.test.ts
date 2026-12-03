import { afterEach, describe, expect, it } from "vitest";
import { HORN_HELD, HORN_KEY, createHornKey, type HornKeyPress, type HornKeyTarget } from "../../src/game/car/hornKey.js";

/** A keyboard: what was listened for, and a way to press. */
function keyboard(): HornKeyTarget & { fire(type: string, event?: HornKeyPress): void; count(): number } {
  const listeners = new Map<string, ((event: HornKeyPress) => void)[]>();
  return {
    addEventListener(type, listener) {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
    removeEventListener(type, listener) {
      listeners.set(type, (listeners.get(type) ?? []).filter((l) => l !== listener));
    },
    fire(type, event = {}) {
      for (const l of listeners.get(type) ?? []) l(event);
    },
    count: () => [...listeners.values()].reduce((n, l) => n + l.length, 0),
  };
}

afterEach(() => {
  HORN_HELD.key = false;
  HORN_HELD.button = false;
});

describe("the horn's key", () => {
  it("is H, held while the key is down and not after it is let go", () => {
    expect(HORN_KEY).toBe("KeyH");
    const k = keyboard();
    const key = createHornKey(k, () => true);
    expect(key.held()).toBe(false);
    k.fire("keydown", { code: HORN_KEY });
    expect(key.held()).toBe(true);
    expect(HORN_HELD.key).toBe(true);
    k.fire("keyup", { code: HORN_KEY });
    expect(key.held()).toBe(false);
    expect(HORN_HELD.key).toBe(false);
  });

  it("answers no other key, and not a held key's repeats or a key with Ctrl, Alt or Cmd", () => {
    const k = keyboard();
    const key = createHornKey(k, () => true);
    k.fire("keydown", { code: "KeyG" });
    k.fire("keydown", { code: HORN_KEY, repeat: true });
    k.fire("keydown", { code: HORN_KEY, ctrlKey: true });
    k.fire("keydown", { code: HORN_KEY, metaKey: true });
    expect(key.held()).toBe(false);
    // A repeat after the first press changes nothing, and the release still lets go.
    k.fire("keydown", { code: HORN_KEY });
    k.fire("keydown", { code: HORN_KEY, repeat: true });
    expect(key.held()).toBe(true);
    k.fire("keyup", { code: "KeyG" });
    expect(key.held()).toBe(true);
    k.fire("keyup", { code: HORN_KEY });
    expect(key.held()).toBe(false);
  });

  it("takes no key while play does not have the controls, or while the key is typed into a field, and is not held when play lets go", () => {
    const k = keyboard();
    let playing = false;
    const key = createHornKey(k, () => playing);
    k.fire("keydown", { code: HORN_KEY });
    expect(key.held()).toBe(false);
    playing = true;
    k.fire("keydown", { code: HORN_KEY, target: { tagName: "INPUT" } });
    k.fire("keydown", { code: HORN_KEY, target: { tagName: "textarea" } });
    k.fire("keydown", { code: HORN_KEY, target: { isContentEditable: true } });
    expect(key.held()).toBe(false);
    k.fire("keydown", { code: HORN_KEY, target: { tagName: "DIV" } });
    expect(key.held()).toBe(true);
    // The pointer let go (a pause): the horn is not held, though the key is still down.
    playing = false;
    expect(key.held()).toBe(false);
  });

  it("lets go on blur, lets go of the page's record on dispose, and takes its listeners away", () => {
    const k = keyboard();
    const key = createHornKey(k, () => true);
    expect(k.count()).toBe(3);
    k.fire("keydown", { code: HORN_KEY });
    k.fire("blur");
    expect(key.held()).toBe(false);
    k.fire("keydown", { code: HORN_KEY });
    expect(HORN_HELD.key).toBe(true);
    key.dispose();
    expect(HORN_HELD.key).toBe(false);
    expect(k.count()).toBe(0);
    k.fire("keydown", { code: HORN_KEY });
    expect(key.held()).toBe(false);
  });

  it("is never held where there is no keyboard", () => {
    const key = createHornKey(null, () => true);
    expect(key.held()).toBe(false);
    expect(() => key.dispose()).not.toThrow();
  });
});
