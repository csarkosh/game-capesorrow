/** Hand-made stand-ins for the few DOM things the scare touches: elements, a 2D context that writes down what it is asked, a document and a window. */

export type Call = [string, ...unknown[]];

/** A 2D context that records every call and every property written, in order. */
export class FakeCtx {
  calls: Call[] = [];
  private props: Record<string, unknown> = {};
  constructor() {
    for (const p of ["globalAlpha", "globalCompositeOperation", "fillStyle", "imageSmoothingEnabled", "filter"]) {
      Object.defineProperty(this, p, {
        get: () => this.props[p],
        set: (v: unknown) => {
          this.props[p] = v;
          this.calls.push([`${p}=`, v]);
        },
      });
    }
  }
  setTransform(...a: number[]): void {
    this.calls.push(["setTransform", ...a]);
  }
  fillRect(...a: number[]): void {
    this.calls.push(["fillRect", ...a]);
  }
  clearRect(...a: number[]): void {
    this.calls.push(["clearRect", ...a]);
  }
  drawImage(...a: unknown[]): void {
    this.calls.push(["drawImage", ...a]);
  }
  save(): void {
    this.calls.push(["save"]);
  }
  restore(): void {
    this.calls.push(["restore"]);
  }
  beginPath(): void {
    this.calls.push(["beginPath"]);
  }
  rect(...a: number[]): void {
    this.calls.push(["rect", ...a]);
  }
  clip(): void {
    this.calls.push(["clip"]);
  }
  moveTo(...a: number[]): void {
    this.calls.push(["moveTo", ...a]);
  }
  lineTo(...a: number[]): void {
    this.calls.push(["lineTo", ...a]);
  }
  closePath(): void {
    this.calls.push(["closePath"]);
  }
  /** What `getImageData` reads: one pixel, the same everywhere. */
  pixel = [0, 0, 0, 255];
  getImageData(x: number, y: number, w: number, h: number): { data: Uint8ClampedArray } {
    this.calls.push(["getImageData", x, y, w, h]);
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < data.length; i += 4) data.set(this.pixel, i);
    return { data };
  }
  createImageData(w: number, h: number): { width: number; height: number; data: Uint8ClampedArray } {
    this.calls.push(["createImageData", w, h]);
    return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
  }
  putImageData(...a: unknown[]): void {
    this.calls.push(["putImageData", ...a]);
  }
  createPattern(source: unknown, rep: string): { pattern: unknown } {
    const made = { pattern: source };
    this.calls.push(["createPattern", source, rep, made]);
    return made;
  }
  translate(...a: number[]): void {
    this.calls.push(["translate", ...a]);
  }
  scale(...a: number[]): void {
    this.calls.push(["scale", ...a]);
  }
  createRadialGradient(...a: number[]): { stops: [number, string][]; addColorStop(at: number, colour: string): void } {
    const g = { stops: [] as [number, string][], addColorStop: (at: number, colour: string) => void g.stops.push([at, colour]) };
    this.calls.push(["createRadialGradient", ...a, g]);
    return g;
  }
  /** The calls by name. */
  named(name: string): Call[] {
    return this.calls.filter((c) => c[0] === name);
  }
}

