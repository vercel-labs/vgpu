import { afterEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({ init: vi.fn() }));
const vgpuFns = vi.hoisted(() => ({
  clock: (gpu: any) => gpu.clock,
  frame: (gpu: any, ...args: any[]) => gpu.fns.frame(...args),
  frameLoop: (gpu: any, ...args: any[]) => gpu.fns.frameLoop(...args),
  surface: (gpu: any, ...args: any[]) => gpu.fns.surface(...args),
}));
const pipelineFns = vi.hoisted(() => ({
  createChromeLogo: vi.fn(),
  renderChromeLogo: vi.fn(),
}));
const guis = vi.hoisted(() => [] as { destroy: ReturnType<typeof vi.fn> }[]);

vi.mock("vgpu", () => ({ init: mocks.init, ...vgpuFns }));
vi.mock("./pipeline", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./pipeline")>()),
  ...pipelineFns,
}));
vi.mock("lil-gui", () => ({
  default: class {
    domElement = { style: {} };
    destroy = vi.fn();
    constructor() {
      guis.push(this);
    }
    add() {
      return { name: () => this };
    }
    close() {}
  },
}));

import { renderThumbnail } from "./render-thumbnail";
import { createRenderer } from "./renderer";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function browser() {
  const listeners = new Map<string, EventListener>();
  const bitmap = { width: 512, height: 256, close: vi.fn() };
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, blob: async () => ({}) })));
  vi.stubGlobal("createImageBitmap", vi.fn(async () => bitmap));
  const mediaListeners = new Set<unknown>();
  vi.stubGlobal("window", {
    matchMedia: () => ({
      matches: false,
      addEventListener: (_: string, listener: unknown) => mediaListeners.add(listener),
      removeEventListener: (_: string, listener: unknown) => mediaListeners.delete(listener),
    }),
  });
  const container = {
    clientWidth: 1280,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 100 }),
    addEventListener: vi.fn((name: string, listener: EventListener) => listeners.set(name, listener)),
    removeEventListener: vi.fn((name: string) => listeners.delete(name)),
  } as unknown as HTMLElement;
  const canvas = {} as HTMLCanvasElement;
  return { canvas, container, listeners, mediaListeners, bitmap };
}

function gpu() {
  const stop = vi.fn();
  const output = { size: [200, 100], format: "bgra8unorm" };
  const march = { compile: vi.fn(async () => march) };
  let tick: ((frame: unknown) => void) | undefined;
  const hdri = { destroy: vi.fn() };
  const instance = {
    clock: { time: 0 },
    dispose: vi.fn(),
    settled: vi.fn(async () => undefined),
    gpu: {
      createTexture: vi.fn(() => hdri),
      queue: { copyExternalImageToTexture: vi.fn() },
    },
    fns: {
      surface: vi.fn(() => output),
      frameLoop: vi.fn((callback: (frame: unknown) => void) => {
        tick = callback;
        return { stop };
      }),
    },
  };
  pipelineFns.createChromeLogo.mockReturnValue({ march });
  return { instance, output, march, hdri, stop, tick: (frame: unknown) => tick?.(frame) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  guis.length = 0;
});

test("cleanup during init disposes the late GPU and starts nothing", async () => {
  const { canvas, container } = browser();
  const pending = deferred<ReturnType<typeof gpu>["instance"]>();
  mocks.init.mockReturnValueOnce(pending.promise);
  const renderer = createRenderer({ canvas, container });
  renderer.dispose();
  const late = gpu();
  pending.resolve(late.instance);
  await renderer.ready;
  expect(late.instance.dispose).toHaveBeenCalledOnce();
  expect(late.instance.fns.surface).not.toHaveBeenCalled();
  expect(late.instance.fns.frameLoop).not.toHaveBeenCalled();
});

test("a missing HDRI rejects ready and disposes the GPU", async () => {
  const { canvas, container } = browser();
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 404 })));
  const failed = gpu();
  mocks.init.mockResolvedValueOnce(failed.instance);
  const renderer = createRenderer({ canvas, container });
  await expect(renderer.ready).rejects.toThrow("HTTP 404");
  expect(failed.instance.dispose).toHaveBeenCalledOnce();
});

