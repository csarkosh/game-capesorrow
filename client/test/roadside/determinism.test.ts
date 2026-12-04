/**
 * The same table and the same answers however the world is asked about: ask in reverse, ask another world between two asks of one, ask the lookup before the table is made and after,
 * make the table on the page's side and install one made elsewhere (a structured clone of it, which is what a worker's message is).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Lookup = typeof import("../../src/sim/roadside/lookup.js");
type Prepare = typeof import("../../src/sim/roadside/prepare.js");
type Stops = typeof import("../../src/sim/roadside/stops.js");

/** A fresh copy of the modules, as another thread has them: nothing made, nothing installed. */
async function thread(): Promise<{ lookup: Lookup; prepare: Prepare; stops: Stops }> {
  vi.resetModules();
  await import("../../src/terrain.js");
  return { lookup: await import("../../src/sim/roadside/lookup.js"), prepare: await import("../../src/sim/roadside/prepare.js"), stops: await import("../../src/sim/roadside/stops.js") };
}

/** Places across a world: along z at a few offsets, round numbers (the x is the road's own to within the offsets: only the stops matter). */
function places(lookup: Lookup, seed: number): { u: number; z: number }[] {
  const t = lookup.stopsFor(seed);
  const out: { u: number; z: number }[] = [];
  for (let i = 0; i < t.n; i++) for (const dz of [-60, -20, 0, 20, 60]) for (const u of [-30, 0, 15, 30, 70]) out.push({ u, z: (t.z[i] as number) + dz });
  for (let z = -20500; z <= 20500; z += 411) out.push({ u: 20, z });
  return out;
}

describe("the table is the same however it is asked for", () => {
  let a: Awaited<ReturnType<typeof thread>>;
  let answersA: number[];
  let digestA: string;
  let pts: { u: number; z: number }[];
  beforeEach(async () => {
    if (a !== undefined) return;
    a = await thread();
    pts = places(a.lookup, 20261121);
    answersA = pts.map((p) => a.lookup.roadsideAtU(20261121, p.u, p.z));
    digestA = a.stops.stopsDigest(a.lookup.stopsFor(20261121));
  }, 60000);

  it("is the same in reverse order of z, and with another world asked between two asks", () => {
    const rev: number[] = new Array<number>(pts.length);
    for (let i = pts.length - 1; i >= 0; i--) rev[i] = a.lookup.roadsideAtU(20261121, (pts[i] as { u: number }).u, (pts[i] as { z: number }).z);
    expect(rev).toEqual(answersA);
    const mixed: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i] as { u: number; z: number };
      mixed.push(a.lookup.roadsideAtU(20261121, p.u, p.z));
      a.lookup.roadsideAtU(i % 2 === 0 ? 1 : 7, p.u, p.z);
    }
    expect(mixed).toEqual(answersA);
    expect(a.stops.stopsDigest(a.lookup.stopsFor(20261121))).toBe(digestA);
    // Another world has another table.
    expect(a.stops.stopsDigest(a.lookup.stopsFor(1))).not.toBe(digestA);
    // Through x as through u: the same stop at the same place, whichever world was asked last.
    const t = a.lookup.stopsFor(20261121);
    const zc = t.z[0] as number;
    const f = zc / 10 - t.cxFirst;
    const cx = (t.cx[Math.floor(f)] as number) + ((t.cx[Math.floor(f) + 1] as number) - (t.cx[Math.floor(f)] as number)) * (f - Math.floor(f));
    expect(a.lookup.roadsideAt(20261121, cx + 15, zc)).toBe(a.lookup.roadsideAtU(20261121, 15, zc));
  });

  it("is the same when the lookup is asked before the table is made as when the table is made first (prepare, then install), and the table made twice is the same", async () => {
    // A thread that prepares first, then installs the clone and asks.
    const b = await thread();
    expect(b.prepare.stopsPrepared(20261121)).toBe(false);
    const made = b.prepare.prepareStops(20261121);
    expect(b.prepare.stopsPrepared(20261121), "making is not keeping").toBe(false);
    expect(b.stops.stopsDigest(made)).toBe(digestA);
    expect(b.prepare.installStops(20261121, structuredClone(made))).toBe(true);
    expect(b.prepare.stopsPrepared(20261121)).toBe(true);
    expect(pts.map((p) => b.lookup.roadsideAtU(20261121, p.u, p.z))).toEqual(answersA);
    expect(b.stops.stopsDigest(b.lookup.stopsFor(20261121))).toBe(digestA);
    // A thread that asks first, with nothing made: the lookup makes the table itself.
    const c = await thread();
    expect(c.prepare.stopsPrepared(20261121)).toBe(false);
    expect(pts.map((p) => c.lookup.roadsideAtU(20261121, p.u, p.z))).toEqual(answersA);
    expect(c.prepare.stopsPrepared(20261121)).toBe(true);
  }, 60000);
});
