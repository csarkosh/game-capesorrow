/**
 * The service a seated player is given, as steps over time and the order's state (pure; the screen's own, nothing the simulation knows): a server comes over and the menu
 * opens, then after an order the server goes back, comes again as the serve wait ends, and goes back. No staff drawn, or none who gets to the seat, and the menu opens anyway.
 *
 * `stepService` is run each frame by the player's side (`seated.ts`) with what it reads of the player's body and of the drawn people (`SERVICE.staff` and `SERVICE.near`, written by
 * `town/waiter.ts`); it says where the server should be (`go`) and when the menu is offered (`opens` counts the times; the card opens at each).
 */
import { EAT_TICKS } from "../../sim/needs/rules.js";

/** How long the menu waits for a server who is drawn but is not at the seat (s), and for one who is not there at all (s). */
export const REACH_SECONDS = 6, FALLBACK_SECONDS = 2;
/** How many ticks before the plate is due the server sets out with it (60 a second). */
export const BRING_LEAD_TICKS = 90;
/** How long the server stays beside the table once the plate is down (s). */
export const SERVED_STAY = 1.2;

export type ServicePhase = "idle" | "coming" | "offered" | "waiting" | "bringing" | "served" | "eating";
/** Where the server should be: `seat` beside the player, `home` where their schedule has them, `none` for nothing asked. */
export type ServiceGo = "none" | "seat" | "home";

export type Service = {
  phase: ServicePhase;
  /** Seconds in the phase. */
  t: number;
  go: ServiceGo;
  /** How many times the menu has been offered (the card opens at each). */
  opens: number;
  /** Whether the menu is on offer now (to be reopened by the player once put away). */
  offered: boolean;
};

export function newService(): Service {
  return { phase: "idle", t: 0, go: "none", opens: 0, offered: false };
}

/** What is read each frame. `ordered` and `ticks` are the player's order (`Walker.order`); `staff` whether a server is drawn to come; `near` whether they stand beside the seat. */
export type ServiceIn = { sitting: boolean; ordered: boolean; ticks: number; staff: boolean; near: boolean; dt: number };

function to(s: Service, phase: ServicePhase, go: ServiceGo): void {
  s.phase = phase;
  s.t = 0;
  s.go = go;
}

/** One frame. A player who is not sitting (or in a room that serves nothing, `sitting` false) resets it, and the server is sent home if they were out. */
export function stepService(s: Service, i: ServiceIn): void {
  const dt = i.dt > 0 ? Math.min(i.dt, 0.25) : 0;
  if (!i.sitting) {
    if (s.phase !== "idle") to(s, "idle", "home");
    else s.go = s.go === "home" ? "none" : s.go;
    s.offered = false;
    return;
  }
  s.t += dt;
  switch (s.phase) {
    case "idle":
      // They sat down. One with an order already (loaded into a game mid-meal) is waiting for it.
      if (i.ordered) {
        to(s, i.ticks <= EAT_TICKS ? "eating" : "waiting", "none");
        s.offered = false;
      } else {
        to(s, "coming", i.staff ? "seat" : "none");
      }
      break;
    case "coming":
      if (i.ordered) to(s, "waiting", "home");
      else if (i.staff && i.near) offer(s, "seat");
      else if ((!i.staff && s.t >= FALLBACK_SECONDS) || s.t >= REACH_SECONDS) offer(s, i.staff ? "home" : "none");
      else s.go = i.staff ? "seat" : "none";
      break;
    case "offered":
      // Beside them until they have picked; then back.
      if (i.ordered) {
        to(s, "waiting", "home");
        s.offered = false;
      }
      break;
    case "waiting":
      if (!i.ordered) offer(s, "none");
      else if (i.ticks <= EAT_TICKS + BRING_LEAD_TICKS) to(s, "bringing", i.staff ? "seat" : "none");
      break;
    case "bringing":
      if (!i.ordered) offer(s, "home");
      else if (i.ticks <= EAT_TICKS) to(s, "served", s.go);
      break;
    case "served":
      if (!i.ordered) offer(s, "home");
      else if (s.t >= SERVED_STAY) to(s, "eating", "home");
      break;
    case "eating":
      // The last bite is eaten: the menu is on offer again, with no one to bring it.
      if (!i.ordered) offer(s, "none");
      break;
  }
}

function offer(s: Service, go: ServiceGo): void {
  to(s, "offered", go);
  s.offered = true;
  s.opens++;
}

/**
 * What the player's side and the drawn people tell each other, a frame at a time. The side writes `active`, `go`, the room (`place`) and the seat (`x`, `z`, and the way it faces,
 * `fx`, `fz`); the people's part (`town/waiter.ts`) writes `staff` (a server is drawn and can reach the seat) and `near` (they stand beside it). Nothing allocates.
 */
export const SERVICE = { active: false, go: "none" as ServiceGo, place: 0, x: 0, y: 0, z: 0, fx: 0, fz: 1, staff: false, near: false };

/** Puts the shared record back to rest. */
export function clearService(): void {
  SERVICE.active = false;
  SERVICE.go = "none";
  SERVICE.place = 0;
  SERVICE.staff = false;
  SERVICE.near = false;
}
