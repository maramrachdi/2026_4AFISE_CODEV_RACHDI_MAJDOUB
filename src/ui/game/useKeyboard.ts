"use client";

import { useEffect, useRef } from "react";

import type { DomainAction } from "@/domain";

/**
 * Keyboard → intent map — `docs/ARCHITECTURE.md` §5, `docs/PRD.md` §6.
 *
 * The table is data, not logic: raw `KeyboardEvent`s never leave this module,
 * and the domain only ever receives intents. Held movement keys are tracked
 * here so the domain gets a held direction (`move { x, y }`) rather than key
 * repeats.
 */

type DirectionKey = "w" | "a" | "s" | "d" | "arrowup" | "arrowleft" | "arrowdown" | "arrowright";

const DIRECTION_DELTAS: Readonly<Record<DirectionKey, { readonly x: number; readonly y: number }>> = {
  w: { x: 0, y: -1 },
  arrowup: { x: 0, y: -1 },
  s: { x: 0, y: 1 },
  arrowdown: { x: 0, y: 1 },
  a: { x: -1, y: 0 },
  arrowleft: { x: -1, y: 0 },
  d: { x: 1, y: 0 },
  arrowright: { x: 1, y: 0 },
};

/** Keys that map to one stateless domain intent. */
export const INTENT_KEYS: Readonly<Record<string, DomainAction>> = {
  q: { type: "ping" },
  e: { type: "toggleCamera" },
  r: { type: "repair" },
  escape: { type: "abort" },
};

/** `P` freezes the loop without advancing the domain (`PRD.md` §6, UI-only). */
export const PAUSE_KEY = "p";

/** `F` deploys or recovers; the shell picks which from the snapshot status. */
export const PRIMARY_ACTION_KEY = "f";

/** Hold `Shift` for boost, release back to normal (`PRD.md` §6). */
export const BOOST_KEY = "shift";

/** Resolves a physical key to a stateless domain intent, or `null` when unbound. */
export function intentForKey(key: string): DomainAction | null {
  return INTENT_KEYS[key.toLowerCase()] ?? null;
}

function isDirectionKey(key: string): key is DirectionKey {
  return Object.prototype.hasOwnProperty.call(DIRECTION_DELTAS, key);
}

/** Composes held direction keys into a unit-grid vector (`-1..1`), opposites cancel. */
export function directionFor(keys: ReadonlySet<string>): { readonly x: number; readonly y: number } {
  let x = 0;
  let y = 0;

  for (const key of keys) {
    if (isDirectionKey(key)) {
      x += DIRECTION_DELTAS[key].x;
      y += DIRECTION_DELTAS[key].y;
    }
  }

  return { x: Math.sign(x), y: Math.sign(y) };
}

export interface KeyboardOptions {
  /** The session is playable (started, not ended). Pause still works when false. */
  readonly enabled: boolean;
  /** The ROV accepts piloting intents; deploy stays available while docked. */
  readonly canPilot: boolean;
  readonly onIntent: (intent: DomainAction) => void;
  /** `F`: deploy when docked, recover otherwise — resolved from the snapshot. */
  readonly onPrimaryAction: () => void;
  readonly onTogglePause: () => void;
}

const NON_TEXT_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return NON_TEXT_TAGS.has(target.tagName) || target.isContentEditable;
}

/**
 * Binds keyboard input to domain intents.
 *
 * Callbacks are kept in refs so the listeners are attached once per
 * `enabled`/`canPilot` pair instead of once per snapshot (the shell re-renders
 * at 10 Hz). Held keys are cleared whenever the bindings are disabled or the
 * window loses focus, so the ROV never keeps drifting on a key that was never
 * released.
 */
export function useKeyboard({
  enabled,
  canPilot,
  onIntent,
  onPrimaryAction,
  onTogglePause,
}: KeyboardOptions): void {
  const onIntentRef = useRef(onIntent);
  const onPrimaryRef = useRef(onPrimaryAction);
  const onTogglePauseRef = useRef(onTogglePause);
  onIntentRef.current = onIntent;
  onPrimaryRef.current = onPrimaryAction;
  onTogglePauseRef.current = onTogglePause;

  useEffect(() => {
    const heldDirections = new Set<DirectionKey>();
    let boosting = false;
    let lastMove = "0,0";

    const emitMove = (): void => {
      const direction = directionFor(heldDirections);
      const next = `${direction.x},${direction.y}`;
      if (next === lastMove) {
        return;
      }
      lastMove = next;
      onIntentRef.current({ type: "move", payload: { x: direction.x, y: direction.y } });
    };

    const releaseAll = (): void => {
      const wasHeld = heldDirections.size > 0 || boosting;
      heldDirections.clear();
      boosting = false;
      if (!wasHeld) {
        return;
      }
      if (enabled && canPilot) {
        emitMove();
        onIntentRef.current({ type: "setSpeed", payload: { speed: 1 } });
      } else {
        lastMove = "0,0";
      }
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      if (isTextEntry(event.target)) {
        return;
      }

      const key = event.key.toLowerCase();

      // Pause is UI-only, so it works before the start and after the end too.
      if (key === PAUSE_KEY) {
        if (event.repeat) {
          return;
        }
        event.preventDefault();
        onTogglePauseRef.current();
        return;
      }

      if (!enabled) {
        return;
      }

      // Deploy/recover stays reachable while the ROV is docked.
      if (key === PRIMARY_ACTION_KEY) {
        if (event.repeat) {
          return;
        }
        event.preventDefault();
        onPrimaryRef.current();
        return;
      }

      if (!canPilot) {
        return;
      }

      if (key === BOOST_KEY) {
        if (event.repeat || boosting) {
          return;
        }
        boosting = true;
        event.preventDefault();
        onIntentRef.current({ type: "setSpeed", payload: { speed: 2 } });
        return;
      }

      if (isDirectionKey(key)) {
        if (event.repeat) {
          return;
        }
        event.preventDefault();
        heldDirections.add(key);
        emitMove();
        return;
      }

      if (event.repeat) {
        return;
      }

      const intent = intentForKey(key);
      if (intent) {
        event.preventDefault();
        onIntentRef.current(intent);
      }
    };

    const onKeyUp = (event: KeyboardEvent): void => {
      if (isTextEntry(event.target)) {
        return;
      }

      const key = event.key.toLowerCase();

      if (key === BOOST_KEY) {
        if (!boosting) {
          return;
        }
        boosting = false;
        if (enabled && canPilot) {
          event.preventDefault();
          onIntentRef.current({ type: "setSpeed", payload: { speed: 1 } });
        }
        return;
      }

      if (!isDirectionKey(key) || !heldDirections.delete(key)) {
        return;
      }

      if (enabled && canPilot) {
        event.preventDefault();
        emitMove();
      } else {
        lastMove = "0,0";
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", releaseAll);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", releaseAll);
    };
  }, [enabled, canPilot]);
}
