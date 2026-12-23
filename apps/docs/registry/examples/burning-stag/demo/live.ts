import GUI from 'lil-gui';
import { clock, frameLoop, init, surface, type Gpu } from 'vgpu';
import { createBurningStag, stagCamera, STAG_VIEW } from '../scene';

const STEP = 1 / 60;
const DETAIL = { Low: { cell: 0.036, fireScale: 0.5 }, Medium: { cell: 0.029, fireScale: 0.6 }, High: { cell: 0.025, fireScale: 1 } } as const;
/** Seconds after the first match when only embers are left; then a fresh stag is lit. */
const ROUND = 78;

/** Runs the burning stag in `canvas` until the returned function is called. */
export function mountBurningStag(canvas: HTMLCanvasElement) {
  const events = new AbortController();
  const { signal } = events;
  let gpu: Gpu | undefined;
  let panel: GUI | undefined;
  const state = { detail: 'Medium' as keyof typeof DETAIL, paused: matchMedia('(prefers-reduced-motion: reduce)').matches };
  async function start() {
    const device = await init();
    if (signal.aborted) return device.dispose();
    gpu = device;
    void device.lost.then((info) => {
      if (!signal.aborted) throw new Error(`Burning stag: the GPU device was lost: ${info.message}`);
    });
    const output = surface(device, canvas, { dpr: [1, 1.5] });
    let scene = await createBurningStag(device, output, DETAIL[state.detail]);
    if (signal.aborted) return;
    let warm = 0, building = false;
    const rebuild = async () => {
      if (building) return;
      building = true;
      const wanted = state.detail;
      const next = await createBurningStag(device, output, DETAIL[wanted]);
      if (signal.aborted) return;
      scene.dispose();
      scene = next;
      warm = 0;
      building = false;
      if (wanted !== state.detail) void rebuild();
    };
    panel = new GUI({ title: 'Burning stag', container: canvas.parentElement!, width: 210 });
    Object.assign(panel.domElement.style, { position: 'absolute', right: '12px', top: '12px' });
    panel.close();
    panel.add({ again: () => scene.relight() }, 'again').name('Light a fresh stag');
    panel.add(state, 'detail', Object.keys(DETAIL)).name('Detail').onChange(() => void rebuild());
    panel.add(state, 'paused').name('Pause');

    let time = 0, yaw = 0, height = STAG_VIEW.height, distance = STAG_VIEW.distance;
    const goal = { yaw, height, distance };
    const view = () => ({ yaw, height, distance });
    const turn = (dx: number, dy: number) => {
      goal.yaw = Math.min(0.95, Math.max(-0.95, goal.yaw + dx));
      goal.height = Math.min(3, Math.max(0.5, goal.height + dy));
    };
    /** Hold a match to the branch under the pointer, if there is one. */
    const strike = async (x: number, y: number) => {
      const box = canvas.getBoundingClientRect(), camera = stagCamera(output.size, view(), 0);
      const u = ((2 * (x - box.left)) / box.width - 1) * camera.aspect / camera.focal, v = (1 - (2 * (y - box.top)) / box.height) / camera.focal;
      const ray = [0, 1, 2].map((a) => camera.forward[a]! + u * camera.right[a]! + v * camera.up[a]!), length = Math.hypot(...ray);
      let best = Infinity, place: [number, number, number] | undefined;
      const points = await scene.places();
      for (let i = 0; i < points.length; i += 4) {
        const to = [0, 1, 2].map((a) => points[i + a]! - camera.eye[a]!);
        const along = to.reduce((s, c, a) => s + c * ray[a]!, 0) / length;
        const off = Math.hypot(...to.map((c, a) => c - (along * ray[a]!) / length));
        // The nearest branch within a finger's width of the ray.
        if (off < 0.07 && along + 4 * off < best) { best = along + 4 * off; place = [points[i]!, points[i + 1]!, points[i + 2]!]; }
      }
      if (place) scene.ignite(place, 0.11);
    };
    let held: { id: number; x: number; y: number; moved: number } | undefined;
    canvas.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary) return;
      canvas.setPointerCapture(e.pointerId);
      held = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
    }, { signal });
    canvas.addEventListener('pointermove', (e) => {
      if (held?.id !== e.pointerId) return;
      const dx = e.clientX - held.x, dy = e.clientY - held.y;
      held.moved += Math.abs(dx) + Math.abs(dy);
      if (held.moved > 6) turn((-2.4 * dx) / canvas.clientWidth, (3 * dy) / canvas.clientHeight);
      held.x = e.clientX;
      held.y = e.clientY;
    }, { signal });
    canvas.addEventListener('pointerup', (e) => {
      if (held?.id === e.pointerId && held.moved <= 6) void strike(e.clientX, e.clientY);
      held = undefined;
    }, { signal });
    canvas.addEventListener('pointercancel', () => { held = undefined; }, { signal });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      goal.distance = Math.min(13, Math.max(5, goal.distance * Math.exp(0.001 * e.deltaY)));
    }, { signal, passive: false });
    canvas.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') return scene.relight();
      const move = { ArrowLeft: [-0.08, 0], ArrowRight: [0.08, 0], ArrowUp: [0, 0.12], ArrowDown: [0, -0.12] }[e.key];
      if (!move) return;
      e.preventDefault();
      turn(move[0]!, move[1]!);
    }, { signal });

    const ticks = clock(device);
    let owed = 0;
    frameLoop(device, (frame) => {
      if (signal.aborted) return;
      const delta = Math.min(ticks.deltaTime, 0.05), follow = 1 - Math.exp(-7 * delta);
      yaw += (goal.yaw - yaw) * follow;
      height += (goal.height - height) * follow;
      distance += (goal.distance - distance) * follow;
      // The page opens a few seconds after the match, with flames already up the legs.
      if (warm < 240) {
        for (let i = 0; i < 4; i++, warm++) scene.step(frame, STEP);
      } else if (!state.paused) {
        time += delta;
        // Fixed steps keep the fire's pace on any screen. Three at most, or a slow GPU would fall further behind.
        owed = Math.min(owed + delta, 3 * STEP);
        for (; owed >= 0.9 * STEP; owed -= STEP) scene.step(frame, STEP);
        if (scene.time > ROUND) scene.relight();
      }
      scene.encode(frame, output, time, view());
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
