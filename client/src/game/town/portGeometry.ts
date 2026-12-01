/**
 * What a working port on an estuary has that the cove's did not, drawn simply and each recognisable across the water: the SHIP at the terminal's berth (a hull lofted through a few stations, and by what it carries a bulk carrier
 * with its cranes and hatches, a log ship with a deck load, a container ship with stacks of boxes, a car carrier's tall box, a reefer), the grain ELEVATOR (a headhouse among its silos, a gallery to the berth, the ship loader's
 * boom at the spout), the TANKS of the tank farm, the lumber and pallet stacks of a yard, the harbour master's FUEL FLOAT (a tank, a pump) and the boatyard's TRAVEL LIFT (a yellow gantry on wheels over the pier's head), and the rock
 * mound the harbour's light stands on at the end of a jetty. Plain arrays, a function of the plan's data and the ground's height, no random call (what varies comes from `hash01`).
 */
import { hash01, scaled, type Rgb, type Vec3 } from "./meshBuilder.js";
import { withMat } from "./materials.js";
import { GLASS, ROOF_METAL, STEEL, STEEL_RUST, TIMBER, TIMBER_WEATHERED } from "./palette.js";
import { SEA, type Sink, type TownGround } from "./townTypes.js";
import type { Ship, TravelLift, YardItem } from "../../sim/town/types.js";

const CONCRETE: Rgb = [0.5, 0.5, 0.48];
const HULL: readonly Rgb[] = [[0.1, 0.13, 0.2], [0.42, 0.1, 0.08], [0.12, 0.22, 0.18], [0.14, 0.14, 0.15], [0.3, 0.12, 0.1], [0.08, 0.2, 0.32], [0.2, 0.2, 0.22], [0.34, 0.34, 0.34]];
const BOX: readonly Rgb[] = [[0.5, 0.15, 0.1], [0.12, 0.25, 0.45], [0.15, 0.35, 0.2], [0.45, 0.45, 0.43], [0.65, 0.4, 0.1], [0.3, 0.12, 0.3]];
const BARK: Rgb = [0.2, 0.14, 0.09];
const LOG_END: Rgb = [0.55, 0.45, 0.3];
const YELLOW: Rgb = [0.8, 0.62, 0.08];
const DECKHOUSE: Rgb = [0.86, 0.86, 0.82];
const BOOT: Rgb = [0.35, 0.08, 0.06];

const UP: Vec3 = [0, 1, 0];

/** The underside of a drum: a disc at its foot facing down, so that no drum is open from below (a face's back must show something: `openFaces.test.ts`). */
function foot(m: { poly: (pts: Vec3[], hint: Vec3, colour: Rgb) => void }, x: number, z: number, y: number, r: number, colour: Rgb, sides: number): void {
  const pts: Vec3[] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    pts.push([x + Math.cos(a) * r, y, z + Math.sin(a) * r]);
  }
  m.poly(pts, [0, -1, 0], colour);
}

/** The ship's half-beam as a share of its beam at a share `t` of its length from the stern: a square stern, a full middle and a bow that comes to a point. */
const STATIONS: readonly (readonly [number, number])[] = [[0, 0.78], [0.06, 0.94], [0.2, 1], [0.7, 1], [0.84, 0.9], [0.92, 0.62], [0.97, 0.3], [1, 0.04]];