test("an initialization failure rejects ready and disposes the GPU", async () => {
  const { canvas, container } = browser();
  const failed = gpu();
  const error = new Error("surface failed");
  failed.instance.fns.surface.mockImplementationOnce(() => {
    throw error;
  });
  mocks.init.mockResolvedValueOnce(failed.instance);
  const renderer = createRenderer({ canvas, container });
  await expect(renderer.ready).rejects.toBe(error);
  expect(failed.instance.dispose).toHaveBeenCalledOnce();
});

test("compiles against the canvas format, renders each tick, and follows the pointer", async () => {
  const { canvas, container, listeners } = browser();
  const live = gpu();
  mocks.init.mockResolvedValueOnce(live.instance);
  const renderer = createRenderer({ canvas, container });
  await renderer.ready;
  expect(live.instance.fns.surface).toHaveBeenCalledWith(canvas, { dpr: [1, 2] });
  expect(live.march.compile).toHaveBeenCalledWith({ colors: ["bgra8unorm"] });
  expect(pipelineFns.createChromeLogo).toHaveBeenCalledWith(live.instance, live.hdri);
  expect(live.instance.gpu.queue.copyExternalImageToTexture).toHaveBeenCalledOnce();
  expect(live.hdri.destroy).toHaveBeenCalledOnce();

  listeners.get("pointermove")?.({ clientX: 200, clientY: 0, pointerType: "mouse" } as unknown as Event);
  live.instance.clock.time = 0.7;
  live.tick({ id: "frame" });
  expect(pipelineFns.renderChromeLogo).toHaveBeenCalledOnce();
  const state = pipelineFns.renderChromeLogo.mock.calls[0][3];
  expect(state.motion.yaw).toBeGreaterThan(0);
  expect(state.motion.lean).toBeLessThan(0);
  // Halfway through the 1.4 s reveal (dt is capped at 50 ms per frame).
  expect(state.reveal).toBeGreaterThan(0);
  expect(state.reveal).toBeLessThan(1);
  renderer.dispose();
});

test("dispose is idempotent and releases listeners, the GUI, the loop and the GPU", async () => {
  const { canvas, container, listeners, mediaListeners } = browser();
  const live = gpu();
  mocks.init.mockResolvedValueOnce(live.instance);
  const renderer = createRenderer({ canvas, container });
  await renderer.ready;
  expect(listeners.size).toBe(2);
  expect(mediaListeners.size).toBe(1);
  expect(guis).toHaveLength(1);

  renderer.dispose();
  renderer.dispose();
  expect(listeners.size).toBe(0);
  expect(mediaListeners.size).toBe(0);
  expect(guis[0].destroy).toHaveBeenCalledOnce();
  expect(live.stop).toHaveBeenCalledOnce();
  expect(live.instance.dispose).toHaveBeenCalledOnce();
});

test("a throwing frame disposes once", async () => {
  const { canvas, container } = browser();
  const live = gpu();
  mocks.init.mockResolvedValueOnce(live.instance);
  const renderer = createRenderer({ canvas, container });
  await renderer.ready;
  const error = new Error("frame failed");
  pipelineFns.renderChromeLogo.mockImplementationOnce(() => {
    throw error;
  });
  expect(() => live.tick({ id: "frame" })).toThrow(error);
  live.tick({ id: "frame" });
  expect(live.instance.dispose).toHaveBeenCalledOnce();
  expect(pipelineFns.renderChromeLogo).toHaveBeenCalledOnce();
});

test("the thumbnail drains and settles submitted work even when it fails", async () => {
  const drainPending = deferred<void>();
  const settledPending = deferred<void>();
  const drain = vi.fn(() => drainPending.promise);
  const settled = vi.fn(() => settledPending.promise);
  const thumbnailGpu = { gpu: { queue: { onSubmittedWorkDone: drain } }, settled };
  // No publicAssetsRoot: the HDRI cannot be read, so rendering fails up front.
  const rendering = renderThumbnail(thumbnailGpu as never, { size: [160, 90] } as never);
  let completed = false;
  void rendering.then(
    () => {
      completed = true;
    },
    () => {
      completed = true;
    }
  );
  await vi.waitFor(() => {
    expect(drain).toHaveBeenCalledOnce();
    expect(settled).toHaveBeenCalledOnce();
  });
  expect(completed).toBe(false);
  drainPending.resolve();
  settledPending.resolve();
  await expect(rendering).rejects.toThrow("publicAssetsRoot");
});
