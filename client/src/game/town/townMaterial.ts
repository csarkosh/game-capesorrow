/**
 * The town's material plugin on Babylon Lite's PBR material: scanned PBR textures on the town's polygons, and the wear that
 * breaks them up. The geometry's side of it is `MeshBuilder.poly`'s `surface` (`townSurface.ts`, `townLayers.ts`); the images
 * are loaded by `townTextures.ts`.
 *
 * **A vertex carries**, beside Lite's own position, normal, colour (the flat colour) and UV, two more attributes in the mesh's
 * plugin vertex data (`Mesh.pluginVertexData`: twelve numbers a vertex, packed in 16 bytes, one interleaved buffer; `surfacePack.ts`), unpacked at the top of
 * the vertex stage into the names below:
 *
 * - `townSurface` (floats 0 to 3): x, the texture layer's index (`townLayers.ts`), or -1 (`NO_LAYER`) for a vertex that is
 *   flat colour, drawn as every town vertex was before this material (read rounded, since the interpolation across a polygon
 *   may leave it a hair off); y, the wear's amount, 0 to 1, a share of the surface; z, the wear's kind: 0 moss and grime (the
 *   `moss` layer lies over it), 1 rust (the `rust` layer); w, unused, zero.
 * - `townTint` (floats 4 to 7): the colour the texture is multiplied by once the textures have landed (rgb; a paintable
 *   layer's paint, white for the others, a shade near it for variation). Until they land, and for a vertex with no layer,
 *   the vertex colour is the flat colour, as it always was.
 *
 * The UV is in texture tiles: metres over the layer's tile size, which the builder has made from the surface's frame.
 *
 * **Where the WGSL goes into the PBR shader** (the engine's terrain and wet plugins are the worked examples):
 *
 * - `CUSTOM_VERTEX_MAIN_END` hands `townSurface` on as the varying `vTownSurface`.
 * - `CUSTOM_FRAGMENT_DEFINITIONS` holds the layer table, the noise and the helpers.
 * - `CUSTOM_FRAGMENT_UPDATE_DIFFUSE`, priority 200 (after `baseColourPlugin`, 100; before the wet look's, 240): the whole
 *   surface. It runs where Lite has the base colour (the flat vertex colour), `N`, `roughness` and `occlusion` and has not yet
 *   made `V`, so setting `N` here is what every later term (the wet look, the lights, the specular) sees. It samples the
 *   layer's colour and data arrays by the UV, multiplies the colour by the tint (`townTint`; a paintable layer's neutral
 *   detail is first scaled back up by the paint gain), takes roughness from the data and sets the normal, and lays the wear's
 *   overlay layer over the result; the base colour becomes the textured colour times the occlusion. The wet look's weather
 *   share then reads the roughness this left, and `baseColourPlugin`'s `surfaceAlbedo=baseColor` the colour.
 *   Metallic stays 0: rust and metal sheet are drawn as dielectrics.
 * - `CUSTOM_FRAGMENT_LIGHT` and `CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION`: the sky a pixel sees (`skyShade.ts`). A textured corner says
 *   how far it stands over the ground and under its roof (`townWear`.z and w), the surface code turns the two into `townSky`, and the sky's
 *   light is scaled by it where each part of it is summed: the fill light in the light loop, the environment's diffuse and reflection at the
 *   composition. The sun's light and the surface's colour are untouched.
 *
 * **The normal.** There is no tangent attribute. The tangent frame is made in the fragment stage from screen-space
 * derivatives of the world position and the UV (the cotangent frame: no attribute, right for any UV, mirrored ones too), the
 * map's x and y are in the OpenGL convention (green up; the loader turns the images over, so v = 0 is the image's bottom row),
 * and z is rebuilt from them. The derivatives are taken before the branch on the layer, so the whole quad has them.
 *
 * **The wear.** `townWear` is value noise in world space, three octaves (cells of about 1.1 m, 0.43 m and 0.16 m; two on the
 * low tier), stretched so that the amount is about the share of the surface it covers, and compared with the amount: the
 * surface is worn where the noise is under it, with a soft edge of `WEAR_EDGE` of the noise's range. Patches, never a gradient. The
 * overlay is sampled with the base's UV scaled by the ratio of the two layers' tile sizes, so it is at its own true scale.
 *
 * **Until the images land** `townReady` (a uniform) is 0 and the plugin does nothing: the town draws as flat vertex colour
 * with no flash of black, and the arrays are bound from the start as empty textures that are filled in place.
 *
 * **Wear, second edition.** A vertex carries two wears (`townSurface`.y and z, and `townWear`.x and y, laid one over the other), each an
 * amount and a kind: moss (the moss layer, lifted and turned green), rust, peel (the peeling-boards layer: bare wood and flaking paint),
 * algae (the moss layer as a thin, pale green-grey film, half strength) and grime (the mud layer, dark brown, for splash at a wall's
 * foot and the dirt that runs under a sill). A kind's fraction (half) says the wear runs in streaks: the noise is stretched down the
 * surface (about four times finer across than along), which is how water drips down a wall. Where a surface is worn is the builder's
 * (`buildingWear.ts`); the shader only breaks the amount into patches.
 *
 * **Glow and clear (the lit and the see-through).** `townSurface`.w is the glow g: the surface's own colour times g is added to the
 * light before the fog, and the lit colour is scaled by one minus g (at most 1), so 0 is a surface the scene lights, 1 is one that lights
 * itself (a room's walls, a sign's lettering), and more than 1 brightens (a tube, a lit cooler's front). `townTint`.w is how clear the
 * surface is, 0 opaque to 1 invisible, for the blended glass layer: it scales the alpha, and adds the glass's own reflection of the
 * overcast sky (Schlick's fresnel from the eye, so a window seen along its length is a mirror and one seen square-on shows the room).
 * Both work whether or not the textures have landed.
 *
 * **Hours, night codes and lamps.** A layered vertex's float 10 (`townWear`.z) carries the hours of its unit (`HOURS_CODE`, `hours.ts`) or, in a second band of codes, a night code
 * (a lamp's lens, a lit window, a porch light): the glow is kept by how lit the code is at the hour. The sign layer's flat vertices carry a shop's hours the same way. The
 * nearest lamps' light (`lampLight.ts`) is added to a layered surface's glow by `LAMP_CODE`, from a list of uniforms written once a frame by `townParts.ts`.
 *
 * **Tiers.** The low tier's arrays are 256 x 256 (a quarter of the memory and of the upload), its overlay takes only the
 * overlay's colour and roughness (no second normal), and its wear noise has two octaves.
 */
import {
  ALWAYS_CODE, CODE_BASE, CODE_STRIDE, DAWN_HOUR, DUSK_HOUR, FADE_HOURS, HOURS_PER_DAY, NIGHT_BASE, NIGHT_FADE_HOURS, NIGHT_LEAD_HOURS, OFF_FIRST_HOUR, OFF_STEPS, OFF_STEP_HOURS, ON_STEPS, ON_STEP_HOURS, SIGN_NIGHT_BASE, SIGN_NIGHT_STRIDE, UNTIL_DAWN,
} from "./hours.js";
import { MAX_LAMPS, type Lamp, type LampList } from "./lampLight.js";
import { BULB_SEED, POOL_DEPTH_UNIT, WASH_SEED } from "./hours.js";
import { GLOW_STEPS, HEIGHT_PER_UNIT, KIND_PER_UNIT, SEED_STEPS, SURFACE_PACKED_BYTES, TINT_ONE } from "./surfacePack.js";
import { KNOCK_OVER, KNOCK_UNDER, PAINT_RANKS } from "./paint.js";
import type { MaterialPlugin, Texture2DArray } from "@babylonjs/lite";
import { uniformFields, writeUniforms, type UniformField } from "@csarkosh/engine/game/lite/pluginUniforms";
import { FRAME_BLOCK } from "@csarkosh/engine/game/lite/frameBlock";
import { NIGHT_BIAS, RETRO_BASE, RETRO_SPAN } from "./meshBuilder.js";
import { CHAIN_GAP, CHAIN_SEED, CHAIN_WIRE } from "./buildingKit.js";
import { NEVER_CODE, WINDOW_GLOW_MAX } from "./windowNight.js";
import windowLightSource from "./shaders/townWindowLight.wgsl?raw";
import roomLightSource from "./shaders/townRoomLight.wgsl?raw";
import darkWindowsSource from "./shaders/townDarkWindows.wgsl?raw";
import homeWashSource from "./shaders/townHomeWash.wgsl?raw";
import forcedRedSource from "./shaders/townForcedRed.wgsl?raw";
import retroSource from "./shaders/townRetro.wgsl?raw";
import { INTERIOR_LAYERS } from "./interiorLayers.js";
import { PAINT_GAIN, TOWN_LAYERS, WEAR_OVERLAY, layerIndex } from "./townLayers.js";
import { FENCE_POST, PANELS_MOST } from "./contactShade.js";
import { FOOT_COLOUR } from "./footShade.js";
import { EAVE_CODE, EAVE_REACH, EAVE_SHADE, FOOT_CODE, FOOT_REACH, FOOT_SHADE, FOOT_UNIT, NOOK_CODE } from "./skyShade.js";

/** The names the vertex stage unpacks the record into (`TOWN_UNPACK`), and the varyings it is handed to the fragment stage by. */
export const TOWN_ATTRIBUTE = "townSurface";
export const TOWN_VARYING = "vTownSurface";
export const TOWN_TINT_ATTRIBUTE = "townTint";
export const TOWN_TINT_VARYING = "vTownTint";
/** Floats a vertex's plugin data holds (`SURFACE_FLOATS` in `meshBuilder.ts`). */
export const TOWN_VERTEX_FLOATS = 12;
export const TOWN_WEAR_ATTRIBUTE = "townWear";
export const TOWN_WEAR_VARYING = "vTownWear";
/** The record's four attributes as the GPU holds it (`surfacePack.ts`): two 16-bit floats and three 32-bit words. */
export const TOWN_PACK_HALVES = "townPackH";
export const TOWN_PACK_A = "townPackA";
export const TOWN_PACK_B = "townPackB";
export const TOWN_PACK_C = "townPackC";
/**
 * The top of the vertex stage: the record unpacked into the three names the rest of the plugin reads, as the 32-bit floats they have always been.
 * `townSurface` is the layer (the third word's low five bits, less one), the first wear's amount (the first word's top byte), its kind (the second
 * word's top four bits plus the third's fraction over `SEED_STEPS`) and the glow; `townTint` the tint (12 bits a colour over `TINT_ONE`, squared) and
 * how clear; `townWear` the second wear's amount and kind (the third word's upper bits) and the two 16-bit floats.
 */
export const TOWN_UNPACK =
  `let tpA=${TOWN_PACK_A};let tpB=${TOWN_PACK_B};let tpC=${TOWN_PACK_C};` +
  `let tpT=vec3<f32>(f32(tpA&4095u),f32((tpA>>12u)&4095u),f32(tpB&4095u))/${TINT_ONE.toFixed(1)};` +
  `let ${TOWN_ATTRIBUTE}=vec4<f32>(f32(tpC&31u)-1.0,f32(tpA>>24u)/255.0,f32(tpB>>28u)+f32((tpC>>5u)&127u)/${SEED_STEPS.toFixed(1)},f32((tpB>>12u)&255u)/${GLOW_STEPS.toFixed(1)}-1.0);` +
  `let ${TOWN_TINT_ATTRIBUTE}=vec4<f32>(tpT*tpT,f32((tpB>>20u)&255u)/255.0);` +
  `let ${TOWN_WEAR_ATTRIBUTE}=vec4<f32>(f32((tpC>>12u)&1023u)/${HEIGHT_PER_UNIT.toFixed(1)},f32(tpC>>22u)/${KIND_PER_UNIT.toFixed(1)},${TOWN_PACK_HALVES}.x,${TOWN_PACK_HALVES}.y);`;

/** How much of the occlusion map darkens the colour: all of it would shade the sun's light by a crevice that a map made for ambient light. */
const AO_STRENGTH = 0.85;
/** The normal map's strength: 1 is the map as scanned. */
const NORMAL_STRENGTH = 1.0;
/**
 * The overlays' colours as they are laid over a surface, the layer's own times these. The moss layer is a dark yellowish
 * olive (a mean linear albedo of 0.07) which the overcast light and the fog turn near black beside a painted wall, and
 * mustard where the sun is on it: lifted and turned toward green. The rust layer is mostly peeling white paint over bluish
 * grey with a little rust: turned toward rust, so a worn metal wall is not patched in lilac.
 */
const MOSS_COLOUR: readonly [number, number, number] = [1.1, 2.3, 0.75];
const RUST_COLOUR: readonly [number, number, number] = [1.35, 0.8, 0.5];
/** The low tier's light is brighter and bluer than the other tiers' (it has no post chain to grade the frame), and the lifted moss is lime in it: a third less. */
const LOW_MOSS = 0.65;
/** The soft edge of a worn patch, as a share of the noise's range. */
const WEAR_EDGE = 0.1;
/** How metallic bare metal sheet is, 0 to 1: a painted or weathered sheet is not a mirror. */
const METAL_AMOUNT = 0.5;

const f = (n: number): string => (Number.isInteger(n) ? n.toFixed(1) : String(n));

/**
 * The layers a plugin's arrays hold, as the shader needs them: each one's tile size and whether it is paint, where the wear's overlay layers are, and which
 * layers are bare metal. The town's (`TOWN_SET`, which is what the plugin always was); the rooms' set has no overlay and no bare metal (`INTERIOR_SET`: a
 * surface in a room is not worn, `insideLayers.ts`, so the overlays' indices are never read and name its first layer so that they are valid).
 */
export type LayerSet = {
  readonly layers: readonly { readonly tile: readonly [number, number]; readonly paintable: boolean }[];
  readonly overlay: { readonly moss: number; readonly rust: number; readonly peel: number; readonly mud: number };
  readonly metal: readonly number[];
};

export const TOWN_SET: LayerSet = {
  layers: TOWN_LAYERS,
  overlay: { moss: layerIndex(WEAR_OVERLAY.moss), rust: layerIndex(WEAR_OVERLAY.rust), peel: layerIndex(WEAR_OVERLAY.peel), mud: layerIndex(WEAR_OVERLAY.mud) },
  metal: [layerIndex("metal_aged"), layerIndex("metal_painted"), layerIndex("roof_metal")],
};

export const INTERIOR_SET: LayerSet = { layers: INTERIOR_LAYERS, overlay: { moss: 0, rust: 0, peel: 0, mud: 0 }, metal: [] };

