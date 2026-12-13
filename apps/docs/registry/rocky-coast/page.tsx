'use client';

import { useEffect, useRef } from 'react';
import { createLiveCoast } from './demo/live';

export function Example() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const live = createLiveCoast(ref.current);
    void live.ready;
    return live.dispose;
  }, []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas ref={ref} tabIndex={0} aria-label="Rocky coast. Drag or use arrow keys to look around; scroll to move vertically."
        className="block h-full w-full touch-none focus-visible:outline-2 focus-visible:-outline-offset-2" />
    </div>
  );
}

export default Example;
