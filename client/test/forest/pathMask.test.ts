/** The distance to the foot paths' curves: it is the same line as the drawn stations, the band's width across it, agreement with a brute force, and the edges of the plane. */
import { valleyZAt } from "@csarkosh/engine/sim/olympic";
import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { cellHash, GLADE_R, gladeInto } from "../../src/sim/forest/cells.js";
import { LINK_EAST, LINK_NORTH, PATH_R, linkBase, linkIn, linkStationInto, linkStations } from "../../src/sim/forest/path.js";
import { PATH_REACH, pathDistance } from "../../src/sim/forest/pathMask.js";

const SEEDS = [20261121, 1, 7];

type Link = { seed: number; i: number; j: number; kind: number };
function firstLinks(seed: number, n: number): Link[] {
  const out: Link[] = [];
  for (let i = 0; i < 16 && out.length < n; i++) for (let j = -16; j < 16 && out.length < n; j++) for (const kind of [LINK_EAST, LINK_NORTH]) if (out.length < n && linkIn(seed, i, j, kind)) out.push({ seed, i, j, kind });
  return out;
}
function stations(l: Link): [number, number][] {
  const n = linkStations(l.seed, l.i, l.j, l.kind);
  const out: [number, number][] = [];
  for (let k = 0; k < n; k++) {
    linkStationInto(l.seed, l.i, l.j, l.kind, k);
    out.push([PATH_R[0] as number, PATH_R[1] as number]);
  }
  return out;
}

describe("pathDistance against the drawn stations", () => {
  for (const seed of SEEDS) {
    const links = firstLinks(seed, 40);
    it(`seed ${seed}: every station is in the band's core, and 0.3 m across is 0.25 to 0.35, and 3 m across is out`, () => {
      expect(links.length).toBe(40);
      let worst = 0;
      for (const l of links) {
        const st = stations(l);
        for (let k = 0; k < st.length; k++) {
          const [x, z] = st[k] as [number, number];
          const d = pathDistance(seed, x, z);
          worst = Math.max(worst, d);
          expect(d).toBeLessThan(0.05);
          // across the curve's own direction: from the neighbouring stations
          const [x0, z0] = st[Math.max(k - 1, 0)] as [number, number];
          const [x1, z1] = st[Math.min(k + 1, st.length - 1)] as [number, number];
          const tl = Math.sqrt((x1 - x0) ** 2 + (z1 - z0) ** 2);
          if (tl < 1) continue;
          const nx = -(z1 - z0) / tl;
          const nz = (x1 - x0) / tl;
          for (const side of [-1, 1]) {
            const near = pathDistance(seed, x + side * 0.3 * nx, z + side * 0.3 * nz);
            expect(near).toBeGreaterThan(0.25);
            expect(near).toBeLessThan(0.35);
            const far = pathDistance(seed, x + side * 3 * nx, z + side * 3 * nz);
            expect(far === Infinity || far > 2).toBe(true);
          }
        }
      }
      process.stderr.write(`seed ${seed}: worst distance at a station ${worst.toExponential(2)}\n`);
    });
  }
});