/** The WGSL the plugin adds at `CUSTOM_FRAGMENT_DEFINITIONS`: the layer table (tile size across and up, and the colour's gain), the overlays' indices, and the noise. */
export function townDefinitions(low: boolean, set: LayerSet = TOWN_SET): string {
  const table = set.layers.map((layer) => `vec4<f32>(${f(layer.tile[0])},${f(layer.tile[1])},${f(layer.paintable ? PAINT_GAIN : 1)},0.0)`).join(",");
  const { moss, rust, peel, mud } = set.overlay;
  const octave3 = low ? "" : "+townValue(p*6.1+vec3<f32>(5.0,29.0,2.0))*0.15";
  const weights = low ? "townValue(p*0.9)*0.65+townValue(p*2.3+vec3<f32>(17.0,3.0,11.0))*0.35" : "townValue(p*0.9)*0.55+townValue(p*2.3+vec3<f32>(17.0,3.0,11.0))*0.3";
  return [
    `const TOWN_MOSS:i32=${moss};`,
    `const TOWN_RUST:i32=${rust};`,
    // The overlay layer and the grade of each wear kind: moss, rust, peel, algae, grime (xyz the colour's multiplier, w how much of it is laid).
    `var<private> townOver:array<i32,9>=array<i32,9>(${moss},${rust},${peel},${moss},${mud},${mud},${moss},${moss},${mud});`,
    `var<private> townGrade:array<vec4<f32>,9>=array<vec4<f32>,9>(vec4<f32>(${MOSS_COLOUR.map((c) => f(low ? Math.round(c * LOW_MOSS * 10) / 10 : c)).join(",")},1.0),vec4<f32>(${RUST_COLOUR.map(f).join(",")},1.0),vec4<f32>(1.7,1.55,1.4,1.0),vec4<f32>(0.9,1.55,0.8,0.8),vec4<f32>(0.5,0.46,0.4,0.9),vec4<f32>(0.03,0.03,0.04,1.0),vec4<f32>(1.1,2.4,0.55,1.0),vec4<f32>(1.5,1.0,0.35,1.0),vec4<f32>(0.78,0.8,0.82,0.9));`,
    // The colour of moss and growth at a place: olive, grey-green or brown by a slow noise, and now and then near black (a damp patch).
    "fn townMossGrade(p:vec3<f32>,k:i32)->vec3<f32>{",
    "let v=townValue(p*0.23+vec3<f32>(3.0,9.0,5.0));",
    "var c=mix(vec3<f32>(1.15,1.0,0.72),vec3<f32>(0.95,1.18,0.68),smoothstep(0.25,0.55,v));",
    "c=mix(c,vec3<f32>(0.9,1.04,0.92),smoothstep(0.55,0.8,v));",
    "let d=townValue(p*0.11+vec3<f32>(21.0,2.0,14.0));",
    "c=c*mix(1.0,0.5,smoothstep(0.7,0.9,d));",
    "if(k==6){c=c*vec3<f32>(1.0,1.08,0.9);}",
    "return c;}",
    "var<private> townGlowC:vec3<f32>=vec3<f32>(0.0,0.0,0.0);",
    "var<private> townGlassA:f32=0.0;",
    // How much of the sky's light the pixel takes (`SKY_CODE`), and the lights' sum before the light at hand (`TOWN_LIGHT_CODE`).
    "var<private> townSky:f32=1.0;",
    // How much of the sun's light the pixel takes: all of it but in a nook (`NOOK_CODE`).
    "var<private> townSun:f32=1.0;",
    "var<private> townDd:vec3<f32>=vec3<f32>(0.0,0.0,0.0);",
    "var<private> townGlassC:vec3<f32>=vec3<f32>(0.0,0.0,0.0);",
    "var<private> townSignA:f32=1.0;",
    `var<private> townInfo:array<vec4<f32>,${set.layers.length}>=array<vec4<f32>,${set.layers.length}>(${table});`,
    "fn townHash(c:vec3<i32>)->f32{",
    "var h=bitcast<u32>(c.x)*374761393u+bitcast<u32>(c.y)*668265263u+bitcast<u32>(c.z)*2147483647u;",
    "h=(h^(h>>13u))*1274126177u;h=h^(h>>16u);",
    "return f32(h&16777215u)/16777216.0;}",
    "fn townValue(p:vec3<f32>)->f32{",
    "let i=floor(p);let q=fract(p);let s=q*q*(3.0-2.0*q);let c=vec3<i32>(i);",
    "let a=mix(mix(townHash(c),townHash(c+vec3<i32>(1,0,0)),s.x),mix(townHash(c+vec3<i32>(0,1,0)),townHash(c+vec3<i32>(1,1,0)),s.x),s.y);",
    "let b=mix(mix(townHash(c+vec3<i32>(0,0,1)),townHash(c+vec3<i32>(1,0,1)),s.x),mix(townHash(c+vec3<i32>(0,1,1)),townHash(c+vec3<i32>(1,1,1)),s.x),s.y);",
    "return mix(a,b,s.z);}",
    "fn townWear(p:vec3<f32>,amount:f32)->f32{",
    `var n=${weights}${octave3};`,
    "n=clamp((n-0.5)*2.4+0.5,0.0,1.0);",
    `let e=${f(WEAR_EDGE)};let t=amount*(1.0+2.0*e)-e;`,
    "return 1.0-smoothstep(t-e,t+e,n);}",
  ].join("");
}

/** The WGSL of one wear slot: `amountExpr` and `kindExpr` are the vertex's; it changes tsRgb, tsN, tsRough and tsAo. */
function wearSlot(amountExpr: string, kindExpr: string, low: boolean, n: string): string {
  const overData = low
    ? `tsRough=mix(tsRough,tsOd${n}.z,tsW${n});`
    : `tsN=mix(tsN,vec2<f32>(tsOd${n}.x*2.0-1.0,tsOd${n}.y*2.0-1.0),tsW${n});tsRough=mix(tsRough,tsOd${n}.z,tsW${n});tsAo=mix(tsAo,clamp(tsOd${n}.w*2.0-1.0,0.0,1.0),tsW${n});`;
  // A mark of its own kind (oil, growth, leaf: laid on the ground as a polygon over the ground's own material) is cut out by the noise where it is not worn, so its edge is ragged and no polygon shows (first wear only).
  const cut = n === "1" ? `if(${kindExpr}>=4.99&&tsA1<0.004){discard;}` : "";
  const cut2 = n === "1" ? `if(tsK1>=5&&tsW1<0.03){discard;}` : "";
  return [
    `let tsA${n}=${amountExpr};`,
    cut,
    `if(tsA${n}>0.001){`,
    `let tsKf${n}=${kindExpr}+0.01;let tsK${n}=clamp(i32(floor(tsKf${n})),0,8);`,
    `var tsWp${n}=input.worldPos;`,
    `if(fract(tsKf${n})>0.25){tsWp${n}=vec3<f32>(tsWp${n}.x*6.5,tsWp${n}.y*0.45,tsWp${n}.z*6.5);}`,
    `let tsW${n}=townWear(tsWp${n},tsA${n})*townGrade[tsK${n}].w;`,
    `tsWm=max(tsWm,tsW${n});`,
    cut2,
    `if(tsW${n}>0.004){`,
    `let tsOver${n}=townOver[tsK${n}];`,
    `let tsScale${n}=tsInfo.xy/townInfo[tsOver${n}].xy;`,
    `let tsUvO${n}=input.uv*tsScale${n};let tsDxO${n}=tsDx*tsScale${n};let tsDyO${n}=tsDy*tsScale${n};`,
    `let tsOc${n}=textureSampleGrad(townColor,townSmp,tsUvO${n},tsOver${n},tsDxO${n},tsDyO${n}).rgb;`,
    `let tsOd${n}=textureSampleGrad(townData,townSmp,tsUvO${n},tsOver${n},tsDxO${n},tsDyO${n});`,
    // Moss and growth are not paint: their colour is olive, grey-green or brown (by a slow noise) and never brighter than the surface they lie on (its own luminance, times 0.8, caps it),
    // and where they are thin (the wear's soft edge) they tint and darken the surface, which keeps a share of itself everywhere (at most 0.85 laid), so its grain reads through.
    `if(tsK${n}==0||tsK${n}==6){let tsMc${n}=tsOc${n}*townMossGrade(input.worldPos,tsK${n});let tsLb${n}=dot(tsRgb,vec3<f32>(0.2126,0.7152,0.0722));let tsLm${n}=max(dot(tsMc${n},vec3<f32>(0.2126,0.7152,0.0722)),0.0001);tsRgb=mix(tsRgb,tsMc${n}*min(1.0,tsLb${n}*0.8/tsLm${n}),tsW${n}*(0.4+0.45*tsW${n}));}else{tsRgb=mix(tsRgb,tsOc${n}*townGrade[tsK${n}].xyz,tsW${n});}`,
    overData,
    "}",
    "}",
  ].join("");
}

/**
 * Slat blinds, as one face (`windowDressing.ts`): a flat-coloured vertex whose spare float 10 carries the slats' pitch in millimetres is striped by the height in the
 * world, slat 62 parts in 100 and gap the rest. The gaps are cut out while a slat is wider than a pixel can lose (the stripe's period under about 0.7 pixel's
 * footprint); farther, the pixel is shaded by the stripe's average over its own footprint (the box-filtered duty, `fwidth` of the height), gaps a darker room's shade, so
 * a blind too fine to see is one evenly shaded panel and does not flicker as the player walks.
 */
const BLIND_CODE = [
  // Not a pool of light's sheet (`POOL_SEED`), whose float 10 is its unit's hours.
  "if(tsLayer<0&&tsWearV.z>0.5&&tsSurf.z<9.5){",
  "let bpp=tsWearV.z*0.001;let by=input.worldPos.y/bpp;let bw=max(fwidth(by),0.0001);",
  "let ba=by-bw*0.5;let bb=by+bw*0.5;",
  "let bf=floor(bb)*0.62+min(fract(bb),0.62)-floor(ba)*0.62-min(fract(ba),0.62);",
  "let bc=clamp(bf/bw,0.0,1.0);",
  "if(bw<0.7&&fract(by)>=0.62){discard;}",
  "baseColor=baseColor*mix(1.0,mix(0.5,1.0,bc),smoothstep(0.5,1.0,bw));",
  "}",
].join("");

/**
 * Wires: a vertex whose spare float 10 is negative is a wire's, the radius in millimetres. A wire thinner than a pixel flickers as the player moves, so the vertex
 * stage pushes each vertex of it out along its (radial) normal until its radius is at least 0.94 mm a metre of distance (1.2 pixels across at 1080p, a pixel being
 * 1.56 mm a metre) and the fragment stage blends its colour toward the sky's by the share of the width that is not the wire's own, so the wider line is no heavier than the real one.
 */
const WIRE_PX = 0.00094 * 1.4;
export const WIRE_VERTEX = `if(townWear.z<-0.5){let wp0=(finalWorld*vec4<f32>(position,1.0)).xyz;let wd=length(wp0-scene.vEyePosition.xyz);let wr=-townWear.z*0.001;let wx=max(0.0,${WIRE_PX.toExponential(4)}*wd-wr);finalWorld[3]=vec4<f32>(finalWorld[3].xyz+normalize(normal)*wx,finalWorld[3].w);}`;
const WIRE_CODE = `if(tsLayer<0&&tsWearV.z<-0.5){let wr=-tsWearV.z*0.001;let wd=length(scene.vEyePosition.xyz-input.worldPos);let wk=wr/max(wr,${WIRE_PX.toExponential(4)}*wd);baseColor=mix(vec3<f32>(0.2,0.22,0.25),baseColor,wk);}`;

/**
 * What a shut room is lit by: not its own lamps but the day, or the night, outside. A room's baked colour is its own light (a glow), which
 * the hour of the sky does not touch, so a shut room dimmed to a share of its glow would stand as bright at midnight as at noon, and brighter
 * to the eye, which the frame's exposure follows into the dark. So a shut room's colour is handed back to the scene's light, this share of it
 * (a little blue: what comes in at the glass): dim by day, and at night as dark as the street's own shadows.
 */
export const SHUT_LIGHT: readonly [number, number, number] = [0.42, 0.45, 0.52];

/** The film's window light as WGSL (`shaders/townWindowLight.wgsl`, comments stripped, its glow limit filled in), spliced into the night branch of `hoursCodeFor`; off (and not run) while `townWindowLight.w` is 0, which is play. */
/** The film's room light as WGSL (`shaders/townRoomLight.wgsl`, comments stripped), spliced into the room-hours branch of `hoursCodeFor` for every surface but a sign's; off (and not run) while `townWindowLight.w` is 0, which is play. */
export const ROOM_LIGHT_CODE = roomLightSource.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s*\n\s*/g, "").trim();
/** The on-steps a home's lit window is given (`windowNight.ts`: 0 to 29): all of them are kept inside the circle a scene keeps whole. */
export const LIT_SPREAD = 30;
/** Over this much at the circle's rim the keep falls from every window to the scene's thinning (metres): no hard edge, and no ring. */
export const KEEP_TAPER = 10;
/** How far out of its wall a named window's box reaches (its glass and frame), metres. */
export const FORCED_OUT = 0.3;

/** The film's dark windows as WGSL (`shaders/townDarkWindows.wgsl`, comments stripped, the never-lit code filled in), spliced after the glow decode of every surface but a sign's; off (and not run) while `townWindowLight.w` is 0, which is play. */
export const DARK_WINDOWS_CODE = darkWindowsSource
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace("__NEVER_CODE__", f(NEVER_CODE))
  .replace("__TINT__", TOWN_TINT_VARYING)
  .replace("__KEEP_TAPER__", f(KEEP_TAPER))
  .replace(/\s*\n\s*/g, "")
  .trim();
export const WINDOW_LIGHT_CODE = windowLightSource
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace("__WINDOW_GLOW_MAX__", f(WINDOW_GLOW_MAX))
  .replace("__LIT_SPREAD__", f(LIT_SPREAD))
  .replace("__KEEP_TAPER__", f(KEEP_TAPER))
  .replace(/\s*\n\s*/g, "")
  .trim();

/** How bright a window or a shop room a scene names is lit, of the film's gain (`shaders/townForcedRed.wgsl`): a lit window's middling glow. */
export const FORCED_GLOW = 0.55;
/** The windows and shop rooms a scene names lit red as WGSL (`shaders/townForcedRed.wgsl`, comments stripped, its numbers filled in), spliced after the dark windows into every surface but a sign's; off while the film's gain is 0, and where no place is named. */
export const FORCED_RED_CODE = forcedRedSource
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace("__NEVER_CODE__", f(NEVER_CODE))
  .replaceAll("__NIGHT_FROM__", f(NIGHT_BASE - 0.5))
  .replace("__WINDOW_GLOW_MAX__", f(WINDOW_GLOW_MAX))
  .replace("__FORCED_GLOW__", f(FORCED_GLOW))
  .replaceAll("__FORCED_OUT__", f(-FORCED_OUT))
  .replace(/\s*\n\s*/g, "")
  .trim();

/** How far past a washed house's box its light falls away, metres (`shaders/townHomeWash.wgsl`). */
export const WASH_FADE = 2;
/** The least share of the wash a surface gives back, however dark its own colour (`WASH_FLOOR` plus the rest times its colour): a dark roof still reads as lit. */
export const WASH_FLOOR = 0.35;
/** The wash's share at the top of the box: a light from below falls off up the walls. */
export const WASH_TOP = 0.8;
/** Past the box, only ground this far over the box's foot catches the spill (facing up): never a neighbour's wall, window or roof, metres. */
export const WASH_GROUND = 3;
/** A house washed whole in a light of its own as WGSL (`shaders/townHomeWash.wgsl`, comments stripped, its numbers filled in), spliced into every surface but a sign's; off (and not run) while `townWashC.w` is 0, which is play. */
export const HOME_WASH_CODE = homeWashSource
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replaceAll("__WASH_FADE__", f(WASH_FADE))
  .replace("__NEVER_CODE__", f(NEVER_CODE))
  .replace("__NIGHT_FROM__", f(NIGHT_BASE - 0.5))
  .replace("__WINDOW_GLOW_MAX__", f(WINDOW_GLOW_MAX))
  .replace("__WASH_FLOOR__", f(WASH_FLOOR))
  .replace("__WASH_REST__", f(1 - WASH_FLOOR))
  .replace("__WASH_TOP__", f(WASH_TOP))
  .replace("__WASH_GROUND__", f(WASH_GROUND))
  .replace(/\s*\n\s*/g, "")
  .trim();

/** The amber a warm lit window is pushed to in the dark (a pale warm white reads cream once the night's grade has it): times its own colour, by how warm it is. */
export const WINDOW_AMBER: readonly [number, number, number] = [1.3, 0.85, 0.5];

