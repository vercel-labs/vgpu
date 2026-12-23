'use client';
import { useEffect, useRef } from 'react';
import { mount } from './live';
export function Example() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const live = mount(ref.current);
    void live.ready;
    return live.dispose;
  }, []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-neutral-700">
      <canvas
        ref={ref}
        tabIndex={0}
        aria-label="Articulated lamp. Drag to angle the shade and arm. Use arrow keys for small adjustments. Press C to inspect the paint."
        className="block h-full w-full touch-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
      />
    </div>
  );
}
export default Example;
