'use client';

import { useEffect, useRef } from 'react';
import { mountCity } from './demo/live';

export function Example() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const view = mountCity(ref.current);
    void view.ready;
    return view.dispose;
  }, []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas ref={ref} tabIndex={0} aria-label="City at dusk. Drag or use arrow keys to look, scroll to change altitude."
        className="block h-full w-full touch-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white" />
    </div>
  );
}
export default Example;
