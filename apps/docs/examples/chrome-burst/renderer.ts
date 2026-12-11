import GUI from "lil-gui";
import { clock, frameLoop, init, surface, type Gpu } from "vgpu";

import {
  DEFAULT_CONTROLS,
  createChromeBurst,
  createMotion,
  renderChromeBurst,
  stepMotion,
} from "./pipeline";

export interface RendererOptions {
  readonly canvas: HTMLCanvasElement;
  /** Hosts the lil-gui panel and receives pointer input; defaults to the canvas parent. */
  readonly container?: HTMLElement;
}

export function createRenderer({ canvas, container = canvas.parentElement ?? undefined }: RendererOptions) {
  let disposed = false;
  let failed = false;
  let gpu: Gpu | undefined;
  let loop: { stop(): void } | undefined;
  let gui: GUI | undefined;
  const cleanups: (() => void)[] = [];

  const controls = { ...DEFAULT_CONTROLS };
  const motion = createMotion();
  const pointer: [number, number] = [0, 0];

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    const failures: unknown[] = [];
    for (const cleanup of [...cleanups, () => gui?.destroy(), () => loop?.stop(), () => gpu?.dispose()]) {
      try {
        cleanup();
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length) throw failures[0];
  };

  const fail = (error: unknown): never => {
    failed = true;
    try {
      dispose();
    } catch {
      // Teardown must not replace the live or initialization failure.
    }
    throw error;
  };

  const listen = <K extends keyof HTMLElementEventMap>(
    element: HTMLElement,
    type: K,
    listener: (event: HTMLElementEventMap[K]) => void
  ) => {
    element.addEventListener(type, listener);
    cleanups.push(() => element.removeEventListener(type, listener));
  };

  const initialize = async () => {
    if (disposed) return;
    const nextGpu = await init();
    gpu = nextGpu;
    if (disposed) {
      try {
        nextGpu.dispose();
      } catch {
        // Intentional stale cleanup is quiet.
      }
      return;
    }

    const output = surface(nextGpu, canvas, { dpr: [1, 2] });
    const burst = createChromeBurst(nextGpu);
    await burst.march.compile({ colors: [output.format] });
    if (disposed) return;

    // The burst turns toward the pointer while it is over the example, and
    // drifts back to rest when it leaves.
    const host = container ?? canvas;
    listen(host, "pointermove", (event) => {
      const rect = host.getBoundingClientRect();
      pointer[0] = ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      pointer[1] = ((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
    });
    listen(host, "pointerleave", () => {
      pointer[0] = 0;
      pointer[1] = 0;
    });

    // Reduced motion keeps the pointer response but drops the idle sway and
    // freezes the liquid ripples.
    const query =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : undefined;
    let reducedMotion = query?.matches ?? false;
    if (query) {
      const onChange = (event: MediaQueryListEvent) => {
        reducedMotion = event.matches;
      };
      query.addEventListener("change", onChange);
      cleanups.push(() => query.removeEventListener("change", onChange));
    }

    if (container) gui = createGui(container, controls);

    const time = clock(nextGpu);
    let previous = time.time;
    let still = 0;
    loop = frameLoop(nextGpu, (currentFrame) => {
      if (disposed) return;
      try {
        const dt = Math.min(Math.max(time.time - previous, 0), 0.05);
        previous = time.time;
        if (!reducedMotion) still = time.time;
        stepMotion(motion, pointer, controls, dt, time.time, !reducedMotion);
        renderChromeBurst(currentFrame, burst, output, controls, motion, still);
      } catch (error) {
        fail(error);
      }
    });
  };

  const ready = initialize().catch((error: unknown) => {
    if (disposed && !failed) return;
    fail(error);
  });

  return { ready, dispose };
}

function createGui(container: HTMLElement, controls: typeof DEFAULT_CONTROLS): GUI {
  const gui = new GUI({ title: "Chrome Burst", container, width: 220 });
  Object.assign(gui.domElement.style, {
    position: "absolute",
    top: "16px",
    right: "16px",
    zIndex: "10",
  });
  gui.add(controls, "liquid", 0, 1, 0.01).name("Liquid");
  gui.add(controls, "tilt", 0, 0.8, 0.01).name("Tilt");
  gui.add(controls, "exposure", 0.4, 2, 0.01).name("Exposure");
  gui.add(controls, "contrast", 0.5, 2, 0.01).name("Contrast");
  gui.add(controls, "blur", 0, 4, 0.05).name("Reflection blur");
  gui.add(controls, "dispersion", 0, 0.15, 0.005).name("Dispersion");
  if (container.clientWidth < 640) gui.close();
  return gui;
}
