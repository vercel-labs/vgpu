import GUI from "lil-gui";
import { clock, frameLoop, init, surface, type Gpu } from "vgpu";

import {
  DEFAULT_CONTROLS,
  STUDIO_HDRI_URL,
  createChromeLogo,
  createHdriTexture,
  createMotion,
  renderChromeLogo,
  revealProgress,
  stepMotion,
  type ChromeControls,
} from "./pipeline";

export interface RendererOptions {
  readonly canvas: HTMLCanvasElement;
  /** Hosts the lil-gui panel and receives pointer input; defaults to the canvas parent. */
  readonly container?: HTMLElement;
}

/** Fraction of the short side the logo covers; matches FRAME in pipeline.ts. */
const LOGO_SPAN = 1 / 1.6;

export function createRenderer({ canvas, container = canvas.parentElement ?? undefined }: RendererOptions) {
  let disposed = false;
  let failed = false;
  let gpu: Gpu | undefined;
  let loop: { stop(): void } | undefined;
  let gui: GUI | undefined;
  const cleanups: (() => void)[] = [];
  const abort = new AbortController();

  const controls: ChromeControls = { ...DEFAULT_CONTROLS };
  const motion = createMotion();
  const pointer: [number, number] = [0, 0];
  let elapsed = 0;

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    abort.abort();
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
    // The HDRI downloads while the device initializes.
    const hdriImage = loadHdri(abort.signal);
    hdriImage.catch(() => undefined);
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

    const bitmap = await hdriImage;
    if (disposed) {
      bitmap.close();
      return;
    }
    const hdri = createHdriTexture(nextGpu, bitmap.width, bitmap.height);
    nextGpu.gpu.queue.copyExternalImageToTexture(
      { source: bitmap },
      { texture: hdri, premultipliedAlpha: false },
      [bitmap.width, bitmap.height]
    );
    bitmap.close();

    const output = surface(nextGpu, canvas, { dpr: [1, 2] });
    const burst = createChromeLogo(nextGpu, hdri);
    await burst.march.compile({ colors: [output.format] });
    await nextGpu.settled();
    if (disposed) return;
    hdri.destroy();

    // Like the site, the logo turns toward the pointer, measured from its own
    // centre and softened with tanh; touch input is ignored.
    const host = container ?? canvas;
    listen(host, "pointermove", (event) => {
      if (event.pointerType === "touch") return;
      const rect = host.getBoundingClientRect();
      const span = Math.max(1, Math.min(rect.width, rect.height) * LOGO_SPAN * 0.85);
      pointer[0] = Math.tanh((event.clientX - rect.left - rect.width / 2) / span);
      pointer[1] = Math.tanh((event.clientY - rect.top - rect.height / 2) / span);
    });
    listen(host, "pointerleave", () => {
      pointer[0] = 0;
      pointer[1] = 0;
    });

    // Reduced motion shows the finished chrome straight away, without the
    // idle sway or the liquid ripples.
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

    if (container) {
      gui = createGui(container, controls, () => {
        elapsed = 0;
      });
    }

    const time = clock(nextGpu);
    let previous = time.time;
    loop = frameLoop(nextGpu, (currentFrame) => {
      if (disposed) return;
      try {
        const dt = Math.min(Math.max(time.time - previous, 0), 0.05);
        previous = time.time;
        if (!reducedMotion) elapsed += dt;
        stepMotion(motion, pointer, controls, dt, elapsed, !reducedMotion);
        renderChromeLogo(currentFrame, burst, output, {
          controls,
          motion,
          time: elapsed,
          reveal: reducedMotion ? 1 : revealProgress(elapsed),
        });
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

/** Raw channel values: the HDRI stores its exponent in alpha. */
async function loadHdri(signal: AbortSignal): Promise<ImageBitmap> {
  const response = await fetch(STUDIO_HDRI_URL, { signal });
  if (!response.ok) throw new Error(`Failed to load ${STUDIO_HDRI_URL}: HTTP ${response.status}`);
  return createImageBitmap(await response.blob(), {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
}

function createGui(container: HTMLElement, controls: ChromeControls, replay: () => void): GUI {
  const gui = new GUI({ title: "Chrome Logo", container, width: 220 });
  Object.assign(gui.domElement.style, {
    position: "absolute",
    top: "16px",
    right: "16px",
    zIndex: "10",
  });
  gui.add({ replay }, "replay").name("Replay reveal");
  gui.add(controls, "dark").name("Dark page");
  gui.add(controls, "tilt", 0, 0.6, 0.01).name("Tilt");
  gui.add(controls, "exposure", 0.4, 2, 0.01).name("Exposure");
  gui.add(controls, "contrast", 0.5, 2, 0.01).name("Contrast");
  gui.add(controls, "blur", 0, 4, 0.05).name("Reflection blur");
  gui.add(controls, "dispersion", 0, 0.15, 0.005).name("Dispersion");
  if (container.clientWidth < 640) gui.close();
  return gui;
}
