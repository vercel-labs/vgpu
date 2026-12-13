import GUI from 'lil-gui';
import { clock, frame, frameLoop, init, surface, type Frame, type Gpu } from 'vgpu';
import { createRockyCoast, initialView } from '../rocky-coast';

export function createLiveCoast(canvas: HTMLCanvasElement) {
  let gpu: Gpu | undefined;
  let panel: GUI | undefined;
  const events = new AbortController();
  const { signal } = events;
  const dispose = () => {
    if (signal.aborted) return;
    events.abort();
    panel?.destroy();
    gpu?.dispose();
  };
  async function start() {
    const device = await init();
    if (signal.aborted) return device.dispose();
    gpu = device;
    const output = surface(device, canvas, { dpr: 1 });
    const coast = await createRockyCoast(device, output.size);
    if (signal.aborted) return;
    const state = { ...initialView, moving: !matchMedia('(prefers-reduced-motion: reduce)').matches };
    let dirty = true;
    const refresh = () => { dirty = true; };
    const observer = new ResizeObserver(refresh);
    observer.observe(canvas);
    signal.addEventListener('abort', () => observer.disconnect());
    panel = new GUI({ container: canvas.parentElement!, title: 'Rocky coast', width: 216 });
    Object.assign(panel.domElement.style, { position: 'absolute', top: '12px', right: '12px' });
    panel.domElement.classList.add('coast-controls');
    panel.domElement.querySelector('button')?.setAttribute('aria-label', 'Rocky coast controls');
    panel.add(state, 'depth', 2, 60, 0.5).name('Depth (m)').onChange(refresh);
    panel.add(state, 'windSpeed', 4, 24, 0.5).name('Wind (m/s)').onChange(refresh);
    panel.add(state, 'moving').name('Motion').onChange(refresh);
    panel.add({ reset: () => {
      Object.assign(state, initialView);
      panel?.controllers.forEach(controller => controller.updateDisplay());
      refresh();
    } }, 'reset').name('Reset view');
    panel.close();
    const look = (x: number, y: number, rise = 0) => {
      state.yaw = Math.min(15, Math.max(-15, state.yaw + x));
      state.pitch = Math.min(12, Math.max(-58, state.pitch + y));
      state.height = Math.min(12, Math.max(3.6, state.height + rise));
      refresh();
    };
    canvas.addEventListener('pointerdown', e => canvas.setPointerCapture(e.pointerId), { signal });
    canvas.addEventListener('pointermove', e => {
      if (canvas.hasPointerCapture(e.pointerId)) look(-e.movementX * 0.13, e.movementY * 0.13);
    }, { signal });
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      look(0, 0, e.deltaY * 0.006);
    }, { passive: false, signal });
    canvas.addEventListener('keydown', e => {
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      look(e.key === 'ArrowLeft' ? -2 : e.key === 'ArrowRight' ? 2 : 0, e.key === 'ArrowUp' ? 2 : e.key === 'ArrowDown' ? -2 : 0);
    }, { signal });
    let time = 0;
    function render(f: Frame, delta: number) {
      time += delta;
      coast.encode(f, output, time, delta, state);
      dirty = false;
    }
    if (new URLSearchParams(location.search).has('measure')) {
      const samples: number[] = [];
      for (let i = 0; i < 130 && !signal.aborted; i++) {
        const start = performance.now();
        frame(device, f => render(f, 1 / 60));
        await device.settled();
        if (i >= 10) samples.push(performance.now() - start);
      }
      if (signal.aborted) return;
      canvas.dataset.measure = JSON.stringify({ samples, size: output.size, adapter: device.gpu.adapterInfo?.vendor, architecture: device.gpu.adapterInfo?.architecture });
    }
    const ticks = clock(device);
    frameLoop(device, f => {
      if (document.hidden || (!dirty && !state.moving)) return;
      render(f, state.moving ? Math.min(ticks.deltaTime, 0.1) : 0);
    });
  }
  const ready = start().catch(error => {
    if (signal.aborted) return;
    dispose();
    throw error;
  });
  return { ready, dispose };
}
