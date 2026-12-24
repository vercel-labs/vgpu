'use client';

import { useEffect, useRef } from 'react';
import { mountCastle } from './demo/live';

export function Example() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => mountCastle(canvas.current!), []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas
        ref={canvas}
        tabIndex={0}
        aria-label="Torchlit castle. A castle of loose stones stands on a misty hill at dusk. Tap it to throw a steel ball. Drag or use the arrow keys to look around it, scroll to move closer."
        className="block h-full w-full touch-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
      />
    </div>
  );
}

export default Example;
