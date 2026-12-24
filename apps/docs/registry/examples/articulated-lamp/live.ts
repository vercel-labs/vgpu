import GUI from 'lil-gui';
import { init, frame, surface, type Gpu } from 'vgpu';
import { orbit, dolly } from 'vgpu/scene';
import { createScene, exposure, focusPoint, initialPose, pose } from './scene';

export function mount(canvas: HTMLCanvasElement) {
  const abort = new AbortController();
  const { signal } = abort;
  let gui: GUI | undefined,
    gpu: Gpu | undefined,
    raf = 0;
  function dispose() {
    if (signal.aborted) return;
    abort.abort();
    cancelAnimationFrame(raf);
    gui?.destroy();
    gpu?.dispose();
  }
  async function run() {
    const device = await init();
    if (signal.aborted) {
      device.dispose();
      return;
    }
    gpu = device;
    const output = surface(device, canvas, { dpr: [1, 2] });
    const view = await createScene(device, output);
    if (signal.aborted) return;
    const { rig, tracer } = view;
    const home = { yaw: rig.yaw, pitch: rig.pitch, distance: rig.distance };
    const state = {
      ...initialPose,
      exposure,
      closeUp() {
        if (rig.distance < 3) Object.assign(rig, home);
        else Object.assign(rig, { yaw: 0.37, pitch: 0.32, distance: 2.43 });
        refocus();
      },
      reset() {
        Object.assign(rig, home);
        Object.assign(state, { ...initialPose, exposure });
        apply();
      },
    };
    let queued = 0,
      dirty = false;
    // The GPU may work on one frame while the next is prepared. More would only add delay.
    function wake() {
      dirty = true;
      if (!raf && queued < 2 && !signal.aborted) raf = requestAnimationFrame(draw);
    }
    function draw() {
      raf = 0;
      dirty = false;
      frame(device, (f) => view.encode(f, output, state.exposure));
      canvas.dataset.samples = String(tracer.samples);
      queued++;
      void device.settled().then(() => {
        queued--;
        if (dirty) wake();
      });
      if (!view.settled()) wake();
    }
    function refocus(update = pose(state.arm, state.tilt)) {
      rig.target.set(focusPoint(update, rig.distance));
      view.updateCamera();
      wake();
    }
    function apply() {
      state.arm = Math.min(4, Math.max(-15, state.arm));
      state.tilt = Math.min(22, Math.max(-22, state.tilt));
      const update = pose(state.arm, state.tilt);
      tracer.setTransforms(update);
      refocus(update);
      canvas.dataset.pose = `${state.arm},${state.tilt}`;
      gui?.controllers.forEach((c) => c.updateDisplay());
    }
    gui = new GUI({ title: 'Lamp', container: canvas.parentElement!, width: 185 });
    Object.assign(gui.domElement.style, { position: 'absolute', top: '12px', right: '12px' });
    gui.add(state, 'closeUp').name('Toggle close-up');
    gui.add(state, 'arm', -15, 4, 0.5).name('Arm').onChange(apply);
    gui.add(state, 'tilt', -22, 22, 0.5).name('Shade').onChange(apply);
    gui.add(state, 'exposure', 0.4, 2, 0.02).name('Exposure').onChange(wake);
    gui.add(state, 'reset').name('Reset');
    gui.close();
    let previousX = 0,
      previousY = 0,
      orbiting = false;
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        if (!e.isPrimary) return;
        canvas.focus({ preventScroll: true });
        canvas.setPointerCapture(e.pointerId);
        previousX = e.clientX;
        previousY = e.clientY;
        orbiting = e.shiftKey;
      },
      { signal },
    );
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (!canvas.hasPointerCapture(e.pointerId)) return;
        const dx = e.clientX - previousX,
          dy = e.clientY - previousY;
        previousX = e.clientX;
        previousY = e.clientY;
        if (orbiting) {
          orbit(rig, -dx * 0.006, dy * 0.005, { minPitch: 0.02, maxPitch: 1.25 });
          view.updateCamera();
          wake();
          return;
        }
        state.tilt += dx * 0.18;
        state.arm -= dy * 0.09;
        apply();
      },
      { signal },
    );
    canvas.addEventListener(
      'keydown',
      (e) => {
        if (e.altKey || e.metaKey || e.ctrlKey) return;
        if (e.key.toLowerCase() === 'c' && !e.repeat) {
          state.closeUp();
          return;
        } else if (e.key === 'ArrowDown') state.arm -= 1;
        else if (e.key === 'ArrowUp') state.arm += 1;
        else if (e.key === 'ArrowLeft') state.tilt -= 2;
        else if (e.key === 'ArrowRight') state.tilt += 2;
        else if (e.key === 'Home') {
          state.reset();
          return;
        } else return;
        e.preventDefault();
        apply();
      },
      { signal },
    );
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        dolly(rig, Math.exp(Math.max(-0.5, Math.min(0.5, e.deltaY * 0.001))), { minDistance: 1.18, maxDistance: 9 });
        refocus();
      },
      { signal, passive: false },
    );
    const resize = new ResizeObserver(wake);
    resize.observe(canvas);
    signal.addEventListener('abort', () => resize.disconnect());
    wake();
  }
  return {
    ready: run().catch((error) => {
      if (!signal.aborted) {
        dispose();
        throw error;
      }
    }),
    dispose,
  };
}
