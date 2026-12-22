import { clock, frame, frameLoop, init, surface, type Gpu } from 'vgpu';
import { createUndertow, initial } from '../undertow';

export function mountOctopus(canvas: HTMLCanvasElement, style: HTMLButtonElement) {
  const listeners = new AbortController();
  const { signal } = listeners;
  let gpu: Gpu | undefined, scene: Awaited<ReturnType<typeof createUndertow>> | undefined;
  function dispose() {
    if (signal.aborted) return;
    listeners.abort();
    scene?.dispose();
    gpu?.dispose();
  }
  async function start() {
    const device = await init();
    if (signal.aborted) return device.dispose();
    gpu = device;
    const output = surface(device, canvas, { dpr: 1 });
    const view = await createUndertow(device, output.size);
    if (signal.aborted) {
      view.dispose();
      return;
    }
    scene = view;
    const state = { ...initial };
    let time = 0,
      playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const zoom = (value: number) => {
      state.zoom = Math.max(0.8, Math.min(4, value));
    };
    const toggle = () => {
      state.linear = !state.linear;
      canvas.setAttribute('aria-pressed', String(state.linear));
    };
    const toggleStyle = () => {
      state.cel = !state.cel;
      style.setAttribute('aria-pressed', String(state.cel));
    };
    style.addEventListener('click', toggleStyle, { signal });
    let drag: { id: number; x: number; y: number; yaw: number; moved: boolean } | undefined;
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        if (!e.isPrimary) return;
        canvas.focus({ preventScroll: true });
        canvas.setPointerCapture(e.pointerId);
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: state.yaw, moved: false };
      },
      { signal },
    );
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (drag?.id !== e.pointerId) return;
        const dx = e.clientX - drag.x;
        if (Math.hypot(dx, e.clientY - drag.y) > 5) drag.moved = true;
        if (drag.moved) state.yaw = drag.yaw - (4 * dx) / canvas.clientWidth;
      },
      { signal },
    );
    canvas.addEventListener(
      'pointerup',
      (e) => {
        if (drag?.id !== e.pointerId) return;
        if (!drag.moved) toggle();
        drag = undefined;
      },
      { signal },
    );
    canvas.addEventListener(
      'pointercancel',
      () => {
        drag = undefined;
      },
      { signal },
    );
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        zoom(state.zoom * Math.exp(-e.deltaY * 0.001));
      },
      { signal, passive: false },
    );
    canvas.addEventListener(
      'keydown',
      (e) => {
        switch (e.key.toLowerCase()) {
          case 'c':
            if (!e.repeat) toggleStyle();
            break;
          case 'l':
          case 'enter':
            if (!e.repeat) toggle();
            break;
          case ' ':
            if (!e.repeat) playing = !playing;
            break;
          case 'arrowleft':
            state.yaw -= 0.1;
            break;
          case 'arrowright':
            state.yaw += 0.1;
            break;
          case 'arrowup':
            zoom(state.zoom * 1.15);
            break;
          case 'arrowdown':
            zoom(state.zoom / 1.15);
            break;
          case 'z':
            state.zoom = state.zoom === 1 ? 3 : 1;
            break;
          case 'home':
            time = 0;
            playing = false;
            state.yaw = 0;
            state.zoom = 1;
            break;
          default:
            return;
        }
        e.preventDefault();
      },
      { signal },
    );
    if (new URLSearchParams(location.search).has('measure')) {
      const samples: number[] = [];
      for (let i = 0; i < 130; i++) {
        if (signal.aborted) return;
        const start = performance.now();
        frame(device, (f) => view.encode(f, output, i / 60, state));
        await device.settled();
        if (i >= 10) samples.push(performance.now() - start);
      }
      if (signal.aborted) return;
      samples.sort((a, b) => a - b);
      canvas.dataset.measure = JSON.stringify({
        size: output.size,
        count: 120,
        median: (samples[59] + samples[60]) / 2,
        p95: samples[113],
      });
    }
    const timer = clock(device);
    frameLoop(device, (f) => {
      if (signal.aborted || document.hidden) return;
      if (playing) time = (time + Math.min(0.1, timer.deltaTime)) % 6;
      view.encode(f, output, time, state);
    });
  }
  void start().catch((error) => {
    if (!signal.aborted) {
      dispose();
      throw error;
    }
  });
  return dispose;
}
