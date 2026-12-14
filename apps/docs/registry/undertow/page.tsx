'use client';
import { useEffect, useRef } from 'react';
import { mountOctopus } from './demo/live';
export function Example() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const style = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (canvas.current && style.current) return mountOctopus(canvas.current, style.current);
  }, []);
  return (
    <div className="relative h-full w-full">
      <canvas
        ref={canvas}
        className="block h-full w-full touch-none bg-black focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
        role="button"
        tabIndex={0}
        aria-pressed="false"
        aria-label="Linear skinning for the reef octopus. Tap or press L to toggle. C switches cel shading. Drag to orbit, Space to pause, Z to inspect the arm."
      />
      <button
        ref={style}
        type="button"
        aria-pressed="true"
        className="absolute top-3 right-3 rounded-full border border-white/50 bg-black/75 px-4 py-2 text-sm text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white aria-pressed:bg-white aria-pressed:text-black"
      >
        Cel shading
      </button>
    </div>
  );
}
export default Example;
