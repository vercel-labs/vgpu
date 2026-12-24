'use client';

import { useEffect, useRef } from 'react';
import { liveStatues } from './demo/live';

export function Example() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const live = liveStatues(canvas.current!);
    void live.ready;
    return live.dispose;
  }, []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas
        ref={canvas}
        tabIndex={0}
        aria-label="A jade eagle, lit from behind so that its wing glows. Drag or use the arrow keys to walk around it, scroll to move closer."
        className="block h-full w-full touch-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
      />
    </div>
  );
}

export default Example;
