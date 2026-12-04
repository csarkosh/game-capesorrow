/**
 * The town plan's map page (served at /town.html in development; not part of the build). Plain DOM and
 * CSS in the dark style of the game's title page, no framework.
 *
 *   /town.html?seed=7                one town, on the real coast of world seed 7: the map (pan with the
 *                                    mouse, zoom with the wheel), the history beside it, a legend and
 *                                    the counts; add &site=synthetic for the synthetic site's coast (and &estuary=1, or
 *                                    roadShort, bothShort, roadNear, for an estuary on it)
 *                                    add &zones=1 to draw the estuary's zones and the downtown's waterfront record over it (&terminal=cove
 *                                    for the terminal on the cove)
 *   /town.html?sheet=12&from=1       a contact sheet: twelve towns from consecutive seeds, each with its
 *                                    name, what it was founded for and its bearings under it
 *   /town.html?stops=20261121        the coast highway's stops for a world, as the game's own code makes them: a strip in slots of 256 m
 *                                    like the survey's sheet, with a cut limit (&cut=6, 10 or 20) and &sea=1 for both sides; &prepare=1 makes
 *                                    the table in a worker too and says whether it came back equal to the page's own;
 *                                    ?stops=sheet&from=20261121,1,7 draws several worlds
 */
import { planTown } from "../sim/town/plan.js";
import type { TownPlan } from "../sim/town/types.js";
import type { TownSite } from "../sim/town/site.js";
import { realSite } from "./realSite.js";
import { ESTUARY_VARIANTS, syntheticSite, type EstuaryVariant } from "./syntheticSite.js";
import { harbourSummary } from "../sim/town/port/harbour.js";
import { blockBudget } from "../sim/town/port/growth.js";
import { bayOf } from "../sim/town/blend.js";
import { landOf } from "../sim/town/land.js";
import { BOAT_FILL, DISTRICT_FILL, JUNCTION_FILL, LAND_SHADE, STREET_STROKE, UNIT_STROKE, buildingFill, planSvg, sheetCaption } from "./svg.js";
import { hasPavement } from "../sim/town/junctions.js";
import { estuaryZones } from "../sim/town/port/estuary/zones.js";
import { estuaryEnd } from "../sim/town/shore.js";
import { countByKind, stopsDigest } from "../sim/roadside/stops.js";
import { installStops, prepareStops } from "../sim/roadside/prepare.js";
import { ROADSIDE_GEN } from "../sim/roadside/tunables.js";
import { KIND_NAMES, stopsSheetSvg } from "./stopsSvg.js";
import { stripInput } from "./stopsMake.js";

