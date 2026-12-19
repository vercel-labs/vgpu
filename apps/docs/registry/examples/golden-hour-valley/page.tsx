'use client';
import { useEffect, useRef } from 'react';
import { mountValley } from './demo/live';

export function Example() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const live = mountValley(ref.current);
    void live.ready;
    return live.dispose;
  }, []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas
        ref={ref}
        aria-label="Golden light over misty mountain ridges"
        className="block h-full w-full touch-none"
      />
    </div>
  );
}
export default Example;
