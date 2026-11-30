/**
 * The estuary's zones and the downtown's waterfront record, drawn: coloured bands with labels, the quay line, the front and main streets, the cross streets and the wharf pier, the terminal's berth and yard,
 * the log pond and the port road. `zonesOverlay` is what the map page lays over the estuary (`&zones=1`); `zonesSvg` is the same over the land and the estuary alone, for a picture of the zones with no plan
 * under them. Not simulation code: for looking.
 */
import type { TownSite } from "../sim/town/site.js";
import { estuaryEnd } from "../sim/town/shore.js";
import { edgeD, zOf } from "../sim/town/port/estuary/bank.js";
import { type EstuaryZones, type Zone, type ZoneUse } from "../sim/town/port/estuary/zones.js";
import { estuarySvg, landSvg } from "./svg.js";

/** The colour of each use's band. */
export const ZONE_FILL: Record<ZoneUse, string> = {
  "cove strip": "#6fc0a0",
  harbour: "#4fb0e8",
  basin: "#2f7fc0",
  downtown: "#f0c040",
  housing: "#b0c870",
  "mill pilings": "#8a7a5a",
  hill: "#7a9a60",
  "highway strip": "#e060a0",
  "coast guard": "#e06050",
  "tank farm": "#d08040",
  "marina shore": "#60b8d8",
  marina: "#3a98c8",
  terminal: "#e87030",
  "industrial frontage": "#a08868",
  mill: "#c05a3a",
  "log pond": "#7a5a32",
  upriver: "#58704a",
  "industrial blocks": "#9a7858",
  "mill housing": "#8a8a58",
};

const r2 = (v: number): number => Math.round(v * 100) / 100;
const esc = (t: string): string => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** A zone's outline: its near edge from its seaward end to its inland end, then its far edge back. */
function bandPoints(site: TownSite, zone: Zone): { x: number; z: number }[] {
  const pts: { x: number; z: number }[] = [];
  const n = Math.max(1, Math.round((zone.x1 - zone.x0) / 16));
  for (let i = 0; i <= n; i++) {
    const x = zone.x0 + ((zone.x1 - zone.x0) * i) / n;
    pts.push({ x, z: zOf(site, zone.bank, edgeD(site, zone.bank, zone.near, x)) });
  }
  for (let i = n; i >= 0; i--) {
    const x = zone.x0 + ((zone.x1 - zone.x0) * i) / n;
    pts.push({ x, z: zOf(site, zone.bank, edgeD(site, zone.bank, zone.far, x)) });
  }
  return pts;
}