/** What a film asks of the lit windows: their light's colour (linear rgb) and its gain; none in play (`townWindowLight` stays `(0,0,0,0)`, and the branch is off). */
export type WindowLight = {
  colour: readonly [number, number, number];
  gain: number;
  /** What every night glow that is not a lit window (a lens, a porch light, a harbour lamp, a boat's cabin, the light a lamp throws) is multiplied by; 1 when absent. */
  others?: number;
  /** The hour the night lights and the rooms are lit by, when it is not the scene's: a film may hold the sky at one hour and its lights at a later one. Absent, the scene's hour. */
  lightsHour?: number;
  /** How far a room seen through its windows (a shop, an office, a flat) takes the film's colour in place of its own warm glow, 0 to 1. Absent, 0. */
  rooms?: number;
  /** The share of the windows that are never lit in play (above shops and offices, a home's unlit ones) that the film lights in its colour, 0 to 1. Absent, 0. */
  darkWindows?: number;
  /**
   * How much of a storefront's light a scene keeps, 0 to 1: every glow with a unit's hours (the room behind its glass and its lit signs) and
   * every lit sign with none, a dark one lit by the scene as a shut unit is; at 0, the light a shop's window throws on the street is gone too
   * (`lampsLitBy`, and the pools of light on the sidewalk and the washes on the wall over a front: `poolCode`, `washCode`). Absent, 1.
   */
  shops?: number;
  /** The windows lit in play a scene keeps lit: those whose on-step is under this (`litKept` in `windowNight.ts`; a home's are 0 to 29). Absent, `ON_STEPS`: all. */
  litSteps?: number;
};

/** The uniform's four floats for what a scene keeps of the town's light: the storefronts' share and the on-steps of the lit windows kept; all kept (1, `ON_STEPS`) when it asks for nothing. */
export function keepLightUniform(w: WindowLight | undefined): [number, number, number, number] {
  return [w?.shops ?? 1, w?.litSteps ?? ON_STEPS, 0, 0];
}

/** The most windows or shop rooms a scene may light red by name. */
export const MAX_FORCED = 4;
/**
 * The on-steps a scene keeps at a window `d` metres from the middle of its circle (of `radius`, none at 0), `steps` past it: every
 * one of a home's inside, the scene's past it, a smooth step between over the circle's last `KEEP_TAPER` (`shaders/townWindowLight.wgsl`).
 */
export function keptSteps(d: number, radius: number, steps: number): number {
  if (!(radius > 0)) return steps;
  const t = Math.min(1, Math.max(0, (d - (radius - KEEP_TAPER)) / KEEP_TAPER));
  const u = t * t * (3 - 2 * t);
  return LIT_SPREAD + (steps - LIT_SPREAD) * u;
}

/**
 * A place a scene lights red by name, as a box in its front's own frame: the front's origin (x, z), its along axis (`tx`, `tz`) and its way
 * out (`nx`, `nz`), both unit vectors; the stations along it (`s0`, `s1`) and the heights (`y0`, `y1`) the window or the glass spans; how
 * far in it reaches (`depth`: a window's backing, or a shop's room), and `FORCED_OUT` out; and whether it is a room behind glass (`room`)
 * or a window.
 */
export type ForcedBox = {
  readonly ox: number;
  readonly oz: number;
  readonly tx: number;
  readonly tz: number;
  readonly nx: number;
  readonly nz: number;
  readonly s0: number;
  readonly s1: number;
  readonly y0: number;
  readonly y1: number;
  readonly depth: number;
  readonly room: boolean;
};

/** Whether a point is in a named place's box, as the shader tells it (`shaders/townForcedRed.wgsl`). */
export function inForced(p: ForcedBox, x: number, y: number, z: number): boolean {
  const dx = x - p.ox;
  const dz = z - p.oz;
  const s = dx * p.tx + dz * p.tz;
  const inward = -(dx * p.nx + dz * p.nz);
  return s >= p.s0 && s <= p.s1 && y >= p.y0 && y <= p.y1 && inward >= -FORCED_OUT && inward <= p.depth;
}

/**
 * What a scene keeps of the town's light where it is seen from (the cold open's opening, `game/coldOpen/coldWorld.ts`): a circle (its middle
 * and radius) inside which every window lit in play stays lit and the never-lit windows the film lights keep their share `darkInside`,
 * falling over its last `KEEP_TAPER` to its thinning past it: the lit windows whose on-step is under `litSteps`, and the never-lit windows'
 * share `darkOutside`; and up to `MAX_FORCED` places lit red whatever they are (`ForcedBox`).
 */
export type SceneKeep = {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly litSteps: number;
  readonly darkInside: number;
  readonly darkOutside: number;
  readonly forced: readonly ForcedBox[];
};

/** Writes a scene's keep into the uniforms, in place: the on-steps, the circle and its dark share, the dark share past it, and the places lit red (the rest off). */
export function writeSceneKeep(ready: TownReady, k: SceneKeep): void {
  ready.townKeep[1] = k.litSteps;
  const at = ready.townKeepAt;
  at[0] = k.x;
  at[1] = k.z;
  at[2] = k.radius;
  at[3] = k.darkInside;
  ready.townOtherLight[3] = k.darkOutside;
  for (let i = 0; i < MAX_FORCED; i++) {
    const p = k.forced[i];
    const a = ready[`townForceA${i}`] as number[];
    const b = ready[`townForceB${i}`] as number[];
    const c = ready[`townForceC${i}`] as number[];
    a[0] = p?.ox ?? 0;
    a[1] = p?.oz ?? 0;
    a[2] = p?.tx ?? 0;
    a[3] = p?.tz ?? 0;
    b[0] = p?.s0 ?? 0;
    b[1] = p?.s1 ?? 0;
    b[2] = p?.y0 ?? 0;
    b[3] = p?.y1 ?? 0;
    c[0] = p?.nx ?? 0;
    c[1] = p?.nz ?? 0;
    c[2] = p?.depth ?? 0;
    c[3] = p === undefined ? 0 : p.room ? 2 : 1;
  }
}

/** The lamps whose light a scene lit by `w` throws: none where its other night lights are out (`others` 0), none of a shop's window light where the storefronts are dark (`shops` 0); else all of them, as given. */
export function lampsLitBy(lamps: readonly Lamp[], w: WindowLight | undefined): readonly Lamp[] {
  if (w?.others === 0) return [];
  if (w?.shops === 0) return lamps.filter((l) => l.hours === undefined);
  return lamps;
}

/**
 * A house washed whole in a light of its own, as the material is told it: its box (its middle, its along axis as a unit vector, its half
 * extents along and across it, and the heights it runs between), the light's colour (linear), the gain its walls and roof are lit at, and
 * the gain its windows glow at (`shaders/townHomeWash.wgsl`).
 */
export type HomeWash = {
  readonly cx: number;
  readonly cz: number;
  readonly tx: number;
  readonly tz: number;
  readonly halfT: number;
  readonly halfN: number;
  readonly y0: number;
  readonly y1: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly walls: number;
  readonly windows: number;
};

/** How much a gain must move before the wash is written again: under it, a frame tells the materials nothing. */
const WASH_STEP = 0.002;

/** Writes a wash into the uniforms (none: its gain 0, off); whether anything moved, so the materials need telling. */
export function writeWash(ready: TownReady, w: HomeWash | null): boolean {
  const a = ready.townWashA;
  const b = ready.townWashB;
  const c = ready.townWashC;
  const d = ready.townWashD;
  if (w === null) {
    if (c[3] === 0 && d[0] === 0) return false;
    c[3] = 0;
    d[0] = 0;
    return true;
  }
  const same =
    a[0] === w.cx && a[1] === w.cz && a[2] === w.tx && a[3] === w.tz && b[0] === w.halfT && b[1] === w.halfN && b[2] === w.y0 && b[3] === w.y1 &&
    c[0] === w.r && c[1] === w.g && c[2] === w.b && Math.abs((c[3] as number) - w.walls) < WASH_STEP && Math.abs((d[0] as number) - w.windows) < WASH_STEP && (c[3] as number) > 0 === w.walls > 0;
  if (same) return false;
  // In place: the material's own arrays.
  a[0] = w.cx;
  a[1] = w.cz;
  a[2] = w.tx;
  a[3] = w.tz;
  b[0] = w.halfT;
  b[1] = w.halfN;
  b[2] = w.y0;
  b[3] = w.y1;
  c[0] = w.r;
  c[1] = w.g;
  c[2] = w.b;
  c[3] = w.walls;
  d[0] = w.windows;
  return true;
}

/** The uniform's four floats for a window light: its colour and gain, or all 0 for none. */
export function windowLightUniform(w: WindowLight | undefined): [number, number, number, number] {
  return w === undefined ? [0, 0, 0, 0] : [w.colour[0], w.colour[1], w.colour[2], w.gain];
}

/** The uniform's four floats: the other night lights' gain, 1 (every glow as it is) when a film asks for nothing; then the hour the night lights are lit by, 0 (the scene's) when a film gives none. The night decode reads it only while the film's window gain is on. */
export function otherLightUniform(w: WindowLight | undefined): [number, number, number, number] {
  return [w?.others ?? 1, w?.lightsHour ?? 0, w?.rooms ?? 0, w?.darkWindows ?? 0];
}

/**
 * **A room's night gain.** A glow is shown at about 0.86 of its colour at night against 1 or more by day (`look.ts`, `litGainAt` against the grade's exposure), so a room whose lights are as bright
 * as the day's reads dim from the street at night: the room of a unit that is open takes its glow `1 + ROOM_NIGHT_GAIN` times as bright in the dark, by how dark it is (`material.townDay`), and a
 * shut room none of it (its share is 0). But the gain keeps the bake's depth and does not flatten it: the baked light is first raised to `ROOM_CONTRAST` about `ROOM_REF` (the bright floor under a
 * pendant rises, the dim corner beside it falls), and the fill below is for what the bake leaves unlit. Set by eye and by measure (the bar of the downtown's front street from 3 m, at 22:00: in each
 * lit glass box the 90th percentile of luminance is 2 times the 10th or more, the mean 95 or more, red over blue 1.25 or more).
 */
export const ROOM_NIGHT_GAIN = 5.0;
/** The power an open room's baked light is raised to in the dark, so that the bake's own depth is kept when the gain lifts it: 1 leaves it as it was. */
export const ROOM_CONTRAST = 3.6;
/** The tint the power leaves as it is (a surface at it keeps its light; brighter ones rise and dimmer ones fall) and the most it raises one to. */
export const ROOM_REF = 0.3;
export const ROOM_PEAK = 2.0;
/** The amber an open room's light takes in the dark, beside the colour its bake gave it (the bake's pale lights read pink and cold once the night's grade has them): its luminance is the gain's. */
export const ROOM_AMBER: readonly [number, number, number] = [2.0, 0.72, 0.16];
/** The warm fill a surface of an open room has in the dark where the bake leaves it unlit, in glow units (the light of the room's other lamps and the bounce of its walls that the bake's few lights miss), times how open the unit is. */
export const ROOM_FILL: readonly [number, number, number] = [0.28, 0.112, 0.028];
/** How much of the fill a surface the bake lights gives up (all of it, 1, where the bake's light is a tenth of a glow or more): the lit places keep their own depth and only the dark ones are filled. */
export const ROOM_FILL_YIELD = 1.0;
/** The fill is not flat: it is light and shade of the room's own, a soft mottle over a metre or so, `ROOM_MOTTLE[0]` of it at the darkest and that plus `ROOM_MOTTLE[1]` at the brightest (the mean is about 1), so that a wall the bake leaves unlit has depth and not a flat tone. */
export const ROOM_MOTTLE: readonly [number, number] = [0.05, 1.9];

/** The glow's multiplier on a room's surfaces, as the shader works it out: the unit's share (0 shut to 1 open) times the night's gain by how much of the day there is (`townDay`, 1 by day). */
export function roomGlowGain(share: number, day: number): number {
  return share * (1 + ROOM_NIGHT_GAIN * (1 - day));
}

/**
 * The statements that leave `nsh` (0 to 1: how lit a night code is at the hour) for the night code the expression `code` holds: `nightShare` of `hours.ts`, from the same constants. A
 * lamp's lens, a lit window and a festoon's bulb are decoded by it.
 */
export function nightShareCode(code: string): string {
  return [
    `let nk=${code}-${f(NIGHT_BASE)};let non=floor(nk/${f(OFF_STEPS)});let noff=nk-non*${f(OFF_STEPS)};let nh=select(material.townHour,material.townOtherLight.y,material.townWindowLight.w>0.0&&material.townOtherLight.y>0.0);`,
    `let nt=select(nh+${f(HOURS_PER_DAY)},nh,nh>=12.0);`,
    `let non_t=${f(DUSK_HOUR - NIGHT_LEAD_HOURS)}+non*${f(ON_STEP_HOURS)};`,
    `let noff_t=select(${f(OFF_FIRST_HOUR)}+noff*${f(OFF_STEP_HOURS)},${f(DAWN_HOUR + HOURS_PER_DAY)},noff>${f(UNTIL_DAWN - 0.5)});`,
    `let nin=(nt>=non_t)&&(nt<noff_t);let nd=min(abs(nt-non_t),abs(nt-noff_t));`,
    `let nsh=clamp(0.5+select(-nd,nd,nin)/${f(2 * NIGHT_FADE_HOURS)},0.0,1.0)*select(0.0,1.0,noff_t>non_t);`,
  ].join("");
}

/**
 * **A lit board.** A fascia or a blade of an open unit is lit as if by gooseneck lamps over it: not its colour glowing (a dark ground times a glow is dark), but a warm light times the board's own
 * albedo (the ground and the lettering as the atlas paints them, with the few percent that black paint still returns), strongest along the top and falling to the foot of the board by `BOARD_FALL`
 * (the vertex's `t`, 0 at the top edge to 1 at the foot, `MeshBuilder.polyUv`). Added as a glow, so the night's grade keeps it as bright as it is. The gain is low enough that a board keeps its own paint
 * (a red ground stays red and a dark one dark, with the lettering light against it: ground 150 or under in luminance, the lettering 1.6 times it either way round) and does not clip to a pale slab.
 */
export const BOARD_COLOUR: readonly [number, number, number] = [1, 0.74, 0.42];
export const BOARD_GAIN = 1.5;
export const BOARD_FALL = 0.6;
export const BOARD_FLOOR = 0.035;
/** What a shut unit's sign hands back to the scene at night (of the glow it has by day): next to nothing, so a shut neon or board is dark glass and paint and never a dim light. */
export const SIGN_SHUT_NIGHT = 0.05;

/**
 * The share a unit's hours code `code` (an expression) gives at the hour: the arithmetic of `openShare`, as WGSL statements that leave `hsh` (the distance to the nearer edge of the hours,
 * which side of it the hour is on, a ramp over `FADE_HOURS` either side). Code `ALWAYS_CODE` is always 1.
 */
function hoursShareCode(code: string): string {
  return [
    `var hsh=1.0;if(${code}<${f(ALWAYS_CODE - 0.5)}){`,
    `let hk=${code}-${f(CODE_BASE)};let ho=floor(hk/${f(CODE_STRIDE)});let hz=hk-ho*${f(CODE_STRIDE)};let hh=select(material.townHour,material.townOtherLight.y,material.townWindowLight.w>0.0&&material.townOtherLight.y>0.0);`,
    "let hin=select((hh>=ho)||(hh<hz),(hh>=ho)&&(hh<hz),ho<hz);",
    `let h1=abs(hh-ho);let h2=abs(hh-hz);let hd=min(min(h1,${f(HOURS_PER_DAY)}-h1),min(h2,${f(HOURS_PER_DAY)}-h2));`,
    `hsh=clamp(0.5+select(-hd,hd,hin)/${f(2 * FADE_HOURS)},0.0,1.0);}`,
  ].join("");
}

/**
 * A room's hours (`hours.ts`): a layered vertex whose spare float 10 is over a half carries its unit's hours code. The glow is kept by how
 * open the unit is at the hour, and the rest of it is lit by the scene (`SHUT_LIGHT`) (`material.townHour`): the arithmetic of `openShare`, written from `hours.ts`'s own constants.
 * A room's glow is also lifted at night (`ROOM_NIGHT_GAIN`). A lit sign's (`sign`: the flat vertices of the sign layer) has a band of its own above the night codes
 * (`SIGN_NIGHT_BASE`): the unit's hours, in the dark alone, and by day the face is the unlit sign it always was (what is handed back to the scene is all of it, not `SHUT_LIGHT`'s share).
 */
