'use client';

import { useCallback, useRef, useState } from 'react';
import { PageCanvas } from '../page-support/page-canvas';
import type { CreatePageView } from '../page-support/renderer';
import { modes, type Mode } from './demo/field';
import { createPicture } from './demo/picture';

export function Example() {
  const [selected, setSelected] = useState<Mode>('Fade');
  const mode = useRef<Mode>('Fade');
  const distance = useRef<HTMLInputElement>(null);
  const counter = useRef<HTMLSpanElement>(null);
  const createView = useCallback<CreatePageView>(async (gpu, output) => {
    const picture = await createPicture(gpu, output);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let previous = -1;
    return {
      encode(frame, out, time) {
        const n = picture.encode(
          frame,
          out,
          distance.current?.valueAsNumber ?? 0,
          mode.current,
          reduced.matches ? 0 : time,
        );
        if (counter.current && previous !== n) counter.current.textContent = n.toLocaleString('en-US');
        previous = n;
      },
      dispose: picture.dispose,
    };
  }, []);
  return (
    <div className="relative h-full w-full">
      <PageCanvas name="stochastic-density-lod" createView={createView} />
      <div className="absolute bottom-3 right-3 grid gap-2 rounded-xl border border-white/20 bg-black/65 p-3 text-xs text-white shadow-lg backdrop-blur-md">
        <div role="group" aria-label="Density LOD" className="flex gap-1">
          {modes.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={selected === value}
              className="rounded-md px-3 py-1.5 font-medium aria-pressed:bg-white aria-pressed:text-black"
              onClick={() => {
                mode.current = value;
                setSelected(value);
              }}
            >
              {value}
            </button>
          ))}
        </div>
        <label className="grid gap-1">
          Camera dolly
          <input
            ref={distance}
            type="range"
            min="0"
            max="8"
            step="0.01"
            defaultValue="0"
            className="w-full accent-white"
          />
        </label>
        <div className="tabular-nums">
          <span ref={counter}>—</span> plants drawn
        </div>
      </div>
    </div>
  );
}
export default Example;
