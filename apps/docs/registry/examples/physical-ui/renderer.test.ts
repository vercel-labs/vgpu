import { afterEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ init: vi.fn() }));
const vgpuFns = vi.hoisted(
  () =>
    Object.fromEntries(
      ['surface', 'target', 'effect', 'sampler', 'storage', 'frame', 'frameLoop'].map((name) => [
        name,
        // Each test's GPU double carries its factory fakes in `fns`; these route the free functions to them.
        (gpu: any, ...args: any[]) => gpu.fns[name](...args),
      ]),
    ) as Record<string, unknown>,
);
const portal = vi.hoisted(() => {
  class FakeDynamicCanvas {
    static instances: FakeDynamicCanvas[] = [];
    projector: any = null;
    frameListeners = new Set<(scrollY: number) => void>();
    geometry = {
      viewport: { left: 0, top: 0, width: 800, height: 600 },
      canvas: { left: 0, top: -150, width: 800, height: 900 },
      clip: { left: 0, top: 150, width: 800, height: 600 },
    };
    update = vi.fn(() => {
      const scrollY = this.options.scrollGetter();
      this.frameListeners.forEach((listener) => listener(scrollY));
      this.projector?.update();
    });
    destroy = vi.fn(() => {
      this.projector?.destroy();
      this.projector = null;
    });

    constructor(readonly options: any) {
      FakeDynamicCanvas.instances.push(this);
    }

    on(_event: string, listener: (scrollY: number) => void) {
      this.frameListeners.add(listener);
      return () => this.frameListeners.delete(listener);
    }

    setProjector(projector: any) {
      projector.attach(this);
      this.projector = projector;
      return this;
    }

    track(element: HTMLElement, spec: unknown) {
      return this.projector.bind({ el: element, destroy: vi.fn() }, spec);
    }
  }
  return { FakeDynamicCanvas };
});

vi.mock('vgpu', () => ({
  init: mocks.init,
  ...vgpuFns,
  clock: (gpu: any) => gpu.clock ?? { time: 0, deltaTime: 1 / 60, frameCount: 0 },
}));
vi.mock('portalgl', () => ({ DynamicCanvas: portal.FakeDynamicCanvas }));

import { renderThumbnail } from './render-thumbnail';
import { createRenderer, surfaceTargets } from './renderer';
import { createPanelStore } from './store';
import { KIND_ID, SURFACE_FLOATS } from './surfaces';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

type Listener = (event: any) => void;

function listenerTarget() {
  const listeners = new Map<string, Listener>();
  return {
    listeners,
    addEventListener: vi.fn((name: string, listener: Listener) => listeners.set(name, listener)),
    removeEventListener: vi.fn((name: string) => listeners.delete(name)),
  };
}

function host(surface: string, control: string | undefined, box: { left: number; top: number; width: number; height: number }) {
  const element: any = {
    dataset: { surface, control },
    getBoundingClientRect: () => box,
    closest: () => element,
  };
  return element as HTMLElement;
}

function browser() {
  const win = listenerTarget();
  const media = { matches: false, ...listenerTarget() };
  vi.stubGlobal('window', { ...win, matchMedia: vi.fn(() => media) });
  vi.stubGlobal('document', { activeElement: null, fonts: { ready: Promise.resolve() } });
  const resizeObservers: { disconnect: ReturnType<typeof vi.fn> }[] = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
      constructor() {
        resizeObservers.push(this);
      }
    },
  );
  const scroller = {
    ...listenerTarget(),
    scrollTop: 0,
    clientWidth: 800,
    clientHeight: 600,
    contains: () => true,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  };
  const hosts = [
    host('panel', undefined, { left: 100, top: 80, width: 500, height: 300 }),
    host('key', 'noon', { left: 120, top: 120, width: 100, height: 80 }),
    host('slider', 'height', { left: 240, top: 120, width: 300, height: 40 }),
    host('switch', 'shadows', { left: 240, top: 200, width: 56, height: 30 }),
  ];
  const content = {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 1600 }),
    querySelectorAll: () => hosts,
  };
  const canvas = {} as HTMLCanvasElement;
  return { win, media, scroller, content, canvas, hosts, resizeObservers };
}

