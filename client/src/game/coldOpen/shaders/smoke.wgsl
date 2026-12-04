/* The cold open's smoke (`smoke.ts`): the creature's black streams and the pool under it, drawn by its own light alone, near black, and
   moved here by the scene's clock (`material.smokeClock`, seconds of drift: played time, slower under calm), so its meshes are made once.
   Two parts, cut at the marker line below: the definitions, then the body spliced before the lights. `__POOL__` is true for the pool's
   material and false for the streams', `__COLOUR__` the smoke's colour and `__SOLID__` the share of the pool's radius that is solid, all
   written in by the module. Nothing here reads a normal: the streams' edges are across them (their uv), the pool's its way out. */

/* A hash of a lattice point to 0..1, on the point's whole numbers (no sine, so no loss far from the origin). */
fn smokeHash(c: vec2<f32>) -> f32 {
  let i = bitcast<vec2<u32>>(vec2<i32>(c));
  var h = i.x * 0x9e3779b1u + i.y * 0x85ebca77u;
  h = (h ^ (h >> 16u)) * 0x7feb352du;
  h = (h ^ (h >> 15u)) * 0x846ca68bu;
  h = h ^ (h >> 16u);
  return f32(h >> 8u) / 16777215.0;
}

/* Value noise, its lattice repeating every `period` cells along y (so a clock wrapped by that period runs on with no seam), smooth
   between lattice points. */
fn smokeNoise(p: vec2<f32>, period: f32) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let y0 = i.y - period * floor(i.y / period);
  let y1 = (i.y + 1.0) - period * floor((i.y + 1.0) / period);
  let a = smokeHash(vec2<f32>(i.x, y0));
  let b = smokeHash(vec2<f32>(i.x + 1.0, y0));
  let c = smokeHash(vec2<f32>(i.x, y1));
  let d = smokeHash(vec2<f32>(i.x + 1.0, y1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

/* Three octaves of it, 0..1, each twice as fine as the last and its period with it. */
fn smokeFbm(p: vec2<f32>, period: f32) -> f32 {
  return 0.55 * smokeNoise(p, period) + 0.3 * smokeNoise(p * 2.0, period * 2.0) + 0.15 * smokeNoise(p * 4.0, period * 4.0);
}

/*@body*/

/* How thick the smoke is here (0..1, `smokeA`) and how it varies (`smokeD`). */
let smokeT = material.smokeClock;
var smokeA = 1.0;
var smokeD = 0.5;
if (__POOL__) {
  /* The pool: its uv is the way out from its middle, 1 at its rim, and times its radius (`material.smokeReach`, m) its own metres. Two
     layers of noise there, drifting across each other, break its edge into slow tongues; inside `__SOLID__` of its radius it is solid. */
  let smokeR = length(input.uv);
  let smokeQ = input.uv * material.smokeReach * 0.8;
  smokeD = 0.6 * smokeFbm(smokeQ + vec2<f32>(smokeT * 0.11, -smokeT * 0.07), 4096.0) + 0.4 * smokeFbm(smokeQ * 1.7 + vec2<f32>(-smokeT * 0.05, smokeT * 0.09), 4096.0);
  smokeA = 1.0 - smoothstep(__SOLID__ + 0.15 + 0.3 * (smokeD - 0.5), 1.0, smokeR);
} else {
  /* A stream: a ribbon turned to the eye, its uv's x across it (0 and 1 its edges), its y the way up from its foot (0) to its source (1).
     Its pattern runs down it at about 1.3 m a second (the world's height plus the clock, wrapped by the noise's period); its edges are
     cut where the pattern is thin, so they waver as it runs, and its middle is solid all its length; where it is thin, near its source,
     slightly see-through. */
  let smokeRun = smokeT * 1.4 - 64.0 * floor(smokeT * 1.4 / 64.0);
  smokeD = smokeFbm(vec2<f32>(input.uv.x * 3.0, input.worldPos.y * 1.1 + smokeRun), 64.0);
  let smokeAcross = abs(input.uv.x * 2.0 - 1.0);
  let smokeEdge = 0.55 + 0.35 * (smokeD - 0.5);
  smokeA = (1.0 - smoothstep(smokeEdge, 1.0, smokeAcross)) * mix(0.75, 1.0, 1.0 - input.uv.y);
}
/* Its own colour alone: the scene's lights add nothing (no colour to light, no reflection); the air's plugin fogs what is left. */
emissive = vec3<f32>(__COLOUR__) * (0.8 + 0.4 * smokeD);
surfaceAlbedo = vec3<f32>(0.0);
colorF0 = vec3<f32>(0.0);
colorF90 = vec3<f32>(0.0);
alpha = alpha * smokeA;
