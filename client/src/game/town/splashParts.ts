/**
 * The splashes of the town's people going into the harbour (`peopleOverboard.ts`, kept by `peopleTemper.ts`): a ring of foam spreading on the
 * water, a column thrown up, and drops flung out and falling back. The screen's own, as the rest of the people's answers are.
 *
 * - **One draw.** A unit quad (two metres across, standing in its own x and y) as thin instances, each placed by its matrix and told by its own
 *   data what it is (`kind`: the ring laid flat, the column and a drop standing, crossed so each is seen from any side) and how strong it is now;
 *   the shape and its soft edge are worked out in the pixel. Lit as anything white is, so a splash at night is as dark as the water round it.
 * - **Blended over the water.** It stands among the see-through draws after the sea (`SEE_THROUGH_ORDER.spray`'s place), never writes depth,
 *   and is tested against the frame's: a splash behind the quay's wall is hidden by it.
 * - **A pure side.** `splashInstances` turns the splashes and the clock into the matrices and the data; each splash's drops are its own by a
 *   hash of where and when it is, so they are the same on every frame.
 */
import { addToScene, createMeshFromData, createPbrMaterial, disposeMeshGpu, flushThinInstances, markThinInstancePluginData, removeFromScene, setMeshVisible, setThinInstanceCount, setThinInstances, type EngineContext, type MaterialPlugin, type Mesh, type PbrMaterialProps, type SceneContext } from "@babylonjs/lite";
import { SEA_HEIGHT } from "../../sim/town/levels.js";
import { GRAVITY, type Splash } from "./peopleOverboard.js";

/** Floats of a matrix and of an instance's own data. */
const MATRIX = 16;
const DATA = 4;
/** The kinds of instance: the ring of foam, the column, a drop. */
export const RING = 0, COLUMN = 1, DROP = 2;
/** The ring: how long it lasts (s), its least and most radius at a splash of size 1 (m), how high over the sea's level it lies (m), its strength. */
export const RING_LIFE = 2.6, RING_FROM = 0.6, RING_TO = 2.8, RING_RISE = 0.08, RING_STRENGTH = 1;
/** The column: how long it lasts (s), how high it goes at a splash of size 1 (m), its half width (m), its strength. Only a splash of at least `COLUMN_LEAST` throws one. */
export const COLUMN_LIFE = 1.1, COLUMN_HIGH = 2.3, COLUMN_HALF = 0.55, COLUMN_STRENGTH = 0.95, COLUMN_LEAST = 0.5;
/** The drops: how many at a splash of size 1, how fast out and up (m/s, least and most), their radius (m, least and most), and how long the longest lasts (s). */
export const DROPS = 22, DROP_OUT: readonly [number, number] = [1, 2.8], DROP_UP: readonly [number, number] = [3, 6], DROP_SIZE: readonly [number, number] = [0.07, 0.16], DROP_LIFE = 1.6;
/** Instances one splash can take: the ring, the column's two and the drops' two each. */
export const PER_SPLASH = 1 + 2 + DROPS * 2;

