/**
 * The live page of `realistic-ocean` (`../page.tsx`): the picture of `createRealisticOcean` in the
 * page's canvas, a camera that looks around when dragged and rises or sinks on the wheel, and a small
 * panel for the sun, the wind, the cloud coverage and the exposure. Not installed with the item.
 *
 * Open the page with `?measure` to time it: before the loop starts, 120 frames are each encoded,
 * submitted and awaited (`gpu.settled()`, as `demo/render.ts` does headless); the median is logged and
 * written to `document.documentElement.dataset.realisticOceanFrameMs`.
 */
import GUI from 'lil-gui';
import { clock, frame, frameLoop, init, surface, type Frame, type Gpu } from 'vgpu';

import { createRealisticOcean } from '../realistic-ocean';

type Vec3 = [number, number, number];

/** What the panel and the pointer change. Angles in degrees; azimuths from -z towards +x. */
export interface LiveOceanState {
  sunElevation: number;
  sunAzimuth: number;
  windSpeed: number;
  cloudCoverage: number;
  exposure: number;
  yaw: number;
  pitch: number;
  height: number;
}

/** The first view: the committed preview's (sun 5 degrees up, camera 3 m up, 9 degrees to its side). */
export const LIVE_OCEAN_INITIAL: LiveOceanState = {
  sunElevation: 5,
  sunAzimuth: 0,
  windSpeed: 12,
  cloudCoverage: 0.5,
  exposure: 3,
  yaw: 9,
  pitch: -3,
  height: 3,
};

/** Longest step given to the foam, seconds: a tab in the background must not jump it. */
const MAX_DELTA = 0.1;
const MIN_HEIGHT = 2;
const MAX_HEIGHT = 80;
const MEASURE_WARMUP = 10;
const MEASURE_FRAMES = 120;

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Unit vector at `elevation` above the horizon and `azimuth` from -z towards +x. */
export function liveOceanDirection(elevation: number, azimuth: number): Vec3 {
  const e = radians(elevation);
  const a = radians(azimuth);
  return [Math.cos(e) * Math.sin(a), Math.sin(e), -Math.cos(e) * Math.cos(a)];
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

export interface LiveOcean {
  readonly ready: Promise<void>;
  dispose(): void;
}

export function createLiveOcean(canvas: HTMLCanvasElement): LiveOcean {
  const state: LiveOceanState = { ...LIVE_OCEAN_INITIAL };
  let disposed = false;
  let gpu: Gpu | undefined;
  const cleanups: (() => void)[] = [];

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
    // Disposing the `Gpu` stops the loop and releases the ocean's resources and the surface.
    gpu?.dispose();
  };

  const installPanel = (apply: () => void) => {
    const parent = canvas.parentElement;
    const gui = new GUI({ title: 'Realistic ocean', container: parent ?? undefined, width: 240 });
    Object.assign(gui.domElement.style, { position: 'absolute', top: '16px', right: '16px', zIndex: '2' });
    gui.domElement.title = 'Drag the canvas to look around, scroll to rise or sink';
    gui.add(state, 'sunElevation', 0, 60, 0.1).name('Sun elevation (°)').onChange(apply);
    gui.add(state, 'sunAzimuth', -180, 180, 1).name('Sun azimuth (°)').onChange(apply);
    gui.add(state, 'windSpeed', 4, 20, 0.1).name('Wind (m/s)').onFinishChange(apply);
    gui.add(state, 'cloudCoverage', 0, 1, 0.01).name('Cloud coverage').onChange(apply);
    gui.add(state, 'exposure', 0.5, 8, 0.05).name('Exposure').onChange(apply);
    cleanups.push(() => gui.destroy());
  };

  const installPointer = () => {
    let dragging: { x: number; y: number; yaw: number; pitch: number } | undefined;
    const onDown = (event: PointerEvent) => {
      dragging = { x: event.clientX, y: event.clientY, yaw: state.yaw, pitch: state.pitch };
      canvas.setPointerCapture(event.pointerId);
    };
    const onMove = (event: PointerEvent) => {
      if (!dragging) return;
      const scale = 40 / Math.max(1, canvas.clientHeight);
      state.yaw = dragging.yaw - (event.clientX - dragging.x) * scale;
      state.pitch = Math.max(-60, Math.min(60, dragging.pitch + (event.clientY - dragging.y) * scale));
    };
    const onUp = () => {
      dragging = undefined;
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      state.height = Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, state.height * Math.exp(event.deltaY * 0.001)));
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    cleanups.push(() => {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
    });
  };

  const camera = () => {
    const look = liveOceanDirection(state.pitch, state.yaw);
    return {
      position: [0, state.height, 0] as Vec3,
      target: [look[0] * 100, state.height + look[1] * 100, look[2] * 100] as Vec3,
    };
  };

  const initialize = async () => {
    const nextGpu = await init();
    gpu = nextGpu;
    if (disposed) {
      nextGpu.dispose();
      return;
    }
    void nextGpu.lost.then((info) => {
      if (!disposed) throw new Error(`realistic-ocean page: the GPU device was lost (${info.reason}): ${info.message}`);
    });
    // One device pixel per CSS pixel: the scene is fill-rate bound, and 2x would draw four times the pixels.
    const output = surface(nextGpu, canvas, { dpr: 1 });
    const ocean = await createRealisticOcean(nextGpu, {
      size: output.size,
      sunDirection: liveOceanDirection(state.sunElevation, state.sunAzimuth),
      windSpeed: state.windSpeed,
      cloudCoverage: state.cloudCoverage,
      exposure: state.exposure,
    });
    if (disposed) return;

    let windSpeed = state.windSpeed;
    const apply = () => {
      ocean.set({
        sunDirection: liveOceanDirection(state.sunElevation, state.sunAzimuth),
        cloudCoverage: state.cloudCoverage,
        exposure: state.exposure,
        // A new wind recomputes the spectrum and clears the foam: only when it changed.
        ...(state.windSpeed !== windSpeed ? { windSpeed: state.windSpeed } : {}),
      });
      windSpeed = state.windSpeed;
    };
    installPanel(apply);
    installPointer();

    let time = 0;
    const encode = (current: Frame, delta: number) => {
      if (output.size[0] !== 0 && output.size[1] !== 0) ocean.resize(output.size);
      time += delta;
      ocean.encode(current, { time, deltaSeconds: delta, camera: camera() }, output);
    };

    if (new URLSearchParams(window.location.search).has('measure')) {
      const timings: number[] = [];
      for (let index = 0; index < MEASURE_WARMUP + MEASURE_FRAMES && !disposed; index++) {
        const start = performance.now();
        frame(nextGpu, (current) => encode(current, index === 0 ? 0 : 1 / 60));
        await nextGpu.settled();
        if (index >= MEASURE_WARMUP) timings.push(performance.now() - start);
      }
      const ms = median(timings);
      document.documentElement.dataset.realisticOceanFrameMs = ms.toFixed(3);
      console.info(`realistic-ocean: median frame ms ${ms.toFixed(3)} at ${output.size[0]} x ${output.size[1]}`);
    }
    if (disposed) return;

    const ticks = clock(nextGpu);
    let first = time === 0;
    frameLoop(nextGpu, (current) => {
      if (disposed) return;
      const delta = first ? 0 : Math.min(ticks.deltaTime, MAX_DELTA);
      first = false;
      encode(current, delta);
    });
  };

  const ready = initialize().catch((error: unknown) => {
    if (disposed) return;
    dispose();
    throw error;
  });
  return { ready, dispose };
}
