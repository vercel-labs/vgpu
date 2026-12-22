'use client';

import { useEffect, useRef } from 'react';
import { mountIsland } from './demo/live';

export function Example() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => canvas.current ? mountIsland(canvas.current) : undefined, []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas ref={canvas} className="h-full w-full touch-none" aria-label="Eroded island. Drag to orbit or use the flight panel." />
    </div>
  );
}
export default Example;
