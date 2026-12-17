'use client';

import GUI from 'lil-gui';
import { useEffect, useRef } from 'react';
import { createPageRenderer } from '../page-support/renderer';
import { createViscosityView, defaults } from './demo/viscosity-view';
import { meta } from './meta';

export function Example() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const controls = { ...defaults, paused: matchMedia('(prefers-reduced-motion: reduce)').matches };
    const panel = new GUI({ title: 'Water & syrup', container: canvas.parentElement!, width: 204 });
    Object.assign(panel.domElement.style, { position: 'absolute', top: '12px', right: '12px' });
    if (canvas.clientWidth < 760) panel.close();
    panel.add(controls, 'viscosity', 0, 160, 1).name('Syrup viscosity');
    panel.add(controls, 'particles').name('Particles');
    panel.add(controls, 'paused').name('Pause');
    let restart = false;
    panel
      .add(
        {
          restart() {
            restart = true;
          },
        },
        'restart'
      )
      .name('Pour again');
    const renderer = createPageRenderer(
      canvas,
      meta.slug,
      async (gpu, output) => {
        const scene = await createViscosityView(gpu, output);
        return {
          dispose: scene.dispose,
          encode(frame, current, time, delta) {
            if (restart) scene.reset();
            const start = restart || time === 0;
            restart = false;
            scene.encode(frame, current, start ? 1 / 120 : controls.paused ? 0 : delta, controls);
          },
        };
      },
      meta.thumb.requiredLimits
    );
    void renderer.ready;
    return () => {
      panel.destroy();
      renderer.dispose();
    };
  }, []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <canvas
        ref={ref}
        className="block h-full w-full"
        aria-label="Water and variable-viscosity syrup pouring onto vanilla custards."
      />
    </div>
  );
}

export default Example;
