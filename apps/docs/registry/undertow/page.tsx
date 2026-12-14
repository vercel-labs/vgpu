'use client';
import { useEffect, useRef } from 'react';
import { mountOctopus } from './demo/live';
export function Example() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => (canvas.current ? mountOctopus(canvas.current) : undefined), []);
  return (
    <canvas
      ref={canvas}
      className="block h-full w-full touch-none bg-black focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
      role="button"
      tabIndex={0}
      aria-pressed="false"
      aria-label="Linear skinning for the reef octopus. Tap or press L to toggle. Drag to orbit, Space to pause, Z to inspect the arm."
    />
  );
}
export default Example;
