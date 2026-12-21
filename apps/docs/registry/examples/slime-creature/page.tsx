'use client';

import { useEffect, useRef } from 'react';
import { mount } from './live';

export function Example() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => mount(canvas.current!), []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas
        ref={canvas}
        tabIndex={0}
        aria-label="Slime creature. Point or use arrows to move. Drag across the slime or press S to slice, R to reset, Space to pause."
        className="block h-full w-full touch-none"
      />
    </div>
  );
}
