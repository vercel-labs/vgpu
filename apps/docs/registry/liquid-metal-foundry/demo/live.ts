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
    const pose = foundryPose(0);
    const controls = {
      play: !motion.matches,
      time: 0,
      reset() {
        resume = undefined;
        controls.play = !motion.matches;
        controls.time = 0;
        Object.assign(pose, foundryPose(0));
      },
    };
    let resume: typeof pose | undefined;
    let blend = 0;
    const pause = () => {
      controls.play = false;
    };
    const resumeLoop = () => {
      resume = { ...pose };
      blend = 0;
    };
    motion.addEventListener(
      'change',
      () => {
        controls.play = !motion.matches;
        if (controls.play) resumeLoop();
      },
      { signal }
    );
    const gui = new GUI({ title: 'Liquid metal foundry', container: canvas.parentElement!, width: 212 });
    panel = gui;
    Object.assign(gui.domElement.style, { position: 'absolute', top: '12px', right: '12px' });
    gui.add(controls, 'play').name('Play').listen().onChange(resumeLoop);
    gui
      .add(controls, 'time', 0, 16, 0.01)
      .name('Time')
      .decimals(2)
      .listen()
      .onChange(() => {
        pause();
        Object.assign(pose, foundryPose(controls.time));
      });
    gui.add(pose, 'spacing', 0.64, 1.25, 0.01).name('Separation').decimals(2).listen().onChange(pause);
    gui.add(pose, 'punch', 0, 1, 0.01).name('Punch').decimals(2).listen().onChange(pause);
    gui.add(pose, 'turn', -1.5, 1.5, 0.01).name('Turn').decimals(2).listen().onChange(pause);
    gui.add(controls, 'reset').name('Reset');
    if (canvas.clientWidth < 1120) gui.close();

    const adjust = (dx: number, dy: number) => {
      pause();
      pose.spacing = Math.max(0.64, Math.min(1.25, pose.spacing + dx));
      pose.punch = Math.max(0, Math.min(1, pose.punch + dy));
    };
    let drag: { id: number; x: number; y: number; side: number } | undefined;
    canvas.addEventListener(
      'pointerdown',
      (event) => {
        if (!event.isPrimary) return;
        pause();
        canvas.setPointerCapture(event.pointerId);
        drag = {
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          side: event.offsetX < canvas.clientWidth / 2 ? -1 : 1,
        };
      },
      { signal }
    );
    canvas.addEventListener(
      'pointermove',
      (event) => {
        if (!drag || drag.id !== event.pointerId) return;
        const scale = Math.max(5.1 / canvas.clientWidth, 3.25 / canvas.clientHeight);
        adjust(drag.side * (event.clientX - drag.x) * scale, (drag.y - event.clientY) * scale);
        drag.x = event.clientX;
        drag.y = event.clientY;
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
            adjust(-0.03, 0);
            break;
          case 'ArrowRight':
            adjust(0.03, 0);
            break;
          case 'ArrowDown':
            adjust(0, -0.05);
            break;
          case 'ArrowUp':
            adjust(0, 0.05);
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
        Object.assign(pose, foundryPose(controls.time));
        if (resume) {
          blend = Math.min(1, blend + dt / 0.55);
          const weight = blend * blend * (3 - 2 * blend);
          for (const key of ['spacing', 'punch', 'turn'] as const) {
            pose[key] = resume[key] + weight * (pose[key] - resume[key]);
          }
          if (blend === 1) resume = undefined;
        }
      }
      // A paused inspection needs a new frame only on edits or resize.
      const key = `${output.size}:${pose.phase}:${pose.spacing}:${pose.punch}:${pose.turn}`;
      if (key === previous) return;
      previous = key;
      foundry.encode(frame, output, pose);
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
