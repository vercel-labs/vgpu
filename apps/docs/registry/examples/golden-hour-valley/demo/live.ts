import GUI from 'lil-gui';
import { frame, init, surface, type Gpu } from 'vgpu';
import { createGoldenHourValley, initial } from '../golden-hour-valley';

export function mountValley(canvas: HTMLCanvasElement) {
  let gpu: Gpu | undefined, panel: GUI | undefined, observer: IntersectionObserver | undefined;
  let request = 0;
  const events = new AbortController();
  const { signal } = events;
  function dispose() {
    events.abort();
    cancelAnimationFrame(request);
    observer?.disconnect();
    panel?.destroy();
    gpu?.dispose();
  }
  const ready = (async () => {
    const g = await init();
    if (signal.aborted) return g.dispose();
    gpu = g;
    const output = surface(g, canvas, { dpr: [1, 2] });
    const scene = await createGoldenHourValley(g, output);
    if (signal.aborted) return;
    frame(g, (f) => scene.prepare(f));
    const state = { ...initial, play: !matchMedia('(prefers-reduced-motion: reduce)').matches };
    const gui = new GUI({ container: canvas.parentElement!, title: 'Golden-hour valley', width: 200 });
    panel = gui;
    Object.assign(gui.domElement.style, { position: 'absolute', left: '12px', top: '12px' });
    if (canvas.clientWidth < 600) gui.close();
    gui.add(state, 'play').name('Travel').listen();
    gui.add(state, 'sky', ['Hosek-Wilkie', 'Sky LUT']).name('Sky');
    gui.add(state, 'density', 0, 0.0015, 0.00001).name('Fog density');
    gui.add(state, 'zoom', 0.92, 2.4, 0.01).name('Zoom').listen();
    gui
      .add(
        {
          reset() {
            Object.assign(state, initial);
            gui.controllers.forEach((c) => c.updateDisplay());
          },
        },
        'reset',
      )
      .name('Reset view');
    let x = 0,
      y = 0;
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        canvas.setPointerCapture(e.pointerId);
        x = e.clientX;
        y = e.clientY;
        state.play = false;
      },
      { signal },
    );
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (!canvas.hasPointerCapture(e.pointerId)) return;
        state.yaw = Math.max(-0.25, Math.min(0.38, state.yaw - (e.clientX - x) * 0.002));
        state.pitch = Math.max(-0.32, Math.min(0.24, state.pitch + (e.clientY - y) * 0.002));
        x = e.clientX;
        y = e.clientY;
      },
      { signal },
    );
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        state.zoom = Math.max(0.92, Math.min(2.4, state.zoom * Math.exp(-e.deltaY * 0.001)));
      },
      { signal, passive: false },
    );
    let last = 0;
    function tick(now: number) {
      if (state.play && last) state.travel += Math.min(now - last, 80) * 0.000074;
      last = now;
      frame(g, (f) => scene.encode(f, output, state));
      request = requestAnimationFrame(tick);
    }
    observer = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(request);
      last = 0;
      if (entry?.isIntersecting && !signal.aborted) request = requestAnimationFrame(tick);
    });
    observer.observe(canvas);
  })().catch((error) => {
    if (!signal.aborted) {
      dispose();
      throw error;
    }
  });
  return { ready, dispose };
}
