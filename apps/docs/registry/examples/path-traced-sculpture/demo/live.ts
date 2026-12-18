import GUI from 'lil-gui';
import { init, frame, surface, type Gpu } from 'vgpu';
import { createGallery, initial } from '../gallery';

export function liveGallery(canvas: HTMLCanvasElement) {
  const controller = new AbortController();
  const { signal } = controller;
  let gpu: Gpu | undefined,
    gui: GUI | undefined,
    raf = 0;
  function dispose() {
    if (signal.aborted) return;
    controller.abort();
    cancelAnimationFrame(raf);
    gui?.destroy();
    gpu?.dispose();
  }
  async function run() {
    const response = await fetch('/models/path-traced-sculpture/fold.glb', { signal });
    if (!response.ok) throw new Error(`Fold geometry: HTTP ${response.status}`);
    const bytes = await response.arrayBuffer();
    const device = await init();
    if (signal.aborted) {
      device.dispose();
      return;
    }
    gpu = device;
    const output = surface(device, canvas, { dpr: 1 });
    const gallery = await createGallery(device, bytes, [output.size[0], output.size[1]]);
    if (signal.aborted) return;
    const state = { ...initial };
    let dirty = true;
    const apply = () => {
      state.elevation = Math.max(-0.18, Math.min(0.5, state.elevation));
      state.distance = Math.max(2.15, Math.min(5.6, state.distance));
      gallery.set(state);
      dirty = true;
    };
    const controls = new GUI({ title: 'Fold', container: canvas.parentElement!, width: 190 });
    gui = controls;
    Object.assign(controls.domElement.style, { position: 'absolute', top: '12px', right: '12px' });
    controls.add(state, 'distance', 2.15, 5.6, 0.01).name('Distance').onChange(apply);
    controls.add(state, 'exposure', 0.2, 2, 0.01).name('Exposure').onChange(apply);
    controls
      .add(
        {
          reset() {
            Object.assign(state, initial);
            controls.controllers.forEach((c) => c.updateDisplay());
            apply();
          },
        },
        'reset',
      )
      .name('Reset');
    controls.close();
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        canvas.setPointerCapture(e.pointerId);
        canvas.focus();
      },
      { signal },
    );
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (!canvas.hasPointerCapture(e.pointerId)) return;
        state.yaw -= e.movementX * 0.008;
        state.elevation += e.movementY * 0.005;
        apply();
      },
      { signal },
    );
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        state.distance += 0.004 * e.deltaY;
        apply();
        controls.controllers[0]?.updateDisplay();
      },
      { signal, passive: false },
    );
    canvas.addEventListener(
      'keydown',
      (e) => {
        switch (e.key) {
          case 'ArrowLeft':
            state.yaw -= 0.1;
            break;
          case 'ArrowRight':
            state.yaw += 0.1;
            break;
          case 'ArrowUp':
            state.elevation += 0.05;
            break;
          case 'ArrowDown':
            state.elevation -= 0.05;
            break;
          default:
            return;
        }
        e.preventDefault();
        apply();
      },
      { signal },
    );
    const observer = new ResizeObserver(() => {
      dirty = true;
    });
    observer.observe(canvas);
    signal.addEventListener('abort', () => observer.disconnect());
    const draw = () => {
      frame(device, (f) => gallery.encode(f, output));
      dirty = false;
      canvas.dataset.samples = String(gallery.samples);
    };
    if (new URLSearchParams(location.search).has('measure')) {
      const timings: number[] = [];
      for (let i = 0; i < 72 && !signal.aborted; i++) {
        const start = performance.now();
        draw();
        await device.settled();
        if (i >= 8) timings.push(performance.now() - start);
      }
      canvas.dataset.timings = JSON.stringify(timings);
    }
    const tick = () => {
      if (signal.aborted) return;
      if (!document.hidden && (dirty || gallery.samples < 512)) draw();
      raf = requestAnimationFrame(tick);
    };
    tick();
  }
  const ready = run().catch((error) => {
    if (signal.aborted) return;
    dispose();
    throw error;
  });
  return { ready, dispose };
}
