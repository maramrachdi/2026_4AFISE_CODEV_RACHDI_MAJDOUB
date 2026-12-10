"use client";

import { useEffect, useRef } from "react";

/** Fixed domain step — `docs/ARCHITECTURE.md` §5 (10 Hz). */
export const TICK_INTERVAL_MS = 100;

/** Upper bound on ticks applied for one animation frame after a stall. */
export const MAX_CATCH_UP_TICKS = 5;

export interface GameLoopOptions {
  /** The loop only runs while the mission is playable and the player has started it. */
  readonly enabled: boolean;
  /** Called once per frame with the number of complete ticks owed to the domain. */
  readonly onAdvance: (ticks: number) => void;
}

/**
 * Fixed-step accumulator — `docs/ARCHITECTURE.md` §5.
 *
 * Rendering may run at any frame rate, but the domain only ever advances in
 * whole 100 ms steps. A frame that overslept is allowed to catch up, capped at
 * `MAX_CATCH_UP_TICKS`; the surplus is discarded rather than queued, so a
 * stalled tab can never build an unbounded backlog of ticks.
 *
 * The tab being hidden resets the accumulator, so returning to the tab resumes
 * at normal speed instead of fast-forwarding the mission.
 */
export function useGameLoop({ enabled, onAdvance }: GameLoopOptions): void {
  // Keeping the callback in a ref means a new closure does not restart the loop
  // (and therefore does not reset the accumulated time) on every render.
  const advanceRef = useRef(onAdvance);
  advanceRef.current = onAdvance;

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }

    let frame = 0;
    let previous: number | null = null;
    let accumulator = 0;

    const reset = (): void => {
      previous = null;
      accumulator = 0;
    };

    const onVisibilityChange = (): void => {
      // Hide and show both reset: elapsed time in a background tab is not game time.
      reset();
    };

    const step = (now: number): void => {
      frame = window.requestAnimationFrame(step);

      if (document.hidden) {
        reset();
        return;
      }

      if (previous === null) {
        previous = now;
        return;
      }

      const elapsed = Math.max(0, now - previous);
      previous = now;
      accumulator += elapsed;

      let ticks = Math.floor(accumulator / TICK_INTERVAL_MS);
      if (ticks <= 0) {
        return;
      }

      accumulator -= ticks * TICK_INTERVAL_MS;

      if (ticks > MAX_CATCH_UP_TICKS) {
        ticks = MAX_CATCH_UP_TICKS;
        accumulator = 0;
      }

      advanceRef.current(ticks);
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    frame = window.requestAnimationFrame(step);

    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [enabled]);
}
