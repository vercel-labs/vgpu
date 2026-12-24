import GUI from 'lil-gui';
import { init, frame, storage, surface, type Gpu } from 'vgpu';
import { orbit, dolly } from 'vgpu/scene';
import { recordTop, spindle } from './model';
import { createPlayer, type Speed } from './player';
import { armAngle, createScene, exposure } from './scene';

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
    const player = createPlayer({ arm: armAngle(1.16), playing: !reduced });
    view.pose(player.pose);
    const home = { yaw: rig.yaw, pitch: rig.pitch, distance: rig.distance };
    const settings = {
      play() {
        player.toggle();
        wake();
      },
      get speed() {
        return player.speed;
      },
      set speed(value: Speed) {
        player.speed = value;
      },
      exposure,
      reset() {
        Object.assign(rig, home);
        view.updateCamera();
        wake();
      },
    };
    gui = new GUI({ title: 'Record player', container: canvas.parentElement!, width: 190 });
    Object.assign(gui.domElement.style, { position: 'absolute', top: '12px', right: '12px' });
    gui.add(settings, 'play').name('Play or stop');
    gui.add(settings, 'speed', { '33 1/3': '33', '45': '45' }).name('Speed').listen();
    gui.add(settings, 'exposure', 0.4, 2, 0.02).name('Exposure').onChange(wake);
    gui.add(settings, 'reset').name('Reset view');
    gui.close();

    const rays = storage(device, 32, 'read'),
      hits = storage(device, 24);
    /** Where the pointer is around the spindle, on the plane of the record. */
    function angle(x: number, y: number) {
      const rect = canvas.getBoundingClientRect();
      const r = view.ray((x - rect.left) / rect.width, (y - rect.top) / rect.height);
      const t = (spindle[1] + recordTop - r[1]!) / r[5]!;
      return -Math.atan2(r[2]! + t * r[6]! - spindle[2], r[0]! + t * r[4]! - spindle[0]);
    }
    let pointer = -1,
      startX = 0,
      startY = 0,
      // Where the pointer is, and up to where its way was applied.
      toX = 0,
      toY = 0,
      fromX = 0,
      fromY = 0,
      moved = false,
      grip: 'view' | 'record' | 'press' | undefined,
      last = 0,
      turned = 0,
      revision = 0;
    async function pick(e: PointerEvent) {
      const rect = canvas.getBoundingClientRect();
      rays.write(view.ray((e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height));
      frame(device, (f) => tracer.query(f, { rays, hits, count: 1 }));
      return new Uint32Array(await hits.read())[3]!;
    }
    function press(name: string | undefined, group: string | undefined) {
      if (name === '33' || name === '45') player.speed = name;
      else if (group || name === 'power') player.toggle();
      wake();
    }
    let pressed: [string | undefined, string | undefined] = [undefined, undefined];
    function letGo() {
      player.release();
      if (!moved && grip && grip !== 'view') press(...pressed);
      grip = undefined;
      wake();
    }
    /** Add up the turn around the spindle move by move: only the way there tells which way round it went. */
    function follow() {
      const now = angle(toX, toY);
      turned += now - last - 2 * Math.PI * Math.round((now - last) / (2 * Math.PI));
      last = now;
    }
    /** Until the GPU answers what is under the pointer, a drag waits here. Then all of it counts. */
    function drag() {
      if (!moved || !grip) return;
      if (grip === 'record') {
        player.push(turned);
        turned = 0;
      } else {
        orbit(rig, (fromX - toX) * 0.006, (toY - fromY) * 0.005, { minPitch: 0.16, maxPitch: 1.45 });
        view.updateCamera();
      }
      fromX = toX;
      fromY = toY;
      wake();
    }
    canvas.addEventListener(
      'pointerdown',
      async (e) => {
        if (pointer !== -1 || e.button !== 0) return;
        canvas.focus({ preventScroll: true });
        canvas.setPointerCapture(e.pointerId);
        pointer = e.pointerId;
        startX = fromX = toX = e.clientX;
        startY = fromY = toY = e.clientY;
        moved = false;
        grip = undefined;
        last = angle(startX, startY);
        turned = 0;
        const id = ++revision;
        const part = await pick(e);
        if (signal.aborted || id !== revision) return;
        const group = view.groupOf(part),
          name = view.nameOf(part);
        const button = name === '33' || name === '45' || name === 'power';
        grip = group === 'record' ? 'record' : button || group === 'arm' || group === 'platter' ? 'press' : 'view';
        pressed = [name, group];
        drag();
        // A quick tap or flick may be over before the answer arrives.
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
        moved ||= Math.hypot(toX - startX, toY - startY) >= 5;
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
        if (e.key === ' ' || e.key === 'Enter') {
          if (!e.repeat) player.toggle();
        } else if (e.key === '3') player.speed = '33';
        else if (e.key === '4') player.speed = '45';
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          orbit(rig, e.key === 'ArrowLeft' ? -0.06 : 0.06, 0, { minPitch: 0.16, maxPitch: 1.45 });
          view.updateCamera();
        } else return;
        e.preventDefault();
        wake();
      },
      { signal },
    );
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        dolly(rig, Math.exp(Math.max(-0.5, Math.min(0.5, e.deltaY * 0.001))), { minDistance: 2.6, maxDistance: 13 });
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
      const moving = player.step(before ? (now - before) / 1000 : 0);
      before = moving ? now : 0;
      view.pose(player.pose);
      frame(device, (f) => view.encode(f, output, settings.exposure));
      canvas.dataset.samples = String(tracer.samples);
      canvas.dataset.playing = String(player.playing);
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
