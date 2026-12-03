import { describe, expect, it } from "vitest";
import { ASKED_AFTER, joinParts, letPipelinesWait, type PipelineScene } from "../../src/game/hand/armJoin.js";

/** A scene whose passes ask, on the frame after a part joins, for that part's pipeline: at once where the scene says so, else off the thread, in `late` frames. */
function stage(late: number) {
  const scene: PipelineScene = { syncPipelines: true };
  const log = { atOnce: 0, waited: 0, joinedOn: [] as number[] };
  let frame = 0;
  let fresh = 0;
  const compiling: number[] = [];
  const draw = (): void => {
    frame++;
    for (; fresh > 0; fresh--) {
      if (scene.syncPipelines === true) log.atOnce++;
      else {
        log.waited++;
        compiling.push(frame + late);
      }
    }
  };
  return {
    scene, log,
    frame: () => frame,
    join: () => {
      fresh++;
      log.joinedOn.push(frame);
    },
    waits: {
      frame: async () => draw(),
      pipelines: async () => {
        while (compiling.some((at) => at > frame)) draw();
      },
    },
  };
}

describe("an arm joining a scene under way", () => {
  it("makes no pipeline at once, joins one part a frame, and hands the arm on when every pipeline is in", async () => {
    const s = stage(30);
    await joinParts(s.scene, 6, s.join, s.waits, () => false);
    expect(s.log.atOnce).toBe(0);
    expect(s.log.waited).toBe(6);
    expect(new Set(s.log.joinedOn).size).toBe(6);
    // The last pipeline came in 30 frames after it was asked for.
    expect(s.frame()).toBeGreaterThan(5 * ASKED_AFTER + 30);
    expect(s.scene.syncPipelines).toBe(true);
  });

  it("keeps the scene waiting where the engine turns it on while a part is joining", async () => {
    const s = stage(1);
    s.scene.syncPipelines = false;
    await joinParts(s.scene, 3, (i) => {
      s.join();
      // The world comes in between the first part and the second.
      if (i === 0) queueMicrotask(() => void Promise.resolve().then(() => Promise.resolve()).then(() => { s.scene.syncPipelines = true; }));
    }, s.waits, () => false);
    expect(s.log.atOnce).toBe(0);
    expect(s.scene.syncPipelines).toBe(true);
  });

  it("leaves a scene that was not making them at once as it was", async () => {
    const s = stage(1);
    s.scene.syncPipelines = false;
    await joinParts(s.scene, 2, s.join, s.waits, () => false);
    expect(s.scene.syncPipelines).toBe(false);
  });

  it("puts the switch back when the last of two arms is done, and when one fails or is ended", async () => {
    const scene: PipelineScene = { syncPipelines: true };
    const a = letPipelinesWait(scene);
    const b = letPipelinesWait(scene);
    a.done();
    a.done();
    expect(scene.syncPipelines).toBe(false);
    b.done();
    expect(scene.syncPipelines).toBe(true);
    const s = stage(1);
    await expect(joinParts(s.scene, 2, () => { throw new Error("no buffer"); }, s.waits, () => false)).rejects.toThrow("no buffer");
    expect(s.scene.syncPipelines).toBe(true);
    let joined = 0;
    await joinParts(s.scene, 4, () => { joined++; }, s.waits, () => joined >= 1);
    expect(joined).toBe(1);
    expect(s.scene.syncPipelines).toBe(true);
  });
});