const STYLE = `
  body { font-family: ui-monospace, monospace; }
  .town { display: grid; grid-template-columns: minmax(0, 1fr) 24rem; height: 100%; }
  .town .map { position: relative; min-width: 0; height: 100%; overflow: hidden; background: #0c1822; cursor: grab; }
  .town .map.drag { cursor: grabbing; }
  .town .map svg { display: block; width: 100%; height: 100%; user-select: none; }
  .town aside { overflow-y: auto; padding: 1rem 1.25rem 2rem; box-sizing: border-box; border-left: 1px solid rgba(198, 222, 222, 0.18); }
  h1 { margin: 0 0 0.25rem; font-size: 1.4rem; letter-spacing: 0.06em; color: #eaf1f1; }
  h2 { margin: 1.25rem 0 0.4rem; font-size: 0.8rem; letter-spacing: 0.12em; text-transform: uppercase; color: #9fb4b4; }
  .sub { color: #9fb4b4; font-size: 0.8rem; }
  .bar { display: flex; gap: 0.4rem; align-items: center; margin: 0.75rem 0; flex-wrap: wrap; }
  button, input[type=number] {
    font: inherit; color: #eaf1f1; background: rgba(198, 222, 222, 0.10); border: 1px solid rgba(198, 222, 222, 0.30);
    border-radius: 3px; padding: 0.3rem 0.65rem;
  }
  button { cursor: pointer; }
  button:hover { background: rgba(214, 234, 234, 0.20); border-color: rgba(214, 234, 234, 0.58); }
  input[type=number] { width: 7.5rem; }
  label { font-size: 0.8rem; color: #9fb4b4; }
  ol.events { list-style: none; margin: 0; padding: 0; }
  ol.events li { margin: 0 0 0.6rem; font-size: 0.82rem; line-height: 1.35; }
  ol.events b { color: #ffcf7a; margin-right: 0.4rem; }
  .legend { display: grid; grid-template-columns: 1fr 1fr; gap: 0.2rem 0.75rem; font-size: 0.75rem; }
  .legend i { display: inline-block; width: 0.9rem; height: 0.7rem; margin-right: 0.4rem; vertical-align: -0.05rem; border: 1px solid rgba(0,0,0,0.5); }
  table.counts { font-size: 0.8rem; border-collapse: collapse; }
  table.counts td { padding: 0.1rem 0.9rem 0.1rem 0; }
  table.counts td:last-child { color: #eaf1f1; }
  .lm { font-size: 0.78rem; margin: 0 0 0.35rem; line-height: 1.3; }
  .lm b { color: #ffd0d0; }
  .sheet { padding: 1rem 1.25rem 2rem; height: 100%; overflow-y: auto; box-sizing: border-box; }
  .sheet .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(20rem, 1fr)); gap: 1rem; }
  .sheet figure { margin: 0; background: #0c1014; border: 1px solid rgba(198, 222, 222, 0.18); padding: 0.4rem; }
  .sheet figure a { color: inherit; text-decoration: none; display: block; }
  .sheet figure svg { width: 100%; height: auto; display: block; }
  .sheet figcaption { font-size: 0.72rem; line-height: 1.35; color: #9fb4b4; padding-top: 0.3rem; }
  .sheet figcaption b { display: block; font-size: 0.85rem; color: #eaf1f1; }
  a.plain { color: #8fd0e8; }
  h3 { margin: 0.7rem 0 0.2rem; font-size: 0.78rem; color: #eaf1f1; }
  table.biz { font-size: 0.72rem; border-collapse: collapse; width: 100%; }
  table.biz td { padding: 0.05rem 0.5rem 0.05rem 0; vertical-align: top; }
  table.biz td:first-child { color: #eaf1f1; }
  table.biz tr.open td:nth-child(3) { color: #2fe06a; }
  table.biz tr.closed td:nth-child(3) { color: #f0a030; }
  table.biz tr.lease td, table.biz tr.boarded td { color: #c88080; }
  table.biz tr.lease td:first-child, table.biz tr.boarded td:first-child { color: #c88080; font-style: italic; }
`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { class?: string } = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  const { class: cls, ...rest } = props;
  if (cls) e.className = cls;
  Object.assign(e, rest);
  for (const k of kids) e.append(k);
  return e;
}

function params(): URLSearchParams {
  return new URLSearchParams(location.search);
}

function setParams(p: Record<string, string | null>): void {
  const q = params();
  for (const [k, v] of Object.entries(p)) {
    if (v === null) q.delete(k);
    else q.set(k, v);
  }
  history.replaceState(null, "", `${location.pathname}?${q.toString()}`);
}

/** `?estuary=1` gives the synthetic coast an estuary; `?estuary=roadShort`, `bothShort` or `roadNear` the plan's stress cases. */
function estuaryOption(): boolean | { variant: EstuaryVariant } {
  const e = params().get("estuary");
  if (e === null || e === "0") return false;
  return Object.prototype.hasOwnProperty.call(ESTUARY_VARIANTS, e) ? { variant: e as EstuaryVariant } : true;
}

function makePlan(seed: number): { plan: TownPlan; site: TownSite } {
  const site = params().get("site") === "synthetic" ? syntheticSite(seed, { estuary: estuaryOption() }) : realSite(seed);
  return { plan: planTown(site, "port"), site };
}