/** A ship lying at a berth: the hull, then what it carries. */
export function shipGeometry(g: TownGround, sink: Sink, ship: Ship): void {
  const cx = g.anchor.x + ship.x;
  const cz = g.anchor.z + ship.z;
  const hx = ship.heading.x;
  const hz = ship.heading.z;
  const ax = hz;
  const az = -hx;
  const L = ship.length;
  const B = ship.beam;
  const hull = HULL[ship.colour % HULL.length] as Rgb;
  const high = ship.kind === "car carrier" ? 17 : ship.kind === "container ship" ? 8 : 6.2;
  // A point of the ship: `a` from the middle along its length (toward the bow), `b` across (toward the right of the heading), `y` the height.
  const P = (a: number, b: number, y: number): Vec3 => [cx + hx * a + ax * b, y, cz + hz * a + az * b];
  const m = sink(cx, cz);
  const halfAt = (t: number): number => {
    for (let k = 0; k + 1 < STATIONS.length; k++) {
      const s0 = STATIONS[k] as readonly [number, number];
      const s1 = STATIONS[k + 1] as readonly [number, number];
      if (t <= s1[0]) return ((s0[1] + ((s1[1] - s0[1]) * (t - s0[0])) / (s1[0] - s0[0])) * B) / 2;
    }
    return 0;
  };
  const free = high;
  const boot = 1.6;
  withMat("steel", () => {
    for (let k = 0; k + 1 < STATIONS.length; k++) {
      const t0 = (STATIONS[k] as readonly [number, number])[0];
      const t1 = (STATIONS[k + 1] as readonly [number, number])[0];
      const a0 = -L / 2 + t0 * L;
      const a1 = -L / 2 + t1 * L;
      const h0 = halfAt(t0);
      const h1 = halfAt(t1);
      for (const side of [-1, 1]) {
        const nrm: Vec3 = [ax * side + hx * (h0 - h1) * 0.05, 0.05, az * side + hz * (h0 - h1) * 0.05];
        // The boot topping, a band of red down to the keel, and the hull over it.
        m.poly([P(a0, side * h0, -ship.draft), P(a1, side * h1, -ship.draft), P(a1, side * h1, boot), P(a0, side * h0, boot)], side < 0 ? [-nrm[0], 0, -nrm[2]] : [nrm[0], 0, nrm[2]], BOOT, undefined, { back: true });
        m.poly([P(a0, side * h0, boot), P(a1, side * h1, boot), P(a1, side * h1, free), P(a0, side * h0, free)], side < 0 ? [-nrm[0], 0, -nrm[2]] : [nrm[0], 0, nrm[2]], hull, undefined, { back: true });
      }
      // The deck.
      m.poly([P(a0, -h0, free), P(a1, -h1, free), P(a1, h1, free), P(a0, h0, free)], UP, [0.3, 0.3, 0.28], undefined, { back: true });
    }
    // The stern, a flat transom.
    const hs = halfAt(0);
    m.poly([P(-L / 2, -hs, -ship.draft), P(-L / 2, hs, -ship.draft), P(-L / 2, hs, free), P(-L / 2, -hs, free)], [-hx, 0, -hz], scaled(hull, 0.9), undefined, { back: true });
  });
  const deck = free;
  const hb = (t: number): number => halfAt(t);
  // A box lying along the ship at a station.
  const bx = (a: number, b: number, y0: number, hl: number, hw: number, h: number, c: Rgb, top: Rgb = c): void => {
    const p = P(a, b, y0);
    // (A box that stands on the deck has no underside: the deck's own back is there, and a second face looking down in its plane is a pair for the depth buffer.)
    m.box(p[0], p[2], y0, hx, hz, hl, hw, h, c, top, true, y0 === deck ? null : undefined);
  };
  const mast = (a: number, b: number, y0: number, h: number, r: number, c: Rgb): void => {
    const p = P(a, b, y0);
    m.cylinder(p[0], p[2], y0, r, h, 6, c, c);
  };
  // A crane: a mast and a boom out over the hold, leaning toward the middle of the ship's width.
  const crane = (a: number, side: number, h: number): void => {
    withMat("steel", () => {
      mast(a, side * (B * 0.34), deck, h, 0.5, YELLOW);
      const top = P(a, side * (B * 0.34), deck + h);
      const tip = P(a, side * (B * 0.34) - side * (B * 0.34 + 2), deck + h * 0.55);
      m.prism(top, tip, 0.22, 5, scaled(YELLOW, 0.9), YELLOW);
    });
  };
  const house = (aft: number, hl: number, storeys: number): void => {
    // The accommodation: a white block of decks with a bridge on top and a funnel behind it.
    withMat("painted", () => {
      bx(aft, 0, deck, hl, B * 0.4, storeys * 2.8, DECKHOUSE, scaled(DECKHOUSE, 0.9));
      bx(aft + hl * 0.3, 0, deck + storeys * 2.8, hl * 0.7, B * 0.44, 2.6, DECKHOUSE, scaled(DECKHOUSE, 0.85));
      // The bridge's windows, a dark band round its front.
      const f = P(aft + hl * 0.3 + hl * 0.7 + 0.04, 0, deck + storeys * 2.8 + 0.9);
      m.box(f[0], f[2], deck + storeys * 2.8 + 0.9, hx, hz, 0.02, B * 0.4, 1, GLASS, GLASS);
      const funnel = P(aft - hl * 0.4, 0, deck + storeys * 2.8);
      m.cylinder(funnel[0], funnel[2], deck + storeys * 2.8, 1.6, 4, 8, scaled(hull, 1.1), STEEL, 1.4);
      const band = P(aft - hl * 0.4, 0, deck + storeys * 2.8 + 3.2);
      // (The band stands 5 cm proud of the funnel it rings: flush with it, its side would be a face in plane with the funnel's.)
      m.cylinder(band[0], band[2], deck + storeys * 2.8 + 3.2, 1.5, 0.8, 8, [0.7, 0.55, 0.1], STEEL, 1.45);
    });
  };
  switch (ship.kind) {
    case "bulker": {
      house(-L * 0.4, L * 0.05, 4);
      // Five hatches in a row with a crane between each pair.
      for (let k = 0; k < 5; k++) {
        const a = -L * 0.28 + k * L * 0.13;
        withMat("steel", () => bx(a, 0, deck, L * 0.045, B * 0.3, 1.2, [0.36, 0.38, 0.4], [0.3, 0.32, 0.34]));
      }
      for (let k = 0; k < 4; k++) for (const s of [-1, 1]) if (k % 2 === 0 || s === 1) crane(-L * 0.215 + k * L * 0.13, s, 11);
      withMat("steel", () => mast(L * 0.38, 0, deck, 5, 0.3, STEEL));
      break;
    }
    case "log ship": {
      house(-L * 0.4, L * 0.05, 4);
      // The deck load: logs stacked in three bays, rows of fewer on each other, held by stanchions.
      for (let bay = 0; bay < 3; bay++) {
        const a = -L * 0.22 + bay * L * 0.22;
        for (let row = 0; row < 4; row++) {
          const n = 6 - row;
          for (let k = 0; k < n; k++) {
            const b = (k - (n - 1) / 2) * 1.5;
            const y = deck + 0.8 + row * 1.2;
            withMat("bark", () => m.prism(P(a - L * 0.085, b, y), P(a + L * 0.085, b, y), 0.62, 6, scaled(BARK, 0.8 + 0.4 * hash01(bay * 31 + row * 7 + k, 21)), LOG_END));
          }
        }
        for (const s of [-1, 1]) withMat("steel", () => mast(a, s * 4.9, deck, 6, 0.12, STEEL));
      }
      for (const a of [-L * 0.11, L * 0.11]) for (const s of [-1, 1]) crane(a, s, 12);
      break;
    }
    case "container ship": {
      house(L * 0.2, L * 0.04, 5);
      // Bays of boxes forward and aft of the house: three across the beam's third, stacks of three to five high.
      const bays: [number, number][] = [[-L * 0.4, L * 0.08], [-L * 0.28, L * 0.08], [-L * 0.16, L * 0.08], [-L * 0.04, L * 0.08], [L * 0.31, L * 0.08], [L * 0.43, L * 0.08]];
      let id = 0;
      for (const [a, hl] of bays) {
        for (let s = 0; s < 3; s++) {
          const b = (s - 1) * (B * 0.28);
          const hgt = 3 + Math.floor(hash01(id++ * 13 + 5, 22) * 3);
          for (let h = 0; h < hgt; h++) {
            const c = BOX[Math.floor(hash01(id * 7 + h, 23) * BOX.length)] as Rgb;
            withMat("ribbed", () => bx(a, b, deck + h * 2.6, hl, B * 0.13, 2.5, c, scaled(c, 1.1)));
          }
        }
      }
      break;
    }
    case "car carrier": {
      // A tall slab-sided box over the deck, a bridge forward on top of it and a ramp door aft in the side.
      withMat("painted", () => {
        bx(-L * 0.05, 0, deck, L * 0.43, B * 0.47, 11, scaled(hull, 1.15), scaled(hull, 1.25));
        bx(L * 0.33, 0, deck + 11, L * 0.06, B * 0.4, 5, DECKHOUSE, scaled(DECKHOUSE, 0.9));
        const f = P(L * 0.39 + 0.04, 0, deck + 13);
        m.box(f[0], f[2], deck + 13, hx, hz, 0.02, B * 0.36, 1, GLASS, GLASS);
        const funnel = P(-L * 0.36, 0, deck + 11);
        m.cylinder(funnel[0], funnel[2], deck + 11, 1.7, 3.4, 8, scaled(hull, 1.2), STEEL, 1.5);
      });
      // Rows of portholes along the box's side.
      for (let k = 0; k < 14; k++) for (const s of [-1, 1]) {
        const a = -L * 0.44 + k * L * 0.065;
        const p = P(a, s * (B * 0.47 + 0.03), deck + 8);
        m.box(p[0], p[2], deck + 8, hx, hz, 0.5, 0.02, 0.9, [0.08, 0.08, 0.1], [0.08, 0.08, 0.1]);
      }
      break;
    }
    case "reefer": {
      house(-L * 0.38, L * 0.05, 3);
      for (let k = 0; k < 3; k++) withMat("steel", () => bx(-L * 0.18 + k * L * 0.2, 0, deck, L * 0.06, B * 0.3, 1.1, [0.7, 0.72, 0.74], [0.6, 0.62, 0.64]));
      for (const a of [-L * 0.08, L * 0.12]) for (const s of [-1, 1]) crane(a, s, 9);
      break;
    }
  }
  // The bow's stem, a mooring winch forward and the bollard lines drawn as dark ropes to the quay.
  void hb;
  withMat("steel", () => {
    const w = P(L * 0.43, 0, deck);
    m.cylinder(w[0], w[2], deck, 0.9, 1.1, 8, STEEL_RUST, STEEL_RUST);
  });
}

