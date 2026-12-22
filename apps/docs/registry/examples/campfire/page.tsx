'use client';

import { useEffect, useRef } from 'react';
import { mountCampfire } from './demo/live';

export function Example() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => mountCampfire(canvas.current!), []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas
        ref={canvas}
        tabIndex={0}
        aria-label="Campfire. Flames climb between leaning logs in a forest clearing at night. Drag or use the arrow keys to look around it, scroll to move closer."
        className="block h-full w-full touch-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
      />
    </div>
  );
}

export default Example;
