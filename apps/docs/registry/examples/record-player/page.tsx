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
    <div className="relative h-full w-full overflow-hidden bg-stone-700">
      <canvas
        ref={ref}
        tabIndex={0}
        aria-label="Record player in evening sun. Press space to play or stop. Drag the record to turn it by hand, or drag beside it to look around."
        className="block h-full w-full touch-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
      />
    </div>
  );
}
export default Example;
