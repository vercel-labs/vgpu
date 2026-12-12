import GUI from 'lil-gui';
import { clock, frame, init, surface, frameLoop, type Gpu } from 'vgpu';
import { meta } from '../meta';
import { createWindMeadow, initialView, meadowCamera } from '../wind-meadow';

export function mountMeadow(canvas: HTMLCanvasElement) {
  let disposed = false,
    gpu: Gpu | undefined,
    gui: GUI | undefined;
  const events = new AbortController();
  const { signal } = events;
  const state = { ...initialView, paused: matchMedia('(prefers-reduced-motion: reduce)').matches };
  function dispose() {
    disposed = true;
    events.abort();
    gui?.destroy();
    gpu?.dispose();
  }
  async function start() {
    const device = await init({ requiredLimits: meta.thumb.requiredLimits });
    if (disposed) {
      device.dispose();
      return;
    }
    gpu = device;
    device.onError((error) => {
      if (!disposed) throw error;
    });
    void device.lost.then((info) => {
      if (!disposed) throw new Error(`Meadow device lost: ${info.message}`);
    });
    const output = surface(device, canvas, { dpr: 1 });
    const scene = await createWindMeadow(device, output);
    if (disposed) return;
    gui = new GUI({ container: canvas.parentElement!, title: 'Wind meadow', width: 205 });
    Object.assign(gui.domElement.style, {
      position: 'absolute',
      top: '12px',
      right: '12px',
      maxWidth: 'calc(100% - 24px)',
    });
    const height = gui.add(state, 'height', 0.48, 1.8, 0.01).name('Height (m)');
    gui.add(state, 'wind', 0, 3, 0.01).name('Wind');
    gui.add(state, 'exposure', 0.5, 2.5, 0.01).name('Exposure');
    gui.add(state, 'paused').name('Pause');
    if (canvas.clientWidth < 600) gui.close();
    let dirty = true,
      visible = true;
    gui.onChange(() => {
      dirty = true;
    });
    const observer = new IntersectionObserver((entries) => {
      visible = entries.some((e) => e.isIntersecting);
    });
    observer.observe(canvas);
    signal.addEventListener('abort', () => observer.disconnect());
    function turn(dx: number, dy: number) {
      state.yaw = Math.min(0.52, Math.max(-0.52, state.yaw + dx));
      state.pitch = Math.min(0.18, Math.max(-0.52, state.pitch + dy));
      dirty = true;
    }
    canvas.addEventListener('pointerdown', (e) => canvas.setPointerCapture(e.pointerId), { signal });
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (canvas.hasPointerCapture(e.pointerId)) turn(-e.movementX * 0.002, e.movementY * 0.002);
      },
      { signal },
    );
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        height.setValue(Math.max(0.48, Math.min(1.8, state.height + e.deltaY * 0.001)));
      },
      { signal, passive: false },
    );
    canvas.addEventListener(
      'keydown',
      (e) => {
        if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        e.preventDefault();
        turn(
          e.key === 'ArrowLeft' ? -0.035 : e.key === 'ArrowRight' ? 0.035 : 0,
          e.key === 'ArrowUp' ? 0.035 : e.key === 'ArrowDown' ? -0.035 : 0,
        );
      },
      { signal },
    );
    const ticks = clock(device);
    let time = 0;
    // Settle the curves without presenting motion to a reduced-motion viewer.
    if (state.paused) {
      const { camera } = meadowCamera(output.size[0] / Math.max(1, output.size[1]), 0, state);
      scene.field.set({ camera, wind: state.wind });
      for (let step = 0; step < 12; step++) frame(device, (f) => scene.field.simulate(f, 1 / 30));
    }
    frameLoop(device, (f) => {
      if (disposed || !visible || document.hidden || !output.size[0] || !output.size[1]) return;
      if (state.paused && !dirty && output.size[0] === scene.hdr.size[0] && output.size[1] === scene.hdr.size[1])
        return;
      const dt = state.paused ? 0 : Math.min(0.1, ticks.deltaTime);
      time += dt;
      scene.encode(f, time, dt, state);
      dirty = false;
    });
  }
  void start().catch((error) => {
    if (!disposed) {
      dispose();
      throw error;
    }
  });
  return dispose;
}