/** The svg elements of the zones and the records, in the drawing's own frame (`X`, `Y` map the site's x and z to it, one unit a metre). */
export function zonesOverlay(site: TownSite, zones: EstuaryZones, X: (x: number) => number, Y: (z: number) => number): string[] {
  const out: string[] = [];
  const pt = (p: { x: number; z: number }): string => `${X(p.x)},${Y(p.z)}`;
  out.push(`<g class="zones" font-family="ui-monospace, monospace">`);
  for (const z of zones.zones) {
    const fill = ZONE_FILL[z.use];
    const pts = bandPoints(site, z);
    out.push(`<polygon points="${pts.map(pt).join(" ")}" fill="${fill}" fill-opacity="${z.edge === "water" ? 0.5 : 0.3}" stroke="${fill}" stroke-width="0.8" stroke-opacity="0.9"/>`);
  }
  // Labels after the bands so that none is covered: at the middle of the band.
  for (const z of zones.zones) {
    const mid = (z.x0 + z.x1) / 2;
    const near = edgeD(site, z.bank, z.near, mid);
    const far = edgeD(site, z.bank, z.far, mid);
    const size = z.reach === "cove" ? 9 : 11;
    out.push(`<text x="${X(mid)}" y="${Y(zOf(site, z.bank, (near + far) / 2)) + size / 3}" font-size="${size}" fill="#ffffff" text-anchor="middle" stroke="#000000" stroke-width="0.25" paint-order="stroke">${esc(z.use)}</text>`);
  }
  // The downtown's waterfront: the quay line and wall, the streets, the cross streets, the pier.
  const wf = zones.downtown;
  for (const seg of wf.segments) {
    out.push(`<line x1="${X(seg.wall.a.x)}" y1="${Y(seg.wall.a.z)}" x2="${X(seg.wall.b.x)}" y2="${Y(seg.wall.b.z)}" stroke="#ffffff" stroke-width="2" stroke-dasharray="4 3"/>`);
    out.push(`<line x1="${X(seg.a.x)}" y1="${Y(seg.a.z)}" x2="${X(seg.b.x)}" y2="${Y(seg.b.z)}" stroke="#ff4040" stroke-width="1.6"/>`);
    const at = (off: number): string => {
      const a = { x: seg.a.x + seg.v.x * off, z: seg.a.z + seg.v.z * off };
      const b = { x: seg.b.x + seg.v.x * off, z: seg.b.z + seg.v.z * off };
      return `x1="${X(a.x)}" y1="${Y(a.z)}" x2="${X(b.x)}" y2="${Y(b.z)}"`;
    };
    out.push(`<line ${at(wf.widths.front / 2)} stroke="#e8e0c8" stroke-width="${wf.widths.front}" stroke-opacity="0.55"/>`);
    out.push(`<line ${at(wf.widths.front + wf.widths.row0 + wf.widths.main / 2)} stroke="#e8e0c8" stroke-width="${wf.widths.main}" stroke-opacity="0.55"/>`);
    for (const c of seg.cross) out.push(`<line x1="${X(c.at.x)}" y1="${Y(c.at.z)}" x2="${X(c.back.x)}" y2="${Y(c.back.z)}" stroke="${c.wharf ? "#ffd070" : "#e8e0c8"}" stroke-width="${c.width}" stroke-opacity="0.5"/>`);
    // Each column's last row, to the depth the record gives it.
    for (const c of seg.columns) {
      const a = r2(wf.widths.front + wf.widths.row0 + wf.widths.main);
      const b = a + c.row1Depth;
      const corner = (s: number, off: number): string => pt({ x: seg.a.x + seg.u.x * s + seg.v.x * off, z: seg.a.z + seg.u.z * s + seg.v.z * off });
      if (c.row1Depth > 0) out.push(`<polygon points="${[corner(c.s0, a), corner(c.s1, a), corner(c.s1, b), corner(c.s0, b)].join(" ")}" fill="${c.row1 === "double" ? "#40d0a0" : "#c0d060"}" fill-opacity="0.45" stroke="none"/>`);
      if (c.across) out.push(`<polygon points="${[corner(c.s0, c.depth + 14), corner(c.s1, c.depth + 14), corner(c.s1, c.depth + 14 + 34), corner(c.s0, c.depth + 14 + 34)].join(" ")}" fill="#ff90c0" fill-opacity="0.45" stroke="none"/>`);
    }
  }
  out.push(`<line x1="${X(wf.wharf.pier.a.x)}" y1="${Y(wf.wharf.pier.a.z)}" x2="${X(wf.wharf.pier.b.x)}" y2="${Y(wf.wharf.pier.b.z)}" stroke="#ffd070" stroke-width="${wf.wharf.pier.width}"/>`);
  // The terminal: yard, berth, gate and siding.
  const t = zones.terminal;
  out.push(`<rect x="${X(t.yard.x0)}" y="${Y(t.yard.z1)}" width="${r2(t.yard.x1 - t.yard.x0)}" height="${r2(t.yard.z1 - t.yard.z0)}" fill="#e87030" fill-opacity="0.35" stroke="${t.valid ? "#ffa060" : "#ff2020"}" stroke-width="1.2"/>`);
  out.push(`<line x1="${X(t.berth.a.x)}" y1="${Y(t.berth.a.z)}" x2="${X(t.berth.b.x)}" y2="${Y(t.berth.b.z)}" stroke="#ff4040" stroke-width="3"/>`);
  out.push(`<line x1="${X(t.siding.a.x)}" y1="${Y(t.siding.a.z)}" x2="${X(t.siding.b.x)}" y2="${Y(t.siding.b.z)}" stroke="#303030" stroke-width="2" stroke-dasharray="5 2"/>`);
  out.push(`<circle cx="${X(t.gate.x)}" cy="${Y(t.gate.z)}" r="5" fill="#ffffff" stroke="#000000" stroke-width="0.8"/>`);
  out.push(`<text x="${X((t.yard.x0 + t.yard.x1) / 2)}" y="${Y((t.yard.z0 + t.yard.z1) / 2) + 4}" font-size="11" fill="#ffffff" text-anchor="middle">yard ${(t.yard.area / 10000).toFixed(2)} ha, berth ${Math.round(t.berth.length)} m</text>`);
  // The port road.
  const pr = zones.portRoad;
  const d = (x: number): number => edgeD(site, pr.bank, pr.line, x);
  out.push(`<line x1="${X(pr.x0)}" y1="${Y(zOf(site, pr.bank, d(pr.x0)))}" x2="${X(pr.x1)}" y2="${Y(zOf(site, pr.bank, d(pr.x1)))}" stroke="#b0b0b0" stroke-width="${pr.width}" stroke-opacity="0.6"/>`);
  out.push(`<text x="${X((pr.x0 + pr.x1) / 2)}" y="${Y(zOf(site, pr.bank, d((pr.x0 + pr.x1) / 2))) + 4}" font-size="10" fill="#ffffff" text-anchor="middle">port road</text>`);
  // What was decided.
  const est = site.estuary;
  const lines = [
    `downtown: ${zones.downtownBank === 1 ? "north" : "south"} bank, ${zones.fallback === "none" ? "no fallback" : zones.fallback + " fallback"}`,
    `quay ${Math.round(wf.length)} m, ${zones.quaySegments} segment${zones.quaySegments === 1 ? "" : "s"}, ${wf.rows.two} cols of 2 rows`,
    `terminal: ${zones.terminal.option}${zones.terminal.valid ? "" : " (not valid)"}`,
    `mill: ${zones.mill === null ? "none" : "pond " + zones.mill.pondX0 + " to " + zones.mill.pondX1}`,
  ];
  if (est !== undefined) lines.forEach((t, i) => out.push(`<text x="${X(est.x0 - 370)}" y="${Y(est.axisZ + 60 - i * 16)}" font-size="13" fill="#ffffff">${esc(t)}</text>`));
  out.push("</g>");
  return out;
}