/** Pan with the mouse, zoom with the wheel (about the pointer), reset with a double click. */
function panZoom(host: HTMLElement): void {
  const svg = host.querySelector("svg");
  if (!svg) return;
  const vb0 = (svg.getAttribute("viewBox") ?? "0 0 1 1").split(" ").map(Number) as [number, number, number, number];
  const vb: [number, number, number, number] = [...vb0];
  svg.removeAttribute("width");
  svg.removeAttribute("height");
  // The unit names show once the view is under 170 m across (about six wheel clicks in): below that they are legible.
  const apply = (): void => {
    svg.setAttribute("viewBox", vb.join(" "));
    svg.classList.toggle("zoomed", vb[2] < 170);
  };
  /** Metres per screen pixel (the viewBox is fitted to the element, so the larger ratio rules). */
  const perPx = (): number => {
    const r = svg.getBoundingClientRect();
    return Math.max(vb[2] / r.width, vb[3] / r.height);
  };
  host.addEventListener(
    "wheel",
    (ev) => {
      ev.preventDefault();
      const r = svg.getBoundingClientRect();
      const k = perPx();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      // The point under the pointer, in viewBox units.
      const px = vb[0] + vb[2] / 2 + (ev.clientX - cx) * k;
      const py = vb[1] + vb[3] / 2 + (ev.clientY - cy) * k;
      const f = ev.deltaY < 0 ? 0.85 : 1 / 0.85;
      const nw = Math.max(40, Math.min(vb0[2] * 1.5, vb[2] * f));
      const s = nw / vb[2];
      vb[2] = nw;
      vb[3] *= s;
      const k2 = perPx();
      vb[0] = px - (ev.clientX - cx) * k2 - vb[2] / 2;
      vb[1] = py - (ev.clientY - cy) * k2 - vb[3] / 2;
      apply();
    },
    { passive: false },
  );
  let last: { x: number; y: number } | null = null;
  host.addEventListener("pointerdown", (ev) => {
    last = { x: ev.clientX, y: ev.clientY };
    host.classList.add("drag");
    host.setPointerCapture(ev.pointerId);
  });
  host.addEventListener("pointermove", (ev) => {
    if (!last) return;
    const k = perPx();
    vb[0] -= (ev.clientX - last.x) * k;
    vb[1] -= (ev.clientY - last.y) * k;
    last = { x: ev.clientX, y: ev.clientY };
    apply();
  });
  const up = (): void => {
    last = null;
    host.classList.remove("drag");
  };
  host.addEventListener("pointerup", up);
  host.addEventListener("pointercancel", up);
  host.addEventListener("dblclick", () => {
    vb[0] = vb0[0];
    vb[1] = vb0[1];
    vb[2] = vb0[2];
    vb[3] = vb0[3];
    apply();
  });
}

function junctionSummary(plan: TownPlan): string {
  const n = (k: string): number => plan.junctions.filter((j) => j.kind === k).length;
  const p = plan.junctions.filter((j) => hasPavement(j));
  const marked = p.reduce((sum, j) => sum + j.legs.filter((l) => l.marked).length, 0);
  return `${n("four-way")} four-way, ${n("tee")} tee, ${n("skew")} skew, ${n("bend")} bend, ${n("highway")} on the highway, ${n("alley")} alley mouths, ${n("rail")} rail; ${p.filter((j) => j.control !== "none").length} controlled (${p.filter((j) => j.control === "all-way").length} all-way), ${p.filter((j) => j.control === "none").length} not; ${marked} marked crosswalks; ${p.filter((j) => j.legacy !== null).length} with a closed leg`;
}

