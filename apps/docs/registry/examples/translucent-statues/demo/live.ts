import GUI, { type Controller } from 'lil-gui';
import { frame, init, surface, type Gpu } from 'vgpu';
import {
  linear,
  materials,
  statues,
  studioOf,
  studios,
  type MaterialName,
  type StatueName,
  type StudioName,
} from '../looks';
import { createScene, type Lamp, type Model, type Studio, type V } from '../scene';

const MODES = ['Real time', 'Path traced', 'Split'] as const;
type Mode = (typeof MODES)[number];

/** The screen colour of linear light, for the colour pickers. */
const hex = (c: V) =>
  `#${c
    .map((x) => {
      const s = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
      return Math.round(255 * Math.min(1, Math.max(0, s)))
        .toString(16)
        .padStart(2, '0');
    })
    .join('')}`;

export function liveStatues(canvas: HTMLCanvasElement) {
  const controller = new AbortController();
  const { signal } = controller;
  let gpu: Gpu | undefined;
  let gui: GUI | undefined;
  let raf = 0;
  function dispose() {
    if (signal.aborted) return;
    controller.abort();
    cancelAnimationFrame(raf);
    gui?.destroy();
    gpu?.dispose();
  }

  /** Has a worker download and prepare a statue. Asking for another one drops the last request. */
  let cancel = () => {};
  function load(name: StatueName) {
    cancel();
    const worker = new Worker(new URL('./prepare.worker.ts', import.meta.url), { type: 'module' });
    return new Promise<Model | undefined>((resolve, reject) => {
      cancel = () => {
        worker.terminate();
        resolve(undefined);
      };
      signal.addEventListener('abort', cancel, { once: true });
      worker.onmessage = ({ data }: MessageEvent<{ ready?: true; model?: Model; error?: string }>) => {
        if (data.ready) return worker.postMessage(new URL(statues[name].file, location.href).href);
        if (data.model) resolve(data.model);
        else reject(new Error(`${name}: ${data.error}`));
        worker.terminate();
      };
      worker.onerror = (event) => reject(new Error(`${name}: ${event.message || 'the worker did not start'}`));
    });
  }

  async function run() {
    // The first statue downloads while the device starts. If the device fails, nobody is left waiting for this.
    let first: ReturnType<typeof load> | undefined = load('Eagle');
    first.catch(() => {});
    const device = await init({
      requiredLimits: { maxStorageBuffersInVertexStage: 5, maxStorageBuffersInFragmentStage: 6 },
    });
    if (signal.aborted) return device.dispose();
    gpu = device;
    const output = surface(device, canvas, { dpr: [1, 1.5] });
    const look = studioOf('Eagle', 'Dark', 'Jade');
    let scene: Awaited<ReturnType<typeof createScene>> | undefined;

    // The panel edits plain values; `studio()` turns them into what the scene wants.
    const ui = {
      mode: 'Real time' as Mode,
      split: 0.5,
      statue: 'Eagle' as StatueName,
      studio: 'Dark' as StudioName,
      material: 'Jade' as MaterialName,
      samples: 1024,
      color: '',
      baseColor: '',
      floor: '',
      ambient: '',
      lamps: ['', '', ''],
      turn: false,
    };
    const target = { yaw: look.yaw, pitch: look.pitch, distance: look.distance };
    let home = look.yaw;
    const wrap = (angle: number) => angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI));
    for (const lamp of look.lamps) lamp.angle = wrap(lamp.angle);
    // Fading from one bake to the next, over about the time the next one takes to arrive.
    const fade = { version: 0, at: 0, last: 0, length: 0 };
    function read() {
      ui.color = hex(look.material.color);
      ui.baseColor = hex(look.material.baseColor);
      ui.floor = hex(look.floor);
      ui.ambient = hex(look.ambient);
      look.lamps.forEach((lamp, i) => (ui.lamps[i] = hex(lamp.colour)));
    }
    read();

    const panel = new GUI({ title: 'Translucent statues', container: canvas.parentElement!, width: 290 });
    gui = panel;
    Object.assign(panel.domElement.style, {
      position: 'absolute',
      top: '12px',
      right: '12px',
      maxHeight: 'calc(100% - 24px)',
      maxWidth: 'calc(100% - 24px)',
    });
    // In a small view the open panel would hide the statue: start with only its title, tucked into the corner.
    if (canvas.clientWidth < 900) {
      const fit = () => panel.domElement.style.setProperty('--width', panel._closed ? '126px' : '290px');
      Object.assign(panel.domElement.style, { top: '8px', right: '8px' });
      Object.assign(panel.$title.style, { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });
      panel.close();
      panel.onOpenClose(fit);
      fit();
    }
    const refresh = () => {
      read();
      for (const c of panel.controllersRecursive() as Controller[]) c.updateDisplay();
    };
    panel.add(ui, 'mode', [...MODES]).name('Render');
    panel.add(ui, 'split', 0, 1, 0.001).name('Split position');
    let loading = '';
    let shown: StatueName = ui.statue;
    async function show(name: StatueName) {
      loading = name;
      const request = first ?? load(name);
      first = undefined;
      const model = await request;
      if (!model || signal.aborted) return;
      // The statue on show stays until the next one is ready.
      const { yaw, pitch, distance, look: middle } = studioOf(name, ui.studio, ui.material);
      const nextLook = { ...look, yaw, pitch, distance, look: middle };
      const next = await createScene(device, model, nextLook, { walks: ui.samples });
      if (signal.aborted || loading !== name) return next.dispose();
      // Lamps keep their place relative to the camera's first position.
      for (const lamp of look.lamps) lamp.angle = wrap(lamp.angle + yaw - home);
      home = yaw;
      Object.assign(look, { yaw, pitch, distance, look: middle });
      Object.assign(target, { yaw, pitch, distance });
      scene?.dispose();
      scene = next;
      shown = name;
      fade.version = 0;
      loading = '';
      refresh();
    }
    panel
      .add(ui, 'statue', Object.keys(statues))
      .name('Model')
      .onChange(
        (name: StatueName) =>
          void show(name).catch((error) => {
            if (signal.aborted) return;
            console.error(error);
            loading = '';
          })
      );
    panel
      .add(ui, 'material', Object.keys(materials))
      .name('Material')
      .onChange((name: MaterialName) => {
        Object.assign(look.material, structuredClone(materials[name]));
        refresh();
      });

    // Names, order and meaning follow the Subsurface section of common production materials.
    const m = panel.addFolder('Subsurface · random walk');
    m.addColor(ui, 'color')
      .name('Color')
      .onChange((c: string) => (look.material.color = linear(c)));
    m.add(look.material, 'weight', 0, 1, 0.01).name('Weight');
    m.addColor(look.material, 'radius').name('Radius');
    m.add(look.material, 'scale', 0, 10, 0.01).name('Scale (cm)');
    m.add(look.material, 'anisotropy', -0.9, 0.9, 0.01).name('Anisotropy');
    m.add(ui, 'samples', [256, 512, 1024, 2048, 4096, 8192])
      .name('Samples')
      .onChange((walks: number) => scene?.baked.set({ walks }));
    m.addColor(ui, 'baseColor')
      .name('Diffuse color')
      .onChange((c: string) => (look.material.baseColor = linear(c)));

    const coat = panel.addFolder('Coat');
    coat.add(look.material, 'shine', 0, 0.12, 0.001).name('Reflectance');
    coat.add(look.material, 'roughness', 0.05, 1, 0.01).name('Roughness');

    const lights = panel.addFolder('Lights');
    lights
      .add(ui, 'studio', Object.keys(studios))
      .name('Studio')
      .onChange((name: StudioName) => {
        const { floor, ambient, lamps, exposure } = studioOf(ui.statue, name, ui.material);
        Object.assign(look, { floor, ambient, exposure });
        lamps.forEach((lamp, i) => Object.assign(look.lamps[i]!, { ...lamp, angle: wrap(lamp.angle) }));
        refresh();
      });
    lights.add(ui, 'turn').name('Turn the key light');
    lights.add(look, 'exposure', 0.2, 4, 0.01).name('Exposure');
    ['Key', 'Back', 'Fill'].forEach((name, i) => {
      const lamp = look.lamps[i] as Lamp;
      const f = lights.addFolder(name);
      f.add(lamp, 'angle', -Math.PI, Math.PI, 0.01).name('Angle');
      f.add(lamp, 'height', 0.2, 4.5, 0.01).name('Height');
      f.add(lamp, 'distance', 1.6, 6, 0.01).name('Distance');
      f.add(lamp, 'size', 0.1, 3, 0.01).name('Size');
      f.add(lamp, 'power', 0, 60, 0.1).name('Brightness');
      f.addColor(ui.lamps, i as never)
        .name('Color')
        .onChange((c: string) => (lamp.colour = linear(c)));
      f.close();
    });
    lights
      .addColor(ui, 'ambient')
      .name('Surroundings')
      .onChange((c: string) => (look.ambient = linear(c)));
    lights
      .addColor(ui, 'floor')
      .name('Floor')
      .onChange((c: string) => (look.floor = linear(c)));
    lights.close();
    panel
      .add(
        { copy: () => void navigator.clipboard?.writeText(JSON.stringify({ ...look, samples: ui.samples }, null, 2)) },
        'copy'
      )
      .name('Copy settings');

    const pointers = new Map<number, [number, number]>();
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        canvas.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId, [e.clientX, e.clientY]);
      },
      { signal }
    );
    const spread = () => {
      const [a, b] = [...pointers.values()];
      return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0;
    };
    const zoom = (factor: number) => (target.distance = Math.min(9, Math.max(1.9, target.distance * factor)));
    canvas.addEventListener(
      'pointermove',
      (e) => {
        const last = pointers.get(e.pointerId);
        if (!last) return;
        const before = spread();
        pointers.set(e.pointerId, [e.clientX, e.clientY]);
        if (pointers.size > 1) {
          if (before) zoom(before / Math.max(1, spread()));
          return;
        }
        const [dx, dy] = [e.clientX - last[0], e.clientY - last[1]];
        if (e.shiftKey) {
          const key = look.lamps[0];
          key.angle = wrap(key.angle + dx * 0.008);
          key.height = Math.min(4.5, Math.max(0.2, key.height - dy * 0.01));
          refresh();
        } else {
          target.yaw -= dx * 0.006;
          target.pitch = Math.min(1.3, Math.max(0.02, target.pitch + dy * 0.005));
        }
      },
      { signal }
    );
    for (const type of ['pointerup', 'pointercancel'] as const)
      canvas.addEventListener(type, (e) => pointers.delete(e.pointerId), { signal });
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        zoom(Math.exp(e.deltaY * 0.001));
      },
      { signal, passive: false }
    );

    canvas.addEventListener(
      'keydown',
      (e) => {
        const step = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.06], ArrowDown: [0, -0.06] }[e.key];
        if (!step) return;
        e.preventDefault();
        target.yaw += step[0]!;
        target.pitch = Math.min(1.3, Math.max(0.02, target.pitch + step[1]!));
      },
      { signal }
    );

    let last = performance.now();
    // GPU milliseconds per frame, smoothed. The time between frames would not do: a page can miss 60 Hz for
    // reasons of its own while the GPU has time to spare.
    let busy = 8;
    let free = 0;
    let parts = 4;
    let turn = 0;
    let pending = 0;
    const tick = (now: number) => {
      if (signal.aborted) return;
      raf = requestAnimationFrame(tick);
      // Never queue work faster than the GPU finishes it, or the page answers late.
      if (loading) panel.title(`Loading the ${loading.toLowerCase()}…`);
      if (!scene || document.hidden || pending > 2) return;
      const current = scene;
      // The first timestamp can be older than `last`.
      const dt = Math.min(100, Math.max(0, now - last));
      last = now;
      const ease = 1 - Math.exp(-dt / 70);
      for (const k of ['yaw', 'pitch', 'distance'] as const) {
        const gap = target[k] - look[k];
        look[k] = Math.abs(gap) < 1e-4 ? target[k] : look[k] + gap * ease;
      }
      if (ui.turn) look.lamps[0].angle = wrap(look.lamps[0].angle + dt * 0.0005);
      // A narrow view, like a phone's, sees the same statue from farther away.
      const back = Math.max(1, (statues[shown].wide * canvas.clientHeight) / Math.max(1, canvas.clientWidth));
      current.set({ ...look, distance: look.distance * back });
      const traced = ui.mode === 'Real time' ? 0 : ui.mode === 'Split' ? ui.split : 1;
      const { baked } = current;
      const baking = traced < 1 && baked.progress < 1;
      const rough = !baked.fresh;
      // The bake may slow the page to about 45 frames a second, for the two seconds or so it takes.
      if (baking) parts = Math.min(48, Math.max(2, parts * (busy < 18 ? 1.08 : busy > 23 ? 0.92 : 1)));
      turn++;
      pending++;
      frame(device, (f) => {
        current.resize(output);
        if (traced < 1) {
          if (baking) {
            baked.encodeBake(f, Math.round(parts));
            if (baked.progress === 1) current.refresh();
          }
          // Once the light has settled there is nothing left to add. A bake needs the time more: it gets by with
          // light that is nearly settled, and a rough one with less still.
          if (rough ? turn % 4 === 0 : current.lightFrames < (baking ? 24 : 240))
            current.light(f, baking || busy > 20 ? { rays: 1, floorRays: 6, bounces: 1 } : {});
          if (baked.version !== fade.version) {
            const wait = now - fade.last;
            fade.length = Math.min(500, Math.max(140, 1.25 * wait));
            Object.assign(fade, { version: baked.version, at: 0, last: now });
          }
          // Equal steps that arrive exactly on time.
          const left = fade.length - fade.at;
          baked.encode(f, left > dt ? dt / left : 1);
          fade.at += dt;
          current.render(f);
        }
        if (traced > 0 && current.samples < 4096) current.trace(f);
        current.develop(f, output, traced);
      });
      const sent = performance.now();
      void device.gpu.queue.onSubmittedWorkDone().then(() => {
        const done = performance.now();
        // Work waits for the frame before it, so count from when the GPU was free.
        busy += (done - Math.max(sent, free) - busy) * 0.2;
        free = done;
        pending--;
      });
      // The picture changes twice per material, not gradually: a preview, then the full bake.
      const refined = baked.progress === 1;
      if (loading) return;
      if (traced === 1) panel.title(`Path traced · ${current.samples} samples`);
      else panel.title(refined ? 'Real time' : baked.ready ? 'Preview · refining…' : 'Starting…');
    };
    raf = requestAnimationFrame(tick);
    await show('Eagle');
  }
  const ready = run().catch((error) => {
    if (signal.aborted) return;
    dispose();
    throw error;
  });
  return { ready, dispose };
}
