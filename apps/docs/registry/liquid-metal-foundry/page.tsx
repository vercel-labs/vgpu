'use client';
import { useEffect, useRef } from 'react';
import { mountFoundry } from './demo/live';

export function Example() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    return mountFoundry(ref.current);
  }, []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas
        ref={ref}
        tabIndex={0}
        aria-label="Liquid metal. Drag sideways to fuse or separate, up to punch. Arrow keys adjust the shape."
        className="block h-full w-full touch-none focus-visible:outline-2 focus-visible:-outline-offset-2"
      />
    </div>
  );
}
export default Example;
