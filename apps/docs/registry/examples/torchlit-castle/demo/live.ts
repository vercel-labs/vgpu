import GUI from 'lil-gui';
import { init, surface, frame, type Gpu } from 'vgpu';
import { castleCamera, castleRay, CASTLE_VIEW } from '../camera';
import { BALLS, createCastle } from '../castle';
import type { Vec3 } from '../bodies';
import { createGovernor, createLimiter, type Mode } from '../quality';
import { createCastleScene } from '../scene';
import { createCastleSimulation, type CastleSimulation } from '../simulation';

const LIMITS = { maxStorageBuffersInVertexStage: 3 };
const MODES = { Auto: 'auto', High: 'high', Low: 'low' } as const;
const SPEED = 46; // of a throw, metres per second
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

/** Runs the castle in `canvas` until the returned function is called. */
export function mountCastle(canvas: HTMLCanvasElement) {
  const events = new AbortController(), { signal } = events;
  let gpu: Gpu | undefined, simulation: CastleSimulation | undefined, panel: GUI | undefined, request = 0;

  async function start() {
    const device = await init({ powerPreference: 'high-performance', requiredLimits: LIMITS });
    if (signal.aborted) return device.dispose();
    gpu = device;
    void device.lost.then((info) => { if (!signal.aborted) throw new Error(`Torchlit castle: the GPU device was lost: ${info.message}`); });

    // The canvas always has the display's own size. What is drawn may be smaller, down to half each
    // way, and is then scaled up along its edges.
    const lite = matchMedia('(pointer: coarse)').matches, most = lite ? 1.5e6 : 9e6;
    const display = () => {
      const w = canvas.clientWidth * devicePixelRatio, h = canvas.clientHeight * devicePixelRatio, s = Math.min(1, Math.sqrt((lite ? 2.2e6 : 9e6) / Math.max(1, w * h)));
      return [w, h].map((n) => Math.max(16, Math.round(n * s) & ~1)) as [number, number];
    };
    const area = () => { const [w, h] = display(); return w * h; };
    const bounds = () => { const all = area(), top = Math.min(all, most); return { high: { least: Math.min(top, all / 2), most: top }, low: { least: all / 4, most: Math.min(top, all * 0.55) } }; };
    const quality = createGovernor({ start: lite ? 9e5 : 4.5e6, bounds: bounds() });
    const drawn = () => { const s = clamp(Math.sqrt(quality.pixels / area()), 0.5, 1); return display().map((n) => Math.ceil(n * s)) as [number, number]; };

    const output = surface(device, canvas, { size: display() }), castle = createCastle();
    const scene = await createCastleScene(device, output, castle, BALLS, { size: drawn(), low: quality.tier === 'low', lite });
    if (signal.aborted) return;
    const physics = simulation = createCastleSimulation(castle, scene, (error) => { throw error; });
    const refit = () => scene.resize(drawn(), { low: quality.tier === 'low' });

    const view = { ...CASTLE_VIEW }, goal = { ...CASTLE_VIEW };
    /** Throw at what is at x and y in the picture, -1 to 1. It aims high enough to hit it. */
    function throwAt(x: number, y: number) {
      const camera = castleCamera(view, output.size[0] / output.size[1]), d = castleRay(camera, x, y), flight = Math.max(0.2, (Math.hypot(...camera.eye) - 6) / SPEED);
      physics.throwBall(camera.eye.map((v, k) => v + 6 * d[k]!) as unknown as Vec3, [d[0] * SPEED, d[1] * SPEED + (9.81 * flight) / 2, d[2] * SPEED]);
    }
    const settings = {
      quality: 'auto' as Mode, slow: false,
      throwBall: () => throwAt((Math.random() - 0.5) * 0.42, -0.34 + Math.random() * 0.42),
      rebuild: () => physics.rebuild(),
    };
    let time = 0, warmth = 0, builds = 0, then = performance.now(), timing = false;

    panel = new GUI({ title: 'Torchlit castle', container: canvas.parentElement!, width: 210 });
    Object.assign(panel.domElement.style, { position: 'absolute', right: '12px', top: '12px' });
    panel.add(settings, 'throwBall').name('Throw a ball');
    panel.add(settings, 'slow').name('Slow motion');
    panel.add(settings, 'rebuild').name('Rebuild');
    const picker = panel.add(settings, 'quality', MODES).name('Quality').onChange((mode: Mode) => { quality.choose(mode); refit(); });

    // In a small view the open panel would hide the castle: start with only its title, tucked into the corner.
    if (lite || canvas.clientWidth < 900) {
      const folded = panel, fit = () => folded.domElement.style.setProperty('--width', folded._closed ? '126px' : '210px');
      Object.assign(folded.domElement.style, { top: '8px', right: '8px' });
      folded.close();
      folded.onOpenClose(fit);
      fit();
    }

    // One finger or the mouse orbits, and a tap throws. Two fingers pinch to zoom, and turn as they move.
    const fingers = new Map<number, { x: number; y: number }>();
    let moved = 0, slop = 6;
    const nearer = (factor: number) => { goal.distance = clamp(goal.distance * factor, 9, 140); };
    const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a!.x - b!.x, a!.y - b!.y); };
    const turn = (dx: number, dy: number) => { goal.yaw -= dx * 0.005; goal.pitch = clamp(goal.pitch + dy * 0.004, -0.02, 1.35); };
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      [moved, slop] = [fingers.size > 1 ? Infinity : 0, e.pointerType === 'touch' ? 12 : 6];
    }, { signal });
    canvas.addEventListener('pointermove', (e) => {
      const finger = fingers.get(e.pointerId);
      if (!finger) return;
      const dx = e.clientX - finger.x, dy = e.clientY - finger.y, before = fingers.size === 2 ? spread() : 0;
      Object.assign(finger, { x: e.clientX, y: e.clientY });
      moved += Math.abs(dx) + Math.abs(dy);
      if (fingers.size === 2) { nearer(before / Math.max(1, spread())); turn(dx / 2, dy / 2); }
      else if (fingers.size === 1 && moved > slop) turn(dx, dy);
    }, { signal });
    canvas.addEventListener('pointerup', (e) => {
      const box = canvas.getBoundingClientRect();
      if (fingers.size === 1 && moved <= slop) throwAt(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2);
      fingers.delete(e.pointerId);
    }, { signal });
    canvas.addEventListener('pointercancel', (e) => { fingers.delete(e.pointerId); }, { signal });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); nearer(Math.exp(e.deltaY * 0.001)); }, { signal, passive: false });
    canvas.addEventListener('keydown', (e) => {
      const steps: Record<string, () => void> = {
        ArrowLeft: () => turn(24, 0), ArrowRight: () => turn(-24, 0), ArrowUp: () => turn(0, 20), ArrowDown: () => turn(0, -20),
        '+': () => nearer(0.9), '-': () => nearer(1.1), Enter: settings.throwBall, ' ': settings.throwBall, r: settings.rebuild,
      };
      if (e.metaKey || e.ctrlKey || e.altKey || !steps[e.key]) return;
      e.preventDefault();
      steps[e.key]!();
    }, { signal });
    const watcher = new ResizeObserver(() => {
      const size = display();
      if (size[0] === output.size[0] && size[1] === output.size[1]) return;
      output.resize(size);
      quality.limit(bounds());
      refit();
    });
    watcher.observe(canvas);
    signal.addEventListener('abort', () => watcher.disconnect());
    document.addEventListener('visibilitychange', () => quality.rest(), { signal });

    const due = createLimiter();
    const tick = (now: number) => {
      request = requestAnimationFrame(tick);
      if (!due(now)) return;
      const delta = Math.min(0.1, Math.max(0, now - then) / 1000), ease = 1 - Math.exp(-7 * delta);
      then = now;
      time += delta;
      const alpha = physics.advance(delta, settings.slow ? 0.2 : 1);
      if (physics.building) quality.rest();
      if (physics.builds !== builds) { builds = physics.builds; warmth = 0; } // the torches are lit again, one after another
      if (!builds) return;
      warmth += (1 - warmth) * (1 - Math.exp(-0.9 * delta));
      view.yaw += (goal.yaw - view.yaw) * ease;
      view.pitch += (goal.pitch - view.pitch) * ease;
      view.distance += (goal.distance - view.distance) * ease;
      frame(device, (f) => scene.encode(f, { view, time, delta, alpha, warmth }));
      if (!timing) { // from submit to done, everything included
        const from = performance.now();
        timing = true;
        void device.gpu.queue.onSubmittedWorkDone().then(() => { quality.gpu(performance.now() - from); timing = false; });
      }
      if (quality.frame(now)) { refit(); picker.name(`Quality (${quality.tier})`); }
    };
    request = requestAnimationFrame(tick);
  }
  void start().catch((error: unknown) => { if (!signal.aborted) throw error; });
  return () => {
    events.abort();
    cancelAnimationFrame(request);
    simulation?.dispose();
    panel?.destroy();
    gpu?.dispose();
  };
}
