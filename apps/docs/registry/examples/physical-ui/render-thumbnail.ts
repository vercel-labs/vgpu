import type { Gpu, Target } from 'vgpu';
import { frame } from 'vgpu';

import { blackBody, depthScale, lampExposure, lampHeight, lampPower } from './dynamics';
import { createPipeline } from './pipeline';
import { kelvin } from './store';
import { MAX_SURFACES, packSurfaces, SURFACE_FLOATS, type Surface, type SurfaceKind } from './surfaces';

interface Options {
  readonly warmupFrames?: number;
  readonly time?: number;
  readonly dt?: number;
}

type Box = readonly [x: number, y: number, width: number, height: number];

// The Lamp and Presets panels as the browser lays them out in a 1280 × 720
// view, rendered without their text. CSS px measured from the live example
// (capture_preview `rects` on `[data-surface]`); re-measure when
// control-panel.tsx changes its layout.
const LAYOUT: readonly (readonly [SurfaceKind, Box, number, number])[] = [
  ['panel', [372, 80, 536, 347.5], 0, 0],
  ['knob', [438, 178.5, 136, 136], 0.24, 0],
  ['slider', [640, 191, 236, 40], 0.3, 0],
  ['slider', [640, 280.5, 236, 40], 0.78, 0],
  ['switch', [820, 344.5, 56, 30], 1, 1],
  ['panel', [372, 467.5, 536, 184.5], 0, 0],
  ['key', [404, 532, 106, 88], 0, 0],
  ['key', [526, 532, 106, 88], 0, 0],
  ['key', [648, 532, 106, 88], 0, 1],
  ['key', [770, 532, 106, 88], 0, 0],
  ['panel', [372, 692, 536, 324], 0, 0],
];

const LAYOUT_SIZE = [1280, 720] as const;
const LAYOUT_CENTER = [640, 366] as const;
/** Zoom on top of fitting the 1280-wide layout to the target. */
const ZOOM = 1.12;

const LAMP = { temperature: 0.24, height: 0.3, intensity: 0.78 };

export async function renderThumbnail(gpu: Gpu, target: Target, options: Options = {}): Promise<void> {
  try {
    const [width, height] = target.size;
    // Render as a canvas with a device pixel ratio, so every moulded
    // proportion stays in CSS px exactly as in the browser.
    const dpr = (width / LAYOUT_SIZE[0]) * ZOOM;
    const css = [width / dpr, height / dpr] as const;
    const shift = [css[0] / 2 - LAYOUT_CENTER[0], css[1] / 2 - LAYOUT_CENTER[1]] as const;
    const surfaces: Surface[] = LAYOUT.map(([kind, [x, y, w, h], value, active]) => ({
      kind,
      rect: { x: x + shift[0], y: y + shift[1], width: w, height: h },
      state: { hover: 0, press: 0, value, active },
    }));
    const data = new Float32Array(MAX_SURFACES * SURFACE_FLOATS);
    const count = packSurfaces(data, surfaces);

    const pipeline = createPipeline(gpu, target.size, dpr);
    await pipeline.prewarm(target);
    const z = lampHeight(LAMP.height);
    const frames = Math.max(1, options.warmupFrames ?? 3);
    for (let i = 0; i < frames; i++) {
      pipeline.update({
        surfaces: data,
        count,
        // A low, warm lamp off the top right corner rakes long shadows across the panels.
        lamp: [css[0] * 0.9, css[1] * 0.05, z],
        color: blackBody(kelvin(LAMP.temperature)),
        power: lampPower(LAMP.intensity),
        exposure: lampExposure(z),
        depth: depthScale(0.5),
        shadows: true,
        occlusion: true,
        gloss: true,
        origin: [0, 0],
      });
      frame(gpu, (currentFrame) => pipeline.encode(currentFrame, target));
    }
  } finally {
    await Promise.allSettled([
      Promise.resolve().then(() => gpu.gpu.queue.onSubmittedWorkDone()),
      Promise.resolve().then(() => gpu.settled()),
    ]);
  }
}
