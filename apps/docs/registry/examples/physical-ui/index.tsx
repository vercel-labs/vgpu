'use client';

import { useEffect, useRef, useState } from 'react';

import { ControlPanel } from './control-panel';
import { createRenderer } from './renderer';
import { createPanelStore } from './store';

export function Example() {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [store] = useState(createPanelStore);

  useEffect(() => {
    const canvas = canvasRef.current;
    const scroller = scrollerRef.current;
    const content = contentRef.current;
    if (!canvas || !scroller || !content) return;

    const renderer = createRenderer({ canvas, scroller, content, store });
    void renderer.ready;

    return () => renderer.dispose();
  }, [store]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#cdc8c1]">
      {/* The example's only scroll root: PortalGL treats it as the page. */}
      <div ref={scrollerRef} className="absolute inset-0 overflow-x-hidden overflow-y-auto">
        {/* overflow: clip keeps the overscanned canvas from lengthening the scroll. */}
        <div ref={contentRef} className="relative min-h-full [overflow:clip]">
          <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute top-0 left-0 block w-full" />
          <ControlPanel store={store} />
        </div>
      </div>
    </div>
  );
}

export default Example;