/** A picture of the zones alone, over the land and the estuary: the picture the record is judged by. */
export function zonesSvg(site: TownSite, zones: EstuaryZones, options: { readonly width?: number; readonly title?: string } = {}): string {
  const est = site.estuary;
  if (est === undefined) throw new Error("zonesSvg: the site has no estuary");
  let foot = 0;
  for (let i = 0; i < est.footN.length; i++) foot = Math.max(foot, est.footN[i]! - est.axisZ, est.axisZ - est.footS[i]!);
  const reach = Math.min(foot, 640) + 40;
  const v = { x0: -380, z0: est.axisZ - reach, x1: estuaryEnd(est) + 30, z1: est.axisZ + reach };
  const W = v.x1 - v.x0;
  const H = v.z1 - v.z0;
  const px = options.width ?? 1600;
  const X = (x: number): number => r2(x - v.x0);
  const Y = (z: number): number => r2(v.z1 - z);
  const out: string[] = [];
  // Padded to a square, the zones centred in it, for a viewer that crops a wide picture.
  const M = Math.max(W, H);
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r2((W - M) / 2)} ${r2((H - M) / 2)} ${r2(M)} ${r2(M)}" width="${px}" height="${px}" font-family="ui-monospace, monospace">`);
  out.push(`<title>${esc(options.title ?? "estuary zones")}</title>`);
  out.push(`<rect x="${r2((W - M) / 2)}" y="${r2((H - M) / 2)}" width="${r2(M)}" height="${r2(M)}" fill="#0c1822"/>`);
  const shore: string[] = [];
  for (let i = 0; i < site.shoreX.length; i++) shore.push(`${X(site.shoreX[i]!)},${Y(site.z0 + i * site.step)}`);
  out.push(`<polygon points="${[...shore, `${X(v.x1)},${Y(site.z0 + (site.shoreX.length - 1) * site.step)}`, `${X(v.x1)},${Y(site.z0)}`].join(" ")}" fill="#1c201b"/>`);
  out.push(`<polyline points="${shore.join(" ")}" fill="none" stroke="#5fa8c8" stroke-width="2.2"/>`);
  landSvg(site, v, out, X, Y);
  estuarySvg("water", site, v, out, X, Y);
  estuarySvg("marks", site, v, out, X, Y);
  out.push(...zonesOverlay(site, zones, X, Y));
  out.push("</svg>");
  return out.join("\n");
}
