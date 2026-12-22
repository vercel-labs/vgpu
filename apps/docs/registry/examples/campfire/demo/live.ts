import GUI from 'lil-gui';
import { clock, frameLoop, init, surface, type Gpu } from 'vgpu';
import { CAMPFIRE_VIEW, createCampfire } from '../scene';

const STEP = 1 / 60;
const DETAIL = { Low: { cell: 0.0165, fireScale: 0.5 }, Medium: { cell: 0.0125, fireScale: 1 }, High: { cell: 0.01, fireScale: 1 } } as const;

/** Runs the campfire in `canvas` until the returned function is called. */
export function mountCampfire(canvas: HTMLCanvasElement) {
  const events = new AbortController();
  const { signal } = events;
  let gpu: Gpu | undefined;
  let panel: GUI | undefined;
  const state = { fuel: 1, detail: 'Medium' as keyof typeof DETAIL, paused: matchMedia('(prefers-reduced-motion: reduce)').matches };
  async function start() {
    const device = await init();
    if (signal.aborted) return device.dispose();
    gpu = device;
    void device.lost.then((info) => {
      if (!signal.aborted) throw new Error(`Campfire: the GPU device was lost: ${info.message}`);
    });
    const output = surface(device, canvas, { dpr: [1, 1.5] });
    let scene = await createCampfire(device, output, DETAIL[state.detail]);
    if (signal.aborted) return;
    let warm = 0;
    let building = false;
    const rebuild = async () => {
      if (building) return;
      building = true;
      const wanted = state.detail;
      const next = await createCampfire(device, output, DETAIL[wanted]);
      if (signal.aborted) return;
      scene.dispose();
      scene = next;
      scene.set({ fuel: state.fuel });
      warm = 0;
      building = false;
      if (wanted !== state.detail) void rebuild();
    };
    panel = new GUI({ title: 'Campfire', container: canvas.parentElement!, width: 210 });
    Object.assign(panel.domElement.style, { position: 'absolute', right: '12px', top: '12px' });
    panel.close();
    panel.add(state, 'fuel', 0.2, 1.8, 0.05).name('Fuel').onChange((fuel: number) => scene.set({ fuel }));
    panel.add(state, 'detail', Object.keys(DETAIL)).name('Detail').onChange(() => void rebuild());
    panel.add(state, 'paused').name('Pause');

    let yaw = 0, pitch = CAMPFIRE_VIEW.pitch, distance = CAMPFIRE_VIEW.distance;
    const goal = { yaw, pitch, distance };
    const turn = (dx: number, dy: number) => {
      goal.yaw = Math.min(0.75, Math.max(-0.75, goal.yaw + dx));
      goal.pitch = Math.min(0.5, Math.max(0.03, goal.pitch + dy));
    };
    let held: { id: number; x: number; y: number } | undefined;
    canvas.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary) return;
      canvas.setPointerCapture(e.pointerId);
      held = { id: e.pointerId, x: e.clientX, y: e.clientY };
    }, { signal });
    canvas.addEventListener('pointermove', (e) => {
      if (held?.id !== e.pointerId) return;
      turn((-3 * (e.clientX - held.x)) / canvas.clientWidth, (1.5 * (e.clientY - held.y)) / canvas.clientHeight);
      held.x = e.clientX;
      held.y = e.clientY;
    }, { signal });
    for (const end of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(end, () => { held = undefined; }, { signal });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      goal.distance = Math.min(4, Math.max(1.7, goal.distance * Math.exp(0.001 * e.deltaY)));
    }, { signal, passive: false });
    canvas.addEventListener('keydown', (e) => {
      const move = { ArrowLeft: [-0.08, 0], ArrowRight: [0.08, 0], ArrowUp: [0, 0.04], ArrowDown: [0, -0.04] }[e.key];
      if (!move) return;
      e.preventDefault();
      turn(move[0]!, move[1]!);
    }, { signal });

    const ticks = clock(device);
    let owed = 0, time = 0;
    frameLoop(device, (frame) => {
      if (signal.aborted) return;
      const delta = Math.min(ticks.deltaTime, 0.05);
      const follow = 1 - Math.exp(-9 * delta);
      yaw += (goal.yaw - yaw) * follow;
      pitch += (goal.pitch - pitch) * follow;
      distance += (goal.distance - distance) * follow;
      // Two seconds of fire are burnt in the first moments, so the page never opens on cold wood.
      if (warm < 120) {
        for (let i = 0; i < 4; i++, warm++, time += STEP) scene.step(frame, STEP);
      } else if (!state.paused) {
        // Fixed steps keep the fire's pace on any screen. Three at most, or a slow GPU would fall further behind.
        owed = Math.min(owed + delta, 3 * STEP);
        for (; owed >= 0.9 * STEP; owed -= STEP, time += STEP) scene.step(frame, STEP);
      }
      scene.encode(frame, output, time, { yaw, pitch, distance });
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
