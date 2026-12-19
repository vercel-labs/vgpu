'use client';
import { useEffect, useRef } from 'react';
import { mountStudio } from './demo/live';

export function Example() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const live = mountStudio(ref.current);
    void live.ready;
    return live.dispose;
  }, []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas
        ref={ref}
        aria-label="Perfume bottle on a velvet cushion"
        className="block h-full w-full touch-none"
      />
    </div>
  );
}
export default Example;
