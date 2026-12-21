"use client";

import { useEffect, useRef } from "react";
import { createRenderer } from "./renderer";

export function Example() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const renderer = createRenderer({ canvas, container });
    void renderer.ready;
    return () => renderer.dispose();
  }, []);

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden bg-white">
      <canvas
        ref={canvasRef}
        aria-label="The Vercel X logomark in liquid chrome, tilting toward the pointer."
        className="block h-full w-full touch-none"
      />
    </div>
  );
}

export default Example;
