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
    <div className="relative h-full w-full overflow-hidden bg-slate-950">
      <canvas
        ref={ref}
        tabIndex={0}
        aria-label="Ferris wheel at night, lit by hundreds of bulbs. Drag the wheel to spin it, or drag beside it to look around. Press space to stop or start and L for another light pattern."
        className="block h-full w-full touch-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
      />
    </div>
  );
}
export default Example;
