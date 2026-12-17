import { describe, expect, it } from "vitest";
import {
  BOOST_KEY,
  directionFor,
  intentForKey,
  PAUSE_KEY,
  PRIMARY_ACTION_KEY,
} from "@/ui/game/useKeyboard";

/**
 * Keyboard → intent wiring — `docs/ARCHITECTURE.md` §5, `docs/PRD.md` §6.
 *
 * Exercises the pure lookup tables of `useKeyboard` without a DOM: raw key
 * events never reach the domain, only these intents do.
 */
describe("keyboard intent map", () => {
  it("maps the documented stateless keys to domain intents", () => {
    expect(intentForKey("q")).toEqual({ type: "ping" });
    expect(intentForKey("Q")).toEqual({ type: "ping" });
    expect(intentForKey("e")).toEqual({ type: "toggleCamera" });
    expect(intentForKey("E")).toEqual({ type: "toggleCamera" });
    expect(intentForKey("r")).toEqual({ type: "repair" });
    expect(intentForKey("R")).toEqual({ type: "repair" });
    expect(intentForKey("Escape")).toEqual({ type: "abort" });
  });

  it("keeps shell-handled keys out of the stateless table", () => {
    expect(intentForKey(PAUSE_KEY)).toBeNull();
    expect(intentForKey(PRIMARY_ACTION_KEY)).toBeNull();
    expect(intentForKey(BOOST_KEY)).toBeNull();
    // Restart stays a button; `R` is now bound to the repair intent.
  });

  it("returns null for unbound keys", () => {
    expect(intentForKey("z")).toBeNull();
    expect(intentForKey(" ")).toBeNull();
  });
});

describe("held direction", () => {
  it("returns no thrust when no key is held", () => {
    expect(directionFor(new Set())).toEqual({ x: 0, y: 0 });
    expect(directionFor(new Set(["z"]))).toEqual({ x: 0, y: 0 });
  });

  it("combines orthogonal keys into a grid vector", () => {
    expect(directionFor(new Set(["w", "d"]))).toEqual({ x: 1, y: -1 });
    expect(directionFor(new Set(["s", "a"]))).toEqual({ x: -1, y: 1 });
  });

  it("treats arrow keys and letters alike", () => {
    expect(directionFor(new Set(["arrowup", "arrowright"]))).toEqual({ x: 1, y: -1 });
    expect(directionFor(new Set(["w", "arrowup"]))).toEqual({ x: 0, y: -1 });
  });

  it("cancels opposite keys", () => {
    expect(directionFor(new Set(["a", "d"]))).toEqual({ x: 0, y: 0 });
    expect(directionFor(new Set(["arrowup", "s"]))).toEqual({ x: 0, y: 0 });
  });
});
