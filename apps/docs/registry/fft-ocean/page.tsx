'use client';

import { useEffect, useRef } from 'react';

import { createRenderer } from './demo/renderer';

/** The page of `fft-ocean`: its raw output, the height of one field in grey, live. */
export function Example() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = createRenderer(canvas);
    void renderer.ready;
    return () => renderer.dispose();
  }, []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas ref={canvasRef} className="block h-full w-full touch-none" />
    </div>
  );
}

export default Example;
