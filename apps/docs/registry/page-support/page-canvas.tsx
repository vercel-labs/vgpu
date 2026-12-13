'use client';

import type { InitOptions } from 'vgpu';
import { useEffect, useRef } from 'react';

import { createPageRenderer, type CreatePageView } from './renderer';

/**
 * The one canvas of a registry item's page, filling its host, running `createView` (a module-level
 * function, so the effect runs once per mount). Failures reach the preview host through `ready`.
 */
interface PageCanvasProps {
  name: string;
  createView: CreatePageView;
  requiredLimits?: InitOptions['requiredLimits'];
}

export function PageCanvas({ name, createView, requiredLimits }: PageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = createPageRenderer(canvas, name, createView, requiredLimits);
    void renderer.ready;
    return () => renderer.dispose();
  }, [name, createView, requiredLimits]);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas ref={canvasRef} className="block h-full w-full touch-none" />
    </div>
  );
}