/** The town's businesses, by street: name, trade, state and the decade it opened (a vacant bay says since when). */
function businessList(plan: TownPlan): HTMLElement {
  const box = el("div");
  const byStreet: { street: string; rows: { key: number; tr: HTMLTableRowElement }[] }[] = [];
  let n = 0;
  for (const use of plan.uses) {
    const b = plan.buildings[use.building]!;
    for (const u of use.units) {
      let g = byStreet.find((x) => x.street === use.street);
      if (!g) {
        g = { street: use.street, rows: [] };
        byStreet.push(g);
      }
      n++;
      const cls = u.state === "open" ? "open" : u.state === "closed for the day" ? "closed" : u.state === "vacant for lease" ? "lease" : "boarded";
      const tr = el("tr", { class: cls }, el("td", { textContent: u.tenant ? u.tenant.name : "(vacant)" }), el("td", { textContent: u.tenant ? u.tenant.trade : u.past.length > 0 ? `was ${u.past[u.past.length - 1]!.trade}` : "" }), el("td", { textContent: u.state }), el("td", { textContent: u.tenant ? `${u.tenant.opened}s` : `since ${u.vacantSince}` }));
      g.rows.push({ key: b.centre.z * 1e4 + b.centre.x + u.s0 * 1e-3, tr });
    }
  }
  byStreet.sort((p, q) => (p.street === "" ? 1 : q.street === "" ? -1 : p.street.localeCompare(q.street)));
  box.append(el("div", { class: "sub", textContent: `${n} units in ${plan.uses.filter((u) => u.units.length > 0).length} buildings; zoom the map in (or tick business names) to read them` }));
  for (const g of byStreet) {
    g.rows.sort((p, q) => p.key - q.key);
    const table = el("table", { class: "biz" });
    for (const r of g.rows) table.append(r.tr);
    box.append(el("h3", { textContent: g.street === "" ? "(no street)" : g.street }), table);
  }
  return box;
}

function legend(): HTMLElement {
  const box = el("div", { class: "legend" });
  const swatch = (colour: string, label: string, extra = ""): void => {
    const i = el("i");
    i.style.background = colour;
    if (extra) i.style.cssText += extra;
    box.append(el("div", {}, i, label));
  };
  for (const d of Object.keys(DISTRICT_FILL) as (keyof typeof DISTRICT_FILL)[]) swatch(DISTRICT_FILL[d], d);
  const kinds = ["storefront", "hotel", "tavern", "house", "warehouse", "mill shed", "cannery", "port terminal shed", "motel", "big-box store", "church", "school", "hospital", "municipal building", "tsunami refuge", "pier"] as const;
  for (const k of kinds) swatch(buildingFill(k), k);
  swatch("repeating-linear-gradient(45deg, #2a2a2e 0 2px, #e8c050 2px 3px)", "vacant");
  swatch("repeating-linear-gradient(-45deg, #1a0e0e 0 2px, #d04040 2px 3px)", "ruin");
  for (const [state, colour] of Object.entries(UNIT_STROKE)) swatch(colour, `unit: ${state} (a bar at its frontage; a white tick at its door; the name when zoomed in)`);
  for (const s of Object.keys(STREET_STROKE) as (keyof typeof STREET_STROKE)[]) swatch(STREET_STROKE[s], `${s} (street)`);
  swatch("#ff8c2a", "the seam street");
  swatch("#3a3a30", "made ground (fill)");
  swatch("#e8e0c8", "a quay (the downtown's, and the terminal's berth)");
  swatch("#0c1822", "an estuary's water: the channel through the beach, the narrows, the harbour and its taper to the head of tide (the waterline #5fa8c8)");
  swatch("#f4f0e0", "the highway's bridge (a dark casing, a pier mark at each end of the span)");
  swatch("#a8743a", "a trestle of the main line over the water, with the swing span a dark box at the channel's axis");
  swatch("#e89040", "the road inland, up the valley");
  swatch("#a88a5a", "floats (gangways paler)");
  for (const [k, c] of Object.entries(BOAT_FILL)) swatch(c, `boat: ${k}`);
  swatch("#7a7066", "derelict boat (a sunk one is black)");
  swatch("#b0a890", "dead pilings, dolphins");
  swatch("#1c3a40", "the mill's log pond");
  swatch("#a0502a", "a wigwam burner");
  swatch("#6aa4de", "the terminal's yard (barge grey)");
  swatch("#ffffff", "harbour light (beacon red, pier light yellow)");
  swatch("#3affa0", "spawn and its facing");
  swatch(LAND_SHADE.buildable, "land: buildable (gentle, land, off the corridors)");
  swatch(LAND_SHADE.held, "land: gentle but held out (the highway, the rail corridor, a headland, the tideflat)");
  swatch(LAND_SHADE.steep, "land: steeper than 14 percent");
  swatch(LAND_SHADE.cliff, "land: steeper than 30 percent");
  swatch("#d08848", "a block left as woods: the land said no");
  swatch("#78b878", "a block left as woods: the budget ran out");
  swatch("#e0c040", "the railroad's main line and its corridor");
  swatch("#e8e8e8", "the town's spur (a ring at its turnout)");
  swatch("#a8743a", "a spur trestle over open water");
  swatch("#c8b090", "a pole of the power line");
  swatch("#ff9a30", "a street crossing the main line");
  swatch("#f0e8c8", "a public stair");
  swatch("#5ac8ff", "a sidewalk pour, by the side of the street it is on (bluer: poured later); a white line is a curb");
  for (const k of ["four-way", "bend", "tee", "skew", "highway"] as const) swatch(JUNCTION_FILL[k], `a junction: ${k} (dashed outline: ramp-less corners)`);
  swatch("#d02020", "a STOP sign (a ring: stopped all ways)");
  swatch("#ffffff", "a marked crosswalk");
  swatch("#3ad06a", "a leg closed with a planter (a sharp crossing)");
  swatch(JUNCTION_FILL.alley, "an alley's mouth (a driveway apron)");
  swatch("#e8c020", "PAVEMENT ENDS");
  swatch("#ffd24a", "an outlying building (a ring about it)");
  swatch("#7d8084", "a road out, paved");
  swatch("#b09a68", "a road out, gravel");
  swatch("#8a5c34", "a road out, two wheel tracks");
  swatch("#ffcf7a", "a road's destination");
  swatch("#8a7a58", "a made end: turnaround");
  swatch("#d04040", "a made end: barricade");
  swatch("#5fa8c8", "a landing at the water");
  swatch("#d8e8f8", "a parked vehicle (blue-white a daily driver, pale blue a work vehicle, rust a derelict, amber a project car on blocks)");
  swatch("#52b8ff", "a boat trailer (grey: empty)");
  swatch("#d6c25a", "a utility pole, its wires and service drops (pale: a streetlight)");
  swatch("#f2f2f2", "a fence: picket white, board tan, wire green dashed, chain-link blue");
  swatch("#ffb347", "gear (crab pots, buoys, firewood); green dots bins, pink dots mailboxes");
  return box;
}

