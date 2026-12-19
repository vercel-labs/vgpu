'use client';
import { useRef, useEffect } from 'react';
import { liveGallery } from './demo/live';
export function Example() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const live = liveGallery(ref.current);
    void live.ready;
    return live.dispose;
  }, []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas
        ref={ref}
        tabIndex={0}
        aria-label="Bronze sculpture. Drag or use arrow keys to orbit."
        className="block h-full w-full touch-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
      />
    </div>
  );
}
export default Example;
