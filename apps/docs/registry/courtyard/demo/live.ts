import GUI from 'lil-gui';
import { clock, frame, frameLoop, init, surface, type Gpu } from 'vgpu';
import { initial } from '../camera';
import { createCourtyard } from '../courtyard';

export function mountCourtyard(canvas: HTMLCanvasElement) {
  let disposed = false;
  let gpu: Gpu | undefined;
  let panel: GUI | undefined;
  const events = new AbortController();
  const { signal } = events;
  const dispose = () => {
    disposed = true;
    events.abort();
    panel?.destroy();
    gpu?.dispose();
  };
  const ready = (async () => {
    const g = await init();
    if (disposed) {
      g.dispose();
      return;
    }
    gpu = g;
    const output = surface(g, canvas, { dpr: [1, 2] });
    const scene = await createCourtyard(g, output);
    if (disposed) return;
    const state = { ...initial, play: !matchMedia('(prefers-reduced-motion: reduce)').matches };
    const gui = new GUI({ container: canvas.parentElement!, title: 'Courtyard', width: 214 });
    panel = gui;
    Object.assign(gui.domElement.style, { position: 'absolute', right: '12px', top: '12px' });
    if (canvas.clientWidth < 600) gui.close();
    const hour = gui
      .add(state, 'hour', 12, 18, 0.01)
      .name('Hour')
      .onChange(() => {
        state.play = false;
      });
    gui.add(state, 'play').name('Time of day').listen();
    gui.add(state, 'moments').name('Moment shadows');
    gui.add(state, 'ao', ['On', 'Only', 'Off']).name('Ambient occlusion');
    gui
      .add(
        {
          reset() {
            Object.assign(state, initial);
            gui.controllers.forEach((c) => c.updateDisplay());
          },
        },
        'reset',
      )
      .name('Reset view');
    let x = 0,
      y = 0;
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        canvas.setPointerCapture(e.pointerId);
        x = e.clientX;
        y = e.clientY;
      },
      { signal },
    );
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (!canvas.hasPointerCapture(e.pointerId)) return;
        // Keep the orbit on the open side of the set, out of the arcade and stair.
        state.yaw = Math.max(-0.47, Math.min(0.47, state.yaw - (e.clientX - x) * 0.006));
        state.pitch = Math.max(-0.13, Math.min(1.1, state.pitch + (e.clientY - y) * 0.005));
        x = e.clientX;
        y = e.clientY;
      },
      { signal },
    );
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        state.distance = Math.max(2.6, Math.min(7.2, state.distance * Math.exp(e.deltaY * 0.001)));
      },
      { signal, passive: false },
    );
    const params = new URLSearchParams(location.search);
    if (params.has('measure')) {
      state.play = false;
      for (const moments of [false, true]) {
        const times: number[] = [];
        for (let i = -20; i < 120; i++) {
          if (disposed) return;
          const start = performance.now();
          frame(g, (f) => scene.encode(f, output, { ...state, moments }));
          await g.settled();
          if (i >= 0) times.push(performance.now() - start);
        }
        times.sort((a, b) => a - b);
        canvas.dataset[moments ? 'msm' : 'pcss'] = JSON.stringify({
          size: output.size,
          median: (times[59]! + times[60]!) / 2,
          p95: times[113],
        });
      }
    }
    const time = clock(g);
    let direction = 1;
    frameLoop(g, (current) => {
      if (disposed) return;
      if (state.play) {
        state.hour += direction * Math.min(0.1, time.deltaTime) * 0.09;
        if (state.hour >= 18 || state.hour <= 12) {
          state.hour = Math.max(12, Math.min(18, state.hour));
          direction = -direction;
        }
        hour.updateDisplay();
      }
      scene.encode(current, output, state);
    });
  })().catch((err) => {
    if (disposed) return;
    dispose();
    throw err;
  });
  return { ready, dispose };
}
