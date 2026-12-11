import type { Gpu, Target } from "vgpu";
import { frame } from "vgpu";

import {
  DEFAULT_CONTROLS,
  createChromeBurst,
  createMotion,
  renderChromeBurst,
  stepMotion,
} from "./pipeline";

interface ThumbnailOptions {
  readonly warmupFrames?: number;
  readonly dt?: number;
  readonly time?: number;
}

/** A pointer resting up and to the left, so the burst shows its side walls. */
const POINTER: readonly [number, number] = [-0.6, -0.45];

export async function renderThumbnail(
  gpu: Gpu,
  output: Target,
  options: ThumbnailOptions = {}
): Promise<void> {
  const failures: unknown[] = [];

  try {
    const burst = createChromeBurst(gpu);
    const controls = { ...DEFAULT_CONTROLS };
    const motion = createMotion();
    const time = options.time ?? 2;
    // The pose is a closed-form ease, so one long step lands where a live
    // session would after `time` seconds, whatever the warmup count.
    stepMotion(motion, POINTER, controls, time, time, false);
    const frames = Math.max(1, options.warmupFrames ?? 1);
    for (let i = 0; i < frames; i++) {
      frame(gpu, (currentFrame) =>
        renderChromeBurst(currentFrame, burst, output, controls, motion, time)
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