export function hoursCodeFor(sign: boolean): string {
  const z = sign ? "hzc" : "tsWearV.z";
  return [
    `if(${sign ? "" : "tsLayer>=0&&"}tsWearV.z>0.5){`,
    ...(sign ? [`var hzc=tsWearV.z;var hgate=1.0;var hband=0.0;if(hzc>${f(SIGN_NIGHT_BASE - 0.5)}){hzc=(hzc-${f(SIGN_NIGHT_BASE)})*${f(1 / SIGN_NIGHT_STRIDE)};hgate=1.0-material.townDay;hband=1.0;}`] : []),
    // A night code (a lamp's lens, a lit window, a porch light): `nightShare` of `hours.ts`. With the share at 0 the surface is what the scene lights, with
    // none of its own glow; a lens (a glow of 1 or more) is then dull grey glass, its colour kept for the night. A film's window light (`WINDOW_LIGHT_CODE`) may
    // put a window or a lens out (`nlit` 0), and its glass is then dull as at an hour it is off.
    `if(${z}>${f(NIGHT_BASE - 0.5)}){`,
    nightShareCode(z),
    "let nown=townGlowC;townGlowC=nown*nsh;var nlit=nsh;",
    // A lit window (a glow of `WINDOW_GLOW_MAX` or less) that is warm is pushed to amber (`WINDOW_AMBER`) by how warm it is; a cool one (a television's blue, a cool white) is left as it is.
    `if(tsSurf.w>0.001&&tsSurf.w<=${f(WINDOW_GLOW_MAX)}){let wwm=clamp((townGlowC.r-townGlowC.b)/(townGlowC.r+townGlowC.b+0.001)*3.0,0.0,1.0);townGlowC=townGlowC*mix(vec3<f32>(1.0,1.0,1.0),vec3<f32>(${WINDOW_AMBER.map(f).join(",")}),wwm);}`,
    WINDOW_LIGHT_CODE,
    "let nbase=nown/max(tsSurf.w,1.0);",
    "let ndull=mix(nbase,vec3<f32>(dot(nbase,vec3<f32>(0.2126,0.7152,0.0722))*0.6),step(1.0,tsSurf.w));",
    "baseColor=baseColor+ndull*(1.0-nlit);",
    "}else{",
    hoursShareCode(z),
    // A scene's dark storefronts (`WindowLight.shops`): the unit's glow kept only by its share, the rest of it lit by the scene as a shut unit's is.
    "hsh=hsh*material.townKeep.x;",
    ...(sign
      ? [
          // A board in the night band, or a lit box sign (a glow of 0.9 to 1.5) in the dark, is lit by lamps over it (not a tube: those are 2.1): the board's albedo times a warm light that is strongest along its top.
          `hsh=hsh*hgate;let hown=townGlowC;let hboard=select(0.0,1.0,(hband>0.5||(tsSurf.w>0.9&&material.townDay<0.5))&&tsSurf.w<1.5);`,
          `townGlowC=mix(hown,(tsBase0+vec3<f32>(${f(BOARD_FLOOR)}))*vec3<f32>(${BOARD_COLOUR.map(f).join(",")})*(${f(BOARD_GAIN)}*(1.0-${f(BOARD_FALL)}*clamp(tsWearV.x,0.0,1.0))),hboard)*hsh;`,
          `baseColor=baseColor+hown*mix(vec3<f32>(${f(SIGN_SHUT_NIGHT)}),vec3<f32>(1.0,1.0,1.0),material.townDay)*(1.0-hsh);`,
        ]
      : [`let hown=townGlowC;let hcon=mix(hown,min(vec3<f32>(${f(ROOM_PEAK)}),${f(ROOM_REF)}*pow(max(hown,vec3<f32>(0.0))/${f(ROOM_REF)},vec3<f32>(${f(ROOM_CONTRAST)}))),1.0-material.townDay);townGlowC=hcon*hsh*(1.0+${f(ROOM_NIGHT_GAIN)}*(1.0-material.townDay))*mix(vec3<f32>(1.0,1.0,1.0),vec3<f32>(${ROOM_AMBER.map(f).join(",")}),1.0-material.townDay)+vec3<f32>(${ROOM_FILL.map(f).join(",")})*(hsh*(1.0-material.townDay)*step(0.001,tsSurf.w)*(1.0-${f(ROOM_FILL_YIELD)}*smoothstep(0.004,0.1,dot(hown,vec3<f32>(0.2126,0.7152,0.0722))))*(${f(ROOM_MOTTLE[0])}+${f(ROOM_MOTTLE[1])}*smoothstep(0.3,0.7,townValue(input.worldPos.xyz*vec3<f32>(0.75,1.1,0.75)))));${ROOM_LIGHT_CODE}baseColor=baseColor+hown*vec3<f32>(${SHUT_LIGHT.map(f).join(",")})*(1.0-hsh);`]),
    "}",
    "}",
    // A lit sign with no unit's hours glows at every hour: a scene's dark storefronts darken it by the same share, its face lit by the scene.
    sign ? `else{let kown=townGlowC;townGlowC=kown*material.townKeep.x;baseColor=baseColor+kown*vec3<f32>(${SHUT_LIGHT.map(f).join(",")})*(1.0-material.townKeep.x);}` : "",
  ].join("");
}

/** The hours decode of the layered surfaces (a lit sign's, on the flat vertices of the sign layer, is `hoursCodeFor(true)`). */
export const HOURS_CODE = hoursCodeFor(false);

/**
 * The light of the nearest lamps (`lampLight.ts`), added to the glow of a layered surface: for each lamp in the list, the surface's own colour times the
 * lamp's colour and strength times a falloff (full out to `LAMP_FULL` of the range, then smooth to nothing at the range) times how much the surface faces
 * the lamp (a soft wrap, so a wall just past square is not black). The lamps are a list of uniforms (`lampP0`..: position and range, `lampC0`..: colour and strength) read into
 * private arrays only when there is a lamp (`townLamps`), so the day pays nothing. The glow is added before the fog, as the other glows are; the exposure
 * follows the sky into the dark, so `LAMP_GAIN` was set by looking at the town at night.
 */
export const LAMP_FULL = 0.25;
export const LAMP_GAIN = 1.2;
export const LAMP_WRAP = 0.3;
/**
 * **The pool under a lamp.** The lamps' light on the ground is each lamp's range-long fall-off times the ground's own colour, and the street's ground is dark (asphalt returns about a tenth of what falls on it) while the
 * lamps of a street overlap (a pole every 40 m, a quay lamp every 33 m, each throwing 22 to 24 m from 9 or 10 m up), so what they gave a roadway was an even, faint lift with no pool under any lamp: a lit pole read as a
 * head and no light. A lamp over the ground also throws a pool of its own, on ground that faces up and lies under it: `LAMP_POOL_REACH` of its range out from its foot (9.6 m for a street lamp), full under it and gone smoothly
 * at the edge, in its colour and strength, and on the ground's colour lifted by `LAMP_POOL_LIFT` (a pool on dark asphalt is still a pool). Added to the same glow, so the night's grade keeps it, and only for the lamps in the
 * list, in range.
 */
export const LAMP_POOL_REACH = 0.4;
export const LAMP_POOL_LIFT = 0.16;
export const LAMP_POOL_GAIN = 2;
/** How much of a lamp's pool lies `horizontal` metres from its foot, 0 to 1: the shader's own arithmetic. */
export function lampPoolShare(horizontal: number, range: number): number {
  const reach = range * LAMP_POOL_REACH;
  if (!(horizontal < reach)) return 0;
  const t = 1 - horizontal / reach;
  return t * t * (3 - 2 * t);
}
/**
 * **What a lamp on a pole does on a wall.** A street lamp hangs 9 to 12 m up and throws down: it lights the ground under it and the wall near it and low, and what it gives a wall falls off along the street and up the wall.
 * The range-long fall-off alone lit both walls of a cross street to their tops for 40 m, brighter than the same brick in shade at noon. A lamp that is on a pole (`LAMP_POLE_FROM` to `LAMP_POLE_TO` m of range, which are the
 * street, quay and pier lamps, the yards' posts and the harbour's lights, and not a porch light, a float's or a cabin's) throws a downward lobe: on a surface that does not face up, its term is multiplied by the
 * share of the way down from the horizontal that the surface lies from the lens (`ld.y` over the distance), to the power `LAMP_DOWN_POWER`, times `LAMP_WALL_GAIN`. A wall at the lamp's own height or above it is lit by nothing, and the ground, which
 * faces up, takes no lobe at all (the share is blended by `1 - N.y`), so what the ground gets is as it was (`lampDownShare` is the pure form).
 */
export const LAMP_DOWN_POWER = 5;
/** What the lobe is multiplied by on a wall (1 on the ground): a lamp lights the lower wall near it only faintly (the unlit wall's own night level is already about half its noon shade). */
export const LAMP_WALL_GAIN = 0.25;
export const LAMP_POLE_FROM = 10;
export const LAMP_POLE_TO = 16;
/** The shader's smoothstep, pure. */
const smoothstep01 = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** The range-long fall-off of a lamp's light at `distance` m: full to `LAMP_FULL` of the range, then smooth to nothing at it. */
export function lampFall(distance: number, range: number): number {
  return 1 - smoothstep01(range * LAMP_FULL, range, distance);
}
/** How much a surface whose normal makes `facing` (the cosine of the angle to the direction to the lamp, -1 to 1) takes of a lamp: the soft wrap, squared. */
export function lampWrapShare(facing: number): number {
  const w = Math.min(1, Math.max(0, (facing + LAMP_WRAP) / (1 + LAMP_WRAP)));
  return w * w;
}
/**
 * The lobe of a lamp on a pole, 0 to 1, for a surface `elevation` below the lens (the sine of its angle under the horizontal, `ld.y / distance`, 0 where level or above and 1 straight below) whose normal's
 * height is `normalY`, for a lamp of `range` m: 1 for the ground (`normalY` 1) and for a lamp that is not on a pole.
 */
export function lampDownShare(elevation: number, normalY: number, range: number): number {
  const pole = smoothstep01(LAMP_POLE_FROM, LAMP_POLE_TO, range);
  const wall = 1 - Math.min(1, Math.max(0, normalY));
  const e = Math.min(1, Math.max(0, elevation));
  return 1 + ((e ** LAMP_DOWN_POWER) * LAMP_WALL_GAIN - 1) * pole * wall;
}
/**
 * **A pale ground under a lamp is lit and not blown.** The ground's lamp light is its own colour times the lamps' (and the pool lifts a dark ground by `LAMP_POOL_LIFT`), so asphalt gets a pool and a pale concrete apron, five times as
 * bright a colour, got five times the light and went white under the quay's lamps. The ground's lamp light is a soft shoulder in luminance, which the colour is scaled by (the lamp's hue is kept): the identity up to
 * `LAMP_SHOULDER_KNEE` (what a roadway's pool reaches), then bending to an asymptote `LAMP_SHOULDER_SPAN` above it. On a surface that faces up only (blended by `N.y`); a wall takes none.
 */
export const LAMP_SHOULDER_KNEE = 0.28;
export const LAMP_SHOULDER_SPAN = 0.16;
export function lampGroundShoulder(luminance: number): number {
  if (luminance <= LAMP_SHOULDER_KNEE) return luminance;
  const over = luminance - LAMP_SHOULDER_KNEE;
  return LAMP_SHOULDER_KNEE + over / (1 + over / LAMP_SHOULDER_SPAN);
}
export const LAMP_CODE = [
  "if(material.townLamps>0.5&&tsLayer>=0){",
  `var tsLP:array<vec4<f32>,${MAX_LAMPS}>;var tsLC:array<vec4<f32>,${MAX_LAMPS}>;`,
  ...Array.from({ length: MAX_LAMPS }, (_, i) => `tsLP[${i}]=material.lampP${i};tsLC[${i}]=material.lampC${i};`),
  "var tsLamp=vec3<f32>(0.0);var tsPool=vec3<f32>(0.0);",
  `let tsLwall=1.0-clamp(N.y,0.0,1.0);`,
  "for(var li:i32=0;li<i32(material.townLamps+0.5);li=li+1){",
  "let lp=tsLP[li];let lc=tsLC[li];let ld=lp.xyz-input.worldPos;let lr=length(ld);",
  "if(lr<lp.w){",
  `let lq=clamp((lr-lp.w*${f(LAMP_FULL)})/(lp.w*${f(1 - LAMP_FULL)}),0.0,1.0);let lf=1.0-lq*lq*(3.0-2.0*lq);`,
  `let lw=clamp((dot(N,ld/max(lr,0.001))+${f(LAMP_WRAP)})/${f(1 + LAMP_WRAP)},0.0,1.0);`,
  // A lamp on a pole throws down: a wall is lit by the share of the way down it lies from the lens, to a power; the ground is not touched.
  `let lpt=clamp((lp.w-${f(LAMP_POLE_FROM)})/${f(LAMP_POLE_TO - LAMP_POLE_FROM)},0.0,1.0);let tsLelev=clamp(ld.y/max(lr,0.001),0.0,1.0);`,
  `let tsLdown=1.0+(pow(max(tsLelev,0.0001),${f(LAMP_DOWN_POWER)})*${f(LAMP_WALL_GAIN)}-1.0)*(lpt*lpt*(3.0-2.0*lpt))*tsLwall;`,
  `tsLamp=tsLamp+lc.rgb*(lc.w*lf*lw*lw*tsLdown);`,
  // The pool: on ground that faces up, under a lamp that hangs over it, out from its foot by a share of its range.
  `let lh=length(ld.xz);let lpr=lp.w*${f(LAMP_POOL_REACH)};`,
  `if(lh<lpr&&ld.y>0.5){let lt=1.0-lh/lpr;tsPool=tsPool+lc.rgb*(lc.w*lt*lt*(3.0-2.0*lt)*clamp(N.y,0.0,1.0));}}`,
  "}",
  // The ground's lamp light takes a soft shoulder in luminance, its hue kept; a wall takes none.
  `var tsLgl=tsBase0*tsLamp*${f(LAMP_GAIN)}+(tsBase0+vec3<f32>(${f(LAMP_POOL_LIFT)}))*tsPool*${f(LAMP_POOL_GAIN)};`,
  `let tsLgn=max(dot(tsLgl,vec3<f32>(0.2126,0.7152,0.0722)),0.00001);let tsLov=max(tsLgn-${f(LAMP_SHOULDER_KNEE)},0.0);`,
  `tsLgl=tsLgl*mix(1.0,(tsLgn-tsLov+tsLov/(1.0+tsLov/${f(LAMP_SHOULDER_SPAN)}))/tsLgn,clamp(N.y,0.0,1.0));`,
  "townGlowC=townGlowC+tsLgl;",
  "}",
].join("");


/**
 * The player's flashlight, added to what a room's surfaces and the hand are lit by (the materials that have `night`: the rooms' and the hand's, never the
 * street's). A room's colour is its own light (a glow), so the scene's lamp, which lights only what is not glowing, did not reach it: a dark shut cafe
 * stayed dark under the torch. This adds the beam to the glow, from the surface's own colour (`tsBase0`), as the town's lamps are (`LAMP_CODE`): inside
 * the cone (`flashD`: the torch's axis, and the cosine of its half angle at its edge, eased over the inner third), out to a range (`flashP`.w) with a
 * falloff, times how much the surface faces the lens (a soft wrap). A second, short term is the spill round the lens itself (the glove and the sleeve are
 * lit by the torch they hold): a point's light that is gone by `FLASH_SPILL` metres. Nothing is read or computed while the torch is off (`flashC`.w is 0).
 */
export const FLASH_SPILL = 0.9;
export const FLASH_GAIN = 1.2;
export const FLASH_CODE = [
  "if(material.flashC.w>0.001&&tsLayer>=0){",
  "let fd=material.flashP.xyz-input.worldPos;let fr=length(fd);let fl=fd/max(fr,0.001);",
  "let fw=clamp((dot(N,fl)+0.3)/1.3,0.0,1.0);",
  "let fcos=dot(-fl,material.flashD.xyz);",
  "let fcone=smoothstep(material.flashD.w,mix(material.flashD.w,1.0,0.35),fcos);",
  "let frange=1.0-smoothstep(material.flashP.w*0.3,material.flashP.w,fr);",
  `let fbeam=fcone*frange*fw*fw/(1.0+fr*fr*0.05);`,
  `let fspill=(1.0-smoothstep(0.12,${f(FLASH_SPILL)},fr))*fw*0.08;`,
  `townGlowC=townGlowC+tsBase0*material.flashC.rgb*(material.flashC.w*(fbeam+fspill)*${f(FLASH_GAIN)});`,
  "}",
].join("");

