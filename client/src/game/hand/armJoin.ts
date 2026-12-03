/**
 * How an arm's parts join a scene that is already being played, without holding a frame.
 *
 * Once the world is in, the engine makes the pipelines of whatever joins the scene at once, in the frame that first lists it (`syncPipelines` on the scene), and each such make holds
 * the browser's GPU thread while it compiles. An arm brings two or three materials nothing else has, so the first F and the first G each stalled on them. Here the scene lets its passes
 * wait again while an arm joins: the arm's pipelines are asked for off the page's thread, what already draws goes on drawing with the pipelines it has, and the arm, which is
 * hidden, is handed on when they are in.
 *
 * One part joins at a time, a frame apart, so no frame makes every part's buffers, shader modules and draw list changes together.
 */

/** The scene's switch: whether its passes make their pipelines at once. */
export type PipelineScene = { syncPipelines?: boolean };

const holds = new WeakMap<PipelineScene, { count: number; took: boolean }>();

/** Lets the scene's passes wait for their pipelines; the answer undoes it. Two arms may hold it at once: the last to let go puts it back, and only if it was on. */
export function letPipelinesWait(scene: PipelineScene): { again(): void; done(): void } {
  const held = holds.get(scene) ?? { count: 0, took: false };
  holds.set(scene, held);
  held.count++;
  // The engine turns the switch on as the world comes in, which may fall inside a hold: it is taken again before each part.
  const again = (): void => {
    if (scene.syncPipelines !== true) return;
    scene.syncPipelines = false;
    held.took = true;
  };
  again();
  let over = false;
  return {
    again,
    done() {
      if (over) return;
      over = true;
      if (--held.count > 0) return;
      holds.delete(scene);
      if (held.took) scene.syncPipelines = true;
    },
  };
}

/** What joining waits on: the next drawn frame, and no pipeline compiling. */
export type JoinWaits = { frame(): Promise<void>; pipelines(): Promise<void> };

/** The frames after a part has joined before its pipelines have surely been asked for: the scene's queue is read in one, and the passes' lists are built again in the next. */
export const ASKED_AFTER = 2;

/**
 * Joins the parts one at a time (`join` makes and adds the i-th, hidden), and resolves when every one's pipelines are in. `aborted` is asked between the steps:
 * once it is true nothing more joins.
 */
export async function joinParts(scene: PipelineScene, count: number, join: (i: number) => void, waits: JoinWaits, aborted: () => boolean): Promise<void> {
  const hold = letPipelinesWait(scene);
  try {
    for (let i = 0; i < count && !aborted(); i++) {
      hold.again();
      join(i);
      for (let f = 0; f < ASKED_AFTER; f++) await waits.frame();
    }
    if (!aborted()) await waits.pipelines();
    // The list that waited is built again on the frame after the last pipeline is in.
    if (!aborted()) await waits.frame();
  } finally {
    hold.done();
  }
}

/** The next frame the page draws. */
export function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}
