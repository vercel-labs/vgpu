import GUI from 'lil-gui';
import { clock, frame, frameLoop, init, surface, type Gpu } from 'vgpu';
import { createDancer, initial } from '../a-dancer';

export function mountDancer(canvas: HTMLCanvasElement) {
  const listeners = new AbortController();
  const { signal } = listeners;
  let gpu: Gpu | undefined, gui: GUI | undefined, scene: ReturnType<typeof createDancer> | undefined;
  function dispose() {
    if (signal.aborted) return;
    listeners.abort();
    gui?.destroy();
    scene?.dispose();
    gpu?.dispose();
  }
  async function start() {
    const device = await init();
    if (signal.aborted) return device.dispose();
    gpu = device;
    const output = surface(device, canvas, { dpr: 1 });
    const view = createDancer(device, output.size);
    scene = view;
    const state = { ...initial, playing: !matchMedia('(prefers-reduced-motion: reduce)').matches, time: 0 };
    gui = new GUI({ container: canvas.parentElement!, title: 'A dancer', width: 174 });
    Object.assign(gui.domElement.style, { position: 'absolute', right: '10px', top: '10px' });
    gui.add(state, 'linear').name('Linear blend');
    gui.add(state, 'playing').name('Play').listen();
    gui
      .add(state, 'time', 0, 4, 0.01)
      .name('Seconds')
      .listen()
      .onChange(() => {
        state.playing = false;
      });
    gui.add(state, 'yaw', -Math.PI, Math.PI, 0.01).name('Orbit').listen();
    gui.add(state, 'zoom', 0.75, 5, 0.01).name('Zoom');
    gui.close();
    canvas.addEventListener('pointerdown', (e) => canvas.setPointerCapture(e.pointerId), { signal });
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (canvas.hasPointerCapture(e.pointerId))
          state.yaw = Math.max(
            -Math.PI,
            Math.min(Math.PI, state.yaw - (4 * e.movementX) / canvas.clientWidth),
          );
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
        count: samples.length,
        median: (samples[59] + samples[60]) / 2,
        p95: samples[113],
      });
    }
    const timer = clock(device);
    frameLoop(device, (f) => {
      if (signal.aborted || document.hidden) return;
      if (state.playing) state.time = (state.time + Math.min(0.1, timer.deltaTime)) % 4;
      view.encode(f, output, state.time, state);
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
