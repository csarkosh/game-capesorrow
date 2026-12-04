/**
 * The highway's stops drawn as strips, from the game's own code (`sim/roadside/`): one strip a world, the coast highway from z -20 km at the left to +20 km at the right, in slots of 256 m.
 * Three rows of cells say what the land holds in each slot at each tier (the dark tier is up to 6 m of cut or a terrace, the middle 10 m, the light 20 m): a pull-off with a view (the land side),
 * a beach access and a large gas station's lot (the sides the filter allows); a fourth row is the candidates (every pad the land can hold at the cut allowed, a tick each, coloured by kind and tier), and below it the stops the pacing chose
 * from them (`stops.ts`), each at its pad's length with its kind's colour and its tier's shade. The grey area is the road's height over the sea (0 to 40 m); black is the town's reach and the 900 m of the cove, red a bridge's span and 60 m past each end.
 *
 * Pure: a string from what the walk made. Not part of the build (the map page is development only).
 */
import { type Candidates, type StopTable } from "../sim/roadside/stops.js";
import { SLOTS, V_BEACH, V_GAS_LARGE, V_PULL, draftAt, type Drafts } from "../sim/roadside/walk.js";
import { BAY_LENGTH, BENCH_LENGTH, BRIDGE_CLEAR, BEACH, COVE_CLEAR, GAS, LOT_LENGTH, PULLOFF, SLOT, SLOT_FIRST, TIERS, TIER_CUT } from "../sim/roadside/tunables.js";

/** What one strip is drawn from. `heights` are the grade line's height over the sea at the middle of each slot; `reach` the town's reach in z; `spans` the bridges' ends. */
export type StripInput = {
  seed: number;
  drafts: Drafts;
  table: StopTable;
  candidates: Candidates;
  heights: readonly number[];
  reach: readonly [number, number];
  spans: readonly (readonly [number, number])[];
};

/** Colours by kind and tier: lay (dark), graded, cut (light). */
const SHADES: readonly (readonly [string, string, string])[] = [
  ["#1f5fc4", "#6aa3f5", "#c6dcff"],
  ["#b8650a", "#f5a742", "#ffe0b5"],
  ["#237a1c", "#69c262", "#c9ecc6"],
];
export const KIND_NAMES: readonly string[] = ["pull-off", "beach access", "gas station"];

/** The strip's geometry: pixels from the left edge for z = -20,000, and pixels a metre. */
export const STRIP_LEFT = 70;
export const STRIP_SCALE = 0.04;
const ROW = 8;
const FORM_LENGTH: readonly number[] = [BAY_LENGTH, BENCH_LENGTH, BENCH_LENGTH, LOT_LENGTH];

export function stripX(z: number): number {
  return STRIP_LEFT + (z + 20000) * STRIP_SCALE;
}

/** The height of one strip, pixels. */
export const STRIP_HEIGHT = 74;

/** The lowest tier a variant holds at in a slot within the cut, or -1. */
function tierOf(d: Drafts, si: number, variant: number, sides: number, cut: number): number {
  let best = -1;
  for (let side = 0; side < sides; side++) {
    for (let t = 0; t < TIERS; t++) {
      if ((TIER_CUT[t] as number) > cut) break;
      if (!Number.isNaN(d.z[draftAt(si, side, variant, t)] as number)) {
        if (best < 0 || t < best) best = t;
        break;
      }
    }
  }
  return best;
}

