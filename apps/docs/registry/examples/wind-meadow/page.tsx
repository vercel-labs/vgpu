'use client';
import { useEffect, useRef } from 'react';
import { mountMeadow } from './demo/live';
export function Example() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvas.current) return mountMeadow(canvas.current);
  }, []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas
        ref={canvas}
        className="block h-full w-full touch-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
        tabIndex={0}
        aria-label="Wind meadow. Use arrow keys to look around."
      />
    </div>
  );
}
export default Example;
