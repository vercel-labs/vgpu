'use client';

import { useEffect, useRef } from 'react';
import { mountStreet } from './demo/live';

export function Example() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => canvas.current ? mountStreet(canvas.current) : undefined, []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas ref={canvas} tabIndex={0} className="h-full w-full touch-none" aria-label="Night street. Drag to look around or open the Night street panel." />
    </div>
  );
}
export default Example;
