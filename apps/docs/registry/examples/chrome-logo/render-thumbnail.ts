import { readFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";

import { PNG } from "pngjs";
import type { Gpu, Target } from "vgpu";
import { frame } from "vgpu";

import {
  DEFAULT_CONTROLS,
  REVEAL_SECONDS,
  createChromeLogo,
  createMotion,
  renderChromeLogo,
  revealProgress,
  stepMotion,
  uploadHdriPixels,
} from "./pipeline";

interface ThumbnailOptions {
  readonly warmupFrames?: number;
  readonly dt?: number;
  readonly time?: number;
  readonly publicAssetsRoot?: string;
}

/** A pointer resting up and to the left of the logo. */
const POINTER: readonly [number, number] = [-0.7, -0.6];

export async function renderThumbnail(
  gpu: Gpu,
  output: Target,
  options: ThumbnailOptions = {}
): Promise<void> {
  const failures: unknown[] = [];

  try {
    const root = options.publicAssetsRoot;
    if (!root || !isAbsolute(root)) {
      throw new Error("chrome-logo renderThumbnail needs options.publicAssetsRoot (absolute apps/docs/public).");
    }
    const png = PNG.sync.read(await readFile(join(root, "examples", "chrome-logo", "studio-small-08.rgbe.png")));
    const hdri = uploadHdriPixels(gpu, { width: png.width, height: png.height, data: png.data });
    const burst = createChromeLogo(gpu, hdri);
    const controls = { ...DEFAULT_CONTROLS };
    const motion = createMotion();
    // After the reveal, at rest toward the pointer. The pose is a closed-form
    // ease, so one long step lands where a live session would.
    const time = Math.max(options.time ?? 3, REVEAL_SECONDS);
    stepMotion(motion, POINTER, controls, time, time, false);
    const frames = Math.max(1, options.warmupFrames ?? 1);
    for (let i = 0; i < frames; i++) {
      frame(gpu, (currentFrame) =>
        renderChromeLogo(currentFrame, burst, output, {
          controls,
          motion,
          time,
          reveal: revealProgress(time),
        })
      );
    }
  } catch (error) {
    failures.push(error);
  }

  for (const result of await Promise.allSettled([
    Promise.resolve().then(() => gpu.gpu.queue.onSubmittedWorkDone()),
    Promise.resolve().then(() => gpu.settled()),
  ])) {
    if (result.status === "rejected") failures.push(result.reason);
  }

  if (failures.length) throw failures[0];
}