/** A silo, headhouse and gallery of a grain elevator; the loader's boom at the spout comes from the terminal's record. */
export function elevatorGeometry(g: TownGround, sink: Sink, it: YardItem, spout: { x: number; z: number } | null): void {
  const x = g.anchor.x + it.x;
  const z = g.anchor.z + it.z;
  const y0 = g.heightAt(x, z);
  const m = sink(x, z);
  // Eight silos, two rows of four along x, a headhouse across the middle of them.
  withMat("concrete", () => {
    for (let row = -1; row <= 1; row += 2) {
      for (const dx of [-16.4, -8.8, 8.8, 16.4]) {
        const cx = x + dx;
        const cz = z + row * 4.2;
        // (Backed: nothing keeps a walker out of a silo, and its wall is a single sheet that is not there from inside.)
        m.cylinder(cx, cz, y0, 3.5, 30, 12, CONCRETE, CONCRETE, 3.5, true);
        foot(m, cx, cz, y0, 3.5, CONCRETE, 12);
        m.cylinder(cx, cz, y0 + 30, 3.6, 3, 12, scaled(CONCRETE, 0.8), ROOF_METAL, 0.6);
      }
    }
    // The workhouse between the two pairs: a tall box, the headhouse above it taller still with its cap.
    // (Its base sits 4 cm into the ground, under the silos' feet: a base at their height would be a face looking down in plane with theirs where they overlap.)
    m.box(x, z, y0 - 0.04, 1, 0, 7, 8.4, it.height - 8 + 0.04, scaled(CONCRETE, 1.05), scaled(CONCRETE, 0.8));
    m.box(x, z, y0 + it.height - 8, 1, 0, 4.4, 5, 8, scaled(CONCRETE, 1.1), ROOF_METAL);
  });
  withMat("steel", () => {
    m.box(x, z, y0 + it.height, 1, 0, 3.4, 4, 1.4, STEEL, ROOF_METAL);
    // A belt gallery along the silos' tops, on posts.
    m.box(x, z, y0 + 33.4, 1, 0, 17.6, 0.9, 1.6, STEEL, STEEL);
  });
  if (spout === null) return;
  // The gallery from the headhouse down to the loader at the berth: a covered conveyor on trestles, and the loader (a post, a boom out over the ship).
  const sx = g.anchor.x + spout.x;
  const sz = g.anchor.z + spout.z;
  const top: Vec3 = [x, y0 + it.height - 6, z];
  const loaderTop: Vec3 = [sx, y0 + 15, sz];
  withMat("steel", () => {
    m.prism(top, loaderTop, 0.9, 4, [0.62, 0.62, 0.6], STEEL);
    m.prism([sx, y0, sz], loaderTop, 0.55, 6, STEEL, STEEL);
    const dx = sx - x;
    const dz = sz - z;
    const len = Math.sqrt(dx * dx + dz * dz) || 1;
    // The boom reaches 18 m on out over the water, past the quay's face, and a chute hangs from its end.
    const tip: Vec3 = [sx + (dx / len) * 18, y0 + 14.2, sz + (dz / len) * 18];
    m.prism(loaderTop, tip, 0.5, 4, [0.7, 0.62, 0.2], STEEL);
    m.prism(tip, [tip[0], tip[1] - 5, tip[2]], 0.35, 6, STEEL_RUST, STEEL_RUST);
    // Trestles under the gallery every 14 m.
    for (let s = 12; s < len - 4; s += 14) {
      const px = x + (dx / len) * s;
      const pz = z + (dz / len) * s;
      const h = y0 + it.height - 6 + ((15 - (it.height - 6)) * s) / len;
      m.prism([px, y0, pz], [px, h - 0.8, pz], 0.28, 4, STEEL, STEEL);
    }
  });
}

