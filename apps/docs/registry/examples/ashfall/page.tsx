'use client';

import { useEffect, useRef } from 'react';
import { mountAshfall } from './demo/live';

export function Example() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => mountAshfall(canvas.current!), []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas
        ref={canvas}
        tabIndex={0}
        aria-label="Ashfall. An ash column rises from a volcano at dawn and leans with the wind. Drag or use the arrow keys to move the camera."
        className="block h-full w-full touch-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
      />
    </div>
  );
}

export default Example;
