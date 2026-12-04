import "../../src/terrain.js";
import { beforeEach, describe, expect, it } from "vitest";
import type { MenuView } from "../../src/hud.js";
import { MENU_KEY, createSeated, listenMenuKey, listenMenuNav, type MenuKeyTarget, type SeatedSelf } from "../../src/game/needs/seated.js";
import { ORDER_PICK, listenOrderKeys, takeOrderBits, type OrderKeyTarget } from "../../src/game/needs/orderList.js";
import { SERVICE, clearService, FALLBACK_SECONDS } from "../../src/game/needs/service.js";
import { seatYaw } from "../../src/game/needs/seatedView.js";
import { ORDER_BIT } from "../../src/sim/car/tuning.js";
import { newRide } from "../../src/sim/car/rules.js";
import { INSIDE, insideRooms, SITTING } from "../../src/sim/inside/rooms.js";
import { spotsOf } from "../../src/sim/needs/spots.js";
import { HEAVY_SEEDS } from "../inside/seeds.js";

const SEED = HEAVY_SEEDS[0] as number;
const bar = insideRooms(SEED).find((r) => r.name === "bar")!;
const lodging = insideRooms(SEED).find((r) => r.name === "lodging")!;
const seatOf = (r: typeof bar) => spotsOf(r).find((s) => s.kind === "seat")!;
const sitter = (r: typeof bar, order = { item: -1, ticks: 0 }): SeatedSelf => ({ ride: newRide(), inside: { place: r.id, phase: SITTING, ticks: 0, spot: seatOf(r).id }, order });

function made() {
  const shown: (MenuView | null)[] = [];
  let actions: { pick(i: number): void; close(): void; reopen(): void; hover(row: number): void } | undefined;
  const looks: [number, number][] = [];
  const rows: number[] = [];
  const seated = createSeated({ setMenu: (m, on) => { shown.push(m); actions = on; }, setMenuRow: (r) => rows.push(r) }, (y, p) => looks.push([y, p]));
  return { seated, shown, looks, rows, act: () => actions! };
}

beforeEach(() => {
  ORDER_PICK.index = -1;
  clearService();
});

