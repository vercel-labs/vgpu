'use client';

import { useEffect, useRef } from 'react';
import { mountBurningStag } from './demo/live';

export function Example() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => mountBurningStag(canvas.current!), []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas
        ref={canvas}
        tabIndex={0}
        aria-label="Burning stag. A stag woven from driftwood burns on a wet beach at dusk. Click a branch to set it alight, drag or use the arrow keys to look around, press Enter to light a fresh one."
        className="block h-full w-full touch-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
      />
    </div>
  );
}

export default Example;