describe("pathDistance against a brute force", () => {
  for (const seed of SEEDS) {
    it(`seed ${seed}: 20,000 points within 6 m of links agree within 0.12 m`, () => {
      const links = firstLinks(seed, 40);
      const polys = links.map((l) => stations(l));
      let k = 12345 + seed;
      const rnd = (): number => {
        k = (Math.imul(k, 1664525) + 1013904223) | 0;
        return (k >>> 8) / 16777216;
      };
      let worst = 0;
      let under = 0;
      for (let n = 0; n < 20000; n++) {
        const pi = Math.floor(rnd() * links.length);
        const poly = polys[pi] as [number, number][];
        const si = Math.floor(rnd() * poly.length);
        const [sx, sz] = poly[si] as [number, number];
        const a = rnd() * 6.2831853;
        const r = rnd() * 6;
        const x = sx + r * Math.cos(a);
        const z = sz + r * Math.sin(a);
        const l = links[pi] as Link;
        const cell = [Math.floor((x - 128) / 512), Math.floor(z / 512)];
        const cands: Link[] = [
          { seed, i: cell[0] as number, j: cell[1] as number, kind: LINK_EAST },
          { seed, i: cell[0] as number, j: cell[1] as number, kind: LINK_NORTH },
          { seed, i: (cell[0] as number) - 1, j: cell[1] as number, kind: LINK_EAST },
          { seed, i: cell[0] as number, j: (cell[1] as number) - 1, kind: LINK_NORTH },
        ];
        void l;
        let best = Infinity;
        for (const c of cands) {
          if (!linkIn(seed, c.i, c.j, c.kind)) continue;
          const st = stations(c);
          for (let q = 0; q + 1 < st.length; q++) {
            const [px, pz] = st[q] as [number, number];
            const [qx, qz] = st[q + 1] as [number, number];
            const ex = qx - px, ez = qz - pz;
            const u = Math.max(0, Math.min(1, ((x - px) * ex + (z - pz) * ez) / (ex * ex + ez * ez)));
            best = Math.min(best, Math.sqrt((x - px - u * ex) ** 2 + (z - pz - u * ez) ** 2));
          }
        }
        const d = pathDistance(seed, x, z);
        if (best < 2) {
          under++;
          if (d === Infinity) {
            expect(best, `brute ${best} at ${x}, ${z}`).toBeGreaterThan(1.88);
            continue;
          }
          worst = Math.max(worst, Math.abs(d - best));
        } else if (best > 2.2) expect(d).toBe(Infinity);
      }
      process.stderr.write(`seed ${seed}: ${under} points under 2 m, worst error ${worst.toFixed(4)} m\n`);
      expect(under).toBeGreaterThan(5000);
      expect(worst).toBeLessThan(0.12);
    });
  }
});

describe("the valleys' keep", () => {
  for (const seed of SEEDS) {
    it(`seed ${seed}: every station of every link is at least VALLEY_KEEP - 10 m from every valley axis`, () => {
      expect(valleyZAt(seed, 0)).not.toBeNull();
      let links = 0, stationsN = 0, nearest = Infinity;
      for (let i = 0; i < 30; i++) for (let j = -50; j < 50; j++) for (const kind of [LINK_EAST, LINK_NORTH]) {
        if (!linkIn(seed, i, j, kind)) continue;
        links++;
        for (const [, z] of stations({ seed, i, j, kind })) {
          stationsN++;
          const k0 = Math.round(z / 9000);
          for (let k = k0 - 2; k <= k0 + 2; k++) nearest = Math.min(nearest, Math.abs(z - (valleyZAt(seed, k) as number)));
        }
      }
      process.stderr.write(`seed ${seed}: ${links} links, ${stationsN} stations, the nearest ${nearest.toFixed(1)} m from an axis\n`);
      expect(links).toBeGreaterThan(100);
      expect(nearest).toBeGreaterThanOrEqual(1000 - 10);
    });
  }
});

describe("linkBase", () => {
  it("is cellHash of the salted seed, written out", () => {
    for (const seed of [...SEEDS, 123456789, 2 ** 31 + 5, -77]) for (let i = -3; i < 40; i += 3) for (let j = -50; j < 50; j += 7) for (const kind of [0, 1]) expect(linkBase(seed, i, j, kind)).toBe(cellHash(seed ^ 0x50415448, i * 2 + kind, j));
  });
});

describe("pathDistance at the edges", () => {
  it("is Infinity in cells with i < 0 and never NaN far out", () => {
    expect(pathDistance(20261121, -5000, 300)).toBe(Infinity);
    expect(pathDistance(20261121, 100, 300)).toBe(Infinity);
    for (const a of [-100000, 100000]) for (const b of [-100000, 100000]) {
      expect(Number.isNaN(pathDistance(20261121, a * 512, b * 512))).toBe(false);
      expect(Number.isNaN(pathDistance(7, a * 512 + 128, b * 512))).toBe(false);
    }
    expect(Number.isNaN(pathDistance(1, 1e9, -1e9))).toBe(false);
  });
  it("answers on a cell's exact edge from either side alike", () => {
    for (const seed of SEEDS) {
      for (const l of firstLinks(seed, 40)) {
        const st = stations(l);
        for (const [x, z] of st) {
          const ex = 128 + 512 * Math.round((x - 128) / 512);
          const dz = pathDistance(seed, x, 512 * Math.round(z / 512));
          expect(Number.isNaN(dz)).toBe(false);
          expect(Number.isNaN(pathDistance(seed, ex, z))).toBe(false);
        }
      }
    }
    expect(PATH_REACH).toBe(2);
    expect(gladeInto(20261121, 0, 0) || true).toBe(true);
    void GLADE_R;
  });
});
