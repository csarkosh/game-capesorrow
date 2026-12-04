/**
 * Water running over the screen while the local player showers: a fragment shader (`shaders/showerScreen.frag.glsl`) drawn on its own canvas over the game's, with a light blur of
 * the view behind it, so the room looks seen through wet eyes. Its own small WebGL2 context, made the first time the water runs and drawn only while it shows (its own frame loop,
 * stopped when the water has cleared). `wetStep` (pure) eases it in as the water starts and out after it stops. Where WebGL2 cannot be had, only the blur shows.
 */
import vertexSource from "./shaders/showerScreen.vert.glsl?raw";
import fragmentSource from "./shaders/showerScreen.frag.glsl?raw";

/** Seconds for the water to come over the screen, and to run off it. */
export const WET_IN = 0.6, WET_OUT = 1.4;
/** The blur of the view behind the water at its fullest (CSS px). */
export const WET_BLUR = 1.6;
/** The canvas's resolution against the view's: the water is soft, so a half-size canvas is enough. */
const SCALE = 0.5;

/** How wet the screen is `dt` seconds after it was `amount` (0 dry to 1), while the shower runs or not. */
export function wetStep(amount: number, running: boolean, dt: number): number {
  const step = Math.max(0, Math.min(dt, 0.25));
  return running ? Math.min(1, amount + step / WET_IN) : Math.max(0, amount - step / WET_OUT);
}

export type ShowerScreen = {
  /** How wet the screen is now (0 hides it and stops its drawing). */
  set(amount: number): void;
  dispose(): void;
};

/** The layer in `parent` (the HUD's root, before its lines so they stay over it). */
export function createShowerScreen(parent: HTMLElement, before: Node | null): ShowerScreen {
  const layer = document.createElement("div");
  layer.className = "shower-water";
  layer.style.cssText = "position:absolute;inset:0;pointer-events:none;display:none;";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;";
  layer.appendChild(canvas);
  parent.insertBefore(layer, before);

  let gl: WebGL2RenderingContext | null = null;
  let program: WebGLProgram | null = null;
  let uTime: WebGLUniformLocation | null = null, uAmount: WebGLUniformLocation | null = null, uRes: WebGLUniformLocation | null = null;
  let tried = false;
  let amount = 0;
  let frame = 0;
  let blurPx = "";
  const start = performance.now();

  const make = (): void => {
    if (tried) return;
    tried = true;
    const g = canvas.getContext("webgl2", { premultipliedAlpha: true, alpha: true, antialias: false });
    if (g === null) return;
    const shader = (type: number, source: string): WebGLShader | null => {
      const s = g.createShader(type);
      if (s === null) return null;
      g.shaderSource(s, source);
      g.compileShader(s);
      if (!g.getShaderParameter(s, g.COMPILE_STATUS)) {
        console.warn("the shower's water on the screen did not compile:", g.getShaderInfoLog(s));
        return null;
      }
      return s;
    };
    const v = shader(g.VERTEX_SHADER, vertexSource);
    const f = shader(g.FRAGMENT_SHADER, fragmentSource);
    if (v === null || f === null) return;
    const p = g.createProgram();
    g.attachShader(p, v);
    g.attachShader(p, f);
    g.linkProgram(p);
    if (!g.getProgramParameter(p, g.LINK_STATUS)) {
      console.warn("the shower's water on the screen did not link:", g.getProgramInfoLog(p));
      return;
    }
    gl = g;
    program = p;
    uTime = g.getUniformLocation(p, "uTime");
    uAmount = g.getUniformLocation(p, "uAmount");
    uRes = g.getUniformLocation(p, "uRes");
  };

  const draw = (): void => {
    frame = 0;
    if (amount <= 0 || gl === null || program === null) return;
    const w = Math.max(1, Math.round(canvas.clientWidth * SCALE));
    const h = Math.max(1, Math.round(canvas.clientHeight * SCALE));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(program);
    gl.uniform1f(uTime, (performance.now() - start) / 1000);
    gl.uniform1f(uAmount, amount);
    gl.uniform2f(uRes, w, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    frame = requestAnimationFrame(draw);
  };

  return {
    set(next) {
      const was = amount;
      amount = next;
      if (next <= 0) {
        if (was > 0) layer.style.display = "none";
        if (frame !== 0) cancelAnimationFrame(frame);
        frame = 0;
        return;
      }
      if (was <= 0) {
        make();
        layer.style.display = "block";
      }
      const px = (WET_BLUR * next).toFixed(1);
      if (px !== blurPx) {
        blurPx = px;
        layer.style.setProperty("backdrop-filter", `blur(${px}px)`);
        layer.style.setProperty("-webkit-backdrop-filter", `blur(${px}px)`);
      }
      if (frame === 0) frame = requestAnimationFrame(draw);
    },
    dispose() {
      if (frame !== 0) cancelAnimationFrame(frame);
      frame = 0;
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
      layer.remove();
    },
  };
}
