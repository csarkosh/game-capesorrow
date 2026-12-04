/**
 * The light on the water, as the game's own. The engine's water takes no light of the town's lamps, so the town lays its own: one streak sheet for each quay, pier and
 * front street lamp and for each lit venue front on the front street, drawn on the water toward the eye, each frame.
 *
 * Where a lamp's light reaches the eye over still water is the mirror image of the lamp: the line from the eye to the lamp's reflection (the lamp as far under the water as
 * it stands over it) crosses the water at `e / (e + H)` of the way from the eye to the lamp, `e` the eye's height and `H` the lamp's over the water. The ripples spread it
 * toward the lamp's foot, so the streak is the stretch of water from that point to the foot, widest for a front (a lit wall is a long lamp). Wind and chop break it into
 * dashes, which the pixel does (`shaders/waterStreak.wgsl`); this file lays the sheets.
 *
 * - **Pure side.** `streakSources` says what throws a streak (from the town's lamps and its shops' pools); `streakFloats` writes the instances of the lit ones for an eye
 *   at an hour: sixteen floats of a matrix and eight of the instance's own data each.
 * - **One draw.** `createWaterStreaks` is one quad's worth of thin instances, blended over the water: the capacity is the most it ever draws, and what goes to the card each frame is
 *   the instances shown (96 bytes each).
 * - **The low tier** draws the lamps' alone, fewer.
 *
 * Authored, not researched: the widths, the fade, the ripples.
 */
import { addToScene, createMeshFromData, createPbrMaterial, disposeMeshGpu, flushThinInstances, markThinInstancePluginData, removeFromScene, setMeshVisible, setThinInstanceCount, setThinInstances, type EngineContext, type MaterialPlugin, type Mesh, type PbrMaterialProps, type SceneContext } from "@babylonjs/lite";
import { SEE_THROUGH_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import { daylightAt } from "../../look.js";
import { litShare } from "./hours.js";
import { poolSites } from "./poolLight.js";
import { festoonsFor } from "./festoonGeometry.js";
import { lampSites } from "./props/lamps.js";
import { SEA, type TownGround } from "./townTypes.js";
import streakSource from "./shaders/waterStreak.wgsl?raw";

/** What throws a streak: a lamp's lens, or a lit front (a unit's windows). `y` is the height over the water (the sea's level), `code` the lamp's night code or the front's pool code. */
export type StreakSource = {
  readonly kind: "lamp" | "front" | "band";
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly strength: number;
  readonly code: number;
  /** Half the sheet's width at its bright end, metres. */
  readonly half: number;
};

/** The most sheets drawn at once, and the floats of one: a matrix, then two vec4 of the instance's own (colour and strength; phase, length, half width, a spare). */
export const STREAK_CAPACITY = 96;
export const STREAK_DATA = 8;
export const STREAK_FLOATS = 16 + STREAK_DATA;
/** The sheet lies this far over the water, metres, and is drawn ahead of it in depth besides. */
export const STREAK_RISE = 0.05;
/** The farthest lamp whose streak is laid, metres from the eye, and where it starts to fade. */
const REACH = 300;
const FADE_FROM = 200;
/** A streak is not laid when the eye is nearer than this to its lamp, or when its length is under this. */
const NEAR = 5;
const SHORTEST = 1.5;
const LONGEST = 200;
/** The ripples spread a lamp's mirror image from the point on the water where an eye sees it (`e / (e + H)` of the way from the eye to the lamp's foot) toward the eye: the streak's eye end is this share of that, and no nearer the eye than `EYE_END_LEAST`. */
export const EYE_END_SHARE = 0.3;
export const EYE_END_LEAST = 3;
/** A festoon's band under the quay is no longer than this, metres, from the quay toward the eye, and is as faint as this share of a lamp's light. */
export const BAND_LENGTH = 20;
const BAND_STRENGTH = 0.012;
const BAND_COLOUR: readonly [number, number, number] = [1, 0.62, 0.3];
/** How far from the quay a lamp may stand to throw a streak: the front street's and the quay's, not the town's. */
const QUAY_REACH = 40;
/** How wide a lamp's streak is, and how much wider a lit front's, at the bright end. */
const LAMP_HALF = 0.25;
const FRONT_HALF_MAX = 5;
/** The light of a front, against a lamp's. */
const FRONT_STRENGTH = 0.22;
/** The half angle a lamp's column has at its foot, over the eye, least and most (radians: a lamp's own size seen from far, kept from a hair and from a pillar), and the share of a front's own angle its column has. */
export const LAMP_ANGLE = { min: 0.002, max: 0.004 } as const;
const FRONT_ANGLE_SHARE = 0.7;
/** What a streak's light is scaled by: a lamp's column on rippled water is dimmer than its source. */
const STREAK_BRIGHTNESS = 0.66;
/** How much wider than at its foot a column is at the eye's end (the shader's own number: `waterStreak.wgsl`). */
export const STREAK_SPREAD = 0.35;
const FRONT_COLOUR: readonly [number, number, number] = [1, 0.8, 0.52];

const cache = new WeakMap<TownGround, readonly StreakSource[]>();

/** How far (x, z) is from the nearest quay's line (the downtown's, the terminal's berth), metres, or infinity where the town has none. */
function quayDistance(g: TownGround, x: number, z: number): number {
  let best = Infinity;
  for (const q of g.plan.quays) {
    const ax = g.anchor.x + q.a.x;
    const az = g.anchor.z + q.a.z;
    const bx = g.anchor.x + q.b.x;
    const bz = g.anchor.z + q.b.z;
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / Math.max(1e-9, dx * dx + dz * dz)));
    best = Math.min(best, Math.sqrt((x - ax - dx * t) * (x - ax - dx * t) + (z - az - dz * t) * (z - az - dz * t)));
  }
  return best;
}

