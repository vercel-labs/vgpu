'use client';

import { useEffect, useRef } from 'react';
import { mountRain } from './demo/live';

export function Example() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => canvas.current ? mountRain(canvas.current) : undefined, []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas ref={canvas} className="h-full w-full touch-none" aria-label="Sunset through rain. Drag to turn the camera or use the After rain panel." />
    </div>
  );
}
export default Example;