function showTown(root: HTMLElement, seed: number, opts: { lots: boolean; labels: boolean }): void {
  const { plan, site } = makePlan(seed);
  const t0 = performance.now();
  planTown(site, "port");
  const ms = performance.now() - t0;
  root.replaceChildren();
  const map = el("div", { class: "map" });
  map.innerHTML = planSvg(plan, site, { width: 1600, lots: opts.lots, labels: opts.labels ? "all" : "hall", ...(params().get("site") === "synthetic" ? {} : { seed }), ...(params().get("zones") === "1" && site.estuary !== undefined ? { zones: estuaryZones(site, plan.history, { terminal: params().get("terminal") === "cove" ? "cove" : "estuary" }) } : {}) });
  const aside = el("aside");

  const input = el("input", { type: "number", value: String(seed) });
  const go = (n: number): void => {
    setParams({ seed: String(n), sheet: null });
    showTown(root, n, opts);
  };
  const prev = el("button", { textContent: "< previous" });
  prev.onclick = () => go(seed - 1);
  const nextB = el("button", { textContent: "next >" });
  nextB.onclick = () => go(seed + 1);
  input.onchange = () => go(Math.floor(Number(input.value) || 1));
  const sheetB = el("button", { textContent: "contact sheet" });
  sheetB.onclick = () => {
    setParams({ sheet: "12", from: String(seed), seed: null });
    render(root);
  };
  const lots = el("input", { type: "checkbox", checked: opts.lots });
  lots.onchange = () => showTown(root, seed, { ...opts, lots: lots.checked });
  const labels = el("input", { type: "checkbox", checked: opts.labels });
  labels.onchange = () => showTown(root, seed, { ...opts, labels: labels.checked });
  const names = el("input", { type: "checkbox" });
  names.onchange = () => map.querySelector("svg")?.classList.toggle("names", names.checked);

  const h = plan.history;
  aside.append(
    el("h1", { textContent: plan.name }),
    el("div", { class: "sub", textContent: `a large port - world seed ${seed} - generator ${plan.version}${params().get("site") === "synthetic" ? " - synthetic site" : ""}` }),
    el("div", { class: "bar" }, prev, input, nextB, sheetB),
    el("div", { class: "bar" }, el("label", {}, lots, " lots"), el("label", {}, labels, " all labels"), el("label", {}, names, " business names")),
  );

  aside.append(el("h2", { textContent: "history" }));
  const ol = el("ol", { class: "events" });
  for (const e of h.events) ol.append(el("li", {}, el("b", { textContent: String(e.year) }), e.text));
  aside.append(ol);

  aside.append(el("h2", { textContent: "form" }));
  const seam = plan.seams[0];
  const rows: [string, string][] = [
    ["old grid", `${plan.plats[0]!.bearing.deg} deg, laid to ${h.firstPlat.basis === "wharf" ? "the line of the wharf" : h.firstPlat.basis === "survey" ? "a railroad's survey" : "the wagon road that became the highway"}`],
    ["made ground", `${plan.fill.length} fill pieces behind a ${Math.round(Math.sqrt((plan.quay.b.x - plan.quay.a.x) ** 2 + (plan.quay.b.z - plan.quay.a.z) ** 2))} m quay`],
    ["company grid", "0 deg (the compass)"],
    ["seam", seam ? `${Math.round(seam.angle)} deg` : "none"],
    ["the bay", `the climb ends ${Math.round(bayOf(seed).end)} m inland, over ${Math.round(2 * bayOf(seed).half)} m of coast centred ${Math.round(bayOf(seed).centre)} m ${bayOf(seed).centre >= 0 ? "north" : "south"} of the cove; ${landOf(site).hectares.toFixed(1)} ha buildable`],
    ["blocks", `${plan.counts.blocks} (the old plat ${plan.plats[0]!.columns} x ${plan.plats[0]!.rows}; the history's budget ${blockBudget(h)}), ${plan.woods.length} places left as woods`],
    ["stairs", String(plan.streets.filter((st) => st.kind === "stair").length)],
    ...(site.estuary === undefined ? [] : [["estuary", `water from the narrows to the head of tide ${Math.round(estuaryEnd(site.estuary) - site.estuary.x0)} m up; the highway's bridge ${Math.round(site.estuary.bridge.zB - site.estuary.bridge.zA)} m with its water ${Math.round(site.estuary.bridge.waterHalf * 2)} m wide; ${plan.quays.length} quays; the road inland leaves the highway at the bridge's ${site.estuary.road.side === -1 ? "south" : "north"} end`] as [string, string]]),
    ["railroad", `${plan.rail.crossings.length} crossings of the line; ${plan.rail.spurs.length === 0 ? "no spur" : `a spur of ${plan.rail.spurs[0]!.points.length} points, least radius ${Math.round(plan.rail.spurs[0]!.radius)} m`}`],
    ["outlying", `${plan.counts.outskirts} buildings past the last blocks`],
    ["lots", String(plan.counts.lots)],
    ["buildings", `${plan.counts.buildings}: ${plan.counts.open} open, ${plan.counts.vacant} vacant, ${plan.counts.ruin} ruin`],
    ["streets", `${plan.counts.streets}, ${plan.ends.length} made ends`],
    ["props", `${plan.props.vehicles.length} vehicles, ${plan.props.trailers.length} trailers, ${plan.props.poles.length} poles, ${plan.props.fences.length} fence runs, ${plan.props.bins.length} bins, ${plan.props.mailboxes.length} mailboxes, ${plan.props.gear.length} pieces of gear`],
    ["junctions", junctionSummary(plan)],
    ["roads out", plan.roads.length === 0 ? "none" : plan.roads.map((r) => `${r.name} to ${r.destination.kind}`).join("; ")],
    ["harbour", harbourSummary(plan.harbour)],
    ["made in", `${ms.toFixed(1)} ms`],
  ];
  const table = el("table", { class: "counts" });
  for (const [k, v] of rows) table.append(el("tr", {}, el("td", { textContent: k }), el("td", { textContent: v })));
  aside.append(table);

  aside.append(el("h2", { textContent: "landmarks" }));
  for (const l of plan.landmarks) aside.append(el("p", { class: "lm" }, el("b", { textContent: l.name }), ` - ${l.text}`));

  aside.append(el("h2", { textContent: "businesses" }), businessList(plan));

  aside.append(el("h2", { textContent: "legend" }), legend());
  root.append(el("div", { class: "town" }, map, aside));
  panZoom(map);
}

