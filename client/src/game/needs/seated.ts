/**
 * The player's side of being seated in a room that serves (screen only): the view turns once to face the seat's way as they sit (any seat), the service runs (`service.ts`: a server
 * comes, the menu is offered, the order is brought), and the menu card is shown by the HUD (`setMenu`), held up as a paper menu: a row is marked with the arrow keys and taken
 * with Enter (`menuNav.ts`), or picked by a click, a tap or keys 1 to 4; it is put away by "Not now" or E and brought back by the Menu button or E. A pick is `ORDER_PICK`, which the car's side turns into the command's bits (`orderList.ts`), exactly once.
 *
 * `createSeated(hud, setLook)` is made once by the car's side (`car/side.ts`), which calls `step` after each frame's sync and asks `pickable()` where it reads the keys and builds the command.
 */
import type { MenuActions, MenuView } from "../../hud.js";
import { FOOT, type Ride } from "../../sim/car/types.js";
import { roomOf, SITTING, type Inside, type InsideRoom } from "../../sim/inside/rooms.js";
import { menuModel, type MenuModel } from "./menuCard.js";
import { NAV_KEYS, TAKE_KEYS, moveRow, takeRow, type NavKey } from "./menuNav.js";
import { ORDER_PICK, orderItems, type OrderEntry } from "./orderList.js";
import { SERVICE, clearService, newService, stepService, type Service } from "./service.js";
import { seatPlace, seatYaw, spotOfRoom } from "./seatedView.js";

/** The key that brings the menu back, as the keyboard names it and as the button shows it. */
export const MENU_KEY = "KeyE", MENU_KEY_LABEL = "E";

type KeyEvent = { code?: string; repeat?: boolean; target?: unknown; ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean; preventDefault?: () => void };
/** What the menu's key listens on: a window, or anything that takes listeners (a test's). */
export type MenuKeyTarget = { addEventListener(type: string, listener: (event: KeyEvent) => void): void; removeEventListener(type: string, listener: (event: KeyEvent) => void): void };

/** E brings the menu back while play has the controls. Returns the undo. */
export function listenMenuKey(target: MenuKeyTarget | null, playing: () => boolean, onKey: () => void): () => void {
  const down = (e: KeyEvent): void => {
    if (e.repeat === true || e.ctrlKey === true || e.altKey === true || e.metaKey === true || !playing() || e.code !== MENU_KEY) return;
    const tag = (e.target as { tagName?: unknown } | null | undefined)?.tagName;
    if (typeof tag === "string" && /^(INPUT|TEXTAREA|SELECT)$/i.test(tag)) return;
    onKey();
  };
  target?.addEventListener("keydown", down);
  return () => target?.removeEventListener("keydown", down);
}

/** The arrow keys move the held menu's mark and Enter takes it (`menuNav.ts`), while play has the controls; a key the card takes does nothing else. Returns the undo. */
export function listenMenuNav(target: MenuKeyTarget | null, playing: () => boolean, card: { nav(key: NavKey): boolean; take(): boolean }): () => void {
  const down = (e: KeyEvent): void => {
    if (e.ctrlKey === true || e.altKey === true || e.metaKey === true || !playing()) return;
    const tag = (e.target as { tagName?: unknown } | null | undefined)?.tagName;
    if (typeof tag === "string" && /^(INPUT|TEXTAREA|SELECT)$/i.test(tag)) return;
    const code = e.code ?? "";
    const key = NAV_KEYS[code];
    const took = key !== undefined ? card.nav(key) : TAKE_KEYS.includes(code) && e.repeat !== true ? card.take() : false;
    if (took) e.preventDefault?.();
  };
  target?.addEventListener("keydown", down);
  return () => target?.removeEventListener("keydown", down);
}

/** The two views a card has, made once: the card open, and the Menu button standing in its place. */
const VIEWS = new WeakMap<MenuModel, { open: MenuView; shut: MenuView }>();
function viewsOf(card: MenuModel): { open: MenuView; shut: MenuView } {
  let v = VIEWS.get(card);
  if (v === undefined) {
    const lines = card.lines.map((l) => ({ key: l.key, name: l.name, blurb: l.blurb }));
    v = { open: { look: card.look, title: card.title, open: true, lines, reopenKey: MENU_KEY_LABEL }, shut: { look: card.look, title: card.title, open: false, lines, reopenKey: MENU_KEY_LABEL } };
    VIEWS.set(card, v);
  }
  return v;
}

/** What `step` reads of the local player: their world's seed (null: none), their ride, place and order, and the clock's seconds. */
export type SeatedSelf = { ride: Ride; inside: Inside; order: { item: number; ticks: number } };

export type Seated = {
  /** One frame, after the sync. `self` is the local player, or undefined where there is none. */
  step(seed: number | null, self: SeatedSelf | undefined, now: number): void;
  /** The entries a key or a tap picks from now: the card's, while it is open and no order stands; else none. */
  pickable(): readonly OrderEntry[];
  /** Brings the card back, if it was put away (the Menu key), or puts it away if it is open. */
  reopen(): void;
  /** An arrow key while the card is open: the marked row moves (`menuNav.ts`). Returns whether the card took it. */
  nav(key: NavKey): boolean;
  /** Enter while the card is open: the marked row is taken (an item ordered, or "Not now"). Returns whether the card took it. */
  take(): boolean;
  /** Whether the card is open now. */
  isOpen(): boolean;
  /** Everything back to rest (a new world, the end of a session). */
  reset(): void;
};

