import { mountScene } from '../../../lib/live-scene';
import { meta } from './meta';
import { createSlimeCreature, scale, previewGoal } from './scene';

export function mount(canvas: HTMLCanvasElement) {
  const events = new AbortController();
  const { signal } = events;
  const state = { yaw: 0, zoom: 1, paused: matchMedia('(prefers-reduced-motion: reduce)').matches };
  let release: (() => void) | undefined;
  const stop = mountScene(
    canvas,
    meta.title,
    state,
    async (gpu, output, panel) => {
      const scene = await createSlimeCreature(gpu, output);
      const s = scene.slime;
      if (signal.aborted) {
        scene.dispose();
        return () => {};
      }
      release = scene.dispose;
      let touring = !state.paused;
      let ticks = 0;
      const actions = {
        slice() {
          touring = false;
          s.slice();
          state.paused = false;
        },
        reset() {
          touring = false;
          scene.reset();
        },
      };
      panel.add(actions, 'slice').name('Slice');
      panel.add(state, 'paused').name('Pause').listen();
      panel.add(actions, 'reset').name('Reset');
      function steer(x: number, z: number) {
        touring = false;
        s.x = Math.max(-5.3, Math.min(5.3, x));
        s.z = Math.max(-3.6, Math.min(3.6, z));
      }
      type Point = readonly [number, number];
      let start: Point | undefined;
      function point(e: PointerEvent): Point {
        const b = canvas.getBoundingClientRect();
        const unit = Math.max(0.01, scale(b.width, b.height));
        return [(e.clientX - b.left - b.width / 2) / unit, (2 * (e.clientY - b.top - b.height / 2)) / unit];
      }
      canvas.addEventListener(
        'pointerdown',
        (e) => {
          if (e.isPrimary) {
            touring = false;
            start = point(e);
          }
        },
        { signal },
      );
      canvas.addEventListener(
        'pointermove',
        (e) => {
          if (e.isPrimary && !start) steer(...point(e));
        },
        { signal },
      );
      canvas.addEventListener(
        'pointerup',
        (e) => {
          if (!e.isPrimary || !start) return;
          const end = point(e);
          if (Math.hypot(end[0] - start[0], end[1] - start[1]) < 0.3) steer(...end);
          else {
            s.slice(start, end);
            state.paused = false;
          }
          start = undefined;
        },
        { signal },
      );
      canvas.addEventListener(
        'lostpointercapture',
        () => {
          start = undefined;
        },
        { signal },
      );
      canvas.addEventListener(
        'keydown',
        (e) => {
          switch (e.key.toLowerCase()) {
            case 'arrowleft':
              steer(s.x - 0.6, s.z);
              break;
            case 'arrowright':
              steer(s.x + 0.6, s.z);
              break;
            case 'arrowup':
              steer(s.x, s.z - 0.6);
              break;
            case 'arrowdown':
              steer(s.x, s.z + 0.6);
              break;
            case 's':
              if (!e.repeat) actions.slice();
              break;
            case 'r':
              actions.reset();
              break;
            case ' ':
              if (!e.repeat) state.paused = !state.paused;
              break;
            default:
              return;
          }
          e.preventDefault();
        },
        { signal },
      );
      return (f, dt) => {
        const step = state.paused ? 0 : Math.min(0.05, dt);
        if (touring) {
          // Switch goals on simulation ticks even on variable-rate displays.
          s.advance(step, () => previewGoal(s, ticks++ / 120));
        }
        scene.encode(f, output, touring ? 0 : step);
      };
    },
    meta.thumb.requiredLimits,
  );
  return () => {
    events.abort();
    release?.();
    stop();
  };
}
