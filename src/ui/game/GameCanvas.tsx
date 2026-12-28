"use client";

import { useEffect, useRef, useState } from "react";

import type { MissionMetrics, SimulationSnapshot } from "@/domain";
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  DEFAULT_VIEW,
  drawScene,
} from "@/ui/render/renderScene";

interface GameCanvasProps {
  readonly snapshot: SimulationSnapshot<MissionMetrics>;
}

/**
 * Tracks the OS reduced-motion preference so ambient canvas motion can be
 * frozen without changing the domain snapshot.
 */
function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") {
      return;
    }
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = (): void => setReduced(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  return reduced;
}

/**
 * Canvas host — `docs/ARCHITECTURE.md` §6.
 *
 * Owns the DOM element and the device-pixel ratio, nothing else: the snapshot
 * arrives as a prop and `drawScene` does the drawing. Ambient motion (caustics,
 * kelp, fish, bubbles) is driven from a UI-only `requestAnimationFrame` loop
 * with the wall clock passed as `ambientMs`; the domain still ticks at 10 Hz
 * and the snapshot is never mutated. If the 2D context is unavailable the
 * component quietly does nothing and the React HUD still works
 * (ARCHITECTURE.md §8).
 */
export function GameCanvas({ snapshot }: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }

    const paint = (ambientMs: number): void => {
      const ratio = window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
      const pixelWidth = Math.round(CANVAS_WIDTH * ratio);
      const pixelHeight = Math.round(CANVAS_HEIGHT * ratio);

      if (canvas.width !== pixelWidth) {
        canvas.width = pixelWidth;
      }
      if (canvas.height !== pixelHeight) {
        canvas.height = pixelHeight;
      }

      // Resizing the backing store resets the transform, so it is always reapplied.
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      drawScene(ctx, snapshot, DEFAULT_VIEW, ambientMs);
    };

    const paintNow = (): void => {
      paint(reducedMotion ? 0 : performance.now());
    };

    paintNow();

    let frame = 0;
    if (!reducedMotion) {
      const loop = (): void => {
        paint(performance.now());
        frame = window.requestAnimationFrame(loop);
      };
      frame = window.requestAnimationFrame(loop);
    }

    window.addEventListener("resize", paintNow);
    return () => {
      if (frame !== 0) {
        window.cancelAnimationFrame(frame);
      }
      window.removeEventListener("resize", paintNow);
    };
  }, [snapshot, reducedMotion]);

  return (
    <section className="stage" aria-label="Mission map">
      <canvas
        ref={canvasRef}
        className="stage__canvas"
        width={CANVAS_WIDTH}
        height={CANVAS_HEIGHT}
        role="img"
        aria-label={`Mission map at tick ${snapshot.tick} of ${snapshot.maxTicks}`}
      >
        Mission map: {snapshot.tick} of {snapshot.maxTicks} ticks elapsed.
      </canvas>
    </section>
  );
}