/** `setLook` turns the view (the game's input). */
export function createSeated(hud: { setMenu(menu: MenuView | null, on?: MenuActions): void; setMenuRow(row: number): void }, setLook: (yaw: number, pitch: number) => void): Seated {
  const service: Service = newService();
  let lastNow = -1;
  let wasSeated = false;
  let open = false;
  let handled = 0;
  let entries: readonly OrderEntry[] = [];
  let entriesRoom: InsideRoom | undefined;
  let shownView: MenuView | null = null;
  // The row the arrow keys have marked (`menuNav.ts`): the first item each time the card opens.
  let row = 0;
  const mark = (next: number): void => {
    row = next;
    hud.setMenuRow(row);
  };
  let seatKey = -1;
  let spotFor: { x: number; y: number; z: number; fx: number; fz: number } | null = null;
  const on: MenuActions = {
    pick: (i) => {
      ORDER_PICK.index = i;
    },
    close: () => {
      open = false;
    },
    hover: (i) => {
      if (i !== row) mark(i);
    },
    reopen: () => {
      open = true;
    },
  };
  const show = (view: MenuView | null): void => {
    if (view === shownView) return;
    shownView = view;
    hud.setMenu(view, on);
    if (view !== null && view.open) mark(0);
  };
  const reset = (): void => {
    Object.assign(service, newService());
    clearService();
    lastNow = -1;
    wasSeated = false;
    open = false;
    handled = 0;
    entries = [];
    entriesRoom = undefined;
    seatKey = -1;
    spotFor = null;
    show(null);
  };
  return {
    step(seed, self, now) {
      const dt = lastNow < 0 ? 0 : now - lastNow;
      lastNow = now;
      const room = self !== undefined && seed !== null && self.ride.phase === FOOT && self.inside.phase === SITTING ? roomOf(seed, self.inside.place) : undefined;
      if (room === undefined || self === undefined || seed === null) {
        if (wasSeated || service.phase !== "idle" || shownView !== null) {
          wasSeated = false;
          stepService(service, { sitting: false, ordered: false, ticks: 0, staff: false, near: false, dt });
          SERVICE.active = false;
          SERVICE.go = service.go;
          open = false;
          handled = service.opens;
          entries = [];
          entriesRoom = undefined;
          seatKey = -1;
          show(null);
        }
        return;
      }
      const key = room.id * 100000 + self.inside.spot;
      if (key !== seatKey) {
        seatKey = key;
        const spot = spotOfRoom(room, self.inside.spot);
        if (spot === undefined) spotFor = null;
        else {
          const at = seatPlace(room, spot);
          spotFor = { x: at.x, y: spot.y, z: at.z, fx: spot.fx, fz: spot.fz };
        }
      }
      // They sat down: the view turns once to the way the seat faces (and is free to turn again after).
      if (!wasSeated) {
        wasSeated = true;
        if (spotFor !== null) setLook(seatYaw(spotFor.fx, spotFor.fz), 0);
      }
      const card = menuModel(seed, room);
      const ordered = self.order.item !== -1;
      if (card === null) {
        // A seat in a room that serves nothing (the lodging's lobby): no service, no card.
        SERVICE.active = false;
        show(null);
        return;
      }
      // Where the seat is not known no server is sent, and the menu opens by itself after a moment.
      SERVICE.active = spotFor !== null;
      if (spotFor !== null) {
        SERVICE.place = room.id;
        SERVICE.x = spotFor.x;
        SERVICE.y = spotFor.y;
        SERVICE.z = spotFor.z;
        SERVICE.fx = spotFor.fx;
        SERVICE.fz = spotFor.fz;
      } else SERVICE.staff = false;
      stepService(service, { sitting: true, ordered, ticks: self.order.ticks, staff: SERVICE.staff, near: SERVICE.near, dt });
      SERVICE.go = service.go;
      if (service.opens !== handled) {
        handled = service.opens;
        open = true;
      }
      if (entriesRoom !== room) {
        entriesRoom = room;
        entries = orderItems(room);
      }
      const views = viewsOf(card);
      show(service.offered && !ordered ? (open ? views.open : views.shut) : null);
    },
    pickable() {
      return shownView !== null && shownView.open ? entries : NONE;
    },
    reopen() {
      if (shownView === null) return;
      open = !shownView.open;
    },
    nav(key) {
      if (shownView === null || !shownView.open) return false;
      const next = moveRow(row, key, entries.length);
      if (next !== row) mark(next);
      return true;
    },
    take() {
      if (shownView === null || !shownView.open) return false;
      const t = takeRow(row, entries.length);
      if ("order" in t) ORDER_PICK.index = t.order;
      else open = false;
      return true;
    },
    isOpen: () => shownView !== null && shownView.open,
    reset,
  };
}

const NONE: readonly OrderEntry[] = [];