/** A tank of the tank farm: a squat steel cylinder with a shallow cone roof, a spiral stair as a ladder, a rim of handrail, and a low bund of concrete round the group (one wall each). */
export function tankGeometry(g: TownGround, sink: Sink, it: YardItem, id: number): void {
  const x = g.anchor.x + it.x;
  const z = g.anchor.z + it.z;
  const y0 = g.heightAt(x, z);
  const m = sink(x, z);
  const colour: Rgb = hash01(id, 31) < 0.5 ? [0.78, 0.78, 0.74] : [0.62, 0.64, 0.66];
  withMat("steel", () => {
    // (Backed: a tank a walker can stand inside shows its single-sheet wall as nothing from there.)
    m.cylinder(x, z, y0, it.halfX, it.height, 16, colour, colour, it.halfX, true);
    foot(m, x, z, y0, it.halfX, colour, 16);
    m.cylinder(x, z, y0 + it.height, it.halfX + 0.1, 1.2, 16, scaled(colour, 0.8), scaled(colour, 0.7), 0.5);
    // A stair up the side.
    for (let k = 0; k < 6; k++) {
      const a = 0.5 + k * 0.3;
      const rx = x + Math.cos(a) * (it.halfX + 0.5);
      const rz = z + Math.sin(a) * (it.halfX + 0.5);
      m.box(rx, rz, y0 + (it.height * k) / 6, Math.cos(a + Math.PI / 2), Math.sin(a + Math.PI / 2), 0.9, 0.4, 0.3, STEEL_RUST, STEEL_RUST);
    }
  });
  // The tank stands in a ring of low concrete wall (a bund).
  withMat("concrete", () => {
    const r = it.halfX + 3;
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      m.box(x + Math.cos(a) * r, z + Math.sin(a) * r, y0, Math.cos(a + Math.PI / 2), Math.sin(a + Math.PI / 2), r * 0.95, 0.2, 0.8, CONCRETE, CONCRETE);
    }
  });
}

