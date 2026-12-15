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
    const foundry = createFoundry(device);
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

    const scrub = (delta: number) => {
      pause();
      controls.time = Math.max(0, Math.min(16, controls.time + delta));
    };
    let drag: { id: number; x: number } | undefined;
    canvas.addEventListener(
      'pointerdown',
      (event) => {
        if (!event.isPrimary) return;
        canvas.setPointerCapture(event.pointerId);
        drag = { id: event.pointerId, x: event.clientX };
      },
      { signal }
    );
    canvas.addEventListener(
      'pointermove',
      (event) => {
        if (!drag || drag.id !== event.pointerId || drag.x === event.clientX) return;
        scrub((16 * (event.clientX - drag.x)) / canvas.clientWidth);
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
            scrub(-0.1);
            break;
          case 'ArrowRight':
            scrub(0.1);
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
      const key = `${output.size}:${controls.time}`;
      if (key === previous) return;
      previous = key;
      foundry.encode(frame, output, foundryPose(controls.time));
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
