import { afterEach, describe, expect, it, vi } from "vitest";
import { ASKED_AFTER, JOIN_WAIT_MS, after, builtIn, createLateJoin, type PipelineScene } from "../../src/game/town/lateJoin.js";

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

describe("the meshes whose own pipelines alone are waited for", () => {
  const a = {};
  const b = {};
  const of = (...meshes: object[]) => meshes.map((mesh) => ({ renderable: { mesh } }));
  const pass = (o: object = {}) => ({ _config: {}, _opaqueBindings: of(), _directBindings: of(), _transparentBindings: of(), ...o });

  it("are handed on once every pass that draws the scene lists each, with others still compiling, and not for a pass that is off or has meshes of its own", async () => {
    const main = pass();
    const second = pass();
    const scene = { _renderables: [{ mesh: a }, { mesh: b }], _frameGraph: { _tasks: [main, second, pass({ enabled: false }), pass({ _config: { autoMirror: false } }), { name: "a custom task" }] } };
    let frames = 0;
    const joins = createLateJoin(scene as PipelineScene, {
      frame: async () => {
        frames++;
        if (frames === 10) main._opaqueBindings = of(a);
        if (frames === 20) main._transparentBindings = of(b, {});
        if (frames === 30) second._directBindings = of(b, a);
        if (frames > 500) await never();
      },
      pipelines: never, after: never,
    });
    let told = false;
    void joins.own([a, b]).then(() => (told = true));
    for (let i = 0; i < 2000 && !told; i++) await Promise.resolve();
    expect([told, frames]).toEqual([true, 30]);
  });

  it("are waited for as the others are where the library's passes do not say, and no longer than they are", async () => {
    const log: string[] = [];
    await createLateJoin({ _renderables: [{ mesh: a }] } as PipelineScene, { frame: async () => void log.push("frame"), pipelines: async () => void log.push("in"), after: never }).own([a]);
    expect(log.filter((l) => l === "in")).toHaveLength(1);
    const waited: number[] = [];
    const scene = { _renderables: [{ mesh: a }], _frameGraph: { _tasks: [pass()] } } as PipelineScene;
    await createLateJoin(scene, { frame: never, pipelines: never, after: async (ms) => void waited.push(ms) }).own([a]);
    expect(waited).toEqual([JOIN_WAIT_MS]);
  });
});

describe("the longest a model waits", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("is counted with the page shown alone", async () => {
    vi.useFakeTimers();
    const page = Object.assign(new EventTarget(), { hidden: false });
    vi.stubGlobal("document", page);
    const hide = (hidden: boolean): void => {
      page.hidden = hidden;
      page.dispatchEvent(new Event("visibilitychange"));
    };
    let over = 0;
    void after(30_000).then(() => over++);
    await vi.advanceTimersByTimeAsync(10_000);
    hide(true);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(over).toBe(0);
    hide(false);
    await vi.advanceTimersByTimeAsync(19_000);
    expect(over).toBe(0);
    await vi.advanceTimersByTimeAsync(1_100);
    expect(over).toBe(1);
    // One begun with the page hidden does not begin to count until it is shown.
    hide(true);
    void after(1000).then(() => over++);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(over).toBe(1);
    hide(false);
    await vi.advanceTimersByTimeAsync(1_100);
    expect(over).toBe(2);
    expect(vi.getTimerCount()).toBe(0);
  });
});