/** A stack of lumber (bundles of boards under straps) and a few pallets of sacks and crates. */
export function stackGeometry(g: TownGround, sink: Sink, it: YardItem, id: number): void {
  const x = g.anchor.x + it.x;
  const z = g.anchor.z + it.z;
  const y0 = g.heightAt(x, z);
  const m = sink(x, z);
  if (it.kind === "lumber stack") {
    for (let r = 0; r < 4; r++) {
      const c: Rgb = [0.62 + 0.05 * hash01(id * 5 + r, 33), 0.5, 0.3];
      withMat("boards", () => m.box(x, z, y0 + r * 1.15, 0, 1, it.halfX, it.halfZ, 1.15, c, scaled(c, 1.1)));
    }
    withMat("steel", () => {
      for (let s = -0.7; s <= 0.71; s += 0.7) m.box(x, z + s * it.halfZ, y0, 0, 1, it.halfX + 0.03, 0.05, 4.8, [0.15, 0.15, 0.15], [0.15, 0.15, 0.15], true, null);
    });
    return;
  }
  for (let k = 0; k < 6; k++) {
    const px = x + ((k % 3) - 1) * 2.8;
    const pz = z + (Math.floor(k / 3) - 0.5) * 3.2;
    const c = BOX[Math.floor(hash01(id * 9 + k, 34) * BOX.length)] as Rgb;
    withMat("painted", () => {
      m.box(px, pz, y0, 1, 0, 1.2, 1.4, 0.15, TIMBER, TIMBER);
      m.box(px, pz, y0 + 0.15, 1, 0, 1.1, 1.3, 1.2 + 0.5 * hash01(id * 3 + k, 35), c, scaled(c, 1.1));
    });
  }
}