/** Every lamp of the quay, the piers and the front street, and every lit front on it: the town's, once. */
export function streakSources(g: TownGround): readonly StreakSource[] {
  const hit = cache.get(g);
  if (hit !== undefined) return hit;
  const out: StreakSource[] = [];
  for (const l of lampSites(g)) {
    // Every lit thing that stands over the water: a quay's, a pier's and the front street's lamps, a float's light or a pile's, a jetty's light and the harbour's, the bridge's pylons' and the swing span's (`harbour`), a lit boat's cabin.
    if (l.kind !== "quay" && l.kind !== "pier" && l.kind !== "street" && l.kind !== "float" && l.kind !== "harbour" && l.kind !== "boat") continue;
    if (l.kind === "street" && quayDistance(g, l.x, l.z) > QUAY_REACH) continue;
    if ((l.kind === "quay" || l.kind === "pier") && quayDistance(g, l.x, l.z) > 260) continue;
    out.push({ kind: "lamp", x: l.x, y: l.y - SEA, z: l.z, r: l.r, g: l.g, b: l.b, strength: l.strength, code: l.code, half: LAMP_HALF });
  }
  for (const p of poolSites(g)) {
    // The venues on the front street: the units whose front stands within the quay's reach.
    if (quayDistance(g, p.x, p.z) > QUAY_REACH) continue;
    out.push({ kind: "front", x: p.x, y: p.y + p.windowHeight - SEA, z: p.z, r: FRONT_COLOUR[0], g: FRONT_COLOUR[1], b: FRONT_COLOUR[2], strength: FRONT_STRENGTH, code: p.code, half: Math.min(FRONT_HALF_MAX, p.halfAlong * 0.35) });
  }
  // The festoon's string, a faint shimmering band on the water under the quay: one for each span of the quay's, at the middle of its wire, as wide as the span.
  for (const sp of festoonsFor(g).spans) {
    if (sp.kind !== "quay") continue;
    const mx = (sp.a[0] + sp.b[0]) / 2;
    const mz = (sp.a[2] + sp.b[2]) / 2;
    const mid = festoonsFor(g).bulbs.filter((b) => b.span === festoonsFor(g).spans.indexOf(sp));
    const code = mid.length === 0 ? 0 : (mid[Math.floor(mid.length / 2)] as { code: number }).code;
    if (code === 0) continue;
    out.push({ kind: "band", x: mx, y: (sp.a[1] + sp.b[1]) / 2 - SEA, z: mz, r: BAND_COLOUR[0], g: BAND_COLOUR[1], b: BAND_COLOUR[2], strength: BAND_STRENGTH, code, half: sp.length / 2 });
  }
  cache.set(g, out);
  return out;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Writes the instances of the lit sources for an eye at (`eye`) at `hour` into `matrices` and `data`, at most `max`, nearest first, and returns how many. A sheet is the stretch of
 * water from the lamp's mirror image's crossing to the lamp's foot; `gain` is what a glow is multiplied by to show as bright as it is to the eye in the grade (`look.ts`, `litGainAt`).
 */
export function streakFloats(sources: readonly StreakSource[], eye: { readonly x: number; readonly y: number; readonly z: number }, hour: number, matrices: Float32Array, data: Float32Array, max: number, gain = 1, seconds = 0): number {
  const day = daylightAt(hour);
  if (day >= 1) return 0;
  const cap = Math.min(max, Math.floor(matrices.length / 16), Math.floor(data.length / STREAK_DATA));
  type Lit = { s: StreakSource; d: number; share: number };
  const lit: Lit[] = [];
  for (const s of sources) {
    const dx = eye.x - s.x;
    const dz = eye.z - s.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < NEAR || d >= REACH) continue;
    const share = litShare(s.code, hour, day);
    if (share <= 0.01) continue;
    lit.push({ s, d, share });
  }
  lit.sort((a, b) => a.d - b.d);
  const e = Math.max(0.3, eye.y - SEA);
  let n = 0;
  for (const { s, d, share } of lit) {
    if (n >= cap) break;
    // The mirror image's crossing is `e / (e + H)` of the way from the eye to the foot; the ripples carry the streak from it toward the eye.
    const end = Math.max(EYE_END_LEAST, (d * e * EYE_END_SHARE) / (e + s.y));
    let length = Math.min(LONGEST, d - end);
    if (s.kind === "band") length = Math.min(BAND_LENGTH, length);
    if (length < SHORTEST) continue;
    const ux = (eye.x - s.x) / d;
    const uz = (eye.z - s.z) / d;
    // Across the sheet: the eye's right. The eye's end is `length` from the foot toward the eye; the sheet runs from it to the foot.
    const px = s.x + ux * length;
    const pz = s.z + uz * length;
    // A mirror seen low is brighter than one seen steeply, and a far one fades out.
    const grazing = 1 / (1 + (10 * e) / d);
    const intensity = s.strength * share * (0.3 + 0.7 * grazing) * (1 - smooth(FADE_FROM, REACH, d)) * gain * STREAK_BRIGHTNESS;
    const de0 = d - length;
    const band = s.kind === "band";
    // A lamp's column keeps the angle it has at its foot on the screen (the source's half over its distance, kept between the least and the most a lamp's is) and a front's the angle of its own width, a little less; both widen toward the eye by `STREAK_SPREAD`
    // of themselves (the ripples spread a nearer image more). The sheet is as wide as it is at its widest.
    const theta = band ? 0 : s.kind === "front" ? FRONT_ANGLE_SHARE * (s.half / d) : Math.min(LAMP_ANGLE.max, Math.max(LAMP_ANGLE.min, s.half / d));
    const half = band ? s.half : Math.max(theta * d, theta * (1 + STREAK_SPREAD) * de0, 1e-3) * 1.05;
    const m = n * 16;
    matrices[m] = -uz * half;
    matrices[m + 1] = 0;
    matrices[m + 2] = ux * half;
    matrices[m + 3] = 0;
    matrices[m + 4] = 0;
    matrices[m + 5] = 1;
    matrices[m + 6] = 0;
    matrices[m + 7] = 0;
    matrices[m + 8] = -ux * length;
    matrices[m + 9] = 0;
    matrices[m + 10] = -uz * length;
    matrices[m + 11] = 0;
    matrices[m + 12] = px;
    matrices[m + 13] = SEA + STREAK_RISE;
    matrices[m + 14] = pz;
    matrices[m + 15] = 1;
    const k = n * STREAK_DATA;
    data[k] = s.r * intensity;
    data[k + 1] = s.g * intensity;
    data[k + 2] = s.b * intensity;
    data[k + 3] = Math.max(1e-4, Math.min(1, 0.9 * Math.min(1, intensity)));
    data[k + 4] = seconds * 1.3 + s.x * 0.37;
    data[k + 5] = length;
    data[k + 6] = de0;
    data[k + 7] = band ? -s.half : theta;
    n++;
  }
  return n;
}

