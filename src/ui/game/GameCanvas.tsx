"use client";

import { useEffect, useRef } from "react";

import type { MissionMetrics, SimulationSnapshot } from "@/domain";
import { CANVAS_HEIGHT, CANVAS_WIDTH, drawScene } from "@/ui/render/renderScene";

interface GameCanvasProps {
  readonly snapshot: SimulationSnapshot<MissionMetrics>;
}

/**
 * Canvas host — `docs/ARCHITECTURE.md` §6.
 *
 * Owns the DOM element and the device-pixel ratio, nothing else: the snapshot
 * arrives as a prop and `drawScene` does the drawing. If the 2D context is
 * unavailable the component quietly does nothing and the React HUD still works
 * (ARCHITECTURE.md §8).
 */
export function GameCanvas({ snapshot }: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const render = (): void => {
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        return;
      }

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
      drawScene(ctx, snapshot);
    };

    render();
    window.addEventListener("resize", render);
    return () => window.removeEventListener("resize", render);
  }, [snapshot]);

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
