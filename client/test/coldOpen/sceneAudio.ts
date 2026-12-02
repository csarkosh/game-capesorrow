/**
 * The fake audio context the scene's sound runs on (`coldSound.ts`, `coldPageAudio.ts`): the car's (`../car/fakeAudio.ts`) with buffers
 * that keep their channels, a convolver, a stereo panner, a wave shaper (its curve and oversampling), a source's playback rate and the times it was started and stopped at, a
 * destination, the media-stream nodes and a context's state and close.
 */
import type { SoundHost } from "@csarkosh/engine/game/ambientAudio";
import { FakeContext, FakeNode, FakeParam } from "../car/fakeAudio.js";

export type FakeBuffer = { channels: Float32Array[]; length: number; sampleRate: number; numberOfChannels: number; copyToChannel(data: Float32Array, c: number): void };

/** A node with what the scene's nodes carry beyond the car's. */
export type SceneNode = FakeNode & {
  pan: FakeParam;
  playbackRate: FakeParam;
  startedAt: number | null;
  /** Where in its buffer a source was started (s). */
  startOffset: number;
  stoppedAt: number | null;
  normalize: boolean;
  channelCount: number;
  channelCountMode: string;
  stream: { id: string } | null;
  mediaStream: { id: string } | null;
  /** A wave shaper's curve and oversampling. */
  curve: Float32Array | null;
  oversample: string;
  context: SceneContext;
};

export class SceneContext extends FakeContext {
  sampleRate = 8_000;
  state: "running" | "suspended" | "closed" = "running";
  closed = 0;
  resumed = 0;
  streams = 0;
  buffers: FakeBuffer[] = [];
  destination: SceneNode;
  constructor() {
    super();
    this.destination = this.node("destination");
  }
  node(kind: string): SceneNode {
    const n = new FakeNode(kind, this) as SceneNode;
    n.pan = new FakeParam(this, 0);
    n.playbackRate = new FakeParam(this, 1);
    n.startedAt = null;
    n.startOffset = 0;
    n.stoppedAt = null;
    n.normalize = true;
    n.channelCount = 2;
    n.channelCountMode = "max";
    n.stream = null;
    n.mediaStream = null;
    n.curve = null;
    n.oversample = "none";
    n.context = this;
    n.start = (at?: number, offset?: number) => {
      n.started++;
      this.starts++;
      n.startedAt = at ?? this.now;
      n.startOffset = offset ?? 0;
    };
    n.stop = (at?: number) => {
      n.stopped++;
      this.stops++;
      n.stoppedAt = at ?? this.now;
    };
    this.nodes.push(n);
    return n;
  }
  override createGain = (): SceneNode => this.node("gain");
  override createBiquadFilter = (): SceneNode => this.node("filter");
  override createBufferSource = (): SceneNode => this.node("source");
  createConvolver = (): SceneNode => this.node("convolver");
  createStereoPanner = (): SceneNode => this.node("panner");
  createWaveShaper = (): SceneNode => this.node("shaper");
  createMediaStreamDestination = (): SceneNode => {
    const n = this.node("streamOut");
    n.stream = { id: `stream-${++this.streams}` };
    return n;
  };
  createMediaStreamSource = (stream: { id: string }): SceneNode => {
    const n = this.node("streamIn");
    n.mediaStream = stream;
    return n;
  };
  createBuffer = (channels: number, length: number, sampleRate: number): FakeBuffer => {
    const b: FakeBuffer = {
      channels: Array.from({ length: channels }, () => new Float32Array(length)),
      length,
      sampleRate,
      numberOfChannels: channels,
      copyToChannel(data, c) {
        (this.channels[c] as Float32Array).set(data);
      },
    };
    this.buffers.push(b);
    return b;
  };
  resume = (): Promise<void> => {
    this.resumed++;
    this.state = "running";
    return Promise.resolve();
  };
  suspended = 0;
  suspend = (): Promise<void> => {
    this.suspended++;
    this.state = "suspended";
    return Promise.resolve();
  };
  close = (): Promise<void> => {
    this.closed++;
    this.state = "closed";
    return Promise.resolve();
  };
  nodesOf(kind: string): SceneNode[] {
    return this.of(kind) as SceneNode[];
  }
}

/** The bus's hand to a game, on a scene context: its scene, world and master gains, and the muffles asked of it. */
export function sceneHost(ctx: SceneContext = new SceneContext()): { ctx: SceneContext; host: SoundHost; scene: SceneNode; world: SceneNode; master: SceneNode; muffles: [number, number][] } {
  const scene = ctx.createGain(), world = ctx.createGain(), master = ctx.createGain();
  const muffles: [number, number][] = [];
  const host = { ctx, noise: null, world, scene, master, ear: null, random: () => 0.5, muffle: (hz: number, share: number) => void muffles.push([hz, share]) } as unknown as SoundHost;
  return { ctx, host, scene, world, master, muffles };
}

/** The node a node feeds first, of a kind. */
export function next(from: FakeNode, kind: string): SceneNode | undefined {
  for (const o of from.outputs) if (o.kind === kind) return o as SceneNode;
  return undefined;
}