function showSheet(root: HTMLElement, count: number, from: number): void {
  root.replaceChildren();
  const sheet = el("div", { class: "sheet" });
  const prev = el("button", { textContent: "< earlier" });
  prev.onclick = () => {
    setParams({ from: String(from - count) });
    render(root);
  };
  const nextB = el("button", { textContent: "later >" });
  nextB.onclick = () => {
    setParams({ from: String(from + count) });
    render(root);
  };
  sheet.append(
    el("h1", { textContent: "There’s something haunting Port Ashford - towns side by side" }),
    el("div", { class: "sub", textContent: `${count} large ports from seeds ${from} to ${from + count - 1}. Click one to open it.` }),
    el("div", { class: "bar" }, prev, nextB),
  );
  const grid = el("div", { class: "grid" });
  for (let i = 0; i < count; i++) {
    const seed = from + i;
    const { plan, site } = makePlan(seed);
    const cap = sheetCaption(plan, site, params().get("site") === "synthetic" ? undefined : seed);
    const a = el("a", { href: `?seed=${seed}` });
    a.innerHTML = planSvg(plan, site, { width: 480, labels: "hall", furniture: false, bare: true });
    a.querySelector("svg")?.removeAttribute("height");
    const figcaption = el("figcaption", {}, el("b", { textContent: cap[0]! }), ...cap.slice(1).flatMap((c) => [c, el("br")]));
    grid.append(el("figure", {}, a, figcaption));
  }
  sheet.append(grid);
  root.append(sheet);
}