function gpu() {
  const stop = vi.fn();
  const storage = { write: vi.fn() };
  const effects: { set: ReturnType<typeof vi.fn>; compile: ReturnType<typeof vi.fn> }[] = [];
  let tick: ((frame: unknown) => void) | undefined;
  const output = {
    size: [1600, 1800] as const,
    dpr: 2,
    format: 'bgra8unorm',
    onResize: vi.fn((callback: (event: { width: number; height: number; dpr: number }) => void) => {
      callback({ width: 1600, height: 1800, dpr: 2 });
      return () => undefined;
    }),
  };
  const instance = {
    clock: { time: 0, deltaTime: 1 / 60, frameCount: 0 },
    fns: {
      surface: vi.fn(() => output),
      target: vi.fn((options: { size: readonly [number, number] }) => ({ size: options.size, resize: vi.fn() })),
      sampler: vi.fn(() => ({})),
      storage: vi.fn(() => storage),
      effect: vi.fn(() => {
        const created = { set: vi.fn(), compile: vi.fn(async () => created) };
        effects.push(created);
        return created;
      }),
      frameLoop: vi.fn((callback: (frame: unknown) => void) => {
        tick = callback;
        return { stop };
      }),
    },
    dispose: vi.fn(),
  };
  return { instance, stop, storage, effects, output, runTick: (frame: unknown) => tick?.(frame) };
}

