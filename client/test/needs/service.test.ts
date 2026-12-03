import { describe, expect, it } from "vitest";
import { BRING_LEAD_TICKS, FALLBACK_SECONDS, REACH_SECONDS, SERVED_STAY, newService, stepService, type Service, type ServiceIn } from "../../src/game/needs/service.js";
import { EAT_TICKS, SERVE_TICKS } from "../../src/sim/needs/rules.js";

const base: ServiceIn = { sitting: true, ordered: false, ticks: 0, staff: true, near: false, dt: 0.1 };
const run = (s: Service, over: Partial<ServiceIn>, seconds: number): void => {
  for (let t = 0; t < seconds - 1e-9; t += 0.1) stepService(s, { ...base, ...over });
};

describe("the service of a seated player", () => {
  it("sends the server over on sitting, and offers the menu when they stand beside the seat", () => {
    const s = newService();
    stepService(s, base);
    expect(s.phase).toBe("coming");
    expect(s.go).toBe("seat");
    expect(s.offered).toBe(false);
    run(s, { near: false }, 3);
    expect(s.offered).toBe(false);
    stepService(s, { ...base, near: true });
    expect(s.offered).toBe(true);
    expect(s.opens).toBe(1);
    expect(s.go).toBe("seat");
  });
  it("offers it after about 2 s where no server is drawn, and after about 6 s where one does not arrive (who is then sent home)", () => {
    const none = newService();
    stepService(none, { ...base, staff: false });
    run(none, { staff: false }, FALLBACK_SECONDS - 0.3);
    expect(none.offered).toBe(false);
    run(none, { staff: false }, 0.6);
    expect(none.offered).toBe(true);
    expect(none.go).toBe("none");
    const slow = newService();
    stepService(slow, base);
    run(slow, { near: false }, REACH_SECONDS - 0.5);
    expect(slow.offered).toBe(false);
    run(slow, { near: false }, 1);
    expect(slow.offered).toBe(true);
    expect(slow.go).toBe("home");
  });
  it("sends the server back on an order, and again as the plate falls due, and back after it is down", () => {
    const s = newService();
    stepService(s, base);
    stepService(s, { ...base, near: true });
    expect(s.phase).toBe("offered");
    stepService(s, { ...base, near: true, ordered: true, ticks: SERVE_TICKS + EAT_TICKS });
    expect(s.phase).toBe("waiting");
    expect(s.go).toBe("home");
    expect(s.offered).toBe(false);
    stepService(s, { ...base, ordered: true, ticks: EAT_TICKS + BRING_LEAD_TICKS + 1 });
    expect(s.phase).toBe("waiting");
    stepService(s, { ...base, ordered: true, ticks: EAT_TICKS + BRING_LEAD_TICKS });
    expect(s.phase).toBe("bringing");
    expect(s.go).toBe("seat");
    stepService(s, { ...base, ordered: true, ticks: EAT_TICKS });
    expect(s.phase).toBe("served");
    expect(s.go).toBe("seat");
    run(s, { ordered: true, ticks: EAT_TICKS - 10 }, SERVED_STAY + 0.2);
    expect(s.phase).toBe("eating");
    expect(s.go).toBe("home");
    // The last bite: the menu is on offer again, and no one comes.
    const before = s.opens;
    stepService(s, { ...base, ordered: false, ticks: 0 });
    expect(s.offered).toBe(true);
    expect(s.opens).toBe(before + 1);
    expect(s.go).toBe("none");
  });
  it("brings nothing where no server is drawn, and sends them home when the player gets up", () => {
    const s = newService();
    stepService(s, { ...base, staff: false });
    run(s, { staff: false }, 2.5);
    stepService(s, { ...base, staff: false, ordered: true, ticks: EAT_TICKS + BRING_LEAD_TICKS });
    stepService(s, { ...base, staff: false, ordered: true, ticks: EAT_TICKS + BRING_LEAD_TICKS });
    expect(s.phase).toBe("bringing");
    expect(s.go).toBe("none");
    stepService(s, { ...base, sitting: false });
    expect(s.phase).toBe("idle");
    expect(s.go).toBe("home");
    expect(s.offered).toBe(false);
    stepService(s, { ...base, sitting: false });
    expect(s.go).toBe("none");
  });
  it("picks up a meal already begun (a player who joins mid-order) without a server or a menu", () => {
    const s = newService();
    stepService(s, { ...base, ordered: true, ticks: 100 });
    expect(s.phase).toBe("eating");
    expect(s.offered).toBe(false);
    expect(s.go).toBe("none");
  });
});