/** The development page's proof of the prepare hook: one round trip to a worker and back gives the table the page's own thread makes. */
async function prepareRoundTrip(seed: number): Promise<string> {
  const t0 = performance.now();
  const worker = new Worker(new URL("./stopsWorker.ts", import.meta.url), { type: "module" });
  const reply = await new Promise<{ table: ReturnType<typeof prepareStops>; ms: number }>((resolve, reject) => {
    worker.onmessage = (e): void => resolve(e.data as { table: ReturnType<typeof prepareStops>; ms: number });
    worker.onerror = (e): void => reject(new Error(e.message));
    worker.postMessage({ seed });
  });
  const trip = performance.now() - t0;
  worker.terminate();
  const t1 = performance.now();
  const mine = prepareStops(seed);
  const own = performance.now() - t1;
  const equal = stopsDigest(reply.table) === stopsDigest(mine);
  const installed = installStops(seed, reply.table);
  document.body.dataset.roundtrip = equal ? "equal" : "different";
  return `prepare round trip: ${equal ? "equal" : "DIFFERENT"} (digest ${stopsDigest(reply.table)} from the worker, ${stopsDigest(mine)} from this thread; ${reply.table.n} stops); installed: ${installed}; the worker made it in ${reply.ms.toFixed(0)} ms, the round trip took ${trip.toFixed(0)} ms, this thread made it in ${own.toFixed(0)} ms (a functional proof, not a timing)`;
}

