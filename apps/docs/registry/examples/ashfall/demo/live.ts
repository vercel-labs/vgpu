import GUI from 'lil-gui';
import { clock, frameLoop, init, surface, type Gpu } from 'vgpu';
import { ASHFALL_VIEW, createAshfall } from '../scene';

const DETAIL = { Low: { cell: 26, plumeScale: 0.4 }, Medium: { cell: 26, plumeScale: 0.5 }, High: { cell: 20, recordCell: 20, plumeScale: 1 } } as const;
/** Seconds of eruption per second of watching. Ash columns are slow, and this one is two kilometres tall. */
const PACE = 4;

/** Runs the eruption in `canvas` until the returned function is called. */
export function mountAshfall(canvas: HTMLCanvasElement) {
  const events = new AbortController();
  const { signal } = events;
  let gpu: Gpu | undefined;
  let panel: GUI | undefined;
  const state = { wind: 23, detail: 'Low' as keyof typeof DETAIL, paused: matchMedia('(prefers-reduced-motion: reduce)').matches };
  async function start() {
    const device = await init();
    if (signal.aborted) return device.dispose();
    gpu = device;
    void device.lost.then((info) => {
      if (!signal.aborted) throw new Error(`Ashfall: the GPU device was lost: ${info.message}`);
    });
    const output = surface(device, canvas, { dpr: 1 });
    let scene = await createAshfall(device, output, { ...DETAIL[state.detail], wind: state.wind });
    if (signal.aborted) return;
    let time = 0, building = false, steps = 4;
    const settings = () => `${state.detail} ${state.wind}`;
    /** Another wind or detail is another eruption: bake it anew. */
    const rebuild = async () => {
      if (building) return;
      building = true;
      const wanted = settings();
      const next = await createAshfall(device, output, { ...DETAIL[state.detail], wind: state.wind });
      if (signal.aborted) return;
      scene.dispose();
      scene = next;
      steps = 4;
      building = false;
      if (wanted !== settings()) void rebuild();
    };
    panel = new GUI({ title: 'Ashfall', container: canvas.parentElement!, width: 210 });
    Object.assign(panel.domElement.style, { position: 'absolute', right: '12px', top: '12px' });
    panel.close();
    panel.add(state, 'wind', 5, 40, 1).name('Wind, m/s').onFinishChange(() => void rebuild());
    panel.add(state, 'detail', Object.keys(DETAIL)).name('Detail').onChange(() => void rebuild());
    panel.add(state, 'paused').name('Pause');
    const note = document.createElement('p');
    note.setAttribute('role', 'status');
    note.className = 'pointer-events-none absolute bottom-3 left-3 m-0 rounded bg-black/55 px-2.5 py-1 font-mono text-xs text-white';
    canvas.parentElement!.append(note);
    signal.addEventListener('abort', () => note.remove());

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
    let complete = false;
    frameLoop(device, (frame) => {
      if (signal.aborted) return;
      const delta = Math.min(ticks.deltaTime, 0.04);
      const follow = 1 - Math.exp(-6 * delta);
      yaw += (goal.yaw - yaw) * follow;
      height += (goal.height - height) * follow;
      if (scene.ready) {
        // Only the clock runs now: the eruption itself is played back.
        if (!state.paused) time += delta * PACE;
      } else {
        // Bake as fast as the machine allows while the page stays responsive.
        steps = Math.min(24, Math.max(1, ticks.deltaTime > 0.032 ? steps * 0.7 : steps + 0.5));
        scene.bake(frame, Math.floor(steps));
      }
      const text = scene.ready ? '' : `Baking the eruption ${Math.round(100 * scene.progress)}%`;
      if (note.textContent !== text) { note.textContent = text; note.hidden = !text; }
      scene.encode(frame, output, time, { ...ASHFALL_VIEW, yaw, height });
      // Safe a frame later: nothing still waiting to be submitted uses the simulation.
      if (complete) scene.settle();
      complete = scene.loop.ready;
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
