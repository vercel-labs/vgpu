'use client';
import GUI from 'lil-gui';
import { useEffect, useRef } from 'react';
import { createPageRenderer } from '../page-support/renderer';
import { createPicture, initialTurn } from './demo/picture';

export function Example() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const controls = { layers: 32, turn: initialTurn, motion: !matchMedia('(prefers-reduced-motion: reduce)').matches };
    const renderer = createPageRenderer(canvas, 'concentric-shells', (gpu, out) => createPicture(gpu, out, controls));
    void renderer.ready;
    const gui = new GUI({ container: canvas.parentElement!, title: 'Fur', width: 196 });
    Object.assign(gui.domElement.style, { position: 'absolute', top: '10px', right: '10px' });
    gui.add(controls, 'layers', 1, 64, 1).name('Shells');
    const turn = gui.add(controls, 'turn', -180, 180, 1).name('Turn');
    gui.add(controls, 'motion').name('Motion');
    if (canvas.clientWidth < 640) gui.close();
    let start = 0;
    canvas.onpointerdown = (e) => {
      canvas.setPointerCapture(e.pointerId);
      start = controls.turn - (e.clientX * 360) / canvas.clientWidth;
    };
    canvas.onpointermove = (e) => {
      if (canvas.hasPointerCapture(e.pointerId))
        turn.setValue(((start + (e.clientX * 360) / canvas.clientWidth + 540) % 360) - 180);
    };
    return () => {
      canvas.onpointerdown = null;
      canvas.onpointermove = null;
      gui.destroy();
      renderer.dispose();
    };
  }, []);
  return (
    <div className="relative h-full w-full overflow-hidden">
      <canvas
        ref={ref}
        aria-label="Drag to turn the bee or use Turn in the Fur controls"
        className="block h-full w-full touch-none cursor-grab active:cursor-grabbing"
      />
    </div>
  );
}
export default Example;
