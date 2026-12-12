import GUI from 'lil-gui';
import { clock, frame, frameLoop, init, surface, type Frame, type Gpu, type Surface } from 'vgpu';

interface Camera { yaw: number; zoom: number }
type Render = (f: Frame, dt: number) => void;

/** Browser-only host for registry examples. The canvas owns its device and scheduler. */
export function mountScene(
  canvas: HTMLCanvasElement,
  title: string,
  camera: Camera,
  create: (gpu: Gpu, output: Surface, panel: GUI) => Promise<Render>,
  requiredLimits?: Record<string, number>,
) {
  const events = new AbortController();
  const { signal } = events;
  let gpu: Gpu | undefined;
  let panel: GUI | undefined;
  const dispose = () => {
    events.abort();
    panel?.destroy();
    gpu?.dispose();
  };
  async function start() {
    const device = await init({ requiredLimits });
    if (signal.aborted) return device.dispose();
    gpu = device;
    void device.lost.then(info => {
      if (!signal.aborted) throw new Error(`${title}: ${info.message}`);
    });
    const output = surface(device, canvas, { dpr: 1 });
    panel = new GUI({ title, container: canvas.parentElement!, width: 208 });
    Object.assign(panel.domElement.style, { position: 'absolute', top: '12px', right: '12px' });
    if (canvas.clientWidth < 680) panel.close();
    const render = await create(device, output, panel);
    if (signal.aborted) return;
    const zoom = (amount: number) => {
      camera.zoom = Math.max(0.65, Math.min(2.6, camera.zoom * Math.exp(amount)));
    };
    let x = 0;
    canvas.addEventListener('pointerdown', event => {
      canvas.setPointerCapture(event.pointerId);
      x = event.clientX;
    }, { signal });
    canvas.addEventListener('pointermove', event => {
      if (!canvas.hasPointerCapture(event.pointerId)) return;
      camera.yaw += (x - event.clientX) * 3 / Math.max(canvas.clientWidth, 1);
      x = event.clientX;
    }, { signal });
    canvas.addEventListener('wheel', event => {
      event.preventDefault();
      zoom(-event.deltaY * 0.001);
    }, { signal, passive: false });
    canvas.addEventListener('keydown', event => {
      switch (event.key) {
        case 'ArrowLeft': camera.yaw -= 0.1; break;
        case 'ArrowRight': camera.yaw += 0.1; break;
        case 'ArrowUp': zoom(0.1); break;
        case 'ArrowDown': zoom(-0.1); break;
        default: return;
      }
      event.preventDefault();
    }, { signal });
    if (new URLSearchParams(location.search).has('measure')) {
      const times: number[] = [];
      for (let i = 0; i < 130; i++) {
        if (signal.aborted) return;
        const start = performance.now();
        frame(device, f => render(f, 1 / 60));
        await device.settled();
        if (i >= 10) times.push(performance.now() - start);
      }
      times.sort((a, b) => a - b);
      canvas.dataset.frameMs = String((times[59]! + times[60]!) / 2);
    }
    if (signal.aborted) return;
    const ticks = clock(device);
    frameLoop(device, f => {
      if (output.size[0] && output.size[1] && !document.hidden) render(f, Math.min(0.05, ticks.deltaTime));
    });
  }
  void start().catch(error => {
    if (signal.aborted) return;
    dispose();
    throw error;
  });
  return dispose;
}
