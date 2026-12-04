#version 300 es
// Water running down the screen while the player showers (showerScreen.ts): rivulets that wander as they run, beads of water sliding down them,
// and drops that cling, swell and slip. Drawn over the game with premultiplied alpha: a bright rim where light catches the water, a dark edge
// where it bends the view, and a faint cool film over all of it. uAmount fades the whole of it in and out.
precision highp float;
in vec2 vUv;
out vec4 outColour;
uniform float uTime;
uniform float uAmount;
uniform vec2 uRes;

float hash11(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

// One layer of rivulets: `cols` columns across the screen, each a wandering stream with beads running down it. Returns (light, dark).
vec2 rivulets(vec2 uv, float cols, float speed, float seed) {
  float aspect = uRes.x / uRes.y;
  vec2 p = vec2(uv.x * aspect * cols, uv.y);
  float col = floor(p.x);
  float r = hash11(col + seed);
  if (r < 0.35) return vec2(0.0);           // not every column runs
  float x = fract(p.x) - 0.5;
  // The stream wanders as it runs down.
  float wander = sin(uv.y * (7.0 + 5.0 * r) + r * 40.0) * 0.18 + sin(uv.y * 23.0 + r * 13.0) * 0.05;
  float width = 0.035 + 0.05 * hash11(col + seed + 3.1);
  float d = abs(x - wander);
  float core = smoothstep(width, width * 0.25, d);
  float rim = smoothstep(width * 1.6, width, d) - core;
  // Beads running down the stream: a fat bright head and a thinner tail.
  float run = fract(uv.y * (2.0 + 2.0 * r) + uTime * speed * (0.7 + 0.6 * r) + r * 9.0);
  float bead = smoothstep(0.0, 0.08, run) * smoothstep(0.35, 0.08, run);
  float light = core * (0.25 + 0.75 * bead) + rim * 0.15;
  float dark = rim * 0.5 + core * 0.15;
  return vec2(light, dark);
}

// Drops that cling to the screen in a grid of cells: each swells, then slips down its cell leaving a short trail. Returns (light, dark).
vec2 drops(vec2 uv, float scale, float seed) {
  float aspect = uRes.x / uRes.y;
  vec2 p = vec2(uv.x * aspect, uv.y) * scale;
  vec2 cell = floor(p);
  vec2 f = fract(p) - 0.5;
  float r = hash21(cell + seed);
  float t = fract(uTime * (0.08 + 0.12 * r) + r);
  // Where the drop is in its cell: still, then slipping down.
  float slip = smoothstep(0.55, 1.0, t);
  vec2 at = vec2((hash21(cell + seed + 1.7) - 0.5) * 0.6, 0.3 - slip * 0.7);
  float size = (0.08 + 0.12 * hash21(cell + seed + 4.2)) * (0.6 + 0.4 * smoothstep(0.0, 0.5, t));
  vec2 q = f - at;
  q.y *= 1.0 + slip * 0.6;                 // a slipping drop stretches
  float d = length(q);
  float body = smoothstep(size, size * 0.6, d);
  // A highlight up and to the left on each drop, and its edge dark.
  float glint = smoothstep(size * 0.45, 0.0, length(q - vec2(-0.3, 0.3) * size));
  float edge = smoothstep(size * 1.25, size, d) - body;
  // The trail behind a slipping drop.
  float trail = slip * smoothstep(0.03, 0.0, abs(f.x - at.x)) * step(at.y, f.y) * smoothstep(0.5, at.y, f.y);
  return vec2(body * 0.25 + glint * 0.9 + trail * 0.2, edge * 0.55 + body * 0.1);
}

void main() {
  vec2 uv = vUv;
  vec2 a = rivulets(uv, 5.0, 0.9, 1.0);
  vec2 b = rivulets(uv + vec2(0.37, 0.0), 9.0, 1.4, 7.0);
  vec2 c = drops(uv, 7.0, 3.0);
  vec2 e = drops(uv + vec2(0.11, 0.23), 13.0, 11.0);
  float light = a.x + b.x * 0.7 + c.x + e.x * 0.7;
  float dark = a.y + b.y * 0.7 + c.y + e.y * 0.7;
  // The film: water over everything, heaviest at the foot of the view where it gathers.
  float film = 0.08 + 0.1 * smoothstep(0.6, 0.0, uv.y);
  vec3 water = vec3(0.82, 0.9, 1.0);
  float alpha = clamp(light * 0.55 + dark * 0.35 + film, 0.0, 0.85) * uAmount;
  // Premultiplied: the light adds, the dark only covers.
  vec3 colour = (water * (light * 0.55 + film * 0.6)) * uAmount;
  outColour = vec4(colour, alpha);
}
