import GUI from 'lil-gui';
import { init, frameLoop, clock, surface, type Gpu } from 'vgpu';
import { createOrbit } from '../orbit';

export function mountOrbit(canvas: HTMLCanvasElement) {
  let disposed = false;
  let gpu: Gpu | undefined;
  let gui: GUI | undefined;
  const events = new AbortController();
  const { signal } = events;
  function dispose() {
    if (disposed) return;
    disposed = true;
    events.abort();
    gui?.destroy();
    gpu?.dispose();
  }
  async function start() {
    const device = await init();
    if (disposed) {
      device.dispose();
      return;
    }
    gpu = device;
    const output = surface(device, canvas, { dpr: [1, 2] });
    const scene = await createOrbit(device);
    if (disposed) return;
    const view = {
      sun: -1,
      yaw: 0,
      pitch: 0,
      zoom: 1,
      time: 0,
      play: !matchMedia('(prefers-reduced-motion: reduce)').matches,
    };
    gui = new GUI({ container: canvas.parentElement!, title: 'Orbit', width: 196 });
    Object.assign(gui.domElement.style, { position: 'absolute', top: '12px', right: '12px', zIndex: '2' });
    gui.add(view, 'sun', -30, 45, 0.1).name('Sun (°)');
    gui.add(view, 'zoom', 0.75, 5, 0.01).name('Zoom').listen();
    gui.add(view, 'play').name('Drift');
    gui
      .add(
        {
          reset() {
            Object.assign(view, { sun: -1, yaw: 0, pitch: 0, zoom: 1, time: 0 });
            gui?.controllers.forEach((c) => c.updateDisplay());
          },
        },
        'reset',
      )
      .name('Reset');
    if (canvas.clientWidth < 600 || canvas.clientHeight < 350) gui.close();
    let last: [number, number] = [0, 0];
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        canvas.setPointerCapture(e.pointerId);
        last = [e.clientX, e.clientY];
      },
      { signal },
    );
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (!canvas.hasPointerCapture(e.pointerId)) return;
        const sensitivity = 48 / (view.zoom * canvas.clientHeight);
        view.yaw -= (e.clientX - last[0]) * sensitivity;
        view.pitch = Math.min(65, Math.max(-63, view.pitch + (e.clientY - last[1]) * sensitivity));
        last = [e.clientX, e.clientY];
      },
      { signal },
    );
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        view.zoom = Math.max(0.75, Math.min(5, view.zoom * Math.exp(-0.001 * e.deltaY)));
      },
      { passive: false, signal },
    );
    const ticks = clock(device);
    frameLoop(device, (f) => {
      if (disposed || document.hidden) return;
      if (view.play) view.time += Math.min(0.1, ticks.deltaTime);
      scene.encode(f, output, view);
    });
  }
  return {
    ready: start().catch((error) => {
      if (!disposed) {
        dispose();
        throw error;
      }
    }),
    dispose,
  };
}