function showStops(root: HTMLElement, seeds: number[], cut: number, sea: boolean): void {
  root.replaceChildren();
  const sides = sea ? 2 : 1;
  const wrap = el("div", { class: "sheet" });
  wrap.append(el("h1", { textContent: "The coast highway's stops" }), el("div", { class: "sub", textContent: `world ${seeds.join(", ")} - cut allowed ${cut} m - ${sea ? "both sides" : "land side"} - generator version of the stops ${ROADSIDE_GEN}` }));
  const input = el("input", { type: "number", value: String(seeds[0]) });
  input.onchange = () => {
    setParams({ stops: String(Math.floor(Number(input.value) || 1)) });
    render(root);
  };
  const cutSel = el("select", {});
  for (const c of [6, 10, 20]) cutSel.append(el("option", { value: String(c), textContent: `${c} m`, selected: c === cut }));
  cutSel.onchange = () => {
    setParams({ cut: cutSel.value });
    render(root);
  };
  const seaBox = el("input", { type: "checkbox", checked: sea });
  seaBox.onchange = () => {
    setParams({ sea: seaBox.checked ? "1" : null });
    render(root);
  };
  wrap.append(el("div", { class: "bar" }, input, el("label", {}, "cut ", cutSel), el("label", {}, seaBox, " sea side too")));
  const inputs = seeds.map((s) => stripInput(s, cut, sides));
  const svgHost = el("div", { class: "stops" });
  svgHost.innerHTML = stopsSheetSvg(inputs, cut, sides);
  svgHost.style.overflowX = "auto";
  svgHost.style.background = "#fff";
  wrap.append(svgHost);
  for (const inp of inputs) {
    const t = inp.table;
    const kinds = countByKind(t);
    wrap.append(
      el("h2", { textContent: `world ${inp.seed}: ${t.n} stops chosen from ${inp.candidates.n} candidates (${KIND_NAMES.map((n, k) => `${kinds[k]} ${n}`).join(", ")}), digest ${stopsDigest(t)}` }),
    );
    const table = el("table", { class: "counts" });
    for (let i = 0; i < t.n; i++) {
      table.append(
        el("tr", {}, ...[`${i}`, KIND_NAMES[t.kind[i] as number]!, `slot ${t.slot[i]}`, `z ${t.z[i]}`, t.side[i] === 1 ? "land" : "sea", `${(t.cut[i] as number).toFixed(1)} m cut`, `${t.length[i]} x ${t.depth[i]} m`].map((c) => el("td", { textContent: c }))),
      );
    }
    wrap.append(table);
  }
  const report = el("div", { class: "sub", id: "roundtrip" });
  if (params().get("prepare") === "1") {
    report.textContent = "prepare round trip: running...";
    prepareRoundTrip(seeds[0]!).then(
      (line) => (report.textContent = line),
      (err: unknown) => {
        document.body.dataset.roundtrip = "failed";
        report.textContent = `prepare round trip failed: ${String(err)}`;
      },
    );
  }
  wrap.append(report);
  root.append(wrap);
}

function render(root: HTMLElement): void {
  const q = params();
  const stops = q.get("stops");
  if (stops !== null) {
    const cutQ = Number(q.get("cut") ?? "10");
    const cut = [6, 10, 20].includes(cutQ) ? cutQ : 10;
    const seeds = (stops === "sheet" ? (q.get("from") ?? "20261121,1,7") : stops).split(",").map((n) => Math.floor(Number(n) || 1));
    showStops(root, seeds, cut, q.get("sea") === "1");
    return;
  }
  const sheet = q.get("sheet");
  if (sheet !== null) {
    const count = Math.max(1, Math.min(48, Math.floor(Number(sheet) || 12)));
    showSheet(root, count, Math.floor(Number(q.get("from") ?? "1") || 1));
  } else {
    showTown(root, Math.floor(Number(q.get("seed") ?? "1") || 1), { lots: true, labels: true });
  }
}

const style = document.createElement("style");
style.textContent = STYLE;
document.head.append(style);
const app = document.getElementById("app");
if (app) render(app);
