'use client';

import GUI from 'lil-gui';
import { useCallback, useEffect, useRef } from 'react';
import { PageCanvas } from '../page-support/page-canvas';
import type { CreatePageView } from '../page-support/renderer';
import { createPicture } from './demo/picture';

export function Example() {
  const panel = useRef<HTMLDivElement>(null);
  const controls = useRef({ strength: 1, preserve: true, paused: false });
  useEffect(() => {
    const state = controls.current;
    state.paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const gui = new GUI({ container: panel.current!, title: 'Meadow', width: 224 });
    gui.add(state, 'strength', 0, 2, 0.01).name('Wind strength');
    gui.add(state, 'preserve').name('Preserve length');
    gui.add(state, 'paused').name('Pause');
    if (matchMedia('(max-width: 480px)').matches) gui.close();
    return () => gui.destroy();
  }, []);
  const createView = useCallback<CreatePageView>(async (gpu, out) => {
    const state = controls.current;
    const picture = await createPicture(gpu, out, state);
    let seconds = 0;
    return {
      ...picture,
      // The meadow is planted just inside the authored view, so the camera only sways around the tree.
      orbit: { yaw: [-0.25, 0.25], pitch: [-0.06, 0.22], zoom: [0.85, 1.15] },
      encode(frame, surface, _time, delta, orbit) {
        if (!state.paused) seconds += delta;
        picture.encode(frame, surface, seconds, orbit);
      },
    };
  }, []);
  return (
    <div className="relative h-full w-full">
      <PageCanvas name="length-preserving-wind-bend" createView={createView} />
      <div ref={panel} className="absolute right-2 top-2" />
    </div>
  );
}
export default Example;
