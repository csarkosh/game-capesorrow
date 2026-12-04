/* The cold open's smoke (`smoke.ts`): the creature's black streams and the pool under it, drawn by its own light alone, near black, and
   moved here by the scene's clock (`material.smokeClock`, seconds of drift: played time, slower under calm), so its meshes are made once.
   Two parts, cut at the marker line below: the definitions, then the body spliced before the lights. `__POOL__` is true for the pool's
   material and false for the streams', and `__COLOUR__` the smoke's colour, both written in by the module. */

/* A hash of a lattice point to 0..1. */
fn smokeHash(c: vec2<f32>) -> f32 {
  return fract(sin(dot(c, vec2<f32>(127.1, 311.7))) * 43758.5453);
}

/* Value noise, its lattice repeating every `period` cells across x (the way around a stream), smooth between lattice points. */
fn smokeNoise(p: vec2<f32>, period: f32) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let x0 = i.x - period * floor(i.x / period);
  let x1 = (i.x + 1.0) - period * floor((i.x + 1.0) / period);
  let a = smokeHash(vec2<f32>(x0, i.y));
  let b = smokeHash(vec2<f32>(x1, i.y));
  let c = smokeHash(vec2<f32>(x0, i.y + 1.0));
  let d = smokeHash(vec2<f32>(x1, i.y + 1.0));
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
  /* The pool: the uv's y is the way out from its middle (0) to its rim (1). Two layers of noise in the ground's own metres, drifting
     across each other, break its edge into slow tongues; inside half its radius it is solid. */
  let smokeR = input.uv.y;
  let smokeQ = input.worldPos.xz * 0.8;
  smokeD = 0.6 * smokeFbm(smokeQ + vec2<f32>(smokeT * 0.11, -smokeT * 0.07), 1.0e4) + 0.4 * smokeFbm(smokeQ * 1.7 + vec2<f32>(-smokeT * 0.05, smokeT * 0.09), 1.0e4);
  smokeA = 1.0 - smoothstep(0.5 + 0.35 * (smokeD - 0.5), 1.0, smokeR);
} else {
  /* A stream: the uv's x is the way around it (0..1), its y the way up from its foot (0) to its source (1). Its pattern runs down it at
     about 1.3 m a second (the world's height plus the clock), the way around repeating so the seam does not show. Its edges, seen side
     on, are cut where the pattern is thin, so they waver as it runs; inside them it is solid, but where it is thin, near its source,
     slightly see-through. */
  smokeD = smokeFbm(vec2<f32>(input.uv.x * 6.0, input.worldPos.y * 1.1 + smokeT * 1.4), 6.0);
  let smokeEdge = 0.3 * (1.0 - smokeD);
  let smokeSide = smoothstep(smokeEdge, smokeEdge + 0.18, NdotV);
  let smokeFoot = 1.0 - input.uv.y;
  smokeA = smokeSide * mix(0.75, 1.0, smokeFoot);
}
/* Its own colour alone: the scene's lights add nothing (no colour to light, no reflection); the air's plugin fogs what is left. */
emissive = vec3<f32>(__COLOUR__) * (0.8 + 0.4 * smokeD);
surfaceAlbedo = vec3<f32>(0.0);
colorF0 = vec3<f32>(0.0);
colorF90 = vec3<f32>(0.0);
alpha = alpha * smokeA;
