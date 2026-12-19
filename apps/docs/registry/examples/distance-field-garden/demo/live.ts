import GUI from 'lil-gui';
import { clock, frame, frameLoop, init, surface, type Gpu } from 'vgpu';
import { createGarden, gardenCamera } from '../garden';

export function mountGarden(canvas: HTMLCanvasElement) {
  const events = new AbortController();
  const { signal } = events;
  let gpu: Gpu | undefined;
  let panel: GUI | undefined;
  const dispose = () => {
    if (signal.aborted) return;
    events.abort();
    panel?.destroy();
    gpu?.dispose();
  };
  async function start() {
    const device = await init();
    if (signal.aborted) {
      device.dispose();
      return;
    }
    gpu = device;
    void device.lost.then((info) => {
      if (!signal.aborted) {
        dispose();
        throw new Error(`Garden device lost: ${info.message}`);
      }
    });
    const output = surface(device, canvas, { dpr: 1 });
    const garden = await createGarden(device);
    if (signal.aborted) return;
    const camera = { ...gardenCamera };
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const controls = {
      cycle: !motion.matches,
      orbit: !motion.matches,
      reset() {
        Object.assign(camera, gardenCamera);
        controls.orbit = !motion.matches;
        controls.cycle = !motion.matches;
      },
    };
    motion.addEventListener(
      'change',
      () => {
        controls.orbit = !motion.matches;
        controls.cycle = !motion.matches;
      },
      { signal }
    );
    const gui = new GUI({ title: 'Distance-field garden', container: canvas.parentElement!, width: 214 });
    panel = gui;
    Object.assign(gui.domElement.style, { position: 'absolute', top: '12px', right: '12px' });
    gui.add(controls, 'orbit').name('Orbit').listen();
    gui.add(controls, 'cycle').name('Cycle seasons').listen();
    gui.add(camera, 'season', 0, 4, 0.01).name('Season').decimals(2).listen().onChange(() => {
      controls.cycle = false;
    });
    gui.add(camera, 'zoom', 0.7, 2.5, 0.01).name('Zoom').listen();
    gui.add(camera, 'exposure', 0.6, 2.6, 0.01).name('Exposure').listen();
    gui.add(controls, 'reset').name('Reset');
    if (canvas.clientWidth < 650) gui.close();
    const rotate = (dx: number, dy: number) => {
      controls.orbit = false;
      camera.yaw -= dx * 0.008;
      camera.pitch = Math.min(1.3, Math.max(0.13, camera.pitch + dy * 0.006));
    };
    let last: { x: number; y: number } | undefined;
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        canvas.setPointerCapture(e.pointerId);
        last = { x: e.clientX, y: e.clientY };
        controls.orbit = false;
      },
      { signal }
    );
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (!last || !canvas.hasPointerCapture(e.pointerId)) return;
        rotate(e.clientX - last.x, e.clientY - last.y);
        last = { x: e.clientX, y: e.clientY };
      },
      { signal }
    );
    canvas.addEventListener(
      'lostpointercapture',
      () => {
        last = undefined;
      },
      { signal }
    );
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        camera.zoom = Math.max(0.7, Math.min(2.5, camera.zoom * Math.exp(-e.deltaY * 0.001)));
      },
      { signal, passive: false }
    );
    canvas.addEventListener(
      'keydown',
      (e) => {
        const steps: Record<string, [number, number]> = {
          ArrowLeft: [10, 0],
          ArrowRight: [-10, 0],
          ArrowUp: [0, 10],
          ArrowDown: [0, -10],
        };
        const delta = steps[e.key];
        if (delta) {
          e.preventDefault();
          rotate(...delta);
        }
      },
      { signal }
    );
    // Serialized wall time, not a GPU timestamp or display cadence.
    if (new URLSearchParams(location.search).has('measure')) {
      const samples = [];
      for (let i = 0; i < 130; i++) {
        if (signal.aborted) return;
        const start = performance.now();
        frame(device, (f) => garden.encode(f, output, { ...camera, yaw: camera.yaw + i * 0.0006 }));
        await device.settled();
        if (i >= 10) samples.push(performance.now() - start);
      }
      canvas.dataset.timings = JSON.stringify({ size: output.size, samples });
    }
    const timer = clock(device);
    frameLoop(device, (f) => {
      if (signal.aborted || document.hidden) return;
      const dt = Math.min(0.05, timer.deltaTime);
      if (controls.orbit) camera.yaw += dt * 0.036;
      if (controls.cycle) camera.season = (camera.season + dt / 8) % 4;
      garden.encode(f, output, camera);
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
