'use client';

import { useCallback, useRef } from 'react';
import { PageCanvas } from '../page-support/page-canvas';
import type { CreatePageView } from '../page-support/renderer';
import { count } from './demo/field';
import { createPicture } from './demo/picture';

export function Example() {
  const toggle = useRef<HTMLInputElement>(null);
  const distance = useRef<HTMLInputElement>(null);
  const counter = useRef<HTMLSpanElement>(null);
  const createView = useCallback<CreatePageView>(async (gpu, output) => {
    const picture = await createPicture(gpu, output);
    let previous = -1;
    return {
      encode(frame, out) {
        const n = picture.encode(frame, out, distance.current?.valueAsNumber ?? 0, toggle.current?.checked ?? true);
        if (counter.current && previous !== n) counter.current.textContent = n.toLocaleString('en-US');
        previous = n;
      },
      dispose: picture.dispose,
    };
  }, []);
  return (
    <div className="relative h-full w-full">
      <PageCanvas name="stochastic-density-lod" createView={createView} />
      <div className="absolute bottom-3 right-3 grid gap-2 rounded-lg bg-black/85 p-3 text-sm text-white">
        <label className="flex items-center gap-2">
          <input ref={toggle} type="checkbox" defaultChecked />
          Density LOD
        </label>
        <label className="grid gap-1">
          Camera retreat
          <input ref={distance} type="range" min="0" max="12" step="0.02" defaultValue="0" />
        </label>
        <div className="tabular-nums">
          <span ref={counter}>—</span> / {count.toLocaleString('en-US')} drawn
        </div>
      </div>
    </div>
  );
}
export default Example;
