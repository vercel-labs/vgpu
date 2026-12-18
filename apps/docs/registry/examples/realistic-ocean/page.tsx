'use client';

import { useEffect, useRef } from 'react';

import { createLiveOcean } from './demo/live';

/** The live page of `realistic-ocean`: the scene in one canvas, a camera to move and a small panel. */
export function Example() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ocean = createLiveOcean(canvas);
    // A failure rejects `ready`; the preview host reports unhandled rejections.
    void ocean.ready;
    return () => ocean.dispose();
  }, []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas ref={canvasRef} className="block h-full w-full touch-none" />
    </div>
  );
}

export default Example;