const SECTIONS = streakSource.replace(/\/\*[\s\S]*?\*\//g, "").split("-----");
const ALPHA_CODE = (SECTIONS[0] as string).replace(/\s*\n\s*/g, "").trim();
const COLOUR_CODE = (SECTIONS[1] as string).replace(/\s*\n\s*/g, "").trim();

/** The plugin: the alpha from where the pixel is on the sheet (`shaders/waterStreak.wgsl`), the colour the instance's own. */
export function waterStreakPlugin(): MaterialPlugin {
  return {
    name: "WaterStreak",
    priority: 200,
    getCustomCode: (stage) =>
      stage === "fragment"
        ? { CUSTOM_FRAGMENT_BEFORE_LIGHTS: ALPHA_CODE, CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: COLOUR_CODE }
        : { CUSTOM_VERTEX_MAIN_END: "out.vStreak=vec4<f32>(position.x,position.z,streakB.y,length(finalWorld[0].xyz));out.vStreakA=streakA;out.vStreakB=streakB;" },
    getInstanceAttributes: () => [
      { name: "streakA", type: "vec4<f32>", format: "float32x4" as const, stride: STREAK_DATA * 4, offset: 0 },
      { name: "streakB", type: "vec4<f32>", format: "float32x4" as const, stride: STREAK_DATA * 4, offset: 16 },
    ],
    getVaryings: () => [{ name: "vStreak", type: "vec4<f32>" }, { name: "vStreakA", type: "vec4<f32>" }, { name: "vStreakB", type: "vec4<f32>" }],
  };
}

export type WaterStreaksHost = {
  readonly engine: EngineContext;
  readonly scene: SceneContext;
  readonly air: () => MaterialPlugin;
  /** The depth plugin that draws a mesh a little ahead of where it stands, and how far. */
  readonly ahead: (units: number, slope?: number) => MaterialPlugin;
  readonly aheadUnits: number;
  readonly low: boolean;
};

export type WaterStreaks = {
  /** Lays the streaks for an eye at `hour`; `gain` is `litGainAt`'s, `seconds` the clock the ripples move by. */
  frame(x: number, y: number, z: number, hour: number, gain: number, seconds: number): void;
  /** How many sheets are drawn now. */
  readonly shown: number;
  dispose(): void;
};

/** The draw's place among the see-through ones: over the estuary's ribbon (`RIVER_ORDER` of the engine, one past the water's), never written to depth. */
export const STREAK_ORDER = SEE_THROUGH_ORDER.water + 1.25;
/** The low tier's sheets: the lamps' alone, the nearest of them. */
export const LOW_STREAKS = 16;

/** The one draw for every streak, made when the first is shown. */
export function createWaterStreaks(host: WaterStreaksHost, ground: TownGround): WaterStreaks {
  const all = streakSources(ground);
  const sources = host.low ? all.filter((s) => s.kind === "lamp") : all;
  const capacity = host.low ? LOW_STREAKS : STREAK_CAPACITY;
  const matrices = new Float32Array(capacity * 16);
  const data = new Float32Array(capacity * STREAK_DATA);
  let mesh: Mesh | null = null;
  let shown = 0;
  let disposed = false;
  const made = (): Mesh => {
    if (mesh !== null) return mesh;
    // A unit quad on the water: across -1 to 1, along 0 to 1.
    const m: Mesh = createMeshFromData(host.engine, "water_streaks", new Float32Array([-1, 0, 0, 1, 0, 0, 1, 0, 1, -1, 0, 1]), new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), new Uint32Array([0, 2, 1, 0, 3, 2]), new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]));
    const material: PbrMaterialProps = createPbrMaterial({ baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1, alphaBlend: true, doubleSided: true, usePhysicalLightFalloff: true });
    material.plugins = [waterStreakPlugin(), host.ahead(host.aheadUnits, 0), host.air()];
    m.material = material;
    m.renderOrder = STREAK_ORDER;
    setThinInstances(m, matrices, capacity);
    if (m.thinInstances !== undefined && m.thinInstances !== null) m.thinInstances.pluginData = data;
    setThinInstanceCount(m, 0);
    setMeshVisible(m, false);
    addToScene(host.scene, m);
    mesh = m;
    return m;
  };
  return {
    frame(x, y, z, hour, gain, seconds) {
      if (disposed || sources.length === 0) return;
      const n = streakFloats(sources, { x, y, z }, hour, matrices, data, capacity, gain, seconds);
      if (n === 0 && shown === 0) return;
      const m = made();
      if (n > 0) {
        flushThinInstances(m, 0, n);
        markThinInstancePluginData(m, 0, n * STREAK_DATA);
      }
      if (n !== shown) setThinInstanceCount(m, n);
      if ((n > 0) !== (shown > 0)) setMeshVisible(m, n > 0);
      shown = n;
    },
    get shown() {
      return shown;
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