/** The harbour master's fuel float: a tank, a pump post with its hose, a rail. */
export function fuelFloatGeometry(g: TownGround, sink: Sink): void {
  const ff = g.plan.harbour.fuelFloat;
  if (ff === null) return;
  const d = g.plan.decks[ff.float];
  if (d === undefined) return;
  const x = g.anchor.x + ff.tank.x;
  const z = g.anchor.z + ff.tank.z;
  const m = sink(x, z);
  const y = d.top;
  withMat("steel", () => {
    m.cylinder(x, z, y, 1.1, 1.9, 10, [0.8, 0.8, 0.76], [0.7, 0.7, 0.66]);
    foot(m, x, z, y, 1.1, [0.7, 0.7, 0.66], 10);
    m.box(x, z - 3.2, y, 1, 0, 0.35, 0.3, 1.5, [0.7, 0.12, 0.1], [0.6, 0.1, 0.08]);
    m.box(x, z - 3.2, y + 1.5, 1, 0, 0.45, 0.35, 0.3, [0.2, 0.2, 0.22], [0.2, 0.2, 0.22]);
    // The hose, a black line from the pump's head to a nozzle on a hook, and a warning-red rail round the tank.
    m.prism([x + 0.4, y + 1.4, z - 3.2], [x + 0.9, y + 0.6, z - 3.0], 0.04, 4, [0.05, 0.05, 0.05]);
  });
}

/** A travel lift: a gantry on four wheels straddling the slip at the pier's head, two beams along it, cross beams and two slings. */
export function travelLiftGeometry(g: TownGround, sink: Sink, t: TravelLift): void {
  const x = g.anchor.x + t.x;
  const z = g.anchor.z + t.z;
  const m = sink(x, z);
  const ux = t.axis.x;
  const uz = t.axis.z;
  const vx = uz;
  const vz = -ux;
  const y0 = 2.6;
  const hl = t.length / 2;
  const hs = t.span / 2;
  const at = (a: number, b: number, y: number): Vec3 => [x + ux * a + vx * b, y, z + uz * a + vz * b];
  withMat("painted", () => {
    // Four legs, each a pair of blue posts on a wheel bogie, tied at the top by the beams.
    for (const a of [-hl, hl]) {
      for (const b of [-hs, hs]) {
        const p = at(a, b, y0);
        m.box(p[0], p[2], y0 + 0.1, ux, uz, 0.5, 0.35, 0.7, [0.1, 0.1, 0.1], [0.1, 0.1, 0.1]);
        m.box(p[0], p[2], y0 + 0.8, ux, uz, 0.35, 0.3, t.height - 1.2, [0.1, 0.25, 0.5], [0.1, 0.25, 0.5]);
      }
    }
    for (const b of [-hs, hs]) {
      const c = at(0, b, y0 + t.height - 0.7);
      m.box(c[0], c[2], y0 + t.height - 0.7, ux, uz, hl + 0.4, 0.4, 0.8, YELLOW, YELLOW);
    }
    // (The cross beams lie across the long beams' tops, not in their height: two boxes in one height share their top faces where they cross.)
    for (const a of [-hl, hl]) {
      const c = at(a, 0, y0 + t.height + 0.1);
      m.box(c[0], c[2], y0 + t.height + 0.1, vx, vz, hs + 0.4, 0.35, 0.8, YELLOW, YELLOW);
    }
  });
  withMat("steel", () => {
    // Two slings hanging from the cross beams to a hook each, the straps yellow.
    for (const a of [-hl * 0.45, hl * 0.45]) {
      for (const b of [-hs * 0.6, hs * 0.6]) {
        const top = at(a, b, y0 + t.height - 0.7);
        m.prism(top, [top[0], y0 + 3.2, top[2]], 0.07, 4, [0.85, 0.6, 0.1]);
      }
    }
  });
}

/** The rock mound a jetty's light stands on: a cone of stone from the sea floor to a little over the water, with a platform on its top (its wall backed: a swimmer under the water sees the inside of a single sheet as nothing). */
export function jettyMound(g: TownGround, sink: Sink, x: number, z: number): void {
  const y0 = Math.min(g.heightAt(x, z), SEA - 0.5) - 0.3;
  const top = SEA + 1.4;
  const m = sink(x, z);
  withMat("stone", () => {
    m.cylinder(x, z, y0, 7.5 + Math.max(0, SEA - y0) * 0.4, top - y0, 10, [0.34, 0.33, 0.31], [0.4, 0.39, 0.37], 3.2, true);
    foot(m, x, z, y0, 7.5 + Math.max(0, SEA - y0) * 0.4, [0.3, 0.29, 0.27], 10);
  });
  withMat("concrete", () => m.cylinder(x, z, top - 0.02, 2.6, 0.5, 10, CONCRETE, CONCRETE));
  void TIMBER;
  void TIMBER_WEATHERED;
}
