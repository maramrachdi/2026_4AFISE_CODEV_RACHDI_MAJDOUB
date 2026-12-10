"use client";

import { useEffect } from "react";

import type { DomainAction } from "@/domain";

/**
 * Keyboard → intent table — `docs/ARCHITECTURE.md` §5.
 *
 * This is a pure lookup, deliberately data rather than logic: the hook below
 * reads the table, and no `KeyboardEvent` ever leaves this module. The actions
 * are the scaffold scenario's decisions; M3 replaces the table with the
 * `PRD.md` §6 map (`move`, `setSpeed`, `ping`, `toggleCamera`, `repair`,
 * `deploy`, `recover`, `abort`) without touching the hook.
 */
export const INTENT_KEYS: Readonly<Record<string, DomainAction>> = {
  h: { type: "hire" },
  l: { type: "layoff" },
  q: { type: "invest-quality" },
};

/** `P` freezes the loop without advancing the domain (`PRD.md` §6, UI-only). */
export const PAUSE_KEY = "p";

/**
 * `R` restarts the session. Placeholder: `PRD.md` §6 gives `R` to Repair once
 * the real mission lands in M3, at which point restart must become button-only.
 */
export const RESTART_KEY = "r";

/** Resolves a physical key to a domain intent, or `null` when unbound. */
export function intentForKey(key: string): DomainAction | null {
  return INTENT_KEYS[key.toLowerCase()] ?? null;
}

export interface KeyboardOptions {
  /** Intents are refused once the mission has ended; pause and restart still work. */
  readonly enabled: boolean;
  readonly onIntent: (intent: DomainAction) => void;
  readonly onTogglePause: () => void;
  readonly onRestart: () => void;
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
 * Keys are resolved through the pure table above; the callbacks receive
 * `DomainAction` values, never raw events. Modifier combinations are left to
 * the browser so the shell cannot swallow a shortcut.
 */
export function useKeyboard({
  enabled,
  onIntent,
  onTogglePause,
  onRestart,
}: KeyboardOptions): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      if (isTextEntry(event.target)) {
        return;
      }

      const key = event.key.toLowerCase();

      if (key === PAUSE_KEY) {
        event.preventDefault();
        onTogglePause();
        return;
      }

      if (key === RESTART_KEY) {
        onRestart();
        return;
      }

      if (!enabled) {
        return;
      }

      const intent = intentForKey(key);
      if (!intent) {
        return;
      }

      event.preventDefault();
      onIntent(intent);
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, onIntent, onRestart, onTogglePause]);
}
