'use client';

import { useEffect, useRef } from 'react';
import { mountCourtyard } from './demo/live';

export function Example() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const view = mountCourtyard(ref.current);
    void view.ready;
    return view.dispose;
  }, []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas
        aria-label="Courtyard, drag to orbit and scroll to zoom"
        ref={ref}
        className="block h-full w-full touch-none"
      />
    </div>
  );
}

export default Example;
