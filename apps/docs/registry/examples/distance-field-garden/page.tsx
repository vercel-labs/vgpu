'use client';
import { useEffect, useRef } from 'react';
import { mountGarden } from './demo/live';

export function Example() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    return mountGarden(ref.current);
  }, []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas
        ref={ref}
        tabIndex={0}
        aria-label="Garden. Drag or use arrows to orbit, scroll to zoom."
        className="block h-full w-full touch-none focus-visible:outline-2 focus-visible:-outline-offset-2"
      />
    </div>
  );
}
export default Example;
