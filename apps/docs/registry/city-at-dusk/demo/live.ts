import GUI from 'lil-gui';
import { frame, frameLoop, init, surface, type Gpu } from 'vgpu';
import { initial, count } from '../district';
import { createCity } from '../city-at-dusk';
import { meta } from '../meta';

export function mountCity(canvas: HTMLCanvasElement) {
  let disposed = false,
    gpu: Gpu | undefined,
    panel: GUI | undefined,
    scene: Awaited<ReturnType<typeof createCity>> | undefined;
  const events = new AbortController();
  const { signal } = events;
  function dispose() {
    if (disposed) return;
    disposed = true;
    events.abort();
    panel?.destroy();
    scene?.dispose();
    gpu?.dispose();
  }
  const ready = (async () => {
    const g = await init({ requiredLimits: meta.thumb.requiredLimits });
    if (disposed) {
      g.dispose();
      return;
    }
    gpu = g;
    const output = surface(g, canvas, { dpr: 1 });
    const city = await createCity(g, output);
    if (disposed) {
      city.dispose();
      return;
    }
    scene = city;
    const measuring = new URLSearchParams(location.search).has('measure');
    const state = {
      ...initial,
      play: !measuring && !matchMedia('(prefers-reduced-motion: reduce)').matches,
      fast: false,
      drawn: '…',
    };
    const gui = new GUI({ title: 'City at dusk', container: canvas.parentElement!, width: 214 });
    panel = gui;
    Object.assign(gui.domElement.style, { position: 'absolute', top: '12px', right: '12px' });
    if (canvas.clientWidth < 600) gui.close();
    gui.add(state, 'play').name('Fly');
    gui.add(state, 'fast').name('Fast pass');
    gui.add(state, 'culling').name('Culling');
    gui.add(state, 'inspect').name('Lot map');
    const tally = gui.add(state, 'drawn').name('Drawn / total').disable();
    const altitude = gui.add(state, 'height', 40, 230, 1).name('Altitude');
    gui
      .add(
        {
          reset() {
            Object.assign(state, initial, { fast: false });
            gui.controllers.forEach((c) => c.updateDisplay());
          },
        },
        'reset'
      )
      .name('Reset view');
    const look = (x: number, y: number) => {
      state.yaw += x;
      state.pitch = Math.max(-1.1, Math.min(0.7, state.pitch + y));
    };
    canvas.addEventListener('pointerdown', (e) => canvas.setPointerCapture(e.pointerId), { signal });
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (canvas.hasPointerCapture(e.pointerId)) look(-0.004 * e.movementX, 0.004 * e.movementY);
      },
      { signal }
    );
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        altitude.setValue(Math.min(230, Math.max(40, state.height - e.deltaY * 0.12)));
      },
      { signal, passive: false }
    );
    canvas.addEventListener(
      'keydown',
      (e) => {
        if (!e.key.startsWith('Arrow')) return;
        e.preventDefault();
        look(
          e.key === 'ArrowLeft' ? -0.05 : e.key === 'ArrowRight' ? 0.05 : 0,
          e.key === 'ArrowUp' ? 0.05 : e.key === 'ArrowDown' ? -0.05 : 0
        );
      },
      { signal }
    );
    if (measuring) {
      for (const culling of [true, false]) {
        const times = [];
        for (let i = -10; i < 60; i++) {
          if (disposed) return;
          const start = performance.now();
          frame(g, (f) => city.encode(f, output, { ...initial, culling, distance: (i + 10) * 0.15 }));
          await g.settled();
          if (i >= 0) times.push(performance.now() - start);
        }
        times.sort((a, b) => a - b);
        canvas.dataset[culling ? 'on' : 'off'] = JSON.stringify({
          size: output.size,
          median: (times[29]! + times[30]!) / 2,
          p95: times[56],
        });
      }
    }
    let last = performance.now(),
      next = 0,
      pending = false;
    frameLoop(g, (f) => {
      if (disposed || document.hidden) return;
      const now = performance.now();
      state.speed = state.play ? (state.fast ? 190 : 9) : 0;
      state.distance = (state.distance + state.speed * Math.min(0.05, (now - last) / 1000)) % 2350;
      last = now;
      city.encode(f, output, state);
      if (!pending && now >= next) {
        pending = true;
        next = now + 600;
        queueMicrotask(async () => {
          if (disposed) return;
          try {
            const n = state.culling ? await city.visibleCount() : count;
            if (!disposed) {
              state.drawn = `${n} / ${count}`;
              tally.updateDisplay();
              canvas.dataset.drawn = state.drawn;
            }
          } catch (e) {
            if (!disposed) throw e;
          } finally {
            pending = false;
          }
        });
      }
    });
  })().catch((e) => {
    if (!disposed) {
      dispose();
      throw e;
    }
  });
  return { ready, dispose };
}
