import GUI from 'lil-gui';
import { clock, frameLoop, init, surface, type Gpu } from 'vgpu';
import { ASHFALL_VIEW, createAshfall } from '../scene';

const DETAIL = { Low: { cell: 26, plumeScale: 0.4 }, Medium: { cell: 20, plumeScale: 0.5 }, High: { cell: 16, plumeScale: 1 } } as const;
/** Seconds of eruption per second of watching. Ash columns are slow, and this one is two kilometres tall. */
const PACE = 5;
const HEAD_START = 48;

/** Runs the eruption in `canvas` until the returned function is called. */
export function mountAshfall(canvas: HTMLCanvasElement) {
  const events = new AbortController();
  const { signal } = events;
  let gpu: Gpu | undefined;
  let panel: GUI | undefined;
  const state = { wind: 23, detail: 'Medium' as keyof typeof DETAIL, paused: matchMedia('(prefers-reduced-motion: reduce)').matches };
  async function start() {
    const device = await init();
    if (signal.aborted) return device.dispose();
    gpu = device;
    void device.lost.then((info) => {
      if (!signal.aborted) throw new Error(`Ashfall: the GPU device was lost: ${info.message}`);
    });
    const output = surface(device, canvas, { dpr: 1 });
    let scene = await createAshfall(device, output, DETAIL[state.detail]);
    if (signal.aborted) return;
    let time = 0;
    let building = false;
    const rebuild = async () => {
      if (building) return;
      building = true;
      const wanted = state.detail;
      const next = await createAshfall(device, output, DETAIL[wanted]);
      if (signal.aborted) return;
      scene.dispose();
      scene = next;
      scene.set({ wind: state.wind });
      time = 0;
      building = false;
      if (wanted !== state.detail) void rebuild();
    };
    panel = new GUI({ title: 'Ashfall', container: canvas.parentElement!, width: 210 });
    Object.assign(panel.domElement.style, { position: 'absolute', right: '12px', top: '12px' });
    panel.close();
    panel.add(state, 'wind', 0, 45, 1).name('Wind, m/s').onChange((wind: number) => scene.set({ wind }));
    panel.add(state, 'detail', Object.keys(DETAIL)).name('Detail').onChange(() => void rebuild());
    panel.add(state, 'paused').name('Pause');

    let yaw = 0, height = ASHFALL_VIEW.height;
    const goal = { yaw, height };
    const turn = (dx: number, dy: number) => {
      goal.yaw = Math.min(0.6, Math.max(-0.6, goal.yaw + dx));
      goal.height = Math.min(2600, Math.max(700, goal.height + dy));
    };
    let held: { id: number; x: number; y: number } | undefined;
    canvas.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary) return;
      canvas.setPointerCapture(e.pointerId);
      held = { id: e.pointerId, x: e.clientX, y: e.clientY };
    }, { signal });
    canvas.addEventListener('pointermove', (e) => {
      if (held?.id !== e.pointerId) return;
      turn((-1.6 * (e.clientX - held.x)) / canvas.clientWidth, (2200 * (e.clientY - held.y)) / canvas.clientHeight);
      held.x = e.clientX;
      held.y = e.clientY;
    }, { signal });
    for (const end of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(end, () => { held = undefined; }, { signal });
    canvas.addEventListener('keydown', (e) => {
      const move = { ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, 90], ArrowDown: [0, -90] }[e.key];
      if (!move) return;
      e.preventDefault();
      turn(move[0]!, move[1]!);
    }, { signal });

    const ticks = clock(device);
    frameLoop(device, (frame) => {
      if (signal.aborted) return;
      const delta = Math.min(ticks.deltaTime, 0.04);
      const follow = 1 - Math.exp(-6 * delta);
      yaw += (goal.yaw - yaw) * follow;
      height += (goal.height - height) * follow;
      if (time < HEAD_START) {
        // The column is already up when the page opens: several long steps a frame until it is.
        for (let i = 0; i < 3; i++, time += 0.16) scene.step(frame, 0.16);
      } else if (!state.paused && delta > 0) {
        scene.step(frame, delta * PACE);
        time += delta * PACE;
      }
      scene.encode(frame, output, time, { ...ASHFALL_VIEW, yaw, height });
    });
  }
  void start().catch((error) => {
    if (!signal.aborted) throw error;
  });
  return () => {
    events.abort();
    panel?.destroy();
    gpu?.dispose();
  };
}