export class FakeEl {
  style: Record<string, string> = {};
  attrs = new Map<string, string>();
  children: FakeEl[] = [];
  parent: FakeEl | null = null;
  listeners = new Map<string, Set<(e?: unknown) => void>>();
  width = 300;
  height = 150;
  ctx: FakeCtx | null = null;
  constructor(public tag: string) {}
  setAttribute(k: string, v: string): void {
    this.attrs.set(k, v);
  }
  getAttribute(k: string): string | null {
    return this.attrs.get(k) ?? null;
  }
  hasAttribute(k: string): boolean {
    return this.attrs.has(k);
  }
  removeAttribute(k: string): void {
    this.attrs.delete(k);
  }
  append(...els: FakeEl[]): void {
    for (const el of els) {
      el.remove();
      el.parent = this;
      this.children.push(el);
    }
  }
  /** Put after this one in its parent, in order. */
  after(...els: FakeEl[]): void {
    const p = this.parent;
    if (p === null) return;
    for (const el of els) el.remove();
    const at = p.children.indexOf(this) + 1;
    p.children.splice(at, 0, ...els);
    for (const el of els) el.parent = p;
  }
  remove(): void {
    if (this.parent === null) return;
    this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
  /** A canvas's stream, as `captureStream` makes it: its tracks stopped by the test's look. */
  streams: { fps: number; stopped: boolean; frames: number; getTracks(): { stop(): void }[]; getVideoTracks(): { requestFrame(): void }[] }[] = [];
  captureStream(fps: number): { fps: number; stopped: boolean; frames: number; getTracks(): { stop(): void }[]; getVideoTracks(): { requestFrame(): void }[] } {
    const st = {
      fps,
      stopped: false,
      /** Frames asked of the stream (`requestFrame`). */
      frames: 0,
      getTracks: () => [{ stop: () => void (st.stopped = true) }],
      getVideoTracks: () => [
        {
          requestFrame: () => {
            st.frames += st.stopped ? 0 : 1;
            // Written into the canvas's context's calls, so a test can say what came before a frame was asked for.
            this.ctx?.calls.push(["requestFrame"]);
          },
        },
      ],
    };
    this.streams.push(st);
    return st;
  }
  /** The options each `getContext` was given, in order. */
  contextOptions: unknown[] = [];
  getContext(kind: string, options?: unknown): FakeCtx | null {
    this.contextOptions.push(options);
    if (kind !== "2d") return null;
    this.ctx ??= new FakeCtx();
    return this.ctx;
  }
  addEventListener(t: string, f: (e?: unknown) => void): void {
    if (!this.listeners.has(t)) this.listeners.set(t, new Set());
    this.listeners.get(t)!.add(f);
  }
  removeEventListener(t: string, f: (e?: unknown) => void): void {
    this.listeners.get(t)?.delete(f);
  }
  fire(t: string): void {
    for (const f of [...(this.listeners.get(t) ?? [])]) f();
  }
  count(): number {
    let n = 0;
    for (const s of this.listeners.values()) n += s.size;
    return n;
  }
}

/** A video element as the frames' decoder uses it: its time, length, size and readiness set by the test, `seeked` fired by it. */
export class FakeVideo extends FakeEl {
  muted = false;
  playsInline = false;
  controls = true;
  duration = Number.NaN;
  videoWidth = 0;
  videoHeight = 0;
  seeks: number[] = [];
  loads = 0;
  autoplay = false;
  srcObject: unknown = null;
  readyState = 0;
  plays = 0;
  paused = true;
  play(): Promise<void> {
    this.plays++;
    this.paused = false;
    return Promise.resolve();
  }
  pause(): void {
    this.paused = true;
  }
  private time = 0;
  constructor() {
    super("video");
  }
  get currentTime(): number {
    return this.time;
  }
  set currentTime(v: number) {
    this.time = v;
    this.seeks.push(v);
  }
  load(): void {
    this.loads++;
  }
  /** The callbacks waiting on the next frame the video is handed (`requestVideoFrameCallback`); none where `noFrameCallback`. */
  frameCallbacks: ((now: number, meta: unknown) => void)[] = [];
  noFrameCallback = false;
  requestVideoFrameCallback(cb: (now: number, meta: unknown) => void): number {
    this.frameCallbacks.push(cb);
    return this.frameCallbacks.length;
  }
  /** A new frame handed to the video: its waiting callbacks called. */
  deliver(): void {
    const cbs = this.frameCallbacks;
    this.frameCallbacks = [];
    for (const cb of cbs) cb(0, {});
  }
  /** The file's header has come: its length and size. */
  arrive(frames: number, w = 1280, h = 720, fps = 30): void {
    this.duration = frames / fps;
    this.videoWidth = w;
    this.videoHeight = h;
    this.fire("loadedmetadata");
  }
}

export function fakeDoc() {
  const body = new FakeEl("body");
  const made: FakeEl[] = [];
  const doc = {
    body,
    visibilityState: "visible" as "visible" | "hidden",
    listeners: new FakeEl("document"),
    createElement(tag: string): FakeEl {
      const el = tag === "video" ? new FakeVideo() : new FakeEl(tag);
      made.push(el);
      return el;
    },
    createElementNS(_ns: string, tag: string): FakeEl {
      const el = new FakeEl(tag);
      made.push(el);
      return el;
    },
    addEventListener(t: string, f: () => void): void {
      doc.listeners.addEventListener(t, f);
    },
    removeEventListener(t: string, f: () => void): void {
      doc.listeners.removeEventListener(t, f);
    },
  };
  return { doc, body, made };
}

export function fakeWin() {
  const el = new FakeEl("window");
  return { win: { addEventListener: el.addEventListener.bind(el), removeEventListener: el.removeEventListener.bind(el) }, el };
}
