import GUI from 'lil-gui';
import { clock, frame, frameLoop, init, surface, type Gpu } from 'vgpu';
import { createAfterRain, initial } from '../after-rain';

export function mountRain(canvas: HTMLCanvasElement) {
  let disposed = false;
  let gpu: Gpu | undefined;
  let gui: GUI | undefined;
  const listeners = new AbortController();
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    listeners.abort();
    gui?.destroy();
    gpu?.dispose();
  };
  async function start() {
    const device = await init();
    if (disposed) return device.dispose();
    gpu = device;
    const output = surface(device, canvas, { dpr: 1 });
    const scene = await createAfterRain(device, output.size);
    if (disposed) return;
    const state = { ...initial };
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    state.automatic = !reduced;
    gui = new GUI({ container: canvas.parentElement!, title: 'After rain', width: 205 });
    Object.assign(gui.domElement.style, { position: 'absolute', top: '12px', right: '12px' });
    gui.add(state, 'automatic').name('Rack focus').listen();
    gui.add(state, 'focus', 0.45, 12, 0.01).name('Focus (m)').onChange(() => { state.automatic = false; });
    gui.add(state, 'aperture', 1.4, 16, 0.1).name('F-number');
    gui.add(state, 'zoom', 0.8, 2.5, 0.01).name('Drop scale');
    gui.add(state, 'yaw', -3.14, 3.14, 0.01).name('Yaw').listen();
    gui.add(state, 'pitch', -0.4, 0.7, 0.01).name('Pitch').listen();
    gui.close();
    const options = { signal: listeners.signal };
    canvas.addEventListener('pointerdown', e => canvas.setPointerCapture(e.pointerId), options);
    canvas.addEventListener('pointermove', e => {
      if (!canvas.hasPointerCapture(e.pointerId)) return;
      state.yaw = Math.max(-Math.PI, Math.min(Math.PI, state.yaw - e.movementX / canvas.clientWidth));
      state.pitch = Math.min(0.7, Math.max(-0.4, state.pitch + e.movementY / canvas.clientHeight));
    }, options);
    let time = 0;
    if (new URLSearchParams(location.search).has('measure')) {
      const elapsed: number[] = [];
      for (let i = 0; i < 70 && !disposed; i++) {
        const start = performance.now();
        frame(device, f => scene.encode(f,output,i/60,state));
        await device.settled();
        if (i >= 10) elapsed.push(performance.now()-start);
      }
      if (disposed) return;
      elapsed.sort((a,b) => a-b);
      canvas.dataset.measure = JSON.stringify({ size: output.size, median: elapsed[30], p95: elapsed[57], count: elapsed.length });
    }
    const ticks = clock(device);
    frameLoop(device, f => {
      if (disposed) return;
      if (!reduced || state.automatic) time += Math.min(ticks.deltaTime,0.1);
      scene.encode(f,output,time,state);
    });
  }
  void start().catch(error => {
    if (disposed) return;
    dispose();
    throw error;
  });
  return dispose;
}