/** The observation angle's power: the return is this power of the cosine between the ways to the lamp and to the eye (12 degrees off keeps about half, 3 degrees all but all of it). */
export const RETRO_OBS_POWER = 24;
/** How far a retroreflector's return reaches, metres: gone smoothly by here (the roadside's near level reaches 250 m). */
export const RETRO_FAR = 400;
/** The share of the return left by full day, when the day's light is on the face. */
export const RETRO_DAY = 0.15;
/** A retroreflector lit by the player's lamp as WGSL (`shaders/townRetro.wgsl`, comments stripped, its numbers filled in), spliced into every surface after the lamps' light; off (and not run) while `retroC.w` is 0. */
export const RETRO_CODE = retroSource
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace("__RETRO_FROM__", f(RETRO_BASE - 0.1))
  .replace("__RETRO_BASE__", f(RETRO_BASE))
  .replace("__RETRO_SPAN__", f(RETRO_SPAN))
  .replace("__RETRO_OBS_POWER__", f(RETRO_OBS_POWER))
  .replaceAll("__RETRO_FAR__", f(RETRO_FAR))
  .replace("__RETRO_DAY__", f(RETRO_DAY))
  .replace(/\s*\n\s*/g, "")
  .trim();

/**
 * The sky a textured pixel sees (`skyShade.ts`): its corner's two codes, the height over the ground and the depth under the roof, each eased from
 * its shade to 1 over its reach, and their product kept in `townSky`. A code of 0 is none. The first shares its float with a room's hours
 * (`HOURS_CODE`): it is under a half, and an hours' code is 1 or more. The flat ground's material (`ranked`) carries its depth rank where the
 * second code would be, and reads the first alone.
 */
function skyCode(ranked: boolean): string {
  const ramp = (has: string, code: string, base: number, reach: number, shade: number): string =>
    `if(${has}){let tsT=clamp((${code}-${f(base)})/${f(reach)},0.0,1.0);tsSk=tsSk*mix(${f(shade)},1.0,tsT*tsT*(3.0-2.0*tsT));}`;
  const foot = ramp(`tsWearV.z>${(0.25 * FOOT_UNIT).toExponential(4)}&&tsWearV.z<0.5`, `tsWearV.z*${f(1 / FOOT_UNIT)}`, FOOT_CODE, FOOT_REACH, FOOT_SHADE);
  const eave = ramp("tsWearV.w>0.25", "tsWearV.w", EAVE_CODE, EAVE_REACH, EAVE_SHADE);
  // A nook (`NOOK_CODE`, a negative second code): the share of the light it takes, the sky's and the sun's alike.
  const nook = `if(tsWearV.w<${f(-(NOOK_CODE - 0.5))}){let tsK=clamp(-tsWearV.w-${f(NOOK_CODE)},0.0,1.0);tsSk=tsSk*tsK;townSun=tsK;}`;
  return `if(tsLayer>=0){var tsSk=1.0;${foot}${ranked ? "" : eave + nook}townSky=tsSk;}`;
}

/**
 * The WGSL at `CUSTOM_FRAGMENT_LIGHT`, inside the light loop after a light's diffuse term is added: the sky's fill (every light but the sun, which
 * is the directional one) is scaled by `townSky`. The sun's light is left whole (a wall's foot in the sun is lit by it), but in a nook, which
 * takes `townSun` of it (`skyShade.ts`, `NOOK_CODE`).
 */
export const TOWN_LIGHT_CODE =
  "{let tsLd=directDiffuse-townDd;if(u32(lights.lights[lightIndex].vLightData.w)!=1u){directDiffuse=townDd+tsLd*townSky;}else{directDiffuse=townDd+tsLd*townSun;}townDd=directDiffuse;}";

/**
 * A glow with no hours of its own is the day's: paper in a vacant shop's glass, an office's blinds, a sticker on a pane glow a little as daylight
 * comes through or falls on them, and nothing lights them at night. So such a glow is kept by how much day there is (`material.townDay`, 1 by day
 * and 0 at night: `look.ts`, `daylightAt`) and the rest of the surface is handed back to the scene's light, which at night is the dark and the lamps.
 * A scene's dark storefronts (`WindowLight.shops`, `townKeep.x`) darken it by the same share: 1 in play and the title film.
 */
export const DAY_GLOW_CODE =
  "if(tsSurf.w>0.001&&tsLayer>=0&&tsWearV.z<=0.5){baseColor=baseColor+tsBase0*clamp(tsSurf.w,0.0,1.0)*(1.0-material.townDay*material.townKeep.x);townGlowC=townGlowC*material.townDay*material.townKeep.x;}";

/**
 * How bright it is outside, 0 to 1, from what the air already knows: the mean of the air's far colour (`atmFarColour`: the dome's horizon, which follows the hour and the weather and is what a pane's
 * reflection reads too, `townAlphaCode`). Measured under the engine's sky: 0.03 at night (clear or not), 0.56 at clear noon, 0.40 under the game's own overcast, 0.28 in heavy rain, 0.43 at clear dusk and
 * 0.23 at its overcast dusk. 0 up to `ROOM_NIGHT_BELOW` and 1 from `ROOM_DAY_FROM`, smooth between; no clock of its own.
 */
export const ROOM_NIGHT_BELOW = 0.045;
export const ROOM_DAY_FROM = 0.55;
/** The WGSL that mixes a room's night colour with its day colour by that: the ratios are the two floats a textured corner of a room leaves unused (red in the second wear's kind, blue in the rank), as 2 + the ratio; green is read between them. */
export const ROOM_NIGHT_CODE = [
  `if(tsWearV.w>${(NIGHT_BIAS - 0.01).toFixed(2)}){`,
  `var tsOut=clamp((dot(${FRAME_BLOCK}.atmFarColour,vec3<f32>(0.3333))-${ROOM_NIGHT_BELOW.toFixed(3)})/${(ROOM_DAY_FROM - ROOM_NIGHT_BELOW).toFixed(3)},0.0,1.0);`,
  "tsOut=tsOut*tsOut*(3.0-2.0*tsOut);",
  `let tsRr=tsWearV.y-${NIGHT_BIAS.toFixed(1)};let tsRb=tsWearV.w-${NIGHT_BIAS.toFixed(1)};`,
  "baseColor=baseColor*mix(vec3<f32>(tsRr,sqrt(max(tsRr*tsRb,0.0)),tsRb),vec3<f32>(1.0,1.0,1.0),tsOut);",
  "}",
].join("");

/**
 * **No black holes in the road at night.** Oil, a patch of new asphalt, a puddle, a manhole's cover, a crack's seam and the dark under a car are darker marks laid on the roadway, each by day as dark as its cause makes
 * it (a soaked patch of the mud layer at 0.32 returns about a fortieth of what falls on it where the road returns a tenth). At night the road is lit by a faint moon and the lamps, and a mark a tenth of the road's own
 * brightness is a hole: nothing in the dark is that black but what is not there. So the flat ground's colour, in the dark, is lifted to `NIGHT_GROUND_FLOOR` in luminance (0.7 of the roadway's own mean, 0.125), on marks only (a vertex of a rank over the base: `tsWearV.w`, the depth rank of `RANK_CODE`: the roadway's own tiles are rank 0 and keep their dark, so the street does not go flat), by the
 * colour's own hue and by how dark it is (`material.townDay`, 1 by day: nothing changes then), with a limit on the gain so that a black is not given a hue it has not. Marks stay the darker for it, and no more than a
 * shade. The pure form is `nightGroundColour`.
 */
export const NIGHT_GROUND_FLOOR = 0.09;
export const NIGHT_GROUND_GAIN_MAX = 12;
export function nightGroundColour(rgb: readonly [number, number, number], day: number): [number, number, number] {
  const lum = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  const floor = NIGHT_GROUND_FLOOR * (1 - day);
  if (!(lum < floor)) return [rgb[0], rgb[1], rgb[2]];
  const k = Math.min(floor / Math.max(lum, 0.002), NIGHT_GROUND_GAIN_MAX);
  return [rgb[0] * k, rgb[1] * k, rgb[2] * k];
}
const NIGHT_GROUND_CODE = `{let ngl=dot(baseColor,vec3<f32>(0.2126,0.7152,0.0722));let ngf=${f(NIGHT_GROUND_FLOOR)}*(1.0-material.townDay);if(tsWearV.w>0.5&&ngl<ngf){baseColor=baseColor*min(ngf/max(ngl,0.002),${f(NIGHT_GROUND_GAIN_MAX)});}}`;

/** The greatest tint a painted-siding wall has in the dark (a paint's own is 0.5 at the whitest, and the day keeps the station's lift of 1.95: at 1.15 its wall read 67 levels in the picture against 40 to 44 for a white house's; at 0.6 it reads as a white house's). */
export const NIGHT_PAINT_LIFT = 0.5;

/** The WGSL at `CUSTOM_FRAGMENT_UPDATE_DIFFUSE`: the surface, as the header says. */
export function townSurfaceCode(low: boolean, sign = false, ranked = false, set: LayerSet = TOWN_SET, night = set !== TOWN_SET): string {
  return [
    `let tsSurf=input.${TOWN_VARYING};`,
    `let tsWearV=input.${TOWN_WEAR_VARYING};`,
    "let tsLayer=i32(floor(tsSurf.x+0.5));",
    "let tsDx=dpdx(input.uv);let tsDy=dpdy(input.uv);let tsPx=dpdx(input.worldPos);let tsPy=dpdy(input.worldPos);",
    skyCode(ranked),
    "if(material.townReady>0.5&&tsLayer>=0){",
    "let tsInfo=townInfo[tsLayer];",
    "let tsCol=textureSampleGrad(townColor,townSmp,input.uv,tsLayer,tsDx,tsDy).rgb*tsInfo.z;",
    "let tsData=textureSampleGrad(townData,townSmp,input.uv,tsLayer,tsDx,tsDy);",
    "var tsN=vec2<f32>(tsData.x*2.0-1.0,tsData.y*2.0-1.0);",
    "var tsRough=tsData.z;var tsAo=clamp(tsData.w*2.0-1.0,0.0,1.0);",
    `var tsRgb=input.${TOWN_TINT_VARYING}.rgb*tsCol;`,
    // A tint over 1 on the painted-siding layer (the Coast Guard's station, white clapboard lifted by its tint so that it does not read blue-grey in the day's shade) is held to `NIGHT_PAINT_LIFT` in the dark: the lift answers the day's cold shade and at night it made the wall the brightest in the picture.
    ...(set === TOWN_SET ? [`if(tsLayer==${layerIndex("siding_painted")}){tsRgb=min(input.${TOWN_TINT_VARYING}.rgb,vec3<f32>(mix(${f(NIGHT_PAINT_LIFT)},99.0,material.townDay)))*tsCol;}`] : []),
    "var tsWm=0.0;",
    wearSlot("tsSurf.y", "tsSurf.z", low, "1"),
    wearSlot("tsWearV.x", "tsWearV.y", low, "2"),
    `tsN*=${f(NORMAL_STRENGTH)};`,
    "let tsNz=sqrt(max(1.0-dot(tsN,tsN),0.0));",
    "let tsDp2=cross(tsPy,N);let tsDp1=cross(N,tsPx);",
    "let tsT=tsDp2*tsDx.x+tsDp1*tsDy.x;let tsB=tsDp2*tsDx.y+tsDp1*tsDy.y;",
    "let tsInv=inverseSqrt(max(max(dot(tsT,tsT),dot(tsB,tsB)),1e-20));",
    "N=normalize(tsT*tsInv*tsN.x+tsB*tsInv*tsN.y+N*tsNz);",
    `baseColor=tsRgb*mix(1.0,tsAo,${f(AO_STRENGTH)});`,
    "roughness=clamp(tsRough,0.05,1.0);",
    // The flat ground's dark marks are not black holes at night.
    ...(ranked ? [NIGHT_GROUND_CODE] : []),
    // Bare metal is metal: sheet that is not rusted or painted over shines as the conductor it is, and the wear takes it away.
    ...(set.metal.length === 0 ? [] : [`if(${set.metal.map((i) => `tsLayer==${i}`).join("||")}){metallic=${f(METAL_AMOUNT)}*(1.0-clamp(tsWm*1.6,0.0,1.0));}`]),
    "}",
    // A designed room's colour at night rides with its colour by day (`NIGHT_RATIOS`): the room is mixed from the one to the other by how bright it is outside.
    ...(night ? [ROOM_NIGHT_CODE] : []),
    // The glow: the colour as it stands (flat or textured) lights itself by `tsSurf.w`, and the scene lights what is left.
    "let tsBase0=baseColor;",
    `if(tsSurf.w>0.001){townGlowC=baseColor*tsSurf.w;baseColor=baseColor*(1.0-clamp(tsSurf.w,0.0,1.0));${sign ? hoursCodeFor(true) : HOURS_CODE}}`,
    sign ? "" : DARK_WINDOWS_CODE,
    sign ? "" : FORCED_RED_CODE,
    DAY_GLOW_CODE,
    sign ? "" : BLIND_CODE,
    WIRE_CODE,
    sign ? "" : HOME_WASH_CODE,
    LAMP_CODE,
    RETRO_CODE,
    ...(night ? [FLASH_CODE] : []),
  ].join("");
}

/**
 * A sign's face: the lettering atlas read by the UV as given (v from the top), its colour times the tint, its alpha the atlas's (carried to the
 * alpha term in `townSignA`). Added to the surface code of the sign layer's material alone.
 */
const SIGN_CODE = "let tsSg=textureSample(townSign,townSignSmp,input.uv,0);baseColor=tsSg.rgb*input.vTownTint.rgb;townSignA=tsSg.a;";

/**
 * The colour of the film a pane lays over what is behind it, linear: a dark grey-blue, the tone of old glass with the day on it. Dark, so that
 * the dim back of a room goes into it and the lit front of the room still shows through; a pale film (0.1 and over) washed the whole window out to grey.
 */
export const GLASS_FILM: readonly [number, number, number] = [0.032, 0.038, 0.046];

/**
 * Glass, as the blended layer draws it. A pane reflects by direction: the eye's ray is turned off the pane's normal (the wall's, tilted a
 * little by the pane's own fixed turn, `Fx.tilt`, since old glass is never flat and no two panes reflect alike), and where it then points
 * above the horizon the pane shows the overcast sky (paler toward the horizon), where it points level or down it shows the dark, uneven
 * band of the street's far side. How much it reflects is a floor (the sky's a good deal more than the street's) plus Schlick's fresnel
 * from the eye, so a pane seen square-on from the sidewalk shows the lit room behind it, an upper window seen from the street is the sky's
 * pale grey-blue with the room faint behind it, and glass seen along its length is a mirror. Over that lies the grime: a band along the
 * bottom, the lower corners and streaks (`Fx.dirt`, `Fx.size`, the pane's own uv), different for each pane by its `Fx.seed`.
 *
 * A pane is not perfectly clear (`Fx.clear`, `GLASS_CLEAR` in `buildingKit.ts`): the share it keeps back is a film of the overcast day's
 * own grey (`GLASS_FILM`), which is what hides how bare a room is from the street.
 *
 * The result is the glass's colour and its alpha, which the blend lays over the room: `townGlassC` is the colour as it is (not premultiplied),
 * `townGlassA` how much of the picture it covers. The low tier skips the street's variation and the grime's streaks.
 */
/** How much of its film a pane keeps in the dark, 0 to 1 (1 by day: the day is as it was). */
export const GLASS_NIGHT_FILM = 0.35;

