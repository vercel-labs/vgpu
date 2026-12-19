'use client';
import { useEffect, useRef } from 'react';
import { mountOrbit } from './demo/live';
export function Example() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!canvas.current) return;
    const orbit = mountOrbit(canvas.current);
    void orbit.ready;
    return orbit.dispose;
  }, []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas
        ref={canvas}
        aria-label="Planet from orbit. Drag to look around and scroll to zoom."
        className="block h-full w-full touch-none"
      />
    </div>
  );
}
export default Example;
