import GUI from 'lil-gui';
import { frame, init, surface, type Gpu } from 'vgpu';
import { createStudioTurntable, initial } from '../studio-turntable';

export function mountStudio(canvas: HTMLCanvasElement) {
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
    const scene = await createStudioTurntable(g, output);
    if (signal.aborted) return;
    frame(g, (f) => scene.prepare(f));
    const state = { ...initial, play: !matchMedia('(prefers-reduced-motion: reduce)').matches };
    const gui = new GUI({ container: canvas.parentElement!, title: 'Studio turntable', width: 200 });
    panel = gui;
    Object.assign(gui.domElement.style, { position: 'absolute', right: '12px', top: '12px' });
    if (canvas.clientWidth < 600) gui.close();
    gui.add(state, 'play').name('Rotate').listen();
    gui.add(state, 'curve', ['Neutral', 'Reinhard', 'Hable']).name('Tone curve');
    gui.add(state, 'film', 0, 900, 1).name('Film (nm)');
    gui.add(state, 'zoom', 0.75, 2.4, 0.01).name('Zoom').listen();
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
        state.angle += (e.clientX - x) * 0.007;
        state.pitch = Math.max(0.04, Math.min(0.8, state.pitch + (e.clientY - y) * 0.005));
        x = e.clientX;
        y = e.clientY;
      },
      { signal },
    );
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        state.zoom = Math.max(0.75, Math.min(2.4, state.zoom * Math.exp(-e.deltaY * 0.001)));
      },
      { signal, passive: false },
    );
    let last = 0;
    function tick(now: number) {
      if (state.play && last) state.angle += Math.min(now - last, 80) * 0.00016;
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
