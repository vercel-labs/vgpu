import GUI from 'lil-gui';
import { clock, frameLoop, init, surface, type Gpu } from 'vgpu';
import { createFoundry, foundryPose } from '../foundry';

export function mountFoundry(canvas: HTMLCanvasElement) {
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
        throw new Error(`Foundry device lost: ${info.message}`);
      }
    });
    const output = surface(device, canvas, { dpr: 1 });
    const foundry = await createFoundry(device);
    if (signal.aborted) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const controls = { play: !motion.matches, time: motion.matches ? 10 : 0 };
    const pause = () => {
      controls.play = false;
    };
    motion.addEventListener(
      'change',
      () => {
        controls.play = !motion.matches;
      },
      { signal }
    );
    const gui = new GUI({ title: 'Liquid metal foundry', container: canvas.parentElement!, width: 212 });
    panel = gui;
    Object.assign(gui.domElement.style, { position: 'absolute', top: '12px', right: '12px' });
    gui.add(controls, 'play').name('Play').listen();
    gui.add(controls, 'time', 0, 16, 0.01).name('Time').decimals(2).listen().onChange(pause);
    gui.close();

    const camera = { yaw: 0, pitch: 0 };
    const orbit = (dx: number, dy: number) => {
      camera.yaw -= dx * 0.008;
      camera.pitch = Math.max(-1.5, Math.min(1.5, camera.pitch + dy * 0.008));
    };
    let drag: { id: number; x: number; y: number } | undefined;
    canvas.addEventListener(
      'pointerdown',
      (event) => {
        if (!event.isPrimary || event.button !== 0) return;
        canvas.setPointerCapture(event.pointerId);
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      },
      { signal }
    );
    canvas.addEventListener(
      'pointermove',
      (event) => {
        if (!drag || drag.id !== event.pointerId) return;
        orbit(event.clientX - drag.x, event.clientY - drag.y);
        drag.y = event.clientY;
        drag.x = event.clientX;
      },
      { signal }
    );
    canvas.addEventListener(
      'lostpointercapture',
      () => {
        drag = undefined;
      },
      { signal }
    );
    canvas.addEventListener(
      'keydown',
      (event) => {
        switch (event.key) {
          case 'ArrowLeft':
            orbit(-10, 0);
            break;
          case 'ArrowRight':
            orbit(10, 0);
            break;
          case 'ArrowUp':
            orbit(0, -10);
            break;
          case 'ArrowDown':
            orbit(0, 10);
            break;
          case ' ':
            controls.play = !controls.play;
            break;
          default:
            return;
        }
        event.preventDefault();
      },
      { signal }
    );
    const timer = clock(device);
    let previous = '';
    frameLoop(device, (frame) => {
      if (signal.aborted || document.hidden) return;
      if (controls.play) {
        const dt = Math.min(0.1, timer.deltaTime);
        controls.time = (controls.time + dt) % 16;
      }
      // A paused inspection needs a new frame only on edits or resize.
      const key = `${output.size}:${controls.time}:${camera.yaw}:${camera.pitch}`;
      if (key === previous) return;
      previous = key;
      foundry.encode(frame, output, foundryPose(controls.time), camera);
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
