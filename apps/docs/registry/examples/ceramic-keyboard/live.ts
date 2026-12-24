import GUI from 'lil-gui';
import { init, frame, storage, surface, type Gpu } from 'vgpu';
import { orbit, dolly } from 'vgpu/scene';
import { createScene, exposure, groups, keys, press } from './scene';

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
    const home = { yaw: rig.yaw, pitch: rig.pitch, distance: rig.distance };
    const settings = {
      exposure,
      reset() {
        Object.assign(rig, home);
        view.updateCamera();
        wake();
      },
    };
    gui = new GUI({ title: 'Keyboard', container: canvas.parentElement!, width: 180 });
    Object.assign(gui.domElement.style, { position: 'absolute', top: '12px', right: '12px' });
    gui.add(settings, 'exposure', 0.4, 1.8, 0.02).name('Exposure').onChange(wake);
    gui.add(settings, 'reset').name('Reset view');
    gui.close();
    const rays = storage(device, 32, 'read'),
      hits = storage(device, 24);
    const held = new Map<string, number>();
    const depth = new Map<string, number>();
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    function hold(key: string) {
      held.set(key, performance.now() + 145);
      wake();
    }
    function release(key: string) {
      if ((held.get(key) ?? 0) > 0) {
        held.set(key, -held.get(key)!);
        wake();
      }
    }
    let pointer = -1,
      startX = 0,
      startY = 0,
      drag = false,
      selected: string | undefined,
      revision = 0;
    function drop() {
      revision++;
      pointer = -1;
      if (selected) release(selected);
      selected = undefined;
    }
    canvas.addEventListener(
      'pointerdown',
      async (e) => {
        if (pointer !== -1 || e.button !== 0) return;
        canvas.focus({ preventScroll: true });
        canvas.setPointerCapture(e.pointerId);
        startX = e.clientX;
        startY = e.clientY;
        pointer = e.pointerId;
        drag = false;
        const id = ++revision,
          rect = canvas.getBoundingClientRect();
        rays.write(view.ray((startX - rect.left) / rect.width, (startY - rect.top) / rect.height));
        frame(device, (f) => tracer.query(f, { rays, hits, count: 1 }));
        const data = await hits.read();
        if (signal.aborted || drag || revision > id + 1) return;
        const code = groups[new Uint32Array(data)[3]!];
        if (!code) return;
        hold(code);
        if (pointer === e.pointerId) selected = code;
        else release(code);
      },
      { signal },
    );
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerId !== pointer) return;
        if (!drag && Math.hypot(e.clientX - startX, e.clientY - startY) < 5) return;
        drag = true;
        if (selected) release(selected);
        selected = undefined;
        orbit(rig, -e.movementX * 0.007, e.movementY * 0.006, { minPitch: 0.3, maxPitch: 1.5 });
        view.updateCamera();
        wake();
      },
      { signal },
    );
    canvas.addEventListener('lostpointercapture', drop, { signal });
    canvas.addEventListener(
      'keydown',
      (e) => {
        if (e.altKey || e.metaKey || e.ctrlKey || e.key === 'Tab' || !keys.includes(e.code)) return;
        e.preventDefault();
        if (!e.repeat) hold(e.code);
      },
      { signal },
    );
    canvas.addEventListener('keyup', (e) => release(e.code), { signal });
    canvas.addEventListener(
      'blur',
      () => {
        drop();
        revision++;
        held.clear();
        wake();
      },
      { signal },
    );
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        dolly(rig, Math.exp(Math.max(-0.5, Math.min(0.5, e.deltaY * 0.001))), { minDistance: 2.2, maxDistance: 6 });
        view.updateCamera();
        wake();
      },
      { signal, passive: false },
    );
    let last = 0,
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
      const step = reduced.matches ? 1 : Math.min(1, (now - last) / 65);
      last = now;
      let moving = false;
      const transforms = [];
      for (const code of new Set([...held.keys(), ...depth.keys()])) {
        const until = held.get(code) ?? 0;
        if (until < 0 && now >= -until) held.delete(code);
        const target = Number(held.has(code));
        const value = depth.get(code) ?? 0;
        const next = value + Math.sign(target - value) * Math.min(step, Math.abs(target - value));
        if (next !== value) transforms.push(...press(code, next).transforms);
        if (next > 0) depth.set(code, next);
        else depth.delete(code);
        moving ||= next !== target || until < 0;
      }
      if (transforms.length) tracer.setTransforms({ transforms });
      canvas.dataset.pressed = [...depth.keys()].join(',');
      frame(device, (f) => view.encode(f, output, settings.exposure));
      canvas.dataset.samples = String(tracer.samples);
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