describe("being seated in a room that serves", () => {
  it("turns the view once to the way the seat faces, and not again while seated", () => {
    const { seated, looks } = made();
    const me = sitter(bar);
    seated.step(SEED, me, 1);
    seated.step(SEED, me, 1.1);
    seated.step(SEED, me, 1.2);
    const seat = seatOf(bar);
    expect(looks).toEqual([[seatYaw(seat.fx, seat.fz), 0]]);
    seated.step(SEED, { ...me, inside: { ...me.inside, phase: INSIDE } }, 1.3);
    seated.step(SEED, me, 1.4);
    expect(looks.length).toBe(2);
  });
  it("shows no card until the server is there, then opens it; with no server drawn it opens after about 2 s", () => {
    const { seated, shown } = made();
    const me = sitter(bar);
    let t = 0;
    SERVICE.staff = true;
    seated.step(SEED, me, t);
    expect(SERVICE.active).toBe(true);
    expect(SERVICE.go).toBe("seat");
    expect(shown.filter((v) => v !== null)).toEqual([]);
    expect(seated.pickable()).toEqual([]);
    // Nobody comes: the renderer says no server.
    SERVICE.staff = false;
    for (; t < FALLBACK_SECONDS + 0.3; t += 0.1) seated.step(SEED, me, t);
    const last = shown[shown.length - 1]!;
    expect(last.open).toBe(true);
    expect(last.look).toBe("bar");
    expect(seated.pickable().length).toBe(4);
  });
  it("opens when the server stands beside the seat, not before", () => {
    const { seated, shown } = made();
    const me = sitter(bar);
    SERVICE.staff = true;
    SERVICE.near = false;
    for (let t = 0; t < 4; t += 0.1) seated.step(SEED, me, t);
    expect(shown.some((v) => v?.open === true)).toBe(false);
    SERVICE.near = true;
    seated.step(SEED, me, 4.1);
    expect(shown[shown.length - 1]!.open).toBe(true);
  });
  it("is put away by Not now, left shut while the player sits, and brought back by the button or the key", () => {
    const { seated, shown, act } = made();
    const me = sitter(bar);
    SERVICE.staff = false;
    for (let t = 0; t < 3; t += 0.1) seated.step(SEED, me, t);
    act().close();
    seated.step(SEED, me, 3.1);
    expect(shown[shown.length - 1]!.open).toBe(false);
    expect(shown[shown.length - 1]).not.toBeNull();
    expect(seated.pickable()).toEqual([]);
    seated.step(SEED, me, 3.2);
    seated.step(SEED, me, 3.3);
    expect(seated.isOpen()).toBe(false);
    // The key.
    const ls: ((e: { code?: string }) => void)[] = [];
    const target: MenuKeyTarget = { addEventListener: (_t, l) => ls.push(l), removeEventListener: () => undefined };
    listenMenuKey(target, () => true, () => seated.reopen());
    ls[0]!({ code: "KeyA" });
    seated.step(SEED, me, 3.4);
    expect(seated.isOpen()).toBe(false);
    ls[0]!({ code: MENU_KEY });
    seated.step(SEED, me, 3.5);
    expect(seated.isOpen()).toBe(true);
    expect(seated.pickable().length).toBe(4);
  });
  it("sends a pick as exactly ORDER_BIT | (index << 5), once, whether it came from a tap or a key", () => {
    const { seated, act } = made();
    const me = sitter(bar);
    SERVICE.staff = false;
    for (let t = 0; t < 3; t += 0.1) seated.step(SEED, me, t);
    act().pick(2);
    expect(takeOrderBits()).toBe(ORDER_BIT | (2 << 5));
    expect(takeOrderBits()).toBe(0);
    const ls: ((e: { code?: string; target?: unknown }) => void)[] = [];
    const keys: OrderKeyTarget = { addEventListener: (_t, l) => ls.push(l as never), removeEventListener: () => undefined };
    listenOrderKeys(keys, () => true, () => seated.pickable().length);
    ls[0]!({ code: "Digit4" });
    expect(takeOrderBits()).toBe(ORDER_BIT | (3 << 5));
    expect(takeOrderBits()).toBe(0);
  });
  it("keys pick nothing while the card is put away", () => {
    const { seated, act } = made();
    const me = sitter(bar);
    SERVICE.staff = false;
    for (let t = 0; t < 3; t += 0.1) seated.step(SEED, me, t);
    act().close();
    seated.step(SEED, me, 3.1);
    const ls: ((e: { code?: string }) => void)[] = [];
    listenOrderKeys({ addEventListener: (_t, l) => ls.push(l as never), removeEventListener: () => undefined }, () => true, () => seated.pickable().length);
    ls[0]!({ code: "Digit1" });
    expect(takeOrderBits()).toBe(0);
  });
  it("hides the card once an order stands, and offers it again when the last bite is eaten", () => {
    const { seated, shown } = made();
    SERVICE.staff = false;
    for (let t = 0; t < 3; t += 0.1) seated.step(SEED, sitter(bar), t);
    seated.step(SEED, sitter(bar, { item: 0, ticks: 400 }), 3.1);
    expect(shown[shown.length - 1]).toBeNull();
    expect(seated.pickable()).toEqual([]);
    seated.step(SEED, sitter(bar, { item: -1, ticks: 0 }), 3.2);
    expect(shown[shown.length - 1]!.open).toBe(true);
  });
  it("does nothing in a seat of a room that serves nothing, and clears the card on getting up", () => {
    const { seated, shown } = made();
    const me = sitter(lodging);
    for (let t = 0; t < 3; t += 0.1) seated.step(SEED, me, t);
    expect(SERVICE.active).toBe(false);
    expect(shown.filter((v) => v !== null)).toEqual([]);
    const m2 = made();
    SERVICE.staff = false;
    const mine = sitter(bar);
    for (let t = 0; t < 3; t += 0.1) m2.seated.step(SEED, mine, t);
    m2.seated.step(SEED, { ...mine, inside: { ...mine.inside, phase: INSIDE } }, 3.1);
    expect(m2.shown[m2.shown.length - 1]).toBeNull();
    expect(SERVICE.active).toBe(false);
    expect(SERVICE.go).toBe("home");
  });
  it("builds the card's views once per card, not per frame", () => {
    const { seated, shown } = made();
    SERVICE.staff = false;
    for (let t = 0; t < 5; t += 0.1) seated.step(SEED, sitter(bar), t);
    const views = shown.filter((v) => v !== null);
    expect(views.length).toBe(1);
  });

  it("opens the card by itself after a moment where the seat's place is not known", () => {
    const { seated, shown } = made();
    const me = sitter(bar);
    me.inside = { ...me.inside, spot: 99999 };
    SERVICE.staff = true;
    for (let t = 0; t < 3; t += 0.1) seated.step(SEED, me, t);
    expect(SERVICE.active).toBe(false);
    expect(shown[shown.length - 1]!.open).toBe(true);
  });
  it("the arrow keys mark a row and Enter takes it: an item is ordered, Not now puts the card away; E puts it away and brings it back", () => {
    const { seated, rows } = made();
    const me = sitter(bar);
    SERVICE.staff = false;
    for (let t = 0; t < 3; t += 0.1) seated.step(SEED, me, t);
    expect(seated.isOpen()).toBe(true);
    expect(rows.at(-1)).toBe(0);
    const ls: ((e: { code?: string; preventDefault?: () => void }) => void)[] = [];
    const target: MenuKeyTarget = { addEventListener: (_t, l) => ls.push(l), removeEventListener: () => undefined };
    listenMenuNav(target, () => true, seated);
    let prevented = 0;
    const press = (code: string): void => ls[0]!({ code, preventDefault: () => prevented++ });
    press("ArrowDown");
    expect(rows.at(-1)).toBe(1);
    press("ArrowRight");
    expect(rows.at(-1)).toBe(3);
    press("Enter");
    expect(ORDER_PICK.index).toBe(3);
    ORDER_PICK.index = -1;
    press("ArrowDown");
    expect(rows.at(-1)).toBe(4);
    expect(prevented).toBe(4);
    press("Enter");
    seated.step(SEED, me, 3.1);
    expect(seated.isOpen()).toBe(false);
    expect(ORDER_PICK.index).toBe(-1);
    // Shut: the arrows and Enter are not the card's.
    press("ArrowUp");
    expect(prevented).toBe(5);
    expect(rows.at(-1)).toBe(4);
    seated.reopen();
    seated.step(SEED, me, 3.2);
    expect(seated.isOpen()).toBe(true);
    expect(rows.at(-1)).toBe(0);
    seated.reopen();
    seated.step(SEED, me, 3.3);
    expect(seated.isOpen()).toBe(false);
  });
});
