import { describe, expect, it } from "vitest";
import { ASKED_AFTER, JOIN_WAIT_MS, builtIn, createLateJoin, type PipelineScene } from "../../src/game/town/lateJoin.js";

const never = (): Promise<void> => new Promise(() => undefined);

describe("the models that join the scene late", () => {
  it("have the scene's passes wait until the last is in, from the moment the engine turns the switch on", () => {
    const scene: PipelineScene = {};
    const joins = createLateJoin(scene, { frame: async () => undefined, pipelines: async () => undefined, after: never });
    // The world comes in with models still to land: the library may list them before another frame.
    scene.syncPipelines = true;
    expect(scene.syncPipelines).toBe(false);
    joins.done();
    expect(scene.syncPipelines).toBe(true);
    // From then on it is a plain switch again, and a second end changes nothing.
    scene.syncPipelines = false;
    joins.done();
    expect(scene.syncPipelines).toBe(false);
  });

  it("leave the switch as the engine last said it", () => {
    const scene: PipelineScene = {};
    createLateJoin(scene, { frame: async () => undefined, pipelines: async () => undefined, after: never }).done();
    expect(scene.syncPipelines).toBeUndefined();
  });

  it("are handed on only once the library has built them, then after the frames that ask for their pipelines, and those pipelines", async () => {
    const log: string[] = [];
    const a = {};
    const b = {};
    const scene = { syncPipelines: true, _renderables: [{ mesh: a }] as { mesh: object }[] };
    let frames = 0;
    const joins = createLateJoin(scene, {
      frame: async () => {
        log.push("frame");
        // The second is built forty frames on: the library's chain of promises takes what it takes.
        if (++frames === 40) scene._renderables.push({ mesh: b });
      },
      pipelines: async () => void log.push("in"),
      after: never,
    });
    await joins.joined([a, b]);
    expect(log).toEqual([...Array<string>(40 + ASKED_AFTER).fill("frame"), "in", "frame"]);
    // A library that no longer keeps the list is not waited for.
    expect(builtIn({}, [a])).toBe(true);
  });

  it("are waited for no longer once they are wanted no more: no frame, and no pipelines", async () => {
    let frames = 0;
    let asked = 0;
    const joins = createLateJoin({ _renderables: [] } as PipelineScene, { frame: async () => void frames++, pipelines: async () => void asked++, after: never });
    await joins.joined([{}], () => frames >= 5);
    expect([frames, asked]).toEqual([5, 0]);
  });

  it("are handed on in the end where their pipelines never answer", async () => {
    const waited: number[] = [];
    const joins = createLateJoin({}, { frame: async () => undefined, pipelines: never, after: async (ms) => void waited.push(ms) });
    await joins.joined([]);
    expect(waited).toEqual([JOIN_WAIT_MS]);
  });
});
