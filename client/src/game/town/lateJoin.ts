/**
 * The models that join the scene after the town stands (the parked cars, the car that is driven, the people): how they join one already being played without holding a frame.
 *
 * Once the world is in, the engine makes the pipelines of whatever joins at once, in the frame that lists it (`syncPipelines` on the scene). The models' files land when they land, so on
 * some loads they joined before that, compiled in the background, and on others after it, with some sixty pipelines made in one frame. Here the scene's passes are let wait from the
 * moment the models are asked for until the last has joined and been compiled; what already draws goes on drawing with the pipelines it has, and a model is shown, and its stand-in
 * let go, only once its own are in (`joined`).
 */
export type PipelineScene = { syncPipelines?: boolean };

/** Whether the library has built every one of `meshes`: each is in the scene's draw list. The list is the library's own (nothing public says it): where it is not there, they are taken as built. */
export function builtIn(scene: object, meshes: readonly object[]): boolean {
  const list = (scene as { _renderables?: readonly { mesh?: object }[] })._renderables;
  if (list === undefined) return true;
  const there = new Set(list.map((r) => r.mesh));
  return meshes.every((m) => there.has(m));
}

type Drawn = { renderable: { mesh?: object } };
type Pass = { enabled?: boolean; _config?: { autoMirror?: boolean }; _opaqueBindings?: readonly Drawn[]; _directBindings?: readonly Drawn[]; _transparentBindings?: readonly Drawn[] };

/**
 * Whether each of `meshes` has its pipelines in: every pass that draws the whole scene lists it, which a pass does not do before. Null where the library's
 * passes do not say (the lists are its own). A pass that is off is not built, and one with meshes of its own is not asked.
 */
export function listedIn(scene: object, meshes: readonly object[]): boolean | null {
  const passes = (scene as { _frameGraph?: { _tasks?: readonly Pass[] } })._frameGraph?._tasks;
  let asked = 0;
  for (const pass of passes ?? []) {
    if (pass.enabled === false || pass._config === undefined || pass._config.autoMirror === false || pass._opaqueBindings === undefined) continue;
    asked++;
    const left = new Set(meshes);
    for (const list of [pass._opaqueBindings, pass._directBindings, pass._transparentBindings]) for (const d of list ?? []) if (d.renderable.mesh !== undefined) left.delete(d.renderable.mesh);
    if (left.size > 0) return false;
  }
  return asked === 0 ? null : true;
}

export type LateJoinWaits = { frame(): Promise<void>; pipelines(): Promise<void>; after(ms: number): Promise<void> };

/** The frames after meshes have been built before their pipelines have surely been asked for, and the most frames their building is waited for (it is a chain of promises, and the first one fetches code). */
export const ASKED_AFTER = 3, BUILT_WITHIN = 1800;
/** The longest a model waits to be shown, ms with the page shown: one whose pipelines never answer is shown as it can be, and its stand-in goes. */
export const JOIN_WAIT_MS = 30_000;

export type LateJoin = {
  /** Resolves when `meshes`, which have joined the scene, can be drawn; or sooner, once `gone` says that they are wanted no more. */
  joined(meshes: readonly object[], gone?: () => boolean): Promise<void>;
  /** The same for meshes whose own pipelines alone are waited for, whatever else compiles on the page. */
  own(meshes: readonly object[], gone?: () => boolean): Promise<void>;
  /** Ends the waiting: the scene's passes make their pipelines as the engine last said. */
  done(): void;
};

export function createLateJoin(scene: PipelineScene, waits: LateJoinWaits): LateJoin {
  // Held by the property itself and not set back each frame: the engine turns it on as the world comes in, and the library builds the groups of what has joined between two frames,
  // so a switch put back on the next frame was too late on two loads of three.
  let said = scene.syncPipelines;
  let over = false;
  Object.defineProperty(scene, "syncPipelines", {
    configurable: true, enumerable: true,
    get: () => false,
    set: (v: boolean | undefined) => {
      said = v;
    },
  });
  const join: Pick<LateJoin, "joined" | "own"> = {
    async own(meshes, gone = () => false) {
      if (listedIn(scene, meshes) === null) return join.joined(meshes, gone);
      let late = false;
      const ready = async (): Promise<void> => {
        while (!late && !gone() && listedIn(scene, meshes) === false) await waits.frame();
      };
      await Promise.race([ready(), waits.after(JOIN_WAIT_MS)]);
      late = true;
    },
    async joined(meshes, gone = () => false) {
      let late = false;
      const ready = async (): Promise<void> => {
        for (let i = 0; !late && !gone() && i < BUILT_WITHIN && !builtIn(scene, meshes); i++) await waits.frame();
        if (gone()) return;
        for (let i = 0; i < ASKED_AFTER; i++) await waits.frame();
        await waits.pipelines();
        // The lists that waited are built again on the frame after.
        await waits.frame();
      };
      await Promise.race([ready(), waits.after(JOIN_WAIT_MS)]);
      late = true;
    },
  };
  return {
    ...join,
    done() {
      if (over) return;
      over = true;
      Object.defineProperty(scene, "syncPipelines", { configurable: true, enumerable: true, writable: true, value: said });
    },
  };
}

/** The next frame the page draws. */
export function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

/** `ms` milliseconds from now with the page shown: a hidden page draws no frame, and so asks for no pipeline. */
export function after(ms: number): Promise<void> {
  const page = typeof document === "undefined" ? null : document;
  return new Promise((resolve) => {
    let left = ms;
    let since = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const go = (): void => {
      if (page?.hidden === true) {
        if (timer === null) return;
        clearTimeout(timer);
        timer = null;
        left -= performance.now() - since;
      } else if (timer === null) {
        since = performance.now();
        timer = setTimeout(() => {
          page?.removeEventListener?.("visibilitychange", go);
          resolve();
        }, Math.max(0, left));
      }
    };
    page?.addEventListener?.("visibilitychange", go);
    go();
  });
}
