'use client';

import { useEffect, useRef } from 'react';
import { mountDancer } from './demo/live';

export function Example() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => (canvas.current ? mountDancer(canvas.current) : undefined), []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas
        ref={canvas}
        className="h-full w-full touch-none"
        aria-label="A dancer. Drag to orbit or use the camera and skinning controls."
      />
    </div>
  );
}
export default Example;
