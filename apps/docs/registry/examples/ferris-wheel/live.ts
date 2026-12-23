import GUI from 'lil-gui';
import { init, frame, storage, surface, type Gpu } from 'vgpu';
import { orbit, dolly } from 'vgpu/scene';
import { centre } from './model';
import { createScene, exposure, patterns, rest, type Pattern } from './scene';
import { createWheel } from './wheel';

export function mount(canvas: HTMLCanvasElement) {
  const abort = new AbortController();
  const { signal } = abort;
  let gpu: Gpu | undefined,
    gui: GUI | undefined,
    raf = 0;
  function dispose() {
    if (signal.aborted) return;
    abort.abort();
    cancelAnimationFrame(raf);
    gui?.destroy();
    gpu?.dispose();
  }
  async function run() {
    const device = await init();
    if (signal.aborted) {
      device.dispose();
      return;
    }
    gpu = device;
    const output = surface(device, canvas, { dpr: [1, 2] });
    const view = await createScene(device, output);
    if (signal.aborted) return;
    const { rig, tracer } = view;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const wheel = createWheel(rest, { speed: reduced ? 0 : 0.16 });
    if (reduced) wheel.pattern = 'Steady';
    const home = { yaw: rig.yaw, pitch: rig.pitch, distance: rig.distance };
    const limits = { minPitch: 0.02, maxPitch: 1.2 };
    const settings = {
      get lights() {
        return wheel.pose.pattern;
      },
      set lights(value: Pattern) {
        wheel.pattern = value;
        wake();
      },
      get speed() {
        return wheel.speed;
      },
      set speed(value: number) {
        wheel.speed = value;
        wake();
      },
      exposure,
      reset() {
        Object.assign(rig, home);
        view.updateCamera();
        wake();
      },
    };
    gui = new GUI({ title: 'Ferris wheel', container: canvas.parentElement!, width: 190 });
    Object.assign(gui.domElement.style, { position: 'absolute', top: '12px', right: '12px' });
    gui.add(settings, 'lights', [...patterns]).name('Lights');
    gui.add(settings, 'speed', -0.6, 0.6, 0.02).name('Speed');
    gui.add(settings, 'exposure', 0.4, 3, 0.02).name('Exposure').onChange(wake);
    gui.add(settings, 'reset').name('Reset view');
    gui.close();

    const rays = storage(device, 32, 'read'),
      hits = storage(device, 24);
    /** Where the pointer is around the hub, on the plane of the wheel. */
    function angle(x: number, y: number) {
      const rect = canvas.getBoundingClientRect();
      const r = view.ray((x - rect.left) / rect.width, (y - rect.top) / rect.height);
      const t = (centre[2] - r[2]!) / r[6]!;
      return Math.atan2(r[1]! + t * r[5]! - centre[1], r[0]! + t * r[4]! - centre[0]);
    }
    let pointer = -1,
      grip: 'wheel' | 'view' | undefined,
      last = 0,
      turned = 0,
      // Where the pointer is, and up to where its way was applied.
      toX = 0,
      toY = 0,
      fromX = 0,
      fromY = 0,
      revision = 0;
    /** Add up the turn around the hub move by move: only the way there tells which way round it went. */
    function follow() {
      const now = angle(toX, toY);
      turned += now - last - 2 * Math.PI * Math.round((now - last) / (2 * Math.PI));
      last = now;
    }
    /** Until the GPU answers what is under the pointer, a drag waits here. Then all of it counts. */
    function drag() {
      if (!grip || (toX === fromX && toY === fromY && !turned)) return;
      if (grip === 'wheel') {
        wheel.push(turned);
        turned = 0;
      } else {
        orbit(rig, (fromX - toX) * 0.005, (toY - fromY) * 0.004, limits);
        view.updateCamera();
      }
      fromX = toX;
      fromY = toY;
      wake();
    }
    function letGo() {
      wheel.release();
      grip = undefined;
      wake();
    }
    canvas.addEventListener(
      'pointerdown',
      async (e) => {
        if (pointer !== -1 || e.button !== 0) return;
        canvas.focus({ preventScroll: true });
        canvas.setPointerCapture(e.pointerId);
        pointer = e.pointerId;
        grip = undefined;
        fromX = toX = e.clientX;
        fromY = toY = e.clientY;
        last = angle(toX, toY);
        turned = 0;
        const id = ++revision,
          rect = canvas.getBoundingClientRect();
        rays.write(view.ray((e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height));
        frame(device, (f) => tracer.query(f, { rays, hits, count: 1 }));
        const part = new Uint32Array(await hits.read())[3]!;
        if (signal.aborted || id !== revision) return;
        // The wheel is mostly air, so anywhere inside its rim counts as holding it.
        const r = view.ray((e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height);
        const t = (centre[2] - r[2]!) / r[6]!;
        const inside = t > 0 && Math.hypot(r[0]! + t * r[4]! - centre[0], r[1]! + t * r[5]! - centre[1]) < 2.7;
        grip = view.groupOf(part) || inside ? 'wheel' : 'view';
        drag();
        // A quick flick may be over before the answer arrives.
        if (pointer !== e.pointerId) letGo();
      },
      { signal },
    );
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerId !== pointer) return;
        toX = e.clientX;
        toY = e.clientY;
        if (grip !== 'view') follow();
        drag();
      },
      { signal },
    );
    canvas.addEventListener(
      'lostpointercapture',
      () => {
        pointer = -1;
        letGo();
      },
      { signal },
    );
    canvas.addEventListener(
      'keydown',
      (e) => {
        if (e.altKey || e.metaKey || e.ctrlKey) return;
        if (e.key === ' ') {
          if (!e.repeat) wheel.speed = wheel.speed ? 0 : 0.16;
        } else if (e.key.toLowerCase() === 'l') {
          if (!e.repeat) wheel.pattern = patterns[(patterns.indexOf(wheel.pose.pattern) + 1) % patterns.length]!;
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          orbit(rig, e.key === 'ArrowLeft' ? -0.05 : 0.05, 0, limits);
          view.updateCamera();
        } else return;
        e.preventDefault();
        gui?.controllers.forEach((c) => c.updateDisplay());
        wake();
      },
      { signal },
    );
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        dolly(rig, Math.exp(Math.max(-0.5, Math.min(0.5, e.deltaY * 0.001))), { minDistance: 4, maxDistance: 14 });
        view.updateCamera();
        wake();
      },
      { signal, passive: false },
    );
    let before = 0,
      queued = 0,
      dirty = false;
    // The GPU may work on one frame while the next is prepared. More would only add delay.
    function wake() {
      dirty = true;
      if (!raf && queued < 2 && !signal.aborted) raf = requestAnimationFrame(draw);
    }
    function draw(now: number) {
      raf = 0;
      dirty = false;
      const moving = wheel.step(before ? (now - before) / 1000 : 0);
      before = moving ? now : 0;
      view.pose(wheel.pose);
      frame(device, (f) => view.encode(f, output, settings.exposure));
      canvas.dataset.samples = String(tracer.samples);
      canvas.dataset.lights = String(view.lights);
      queued++;
      void device.settled().then(() => {
        queued--;
        if (dirty) wake();
      });
      if (moving || !view.settled()) wake();
    }
    const resize = new ResizeObserver(wake);
    resize.observe(canvas);
    signal.addEventListener('abort', () => resize.disconnect());
    wake();
  }
  return {
    ready: run().catch((error) => {
      if (!signal.aborted) {
        dispose();
        throw error;
      }
    }),
    dispose,
  };
}