/** A number from 0 to 1 for a splash and a count: the same each frame. */
function hash(s: Splash, n: number): number {
  const v = Math.sin(s.x * 12.9898 + s.z * 78.233 + s.at * 37.719 + n * 4.1414) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * Writes a standing quad: its middle, its yaw, its half width and half height. The quad's normal (its own z) is sent straight up, as the
 * ring's is: foam is lit as the water's face is, from the sky, whichever way it stands.
 */
function standing(m: Float32Array, at: number, x: number, y: number, z: number, yaw: number, hw: number, hh: number): void {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  m.set([hw * c, 0, -hw * s, 0, 0, hh, 0, 0, 0, 1, 0, 0, x, y, z, 1], at);
}

/**
 * The instances of `splashes` at the clock `now` (the splashes' own), written into `matrices` (sixteen floats each) and `data` (four each: the
 * kind, the strength, and two the plugin does not use). Returns how many were written; as many as the arrays have room for.
 */
export function splashInstances(splashes: readonly Splash[], now: number, matrices: Float32Array, data: Float32Array): number {
  const room = Math.min(Math.floor(matrices.length / MATRIX), Math.floor(data.length / DATA));
  let n = 0;
  const put = (kind: number, strength: number): number => {
    data.set([kind, Math.max(0, Math.min(1, strength)), 0, 0], n * DATA);
    return n++ * MATRIX;
  };
  for (const s of splashes) {
    const age = now - s.at;
    if (!(age >= 0) || n >= room) continue;
    const size = Math.max(0.05, s.size);
    // The ring, spreading and fading.
    if (age < RING_LIFE && n < room) {
      const f = age / RING_LIFE;
      const r = (RING_FROM + (RING_TO - RING_FROM) * (1 - (1 - f) * (1 - f))) * (0.35 + 0.65 * size);
      const at = put(RING, RING_STRENGTH * Math.pow(1 - f, 1.5) * (0.55 + 0.45 * Math.min(1, size)));
      matrices.set([r, 0, 0, 0, 0, 0, r, 0, 0, 1, 0, 0, s.x, SEA_HEIGHT + RING_RISE, s.z, 1], at);
    }
    // The column, up and down again.
    if (size >= COLUMN_LEAST && age < COLUMN_LIFE) {
      const f = age / COLUMN_LIFE;
      const high = COLUMN_HIGH * size * Math.sin(Math.PI * Math.min(1, f * 1.15));
      if (high > 0.02) {
        const half = COLUMN_HALF * size * (1 + 0.8 * f);
        for (const yaw of [0, Math.PI / 2]) {
          if (n >= room) break;
          standing(matrices, put(COLUMN, COLUMN_STRENGTH * (1 - f)), s.x, SEA_HEIGHT + high / 2, s.z, yaw, half, high / 2);
        }
      }
    }
    // The drops, thrown out and falling back.
    const drops = Math.round(DROPS * Math.min(1, size));
    for (let j = 0; j < drops; j++) {
      const out = (DROP_OUT[0] + (DROP_OUT[1] - DROP_OUT[0]) * hash(s, j * 3 + 1)) * Math.sqrt(size);
      const up = (DROP_UP[0] + (DROP_UP[1] - DROP_UP[0]) * hash(s, j * 3 + 2)) * Math.sqrt(size);
      const y = SEA_HEIGHT + 0.1 + up * age - 0.5 * GRAVITY * age * age;
      if (y < SEA_HEIGHT - 0.05 || age > DROP_LIFE) continue;
      const way = (2 * Math.PI * (j + 0.6 * hash(s, j * 3))) / Math.max(1, drops);
      const x = s.x + Math.sin(way) * out * age;
      const z = s.z + Math.cos(way) * out * age;
      const r = DROP_SIZE[0] + (DROP_SIZE[1] - DROP_SIZE[0]) * hash(s, j * 3 + 5);
      const strength = 0.95 * (1 - age / DROP_LIFE);
      for (const yaw of [way, way + Math.PI / 2]) {
        if (n >= room) break;
        standing(matrices, put(DROP, strength), x, y, z, yaw, r, r);
      }
    }
  }
  return n;
}

/** The plugin: the shape of each kind and its soft edge, from where the pixel is on its quad, as alpha. */
export function splashPlugin(): MaterialPlugin {
  return {
    name: "PeopleSplash",
    priority: 200,
    getCustomCode: (stage) =>
      stage === "fragment"
        ? {
          CUSTOM_FRAGMENT_BEFORE_LIGHTS: [
            "let spK=input.vSplash.x;let spP=input.vSplash.zw;let spR=length(spP);var spA=0.0;",
            // The ring: a band of foam at its rim, and a thin foam within.
            "if(spK<0.5){spA=smoothstep(0.62,0.86,spR)*(1.0-smoothstep(0.9,1.0,spR))+0.5*(1.0-smoothstep(0.0,0.9,spR));}",
            // The column: full at its foot and its middle, thinning to its top and its sides, streaked.
            "else if(spK<1.5){let spY=spP.y*0.5+0.5;spA=(1.0-spP.x*spP.x)*(1.0-smoothstep(0.55,1.0,spY))*(0.75+0.25*sin(spP.x*11.0+spY*7.0));}",
            // A drop: a soft disc.
            "else{spA=1.0-smoothstep(0.35,1.0,spR);}",
            "alpha=clamp(spA,0.0,1.0)*input.vSplash.y;",
          ].join(""),
        }
        : { CUSTOM_VERTEX_MAIN_END: "out.vSplash=vec4<f32>(peopleSplashA.x,peopleSplashA.y,position.x,position.y);" },
    getInstanceAttributes: () => [{ name: "peopleSplashA", type: "vec4<f32>", format: "float32x4" as const, stride: 16, offset: 0 }],
    getVaryings: () => [{ name: "vSplash", type: "vec4<f32>" }],
  };
}

export type SplashHost = {
  readonly engine: EngineContext;
  readonly scene: SceneContext;
  readonly air: () => MaterialPlugin;
  /** Where among the draws it stands. */
  readonly order: number;
};

export type SplashParts = {
  /** Draws the splashes as they stand at `now`. */
  frame(splashes: readonly Splash[], now: number): void;
  dispose(): void;
};

/** The one draw for every splash, with room for `most` splashes at once. */
export function createSplashParts(host: SplashHost, most = 8): SplashParts {
  const capacity = most * PER_SPLASH;
  const matrices = new Float32Array(capacity * MATRIX);
  const data = new Float32Array(capacity * DATA);
  let mesh: Mesh | null = null;
  // Made at the first splash, so a town where nobody goes in makes no mesh.
  const made = (): Mesh => {
    if (mesh !== null) return mesh;
    const m: Mesh = createMeshFromData(host.engine, "people_splash", new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), new Uint32Array([0, 1, 2, 0, 2, 3]), new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]));
    const material: PbrMaterialProps = createPbrMaterial({ baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.45, alphaBlend: true, doubleSided: true, usePhysicalLightFalloff: true });
    material.plugins = [splashPlugin(), host.air()];
    m.material = material;
    m.renderOrder = host.order;
    setThinInstances(m, matrices, capacity);
    if (m.thinInstances !== undefined && m.thinInstances !== null) m.thinInstances.pluginData = data;
    setThinInstanceCount(m, 0);
    setMeshVisible(m, false);
    addToScene(host.scene, m);
    mesh = m;
    return m;
  };
  let drawn = 0;
  let disposed = false;
  return {
    frame(splashes, now) {
      if (disposed || (mesh === null && splashes.length === 0)) return;
      const n = splashInstances(splashes, now, matrices, data);
      if (n === 0 && drawn === 0) return;
      const m = made();
      markThinInstancePluginData(m, 0, Math.max(n, drawn) * DATA);
      setThinInstanceCount(m, n);
      // (The matrices move every frame: all of those drawn are sent again.)
      if (n > 0) flushThinInstances(m, 0, n);
      if ((n > 0) !== (drawn > 0)) setMeshVisible(m, n > 0);
      drawn = n;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (mesh === null) return;
      removeFromScene(host.scene, mesh);
      disposeMeshGpu(mesh);
    },
  };
}