/** One world's strip as an SVG group at `y`, with its seed written at the left. */
export function stripGroup(input: StripInput, y: number, cut: number, sides: number): string {
  const { seed, drafts, table, candidates, heights, reach, spans } = input;
  const out: string[] = [];
  out.push(`<text x="2" y="${y + 20}">${seed}</text>`);
  const base = y + 26;
  // The road's height, grey.
  const pts: string[] = [];
  for (let si = 0; si < SLOTS; si++) {
    const z = (SLOT_FIRST + si) * SLOT + SLOT / 2;
    pts.push(`${stripX(z).toFixed(1)},${(base - Math.min(40, Math.max(0, heights[si] as number)) * 0.45).toFixed(1)}`);
  }
  out.push(`<path d="M${pts.join(" L")} L${stripX(19968).toFixed(1)},${base} L${stripX(-19968).toFixed(1)},${base} Z" fill="#d8d8d8" stroke="#999" stroke-width="0.4"/>`);
  // What is kept clear of.
  const block = (z0: number, z1: number, fill: string, opacity: number): void => {
    out.push(`<rect x="${stripX(z0).toFixed(1)}" y="${y + 2}" width="${((z1 - z0) * STRIP_SCALE).toFixed(1)}" height="${STRIP_HEIGHT - 8}" fill="${fill}" opacity="${opacity}"/>`);
  };
  block(-COVE_CLEAR, COVE_CLEAR, "#000", 0.25);
  block(reach[0], reach[1], "#000", 0.85);
  for (const [a, b] of spans) block(a - BRIDGE_CLEAR, b + BRIDGE_CLEAR, "#d00", 0.85);
  // Cells by tier.
  const rows: readonly [number, number][] = [[V_PULL, PULLOFF], [V_BEACH, BEACH], [V_GAS_LARGE, GAS]];
  for (let r = 0; r < rows.length; r++) {
    const [variant, kind] = rows[r] as [number, number];
    for (let si = 0; si < SLOTS; si++) {
      if (drafts.blocked[si] === 1) continue;
      const t = tierOf(drafts, si, variant, variant === V_PULL ? 1 : sides, cut);
      if (t < 0) continue;
      const x = stripX((SLOT_FIRST + si) * SLOT);
      out.push(`<rect x="${x.toFixed(1)}" y="${y + 30 + r * ROW}" width="${(SLOT * STRIP_SCALE).toFixed(1)}" height="${ROW - 1}" fill="${SHADES[kind]![t]}" opacity="0.9"/>`);
    }
  }
  // The candidates: a tick for each pad the land can hold at the cut allowed.
  for (let i = 0; i < candidates.n; i++) {
    const kind = candidates.kind[i] as number;
    const z = candidates.z[i] as number;
    const tier = candidates.tier[i] as number;
    const half = (FORM_LENGTH[candidates.variant[i] as number] as number) / 2;
    out.push(
      `<rect x="${stripX(z - half).toFixed(1)}" y="${y + 30 + 3 * ROW}" width="${Math.max(1.2, half * 2 * STRIP_SCALE).toFixed(1)}" height="${ROW - 2}" fill="${SHADES[kind]![tier]}" opacity="0.9">` +
        `<title>candidate: ${KIND_NAMES[kind]}, slot ${candidates.slot[i]}, z ${z}, ${(candidates.cut[i] as number).toFixed(1)} m of cut (tier ${TIER_CUT[tier]})</title></rect>`,
    );
  }
  // The stops, each at its pad's length.
  for (let i = 0; i < table.n; i++) {
    const kind = table.kind[i] as number;
    const z = table.z[i] as number;
    const half = (table.length[i] as number) / 2;
    const tier = table.tier[i] as number;
    out.push(
      `<rect x="${stripX(z - half).toFixed(1)}" y="${y + 30 + 4 * ROW}" width="${Math.max(2.4, half * 2 * STRIP_SCALE).toFixed(1)}" height="${ROW}" fill="${SHADES[kind]![tier]}" stroke="#000" stroke-width="0.5">` +
        `<title>stop ${i}: ${KIND_NAMES[kind]}, slot ${table.slot[i]}, z ${z}, ${table.side[i] === 1 ? "land" : "sea"} side, ${(table.cut[i] as number).toFixed(1)} m of cut (tier ${TIER_CUT[tier]}), pad ${table.length[i]} by ${table.depth[i]} m</title></rect>`,
    );
  }
  return out.join("\n");
}

/** A sheet of strips, with the key, as one SVG. */
export function stopsSheetSvg(inputs: readonly StripInput[], cut: number, sides: number): string {
  const width = Math.round(STRIP_LEFT + 40000 * STRIP_SCALE + 20);
  const height = 70 + inputs.length * STRIP_HEIGHT;
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Helvetica, Arial, sans-serif" font-size="9">`);
  out.push(`<rect width="100%" height="100%" fill="#ffffff"/>`);
  out.push(`<text x="10" y="14" font-size="12" font-weight="bold">The coast highway's stops, slot by slot (256 m), from the game's own code. Left is south (z -20 km), the town at the middle. Cut allowed: ${cut} m${sides === 2 ? ", both sides" : ", land side"}.</text>`);
  out.push(`<text x="10" y="28">Rows: (a) pull-off with a view, (b) beach access, (c) gas station lot (large), (d) the candidates, (e) the stops the pacing chose. Darkness = tier: dark up to 6 m of cut or a terrace, mid 10 m, light 20 m. Black = the town, grey = the cove's 900 m, red = a bridge and 60 m each end.</text>`);
  for (let k = 0; k < 3; k++) {
    for (let t = 0; t < 3; t++) out.push(`<rect x="${10 + k * 100 + t * 13}" y="36" width="12" height="8" fill="${SHADES[k]![2 - t]}"/>`);
    out.push(`<text x="${10 + k * 100 + 42}" y="44">${KIND_NAMES[k]}</text>`);
  }
  for (let km = -20; km <= 20; km += 5) {
    const x = stripX(km * 1000);
    out.push(`<line x1="${x.toFixed(1)}" y1="50" x2="${x.toFixed(1)}" y2="${height - 4}" stroke="#ddd" stroke-width="0.5"/>`);
    out.push(`<text x="${(x - 8).toFixed(1)}" y="58">${km} km</text>`);
  }
  inputs.forEach((input, i) => out.push(stripGroup(input, 64 + i * STRIP_HEIGHT, cut, sides)));
  out.push("</svg>");
  return out.join("\n");
}
