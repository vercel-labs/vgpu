'use client';

import { useEffect, useRef } from 'react';
import { mount } from './live';

export function Example() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => mount(canvas.current!), []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas ref={canvas} tabIndex={0} aria-label="Fish tank. Drag or use left and right to pan; scroll or use up and down to zoom."
        className="block h-full w-full touch-none" />
    </div>
  );
}