/**
 * A chain-link fence's mesh (`fenceGeometry.ts`, a sheet of seed `CHAIN_SEED`): two families of diagonal wires, `CHAIN_GAP` metres apart square
 * to their run and `CHAIN_WIRE` thick, from the sheet's own UV in metres (along the fence, and up). Each wire is filtered by the pixel's own width
 * (how far the UV runs across it), and where the gap between wires is under about two pixels the wires give way to what they cover on average, so the
 * mesh never shimmers as the player moves: up close it is wires and diamonds, further off a grey haze. The colour (the sheet's own, in the floats a
 * pane's size and tilt use: red, green, blue, then the share of the mesh's cover drawn) is lit by the sky's brightness at the hour, as a pane's film is.
 */

function chainLinkCode(): string {
  // a = (u + v) * k: one whole step from wire to wire of a family, square to its run CHAIN_GAP metres.
  const k = 1 / (CHAIN_GAP * Math.SQRT2);
  const hw = CHAIN_WIRE / 2 / CHAIN_GAP;
  const wire = (d: string, out: string): string => `let ${out}=mix(clamp(0.5+(${f(hw)}-${d})/tsCf,0.0,1.0),${f(2 * hw)},tsCfar);`;
  return [
    `if(tsSeed>${f(CHAIN_SEED - 0.5)}&&tsSeed<${f(CHAIN_SEED + 0.5)}){`,
    `let tsCa=(input.uv.x+input.uv.y)*${f(k)};let tsCb=(input.uv.x-input.uv.y)*${f(k)};`,
    `let tsCf=max((tsFw.x+tsFw.y)*${f(k)},0.00001);`,
    "let tsCfar=smoothstep(0.25,0.6,tsCf);",
    wire("(0.5-abs(fract(tsCa)-0.5))", "tsCwa"),
    wire("(0.5-abs(fract(tsCb)-0.5))", "tsCwb"),
    `let tsCday=dot(${FRAME_BLOCK}.atmFarColour,vec3<f32>(0.3333))/${f(NOON_SKY)};`,
    `townGlassC=input.${TOWN_WEAR_VARYING}.xyz*tsCday;townGlassA=1.0;`,
    `alpha=(1.0-(1.0-tsCwa)*(1.0-tsCwb))*input.${TOWN_WEAR_VARYING}.w;`,
    "}",
  ].join("");
}

/** How much of a contact's cover (`contactShade.ts`) is its tight core at the crease; the rest is the long tail. */
export const CONTACT_CORE = 0.25;

/**
 * How far to either side of a fallen panel's line the dark at a fence's foot is taken away (m: wider than any fence's ribbon, `FENCE_SHADE`, so two lots'
 * fences along one line lose theirs together), and the stretch along the fence, centred on the end of the panel's box, over which it comes back (m).
 */
export const FOOT_FADE_ACROSS = 1.2, FOOT_FADE_EASE = 0.3;
/** The angle a panel of fence lies at (`KNOCK_SHAPE` in `knocked.ts`): the dark at its foot is gone by then. */
const FOOT_FADE_REST = Math.PI / 2;

/**
 * How much of the dark at a fence's foot a moved thing takes away at a place on the ground, 0 to 1: nothing unless it is a panel of fence (`KnockMove.fence`),
 * then the share of its fall it has made (its lean over the angle it lies at), where the place is within `FOOT_FADE_ACROSS` of the panel's line and along
 * it inside the panel's box, eased out over `FOOT_FADE_EASE` about the box's end so that the posts the panel took with it lose theirs and the next panel's
 * begins by degrees. The fragment stage's own arithmetic (`fenceFadeCode`), for the tests.
 */
export function fenceFootFade(m: KnockMove, x: number, z: number): number {
  if (m.fence !== true) return 0;
  const px = x - m.x;
  const pz = z - m.z;
  const along = Math.abs(px * m.ux + pz * m.uz);
  const across = Math.abs(px * m.uz - pz * m.ux);
  if (across > FOOT_FADE_ACROSS) return 0;
  const inside = Math.min(1, Math.max(0, (m.hu + FOOT_FADE_EASE / 2 - along) / FOOT_FADE_EASE));
  return inside * Math.min(1, Math.max(0, Math.abs(m.angle) / FOOT_FADE_REST));
}

/**
 * The same in the fragment stage, for a pixel of a fence's ribbon: `tsCov` less what the fallen panels over it take (the most of them, where two boxes
 * meet). Read only while something is moved (`townKnocked`), and of those only the panels of fence (`knockD<i>.z`).
 */
function fenceFadeCode(): string {
  return [
    "if(material.townKnocked>0.5){var tsFf=0.0;",
    ...Array.from({ length: MAX_KNOCKED }, (_, i) =>
      [
        `if(material.townKnocked>${i}.5&&material.knockD${i}.z>0.5){`,
        `let tsKp=input.worldPos.xz-material.knockA${i}.xy;let tsKc=material.knockC${i};`,
        "let tsKl=abs(tsKp.x*tsKc.x+tsKp.y*tsKc.y);let tsKx=abs(tsKp.x*tsKc.y-tsKp.y*tsKc.x);",
        `tsFf=max(tsFf,clamp((tsKc.z+${f(FOOT_FADE_EASE / 2)}-tsKl)/${f(FOOT_FADE_EASE)},0.0,1.0)*step(tsKx,${f(FOOT_FADE_ACROSS)})*clamp(abs(material.knockB${i}.z)/${f(FOOT_FADE_REST)},0.0,1.0));}`,
      ].join(""),
    ),
    "tsCov=tsCov*(1.0-tsFf);}",
  ].join("");
}

/**
 * A contact's two forms that find their own distance (`contactShade.ts`): a box's sheet (`BOX_SEED`), from how far the pixel is from the thing's rounded
 * footprint, and a fence's ribbon (`FENCE_SEED`), from how far it is from the fence's line and from the nearest of its posts. Both take the contact's cover.
 * A fence's is taken away under a panel a car has felled (`fenceFadeCode`): the sheet is not the panel's and does not fall with it.
 */
function contactFormCode(): string {
  const cover = (v: string): string => `(${f(CONTACT_CORE)}*pow(${v},5.0)+${f(1 - CONTACT_CORE)}*${v}*${v})`;
  const w = `input.${TOWN_WEAR_VARYING}`;
  return [
    `townGlassC=vec3<f32>(${FOOT_COLOUR.map((c) => f(c)).join(",")});townGlassA=1.0;`,
    "let tsRe=max(tsDirt,0.004);var tsCov=0.0;",
    "if(tsSeed<3.4){",
    `let tsQ=abs(input.uv)-${w}.xy+vec2<f32>(${w}.z);`,
    `let tsV=clamp(1.0-(length(max(tsQ,vec2<f32>(0.0)))-${w}.z)/tsRe,0.0,1.0);tsCov=${cover("tsV")};`,
    "}else{",
    // Panels along the run, to metres: past its ends for the line, and from the nearest post for the spots.
    `let tsPn=${w}.y;let tsPc=floor(${w}.z*${f(PANELS_MOST)}+0.5);let tsEnd=max(max(-input.uv.x,input.uv.x-tsPc),0.0)*tsPn;`,
    "let tsV=clamp(1.0-length(vec2<f32>(tsEnd,input.uv.y))/tsRe,0.0,1.0);",
    `let tsAt=(input.uv.x-clamp(floor(input.uv.x+0.5),0.0,tsPc))*tsPn;`,
    `let tsVp=clamp(1.0-(length(vec2<f32>(tsAt,input.uv.y))-${f(FENCE_POST)})/(tsRe-${f(FENCE_POST)}),0.0,1.0);`,
    `tsCov=max(${w}.x*${cover("tsV")},${cover("tsVp")});`,
    fenceFadeCode(),
    "}",
    `alpha=${w}.w*tsCov;`,
  ].join("");
}

/** The mean of the air's far colour at an overcast noon, which the pane's reflected sky was authored at: the reflection is the sky's brightness over this. */
export const NOON_SKY = 0.5;

/**
 * Three kinds of lit sheet, blended over what they lie on, each black with its light's colour (the sheet's tint) added as a glow and an alpha of the same falloff; each carries its hours in the float a pane
 * keeps its tilt in, and is lit in the dark alone (a pool and a wash are a storefront's light, kept by a scene's share of it, `WindowLight.shops`, as the room behind the glass is):
 *
 * - **A shop's pool of light on its sidewalk** (`poolLight.ts`, the shade layer, seed `POOL_SEED`): the unit's hours, and a falloff from the glass out over the sidewalk and past the curb (the sheet's UV: across it, 0 to 1, and out from the wall, 0 to 1): flat across the front's glass, soft to nothing at the sides and out.
 * - **A wash of light on the wall over an open front** (`poolLight.ts`, the glass layer, seed `WASH_SEED`): the same, up the wall (UV: across 0 to 1, up 0 to 1 from where the lamps hang), brightest low and gone at the top.
 * - **A festoon's bulb** (`festoonGeometry.ts`, the glass layer, seed `BULB_SEED`): a night code, a round soft disc that the vertex stage turns to face the eye (`BILLBOARD_VERTEX`): a small bright core and a halo.
 */
export const POOL_ALPHA = 0.3;
export const POOL_GAIN = 1.5;
export const POOL_FALLOFF = 2.3;
/** The share of a pool's width, from its middle, over which it is as bright as at the glass. */
export const POOL_PLATEAU = 0.3;
/** How far out from the glass a pool is as bright as at the glass, metres: the pavement from 0.3 to 2 m out lies within a fifth of one level (the fall from the glass began at the wall and left the first metre 1.35 times the level at 1.5 to 2 m). */
export const POOL_NEAR = 1.3;
/**
 * The pool's change over its first metre from the wall, a share of its light at the wall falling by the square to nothing `POOL_FOOT_REACH` metres out (the sheet's size float carries its depth in
 * units of `POOL_DEPTH_UNIT` metres). The dark at a wall's foot (`footShade.ts`: 0.88 whole for 12 cm, gone at about 1.1 m) is laid over the pool in the same layer and dims the pavement from 0.3 to 0.6 m out to
 * half of what lies 2 m out; the pool's own light is lifted by up to `POOL_FOOT` at the wall to answer it (the pool itself is flat out to `POOL_NEAR`, so nothing else raises that stretch), which keeps the pavement from
 * 0.3 to 1 m out at 0.7 or more of its level at 1.5 to 2 m, its highest value in the first metre within 1.2 times that level, and the dark's core (the first 12 cm) under 0.8 of the level at 0.5 m: a dark line at a
 * lit shopfront's foot is wanted.
 */
export const POOL_FOOT = 2.2;
export const POOL_FOOT_REACH = 1.1;
export const WASH_ALPHA = 0.4;
export const WASH_GAIN = 1.3;
export const WASH_FALLOFF = 1.2;
/** A bulb's core radius and its halo's least radius, metres, and the halo's share of the distance to the eye (the halo is as wide at 200 m as 0.9 m). */
export const BULB_CORE = 0.045;
export const BULB_HALO = 0.3;
export const BULB_HALO_PER_METRE = 0.0045;
/** A bulb's core and its halo, linear: warm white (about 2700 K) and the amber round it. */
export const BULB_CORE_COLOUR: readonly [number, number, number] = [1, 0.76, 0.42];
export const BULB_HALO_COLOUR: readonly [number, number, number] = [1, 0.55, 0.2];
const BULB_CORE_GAIN = 1.9;
const BULB_HALO_GAIN = 0.9;

/**
 * A festoon's bulb (`BULB_SEED`) is four corners at one point, and the vertex stage unfolds them into a square that faces the eye, `BULB_HALO` metres from its middle to its edge, or `BULB_HALO_PER_METRE`
 * of the distance to the eye where that is more (a bulb is a bright point at 200 m and wants a halo a few pixels wide): the same translation of the world matrix as a wire's.
 */
export const BILLBOARD_VERTEX = `if(townSurface.z>${f(BULB_SEED - 0.5)}&&townSurface.z<${f(BULB_SEED + 0.5)}){let bw0=(finalWorld*vec4<f32>(position,1.0)).xyz;let bs0=max(${f(BULB_HALO)},${BULB_HALO_PER_METRE}*length(bw0-scene.vEyePosition.xyz));let bq0=uv*2.0-vec2<f32>(1.0,1.0);finalWorld[3]=vec4<f32>(finalWorld[3].xyz+(vec3<f32>(scene.view[0][0],scene.view[1][0],scene.view[2][0])*bq0.x+vec3<f32>(scene.view[0][1],scene.view[1][1],scene.view[2][1])*bq0.y)*bs0,finalWorld[3].w);}`;
/**
 * The pure form of a pool's light at a place of its sheet: `across` from its middle (-1 to 1: the sheet's u*2-1), `out` metres from the glass, a sheet `depth` metres deep: the share of the pool's strength (1 over the plateau and the
 * first `POOL_NEAR` metres out, falling smoothly to nothing at the sides and the far end), times the lift at the wall (`POOL_FOOT`). The pixel's grain and the hours are left out.
 */
export function poolShare(across: number, out: number, depth: number): number {
  const ss = (x: number): number => {
    const t = Math.min(1, Math.max(0, x));
    return t * t * (3 - 2 * t);
  };
  const pra = Math.min(1, Math.max(0, (Math.abs(across) - POOL_PLATEAU) / (1 - POOL_PLATEAU)));
  const pry = Math.min(1, Math.max(0, Math.max(out - POOL_NEAR, 0) / Math.max(depth - POOL_NEAR, 0.5)));
  const pf = 1 + POOL_FOOT * Math.pow(1 - Math.min(1, Math.max(0, out / POOL_FOOT_REACH)), 2);
  return Math.pow(1 - ss(pry), POOL_FALLOFF) * (1 - ss(pra)) * pf;
}

function poolCode(): string {
  return [
    hoursShareCode(`input.${TOWN_WEAR_VARYING}.z`),
    "let pq=vec2<f32>(input.uv.x*2.0-1.0,input.uv.y);",
    // The pool's depth in metres (the sheet's size float), and how far out from the glass a pixel is. Across: full over the plateau, then a smooth fall to nothing at the sheet's side, `POOL_SIDE` of the half width wide at least; out: full over the first `POOL_NEAR` metres (the pavement before the glass is as lit at 0.3 to 1 m as at 2 m), then a fall to nothing at the far end.
    `let pdm=input.${TOWN_WEAR_VARYING}.x*${f(POOL_DEPTH_UNIT)};let pym=pdm*pq.y;`,
    `let pra=clamp(max(abs(pq.x)-${f(POOL_PLATEAU)},0.0)/${f(1 - POOL_PLATEAU)},0.0,1.0);let pry=clamp(max(pym-${f(POOL_NEAR)},0.0)/max(pdm-${f(POOL_NEAR)},0.5),0.0,1.0);`,
    `let pk=pow(1.0-smoothstep(0.0,1.0,pry),${f(POOL_FALLOFF)})*(1.0-smoothstep(0.0,1.0,pra))*hsh*material.townKeep.x*(1.0-material.townDay)*(0.93+0.14*townValue(vec3<f32>(input.worldPos.x*16.0,0.0,input.worldPos.z*16.0)));`,
    `let pf=1.0+${f(POOL_FOOT)}*pow(1.0-clamp(pym/${f(POOL_FOOT_REACH)},0.0,1.0),2.0);`,
    `townGlowC=input.${TOWN_TINT_VARYING}.rgb*(pk*${f(POOL_GAIN)}*pf);townGlassC=vec3<f32>(0.0,0.0,0.0);townGlassA=1.0;alpha=pk*${f(POOL_ALPHA)};`,
  ].join("");
}
function washCode(): string {
  return [
    hoursShareCode(`input.${TOWN_WEAR_VARYING}.z`),
    "let wq=vec2<f32>(input.uv.x*2.0-1.0,input.uv.y);",
    `let wa=max(abs(wq.x)-0.2,0.0)/0.8;let wr=clamp(length(vec2<f32>(wa,wq.y)),0.0,1.0);`,
    `let wk=pow(1.0-smoothstep(0.0,1.0,wr),${f(WASH_FALLOFF)})*smoothstep(0.0,0.12,wq.y)*hsh*material.townKeep.x*(1.0-material.townDay);`,
    `townGlowC=input.${TOWN_TINT_VARYING}.rgb*(wk*${f(WASH_GAIN)});townGlassC=vec3<f32>(0.0,0.0,0.0);townGlassA=1.0;alpha=wk*${f(WASH_ALPHA)};`,
  ].join("");
}
function bulbCode(): string {
  return [
    "var bz=input.vTownWear.z;",
    nightShareCode("bz"),
    "let bp=input.uv*2.0-vec2<f32>(1.0,1.0);let br=length(bp);",
    `let bd=length(scene.vEyePosition.xyz-input.worldPos);let bs=max(${f(BULB_HALO)},${BULB_HALO_PER_METRE}*bd);let bc=${f(BULB_CORE)}/bs;`,
    "let bcore=1.0-smoothstep(bc*0.8,bc*1.25,br);",
    "let bhalo=exp(-br*br*5.0)*(1.0-smoothstep(0.75,1.0,br));",
    // A film that puts its other night lights out (`townOtherLight.x` 0: the cold open) puts the bulbs out too; any other share leaves them as they are.
    "let bk=nsh*(1.0-material.townDay)*select(1.0,0.0,material.townWindowLight.w>0.0&&material.townOtherLight.x<=0.0);",
    `townGlowC=mix(vec3<f32>(${BULB_HALO_COLOUR.map(f).join(",")})*(bhalo*${f(BULB_HALO_GAIN)}),vec3<f32>(${BULB_CORE_COLOUR.map(f).join(",")})*${f(BULB_CORE_GAIN)},bcore)*bk;`,
    "townGlassC=vec3<f32>(0.0,0.0,0.0);townGlassA=1.0;alpha=clamp(max(bcore,bhalo*(0.5+0.3*smoothstep(30.0,150.0,bd))),0.0,1.0)*bk;",
  ].join("");
}

