import GUI from 'lil-gui';
import { init, surface, clock, frameLoop, type Gpu } from 'vgpu';
import { createEveningGust } from './scene';
export function mount(canvas: HTMLCanvasElement) {
  let disposed = false,
    gpu: Gpu | undefined,
    panel: GUI | undefined;
  const state = {
    paused: matchMedia('(prefers-reduced-motion: reduce)').matches,
    stepped: true,
    ao: true,
    speed: 1,
  };
  const events = new AbortController();
  async function start() {
    const device = await init();
    if (disposed) return device.dispose();
    gpu = device;
    device.onError((error) => {
      if (!disposed) throw error;
    });
    void device.lost.then((info) => {
      if (!disposed) throw new Error(`Evening gust: ${info.message}`);
    });
    const output = surface(device, canvas, { dpr: 1 });
    const scene = await createEveningGust(device, output);
    if (disposed) return;
    panel = new GUI({ title: 'Evening gust', container: canvas.parentElement!, width: 202 });
    Object.assign(panel.domElement.style, { position: 'absolute', right: '12px', top: '12px' });
    panel.close();
    const ticks = clock(device);
    let time = 0,
      previous = '';
    panel.add(state, 'speed', 0, 2, 0.05).name('Speed');
    panel.add(state, 'stepped').name('Stepped light');
    panel.add(state, 'ao').name('Ambient occlusion');
    panel.add(state, 'paused').name('Pause');
    let x = 0,
      y = 0,
      goalX = 0,
      goalY = 0;
    const center = () => {
      goalX = goalY = 0;
    };
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType !== 'mouse') return;
        const rect = canvas.getBoundingClientRect();
        goalX = (2 * (e.clientX - rect.left)) / rect.width - 1;
        goalY = 1 - (2 * (e.clientY - rect.top)) / rect.height;
      },
      { signal: events.signal },
    );
    canvas.addEventListener('pointerleave', center, { signal: events.signal });
    window.addEventListener('blur', center, { signal: events.signal });
    frameLoop(device, (f) => {
      if (disposed) return;
      if (!state.paused && previous) time += Math.min(ticks.deltaTime, 0.05) * state.speed;
      const follow = state.paused ? 1 : 1 - Math.exp(-12 * ticks.deltaTime);
      x = Math.abs(goalX - x) < 0.0005 ? goalX : x + (goalX - x) * follow;
      y = Math.abs(goalY - y) < 0.0005 ? goalY : y + (goalY - y) * follow;
      const key = `${output.size}:${time}:${state.stepped}:${state.ao}:${x}:${y}`;
      if (key !== previous) scene.encode(f, output, time, state.stepped, [x, y], state.ao);
      previous = key;
    });
  }
  void start().catch((error) => {
    if (!disposed) throw error;
  });
  return () => {
    disposed = true;
    events.abort();
    panel?.destroy();
    gpu?.dispose();
  };
}