afterEach(() => {
  portal.FakeDynamicCanvas.instances.length = 0;
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

test('cleanup during init disposes the late GPU before anything is built', async () => {
  const { canvas, scroller, content } = browser();
  const pending = deferred<ReturnType<typeof gpu>['instance']>();
  mocks.init.mockReturnValueOnce(pending.promise);
  const renderer = createRenderer({ canvas, scroller: scroller as never, content: content as never, store: createPanelStore() });
  renderer.dispose();
  const late = gpu();
  pending.resolve(late.instance);
  await renderer.ready;
  expect(late.instance.dispose).toHaveBeenCalledOnce();
  expect(portal.FakeDynamicCanvas.instances).toHaveLength(0);
  expect(late.instance.fns.frameLoop).not.toHaveBeenCalled();
});

test('cleanup while the pipelines prewarm releases PortalGL and the GPU and never starts the loop', async () => {
  const { canvas, scroller, content } = browser();
  const live = gpu();
  const compiled = deferred<void>();
  live.instance.fns.effect.mockImplementation(() => {
    const created = { set: vi.fn(), compile: vi.fn(() => compiled.promise.then(() => created)) };
    live.effects.push(created);
    return created;
  });
  mocks.init.mockResolvedValueOnce(live.instance);
  const renderer = createRenderer({ canvas, scroller: scroller as never, content: content as never, store: createPanelStore() });
  await vi.waitFor(() => expect(live.effects[2]?.compile).toHaveBeenCalledOnce());
  renderer.dispose();
  compiled.resolve();
  await renderer.ready;
  expect(live.instance.fns.frameLoop).not.toHaveBeenCalled();
  expect(portal.FakeDynamicCanvas.instances[0]!.destroy).toHaveBeenCalledOnce();
  expect(live.instance.dispose).toHaveBeenCalledOnce();
  expect(scroller.listeners.size).toBe(0);
});

test('an initialization failure rejects ready and releases PortalGL and the GPU', async () => {
  const { canvas, scroller, content } = browser();
  const failed = gpu();
  const error = new Error('surface failed');
  failed.instance.fns.surface.mockImplementationOnce(() => {
    throw error;
  });
  mocks.init.mockResolvedValueOnce(failed.instance);
  const renderer = createRenderer({ canvas, scroller: scroller as never, content: content as never, store: createPanelStore() });
  await expect(renderer.ready).rejects.toBe(error);
  expect(failed.instance.dispose).toHaveBeenCalledOnce();
  expect(portal.FakeDynamicCanvas.instances[0]!.destroy).toHaveBeenCalledOnce();
});

test('PortalGL rides the scroll root, and every tick places, springs and packs the surfaces', async () => {
  const { canvas, scroller, content } = browser();
  const live = gpu();
  mocks.init.mockResolvedValueOnce(live.instance);
  const store = createPanelStore();
  const renderer = createRenderer({ canvas, scroller: scroller as never, content: content as never, store });
  await renderer.ready;

  const dc = portal.FakeDynamicCanvas.instances[0]!;
  expect(dc.options).toMatchObject({ canvas, defaultMode: 'absolute', padding: 0.25 });
  scroller.scrollTop = 240;
  expect(dc.options.scrollGetter()).toBe(240);
  expect(dc.options.viewportGetter()).toEqual({ width: 800, height: 600 });
  expect(live.instance.fns.surface).toHaveBeenCalledWith(canvas, { dpr: [1, 2] });
  expect(live.instance.fns.frameLoop).toHaveBeenCalledOnce();
  // Three effects, prewarmed before the loop starts.
  expect(live.effects).toHaveLength(3);
  for (const created of live.effects) expect(created.compile).toHaveBeenCalledOnce();

  // Hold the Noon key down with the keyboard and run a few frames.
  const key = content.querySelectorAll()[1]!;
  scroller.listeners.get('keydown')!({ key: ' ', repeat: false, target: key });
  const pass = vi.fn();
  for (let i = 0; i < 6; i++) live.runTick({ pass });

  expect(dc.update).toHaveBeenCalledTimes(6);
  expect(pass).toHaveBeenCalledTimes(18);
  const data = live.storage.write.mock.lastCall![0] as Float32Array;
  // Panel, key, slider, switch, in registration order.
  expect([data[4], data[SURFACE_FLOATS + 4], data[2 * SURFACE_FLOATS + 4], data[3 * SURFACE_FLOATS + 4]]).toEqual([
    KIND_ID.panel,
    KIND_ID.key,
    KIND_ID.slider,
    KIND_ID.switch,
  ]);
  // The key sits at content y 120, the canvas at scrollY - 150 = 90: canvas y 30, centre 70.
  expect(data[SURFACE_FLOATS + 1]).toBe(70);
  // It is sinking, and the slider shows the store's lamp height.
  expect(data[SURFACE_FLOATS + 9]).toBeGreaterThan(0.3);
  expect(data[2 * SURFACE_FLOATS + 10]).toBeCloseTo(store.getState().height, 3);
  // The switch is on and lit.
  expect(data[3 * SURFACE_FLOATS + 11]).toBeCloseTo(1, 3);

  renderer.dispose();
});

test('dispose is idempotent and releases listeners, PortalGL and the GPU', async () => {
  const { win, media, canvas, scroller, content } = browser();
  const live = gpu();
  mocks.init.mockResolvedValueOnce(live.instance);
  const renderer = createRenderer({ canvas, scroller: scroller as never, content: content as never, store: createPanelStore() });
  await renderer.ready;
  expect(scroller.listeners.size).toBeGreaterThan(0);
  expect(win.listeners.size).toBeGreaterThan(0);
  expect(media.listeners.size).toBe(1);
  renderer.dispose();
  renderer.dispose();
  expect(live.stop).toHaveBeenCalledOnce();
  expect(portal.FakeDynamicCanvas.instances[0]!.destroy).toHaveBeenCalledOnce();
  expect(live.instance.dispose).toHaveBeenCalledOnce();
  expect(scroller.listeners.size).toBe(0);
  expect(win.listeners.size).toBe(0);
  expect(media.listeners.size).toBe(0);
});

test('surfaces show the settings they control', () => {
  const state = { ...createPanelStore().getState(), preset: 'dusk' as const, gloss: false, depth: 0.25 };
  expect(surfaceTargets('slider', 'depth', state)).toEqual({ value: 0.25, active: 0 });
  expect(surfaceTargets('knob', 'temperature', state)).toEqual({ value: state.temperature, active: 0 });
  expect(surfaceTargets('switch', 'gloss', state)).toEqual({ value: 0, active: 0 });
  expect(surfaceTargets('switch', 'shadows', state)).toEqual({ value: 1, active: 1 });
  expect(surfaceTargets('key', 'dusk', state)).toEqual({ value: 0, active: 1 });
  expect(surfaceTargets('key', 'noon', state)).toEqual({ value: 0, active: 0 });
  expect(surfaceTargets('panel', undefined, state)).toEqual({ value: 0, active: 0 });
});

test('the thumbnail renders through the real pipeline and waits for both drains, even when it throws', async () => {
  const error = new Error('render failed');
  const drainPending = deferred<void>();
  const settledPending = deferred<void>();
  const drain = vi.fn(() => drainPending.promise);
  const settled = vi.fn(() => settledPending.promise);
  const double = gpu();
  const thumbnailGpu = {
    ...double.instance,
    gpu: { queue: { onSubmittedWorkDone: drain } },
    settled,
    fns: {
      ...double.instance.fns,
      frame: vi.fn(() => {
        throw error;
      }),
    },
  };
  const target = { size: [1280, 720] as const, format: 'rgba8unorm' };
  const rendering = renderThumbnail(thumbnailGpu as never, target as never, { warmupFrames: 3 });
  let completed = false;
  void rendering.then(
    () => {
      completed = true;
    },
    () => {
      completed = true;
    },
  );
  await vi.waitFor(() => {
    expect(drain).toHaveBeenCalledOnce();
    expect(settled).toHaveBeenCalledOnce();
  });
  expect(completed).toBe(false);
  // The synthetic layout went through packSurfaces into the storage buffer.
  expect((double.storage.write.mock.lastCall![0] as Float32Array)[4]).toBe(KIND_ID.panel);
  drainPending.resolve();
  settledPending.resolve();
  await expect(rendering).rejects.toBe(error);
});