export function townAlphaCode(low = false): string {
  const street = low
    ? "let tsSt=vec3<f32>(0.075,0.078,0.082);"
    : [
        "let tsNs=townValue(vec3<f32>(tsR.x*9.0+tsSeed*37.0,tsR.y*21.0,tsR.z*9.0));",
        "let tsNb=townValue(vec3<f32>(tsR.x*31.0,tsR.y*7.0+tsSeed*11.0,tsR.z*31.0));",
        // Brick and dark siding of the far side, wet asphalt under it, now and then a lit window or a pale wall.
        "var tsSt=mix(vec3<f32>(0.1,0.075,0.062),vec3<f32>(0.05,0.056,0.062),tsNs)*(0.55+0.9*tsNb);",
        "if(tsNb>0.82){tsSt=tsSt+vec3<f32>(0.14,0.12,0.08)*(tsNb-0.82)*4.0;}",
      ].join("");
  const grime = low
    ? "let tsGk=0.0;"
    : [
        "let tsPh=max(input.vTownWear.x,0.05);let tsPw=max(input.vTownWear.y,0.05);let tsPu=input.uv;",
        "let tsFromBottom=tsPu.y*tsPh;let tsFromSide=min(tsPu.x*tsPw,(1.0-tsPu.x)*tsPw);",
        "let tsBand=exp(-tsFromBottom/0.2);let tsCorner=exp(-tsFromSide/0.14)*exp(-tsFromBottom/0.55);",
        "let tsStreak=townValue(vec3<f32>(tsPu.x*tsPw*11.0,tsPu.y*tsPh*0.7,tsSeed*53.0));",
        "let tsGk=clamp((tsBand*0.85+tsCorner*0.8+tsStreak*0.3*exp(-tsFromBottom/0.9))*tsDirt*1.5,0.0,0.85);",
      ].join("");
  return [
    // How far the sheet's own metres run across a pixel, taken where every pixel of the quad is (a derivative in a branch is not allowed): a chain-link sheet's wires read it.
    "let tsFw=fwidth(input.uv);",
    `let tsClear=input.${TOWN_TINT_VARYING}.w;`,
    "if(tsClear>0.001){",
    `let tsSeed=input.${TOWN_VARYING}.z;let tsDirt=input.${TOWN_VARYING}.y;`,
    chainLinkCode(),
    // A sheet of a room's haze (`roomHaze.ts`, marked by a seed of 2, where a pane's is 0 to 1): one colour, carried in the floats a pane's size and tilt use, and no reflection.
    // The dark at a wall's foot (`footShade.ts`, a seed of 3): one colour as a haze's, covering by the square of how near the wall the pixel is (the sheet's own v), times the building's own depth of it.
    // A contact's (`contactShade.ts`, a seed of 3.25): a tight core and a long tail instead of the square, and its two ends faded over the share of its length its dirt says.
    // A box's and a fence's (3.35, 3.45: `contactFormCode`).
    // The opening of a door that swings (`PaneLook.open`, a seed of 6 to 7): no glass at all. It covers nothing and has no colour, so what the blur plugin makes of it is the room as read, with no film, no dirt and no reflection.
    `else if(tsSeed>9.5&&tsSeed<10.5){${poolCode()}}else if(tsSeed>${f(WASH_SEED - 0.5)}&&tsSeed<${f(WASH_SEED + 0.5)}){${washCode()}}else if(tsSeed>${f(BULB_SEED - 0.5)}&&tsSeed<${f(BULB_SEED + 0.5)}){${bulbCode()}}else if(tsSeed>5.5){townGlassC=vec3<f32>(0.0,0.0,0.0);townGlassA=1.0;alpha=0.0;}else if(tsSeed>3.3&&tsSeed<3.5){${contactFormCode()}}else if(tsSeed>2.5&&tsSeed<3.5){townGlassC=input.${TOWN_WEAR_VARYING}.xyz;townGlassA=1.0;let tsV=clamp(input.uv.y,0.0,1.0);var tsCov=tsV*tsV;if(tsSeed>3.1){tsCov=${f(CONTACT_CORE)}*pow(tsV,5.0)+${f(1 - CONTACT_CORE)}*tsV*tsV;if(tsDirt>0.003){let tsU=clamp(input.uv.x,0.0,1.0);tsCov=tsCov*smoothstep(0.0,tsDirt,tsU)*smoothstep(0.0,tsDirt,1.0-tsU);}}alpha=input.${TOWN_WEAR_VARYING}.w*tsCov;}else if(tsSeed>1.5&&tsSeed<2.5){townGlassC=input.${TOWN_WEAR_VARYING}.xyz;townGlassA=1.0;alpha=1.0-tsClear;}else{`,
    "let tsVe=normalize(scene.vEyePosition.xyz-input.worldPos);",
    "var tsGn=N;",
    "let tsTg=normalize(vec3<f32>(-tsGn.z,0.0,tsGn.x));",
    `tsGn=normalize(tsGn+tsTg*input.${TOWN_WEAR_VARYING}.z+vec3<f32>(0.0,1.0,0.0)*input.${TOWN_WEAR_VARYING}.w);`,
    "if(dot(tsGn,tsVe)<0.0){tsGn=-tsGn;}",
    "let tsNv=clamp(dot(tsGn,tsVe),0.0,1.0);",
    "let tsFr=0.04+0.96*pow(1.0-tsNv,5.0);",
    "let tsR=reflect(-tsVe,tsGn);",
    "let tsUp=smoothstep(0.0,0.12,tsR.y);",
    "let tsSky=mix(vec3<f32>(0.46,0.5,0.52),vec3<f32>(0.3,0.35,0.41),clamp(tsR.y*1.6,0.0,1.0));",
    street,
    // What a pane reflects and the film on it are lit by the sky, whose colours here are a noon's: they follow the sky's own brightness at the
    // hour (the air's far colour, in the frame's block), or at night every pane would hold a noon sky.
    `let tsDay=dot(${FRAME_BLOCK}.atmFarColour,vec3<f32>(0.3333))/${f(NOON_SKY)};`,
    "let tsRc=mix(tsSt,tsSky,tsUp)*tsDay;",
    "let tsRk=clamp(mix(0.04,0.12,tsUp)+(tsFr-0.04),0.0,0.97);",
    grime,
    "let tsDirtC=vec3<f32>(0.2,0.18,0.15)*tsDay;",
    // The film a pane keeps back is the day's grey; at night it is what is left of it (`GLASS_NIGHT_FILM`), so a lit room is seen through the glass and not through a dark veil.
    `let tsAb=(1.0-tsClear)*(1.0-tsRk)*mix(${f(GLASS_NIGHT_FILM)},1.0,smoothstep(0.25,0.7,tsDay));`,
    "let tsAt=clamp(tsAb+tsRk+tsGk*(1.0-tsRk),0.0,0.985);",
    // What the glass keeps back of the room is not black: it is the film on the pane in daylight (`GLASS_FILM`), pale over what stands behind it.
    `townGlassC=(tsRc*tsRk+vec3<f32>(${GLASS_FILM.map((c) => c.toFixed(3)).join(",")})*tsDay*tsAb+tsDirtC*tsGk*(1.0-tsRk))/max(tsAt,0.001);`,
    "townGlassA=1.0;",
    "alpha=tsAt;",
    "}",
    "}",
  ].join("");
}

/** The WGSL at `CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION`: the sky's own light and its reflection (the environment's two terms) scaled by `townSky`, then a glass's colour as `townAlphaCode` made it, and every surface's glow. */
export const TOWN_COMPOSE_CODE = "color-=(finalIrradiance+finalRadianceScaled)*(1.0-townSky);if(townGlassA>0.5){color=townGlassC;}color=color+townGlowC*material.townGlow;";

/** What the plugin draws with: the two arrays (the colour's read as sRGB, the data as data), filled in place when the images land. */
export type TownTextureSet = { readonly color: Texture2DArray; readonly data: Texture2DArray };

/**
 * The plugin's uniforms: `townReady`, 0 until the arrays are filled, then 1; `townHour`, the hour of day 0 to 24 (12 until a frame says otherwise); `townGlow`, what every glow is multiplied by at that hour so that a lit thing stays as bright to the eye while the night's grade darkens the frame round it (`look.ts`, `litGainAt`; 1 by day); `townDay`, how much day there is, 1 to 0, which a glow with no hours of its own is kept by (`DAY_GLOW_CODE`); `townLamps`, how
 * many of the lamp list's entries are used (0: none, which is the day); and the list itself, `lampP<i>` (a lamp's x, y, z and range) and `lampC<i>` (its colour and
 * strength), one vec4 each, since a uniform array is not a type the material's buffer takes. `markMaterialUboDirty` after changing any.
 */
export type TownReady = {
  townReady: number[]; townHour: number[]; townGlow: number[]; townDay: number[]; townWindowLight: number[]; townOtherLight: number[]; townKeep: number[]; townKeepAt: number[];
  townWashA: number[]; townWashB: number[]; townWashC: number[]; townWashD: number[]; townLamps: number[]; townDoors: number[]; townKnocked: number[];
} & Record<string, number[]>;

export function emptyTownReady(): TownReady {
  const r: TownReady = {
    townReady: [0], townHour: [12], townGlow: [1], townDay: [1], townWindowLight: [0, 0, 0, 0], townOtherLight: [1, 0, 0, 0], townKeep: [1, ON_STEPS, 0, 0], townKeepAt: [0, 0, 0, 0],
    townWashA: [0, 0, 0, 0], townWashB: [0, 0, 0, 0], townWashC: [0, 0, 0, 0], townWashD: [0, 0, 0, 0], townLamps: [0], townDoors: [0], townKnocked: [0],
  };
  for (let i = 0; i < MAX_FORCED; i++) for (const k of ["A", "B", "C"]) r[`townForce${k}${i}`] = [0, 0, 0, 0];
  for (let i = 0; i < MAX_DOORS; i++) {
    r[`doorA${i}`] = [0, 0, 1, 0];
    r[`doorB${i}`] = [0, 1, 1, 0];
  }
  for (let i = 0; i < MAX_KNOCKED; i++) {
    r[`knockA${i}`] = [0, 0, 0, 0];
    r[`knockB${i}`] = [1, 0, 0, 0];
    r[`knockC${i}`] = [1, 0, 0, 0];
    r[`knockD${i}`] = [0, 0, 0, 0];
  }
  for (let i = 0; i < MAX_LAMPS; i++) {
    r[`lampP${i}`] = [0, 0, 0, 0];
    r[`lampC${i}`] = [0, 0, 0, 0];
  }
  // The player's flashlight (`FLASH_CODE`): its lens and range, its axis and the cosine of its cone, its colour and strength (0 while it is off).
  r.flashP = [0, 0, 0, 0];
  r.flashD = [0, 0, 1, 1];
  r.flashC = [0, 0, 0, 0];
  // The player's lamp as a retroreflector sees it (`RETRO_CODE`): its lens and the distance its return falls by, its axis and the cosine of its half angle, its colour and strength (0 while it is off).
  r.retroP = [0, 0, 0, 1];
  r.retroD = [0, 0, 1, 1];
  r.retroC = [0, 0, 0, 0];
  return r;
}

/** Copies a lamp list into the uniforms, each lamp's strength times `gain` (the film's gain for the light a lamp throws; 1 in play). */
export function writeLamps(ready: TownReady, list: LampList, gain = 1): void {
  ready.townLamps[0] = list.count;
  for (let i = 0; i < list.count; i++) {
    const p = ready[`lampP${i}`] as number[];
    const c = ready[`lampC${i}`] as number[];
    for (let k = 0; k < 4; k++) {
      p[k] = list.pos[i * 4 + k] as number;
      c[k] = (list.col[i * 4 + k] as number) * (k === 3 ? gain : 1);
    }
  }
}

/**
 * The doors that are moving now (`openDoors.ts`), up to `MAX_DOORS`, as uniforms the vertex stage reads: `doorA<i>` is the hinge's x and z in the world and the
 * unit direction along the shut leaf from the hinge (x, z); `doorB<i>` is the unit direction into the room (x, z), the leaf's width and the angle it stands open
 * at (radians, 0 shut). `townDoors` is how many are used. The vertex stage turns a vertex that is tagged as a leaf's (`DOOR_ALPHA`) and stands in a moving door's
 * leaf about the hinge's vertical axis by the angle, into the room: what turns is the corner's world matrix, so its normal turns with it, in every material the town draws.
 */
export const MAX_DOORS = 10;
export type DoorMove = { readonly hx: number; readonly hz: number; readonly ux: number; readonly uz: number; readonly nx: number; readonly nz: number; readonly width: number; readonly angle: number };

/** Copies the doors that move now into the uniforms. */
export function writeDoors(ready: TownReady, moves: readonly DoorMove[]): void {
  const n = Math.min(moves.length, MAX_DOORS);
  ready.townDoors[0] = n;
  for (let i = 0; i < n; i++) {
    const m = moves[i] as DoorMove;
    const a = ready[`doorA${i}`] as number[];
    const b = ready[`doorB${i}`] as number[];
    a[0] = m.hx; a[1] = m.hz; a[2] = m.ux; a[3] = m.uz;
    b[0] = m.nx; b[1] = m.nz; b[2] = m.width; b[3] = m.angle;
  }
}

/**
 * The vertex stage's turn of a leaf, at the world matrix (`CUSTOM_VERTEX_UPDATE_WORLDPOS`: before the corner is placed): a vertex tagged by its colour's alpha
 * finds the moving door whose shut leaf it stands in (along the leaf from the hinge, and a hand either side of its plane) and takes the turn about the hinge.
 * L = cos I + sin (n u^T - u n^T) in the plane takes u toward n; the matrix is that about the hinge. With no door moving (`townDoors` 0) nothing is read.
 */
