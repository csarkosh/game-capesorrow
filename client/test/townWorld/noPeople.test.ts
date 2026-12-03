import { afterEach, describe, expect, it, vi } from "vitest";
import type { RenderHost, RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import { createForest } from "@csarkosh/engine/sim/forest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import "../../src/terrain.js";

/**
 * The town's part asked for no people (the cold open's empty streets): it makes none, outside, in the rooms or walking, and leaves no
 * room's murmur and no push of a person on the page, whatever a town before it left there. Run on a host with no device, as `parts.test.ts`.
 */

// Who the people's part is made with, each time it is made, and how often the walkers' trips were handed over to be planned.
const made = vi.hoisted(() => ({ placed: [] as number[], planned: 0 }));
vi.mock("../../src/game/town/peopleParts.js", async (original) => {
  const real = await original<typeof import("../../src/game/town/peopleParts.js")>();
  return {
    ...real,
    createPeopleParts: (...args: Parameters<typeof real.createPeopleParts>) => {
      made.placed.push(args[1].length);
      return real.createPeopleParts(...args);
    },
  };
});

const { townParts, townPartsWith } = await import("../../src/game/town/townParts.js");
const { indoorLifeNow, setIndoorLife } = await import("../../src/game/town/indoorLife.js");
const { playerPush, setPlayerPush } = await import("../../src/game/town/playerPush.js");

const SEED = 20261121;

function fakeHost(): RenderHost {
  return {
    tier: "low",
    chained: true,
    forest: createForest(SEED),
    jobs: { begin: () => undefined, cancel: () => undefined, idle: (_owner: object, slices: unknown) => void (slices !== null && made.planned++) },
    uploads: { count: () => undefined, made: () => undefined, dropped: () => undefined },
  } as unknown as RenderHost;
}

const fakeMake = { engine: {}, scene: {}, shared: {}, air: () => ({ name: "air" }), wetAt: () => ({}), ahead: () => ({ name: "ahead" }), hardCover: undefined } as unknown as RenderMakeLate;

describe("the town drawn with no people", () => {
  afterEach(() => {
    made.placed.length = 0;
    made.planned = 0;
    setIndoorLife(null);
    setPlayerPush(null);
  });

  it("makes people in play's town, and none in a town asked for none", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const play = townParts(fakeHost());
      play.side.late(fakeMake);
      expect(made.placed).toHaveLength(1);
      expect(made.placed[0]).toBeGreaterThan(0);
      expect(made.planned).toBe(1);
      play.side.releaseBodies();
      play.side.release();
      made.placed.length = 0;
      made.planned = 0;
      const empty = townPartsWith({ people: false })(fakeHost());
      empty.side.late(fakeMake);
      expect(made.placed).toEqual([]);
      expect(made.planned).toBe(0);
      empty.side.releaseBodies();
      empty.side.release();
    } finally {
      warn.mockRestore();
    }
  }, timeLimit(120_000));

  it("leaves no room's murmur and no person's push on the page at its frames, whatever was left there", () => {
    const { side } = townPartsWith({ people: false })(fakeHost());
    // As a town with people might have left them.
    setIndoorLife({ level: 0.8, voices: 3, venue: "bar", place: 1 });
    setPlayerPush({ holds: [{}], left: 1 } as never);
    const players = new Map([[1, { id: 1, pos: { x: 0, y: 1, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0 }]]);
    side.begin({ tick: 1, players, cars: [] } as never, 1, 0, 1 / 60);
    expect(indoorLifeNow().level).toBe(0);
    expect(indoorLifeNow().voices).toBe(0);
    expect(playerPush()).toBeNull();
  });
});