export const DOOR_VERTEX = [
  "if(material.townDoors>0.5&&color.a<0.04){",
  `var dA:array<vec4<f32>,${MAX_DOORS}>;var dB:array<vec4<f32>,${MAX_DOORS}>;`,
  ...Array.from({ length: MAX_DOORS }, (_, i) => `dA[${i}]=material.doorA${i};dB[${i}]=material.doorB${i};`),
  "for(var di:i32=0;di<i32(material.townDoors+0.5);di=di+1){",
  "let da=dA[di];let db=dB[di];let drx=position.x-da.x;let drz=position.z-da.y;",
  "let dal=drx*da.z+drz*da.w;let dbe=drx*db.x+drz*db.y;",
  "if(dal>-0.25&&dal<db.z+0.25&&dbe>-0.35&&dbe<0.4){",
  "let dc=cos(db.w);let ds=sin(db.w);",
  "let dl10=ds*(da.z*db.y-db.x*da.w);let dl01=ds*(da.w*db.x-db.y*da.z);",
  "let dtx=da.x-(dc*da.x+dl01*da.y);let dtz=da.y-(dl10*da.x+dc*da.y);",
  "finalWorld=mat4x4<f32>(vec4<f32>(dc,0.0,dl10,0.0),vec4<f32>(0.0,1.0,0.0,0.0),vec4<f32>(dl01,0.0,dc,0.0),vec4<f32>(dtx,0.0,dtz,1.0))*finalWorld;",
  "break;}}}",
].join("");

/**
 * The things a car has moved that are not as they were built: knocked down (`knocked.ts`) or shoved (`struck.ts`), up to `MAX_KNOCKED`, as uniforms the
 * vertex stage reads. `knockA<i>` is the thing's centre in the world (x, z) and the height of the ground it stands on; `knockB<i>` is the unit direction it
 * leans in (x, z), the angle it leans by (radians, 0 upright), and how far from its centre toward that direction the edge it turns about is; `knockC<i>` is
 * the box its vertices stand in, a unit vector along it (x, z) and its half extents along and across; `knockD<i>` is how far it has been slid over the
 * ground (x, z) and, in z, 1 for a panel of fence. `townKnocked` is how many are used. The fragment stage reads them too, for the dark at a fence's foot alone.
 */
export const MAX_KNOCKED = 12;
export type KnockMove = {
  readonly x: number; readonly z: number; readonly y: number;
  readonly dx: number; readonly dz: number; readonly angle: number; readonly edge: number;
  readonly ux: number; readonly uz: number; readonly hu: number; readonly hv: number;
  readonly sx: number; readonly sz: number;
  /** Whether it is a panel of fence: the dark at a fence's foot is taken away under one that has fallen (`fenceFootFade`). */
  readonly fence?: boolean;
};

/** Copies the things that are moved now into the uniforms. */
export function writeKnocked(ready: TownReady, moves: readonly KnockMove[]): void {
  const n = Math.min(moves.length, MAX_KNOCKED);
  ready.townKnocked[0] = n;
  for (let i = 0; i < n; i++) {
    const m = moves[i] as KnockMove;
    const a = ready[`knockA${i}`] as number[];
    const b = ready[`knockB${i}`] as number[];
    const c = ready[`knockC${i}`] as number[];
    const d = ready[`knockD${i}`] as number[];
    a[0] = m.x; a[1] = m.z; a[2] = m.y; a[3] = 0;
    b[0] = m.dx; b[1] = m.dz; b[2] = m.angle; b[3] = m.edge;
    c[0] = m.ux; c[1] = m.uz; c[2] = m.hu; c[3] = m.hv;
    d[0] = m.sx; d[1] = m.sz; d[2] = m.fence === true ? 1 : 0; d[3] = 0;
  }
}

/**
 * What the vertex stage does to a corner of a moved thing, as sixteen floats column by column: the turn by `angle` about the horizontal line through
 * the edge it turns about, at the ground (with d the direction of the lean and u up, R = I + (cos - 1)(d d^T + u u^T) + sin (d u^T - u d^T) takes u toward
 * d), and then the slide. The stage's own arithmetic, for what is not drawn by it but must move the same: a parked vehicle's model, a mark on a thing.
 */
export function knockMatrix(m: KnockMove, out: Float32Array): Float32Array {
  const c = Math.cos(m.angle);
  const s = Math.sin(m.angle);
  const k1 = c - 1;
  const px = m.x + m.dx * m.edge;
  const py = m.y;
  const pz = m.z + m.dz * m.edge;
  out[0] = 1 + k1 * m.dx * m.dx; out[1] = -s * m.dx; out[2] = k1 * m.dx * m.dz; out[3] = 0;
  out[4] = s * m.dx; out[5] = c; out[6] = s * m.dz; out[7] = 0;
  out[8] = k1 * m.dx * m.dz; out[9] = -s * m.dz; out[10] = 1 + k1 * m.dz * m.dz; out[11] = 0;
  out[12] = px - ((out[0] as number) * px + (out[4] as number) * py + (out[8] as number) * pz) + m.sx;
  out[13] = py - ((out[1] as number) * px + (out[5] as number) * py + (out[9] as number) * pz);
  out[14] = pz - ((out[2] as number) * px + (out[6] as number) * py + (out[10] as number) * pz) + m.sz;
  out[15] = 1;
  return out;
}

/**
 * The vertex stage's move of a thing, at the world matrix as a door's turn is: a vertex tagged by its colour's alpha as a thing that moves
 * (`KNOCK_ALPHA`) finds the moved thing whose box it stands in and is turned and slid with it (`knockMatrix` is the same arithmetic). What moves is the
 * corner's world matrix, so its normal turns with it. With nothing moved (`townKnocked` 0) nothing is read.
 */
export const KNOCK_VERTEX = [
  `if(material.townKnocked>0.5&&color.a>${KNOCK_OVER}&&color.a<${KNOCK_UNDER}){`,
  `var kA:array<vec4<f32>,${MAX_KNOCKED}>;var kB:array<vec4<f32>,${MAX_KNOCKED}>;var kC:array<vec4<f32>,${MAX_KNOCKED}>;var kD:array<vec4<f32>,${MAX_KNOCKED}>;`,
  ...Array.from({ length: MAX_KNOCKED }, (_, i) => `kA[${i}]=material.knockA${i};kB[${i}]=material.knockB${i};kC[${i}]=material.knockC${i};kD[${i}]=material.knockD${i};`),
  // A sheet of dark (`contactBox`) is found by the thing's middle, which its corner says: its place back along the way the thing looks (its normal's lean) by its uv.
  `let kSheet=${TOWN_ATTRIBUTE}.z>3.3&&${TOWN_ATTRIBUTE}.z<3.4;`,
  "let kl0=normal.xz/max(length(normal.xz),0.0001);let kb0=select(vec2<f32>(0.0),-(kl0*uv.x+vec2<f32>(-kl0.y,kl0.x)*uv.y),kSheet);",
  "for(var ki:i32=0;ki<i32(material.townKnocked+0.5);ki=ki+1){",
  "let ka=kA[ki];let kb=kB[ki];let kq=kC[ki];let kx=position.x+kb0.x-ka.x;let kz=position.z+kb0.y-ka.y;",
  "if(abs(kx*kq.x+kz*kq.y)<kq.z&&abs(kx*kq.y-kz*kq.x)<kq.w){",
  // The sheet lies on the ground: it slides with a thing that is shoved, and is gone (a triangle of no size) once the thing falls.
  "if(kSheet){let kOff=abs(kb.z)>0.3;let ko=select(1.0,0.0,kOff);",
  "finalWorld=mat4x4<f32>(vec4<f32>(ko,0.0,0.0,0.0),vec4<f32>(0.0,ko,0.0,0.0),vec4<f32>(0.0,0.0,ko,0.0),vec4<f32>(select(vec3<f32>(kD[ki].x,0.0,kD[ki].y),vec3<f32>(ka.x,ka.z-50.0,ka.y),kOff),1.0))*finalWorld;break;}",
  "let kc=cos(kb.z);let ks=sin(kb.z);let k1=kc-1.0;",
  "let kp=vec3<f32>(ka.x+kb.x*kb.w,ka.z,ka.y+kb.y*kb.w);",
  "let kr0=vec3<f32>(1.0+k1*kb.x*kb.x,-ks*kb.x,k1*kb.x*kb.y);",
  "let kr1=vec3<f32>(ks*kb.x,kc,ks*kb.y);",
  "let kr2=vec3<f32>(k1*kb.x*kb.y,-ks*kb.y,1.0+k1*kb.y*kb.y);",
  "let kt=kp-(kr0*kp.x+kr1*kp.y+kr2*kp.z)+vec3<f32>(kD[ki].x,0.0,kD[ki].y);",
  "finalWorld=mat4x4<f32>(vec4<f32>(kr0,0.0),vec4<f32>(kr1,0.0),vec4<f32>(kr2,0.0),vec4<f32>(kt,1.0))*finalWorld;",
  "break;}}}",
].join("");

/** The fields of the buffer: the doors' are read by the vertex stage, the knocked things' by both (the fragment's reading is `fenceFadeCode`), the rest by the fragment. */
const READY_FIELDS: readonly UniformField[] = [...uniformFields(emptyTownReady())].map((f) =>
  f.name.startsWith("door") || f.name === "townDoors" ? { ...f, visibility: "vertex" as const } : f.name.startsWith("knock") || f.name === "townKnocked" ? { ...f, visibility: "vertex-fragment" as const } : f,
);

/**
 * The depth steps (of a 24-bit buffer) between one rank of the flat ground and the next: the flat layer is drawn a fixed number of steps ahead of
 * the terrain (`ahead`, in `townParts.ts`), and a vertex of rank r is drawn `r * RANK_UNITS` steps further ahead of that. Steps, not metres, so the
 * order of two ranks holds at every distance in view (a step is z * z / (0.05 * 2^24) m at a distance z; the faces are never more than a few
 * millimetres apart, and four steps are far over what a vertex's rounding can move a face), where millimetres of lift hold to about 40 m.
 * A higher rank is nearer the eye, and the renderer's depth runs from 1 at the near plane to 0 far away, so a rank adds to the clip depth.
 */
export const RANK_UNITS = 6;
/** The most ranks the flat ground has (rank 0 is the base surfaces). */
export const RANKS = 6;

/** The vertex stage's line for a ranked material: the rank rides in the float a flat vertex leaves unused (`townWear`.w, float 11), so it adds no attribute and no draw. */
export const RANK_CODE = `out.clipPos.z+=${(RANK_UNITS / 2 ** 24).toExponential(6)}*${TOWN_WEAR_ATTRIBUTE}.w*out.clipPos.w;`;

/**
 * The depth steps between one rank of paint on a standing face and the next (`paint.ts`): paint lies flush on its face, 2 mm a rank off it, and a rank
 * is drawn this many steps further ahead in the vertex stage, so the order holds at every distance, as the flat ground's does. Two steps are 2.4 cm
 * at 100 m (a step is z * z / (0.05 * 2^24) m), which is under the 6 cm a piece of trim stands proud of its wall, so a rank-1 sheet is never drawn
 * through trim that lies over its wall's plane.
 */
export const PAINT_UNITS = 2;

/**
 * The vertex stage's line for a material that is not the flat ground's: a vertex's rank of paint rides in the alpha of its colour as `1 - rank / PAINT_RANKS`
 * (1 for everything that is not paint, which then moves by nothing), so a rank is `(1 - a) * PAINT_RANKS` and the clip depth is moved by
 * `PAINT_UNITS * PAINT_RANKS / 2^24` of the clip w for each unit of `1 - a`: the same form and sign as `RANK_CODE`. Every mesh the plugin is on has a colour a vertex.
 */
export const PAINT_K = (PAINT_UNITS * PAINT_RANKS) / 2 ** 24;
export const PAINT_CODE = `out.clipPos.z+=${PAINT_K.toExponential(6)}*(1.0-color.a)*out.clipPos.w;`;
/** The paint's depth step a leaf's alpha would give it, taken back (`PAINT_CODE` reads every vertex's alpha as a rank of paint): a leaf lies where it stands. */
export const DOOR_UNPAINT = `if(color.a<0.04){out.clipPos.z-=${PAINT_K.toExponential(6)}*(1.0-color.a)*out.clipPos.w;}`;
/** The same for a thing that falls (`KNOCK_ALPHA`): it carries no paint, and lies where it stands. */
export const KNOCK_UNPAINT = `if(color.a>${KNOCK_OVER}&&color.a<${KNOCK_UNDER}){out.clipPos.z-=${PAINT_K.toExponential(6)}*(1.0-color.a)*out.clipPos.w;}`;

/** The plugin: see the header. `low`: the low tier's cheaper wear and overlay. `ranked`: the material is the flat ground's, whose vertices carry a depth rank. */
export function townSurfacePlugin(textures: TownTextureSet, ready: TownReady, low: boolean, signAtlas?: Texture2DArray, ranked = false, set: LayerSet = TOWN_SET, night = set !== TOWN_SET): MaterialPlugin {
  const definitions = townDefinitions(low, set);
  const surface = (signAtlas === undefined ? "" : SIGN_CODE) + townSurfaceCode(low, signAtlas !== undefined, ranked, set, night);
  const rooms = set !== TOWN_SET;
  return {
    name: rooms ? "InteriorSurface" : "TownSurface",
    priority: 200,
    defines: rooms ? { low, ranked, rooms, night } : night ? { low, ranked, night } : { low, ranked },
    getFragmentDirectives: () => "diagnostic(off,derivative_uniformity);",
    getCustomCode: (stage) =>
      stage === "fragment"
        ? { CUSTOM_FRAGMENT_DEFINITIONS: definitions, CUSTOM_FRAGMENT_UPDATE_DIFFUSE: surface, CUSTOM_FRAGMENT_BEFORE_LIGHTS: townAlphaCode(low) + (signAtlas === undefined ? "" : "alpha=alpha*townSignA;"), CUSTOM_FRAGMENT_LIGHT: TOWN_LIGHT_CODE, CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: TOWN_COMPOSE_CODE }
        : { CUSTOM_VERTEX_MAIN_BEGIN: TOWN_UNPACK, CUSTOM_VERTEX_UPDATE_WORLDPOS: WIRE_VERTEX + BILLBOARD_VERTEX + (ranked ? "" : DOOR_VERTEX + KNOCK_VERTEX), CUSTOM_VERTEX_MAIN_END: `out.${TOWN_VARYING}=${TOWN_ATTRIBUTE};out.${TOWN_TINT_VARYING}=${TOWN_TINT_ATTRIBUTE};out.${TOWN_WEAR_VARYING}=${TOWN_WEAR_ATTRIBUTE};${ranked ? RANK_CODE : PAINT_CODE + DOOR_UNPAINT + KNOCK_UNPAINT}` },
    getVertexAttributes: () => [
      // Sixteen bytes a vertex (`surfacePack.ts`), unpacked at the top of the vertex stage (`TOWN_UNPACK`).
      { name: TOWN_PACK_HALVES, type: "vec2<f32>", format: "float16x2", stride: SURFACE_PACKED_BYTES, offset: 0 },
      { name: TOWN_PACK_A, type: "u32", format: "uint32", stride: SURFACE_PACKED_BYTES, offset: 4 },
      { name: TOWN_PACK_B, type: "u32", format: "uint32", stride: SURFACE_PACKED_BYTES, offset: 8 },
      { name: TOWN_PACK_C, type: "u32", format: "uint32", stride: SURFACE_PACKED_BYTES, offset: 12 },
    ],
    getVaryings: () => [{ name: TOWN_VARYING, type: "vec4<f32>" }, { name: TOWN_TINT_VARYING, type: "vec4<f32>" }, { name: TOWN_WEAR_VARYING, type: "vec4<f32>" }],
    getUniforms: () => ({ ubo: [...READY_FIELDS] }),
    getSamplers: () => [
      { texture: "townColor", sampler: "townSmp", textureType: "texture_2d_array<f32>" },
      { texture: "townData", textureType: "texture_2d_array<f32>" },
      ...(signAtlas === undefined ? [] : [{ texture: "townSign", sampler: "townSignSmp", textureType: "texture_2d_array<f32>" as const }]),
    ],
    writeUbo(data, offsets) {
      writeUniforms(data, offsets, ready);
    },
    bindTextures(out) {
      out.push({ texture: textures.color }, { texture: textures.data, sampler: false });
      if (signAtlas !== undefined) out.push({ texture: signAtlas });
    },
    getActiveTextures(out) {
      out.push(textures.color, textures.data);
      if (signAtlas !== undefined) out.push(signAtlas);
    },
  };
}
