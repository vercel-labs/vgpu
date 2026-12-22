import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { decode as decodeJpeg } from "jpeg-js";
import type { Gpu, Target } from "vgpu";
import { frame, texture } from "vgpu";

import { EARTH_TUNING, posterOrbit } from "./planet";
import {
  bakeMaps,
  createMaps,
  createScene,
  createTargets,
  destroyMaps,
  destroyScene,
  destroyTargets,
  prewarm,
  render,
  setFrameUniforms,
  setStaticBindings,
} from "./renderer";

interface ThumbnailOptions {
  readonly warmupFrames?: number;
  readonly time?: number;
  readonly dt?: number;
  /** Absolute path to apps/docs/public; the photo maps live under examples/earth. */
  readonly publicAssetsRoot?: string;
}

/** Decodes a JPEG into an sRGB texture; returns undefined when the file is missing. */
export async function loadThumbnailPhoto(
  gpu: Gpu,
  file: string,
  label: string
): Promise<ReturnType<typeof texture> | undefined> {
  let bytes: Buffer;
  try {
    bytes = await readFile(file);
  } catch {
    return undefined;
  }
  const image = decodeJpeg(new Uint8Array(bytes), { useTArray: true });
  const width = image.width;
  const height = image.height;
  const photo = texture(gpu, {
    kind: "2d",
    size: [width, height],
    format: "rgba8unorm-srgb",
    usage: ["texture_binding", "copy_dst"],
    label,
  });
  gpu.gpu.queue.writeTexture(
    { texture: photo.gpu },
    Uint8Array.from(image.data),
    { bytesPerRow: width * 4, rowsPerImage: height },
    { width, height }
  );
  return photo;
}

export async function renderThumbnail(
  gpu: Gpu,
  output: Target,
  opts: ThumbnailOptions = {}
): Promise<void> {
  let maps: ReturnType<typeof createMaps> | undefined;
  let scene: ReturnType<typeof createScene> | undefined;
  let targets: ReturnType<typeof createTargets> | undefined;
  const photos: ReturnType<typeof texture>[] = [];
  let failed = false;
  try {
    const currentMaps = createMaps(gpu);
    maps = currentMaps;
    const currentScene = createScene(gpu);
    scene = currentScene;
    const currentTargets = createTargets(gpu, output.size);
    targets = currentTargets;
    setStaticBindings(currentScene, currentMaps, currentTargets);
    await Promise.all([
      bakeMaps(gpu, currentMaps),
      prewarm(currentScene, currentTargets, output),
    ]);
    // Render with the same photo maps the live example loads.
    const assetRoot = opts.publicAssetsRoot
      ? join(opts.publicAssetsRoot, "examples", "earth")
      : undefined;
    const [dayTex, nightTex] = assetRoot
      ? await Promise.all([
          loadThumbnailPhoto(gpu, join(assetRoot, "day.jpg"), "earth-day-thumb"),
          loadThumbnailPhoto(gpu, join(assetRoot, "night.jpg"), "earth-night-thumb"),
        ]).then((photos) => photos)
      : [undefined, undefined];
    let dayMapMix = 0;
    let nightMapMix = 0;
    if (dayTex) {
      photos.push(dayTex);
      currentScene.earth.set({ dayMap: dayTex });
      dayMapMix = 1;
    }
    if (nightTex) {
      photos.push(nightTex);
      currentScene.earth.set({ nightMap: nightTex });
      nightMapMix = 1;
    }
    const { sunDegrees, yearDegrees } = EARTH_TUNING.poster;
    const posterView = posterOrbit();
    const dt = opts.dt ?? 1 / 60;
    let time = opts.time ?? 0;
    for (let i = 0; i < Math.max(1, opts.warmupFrames ?? 1); i++) {
      setFrameUniforms(
        currentScene,
        output,
        posterView,
        sunDegrees,
        yearDegrees,
        time,
        dayMapMix,
        nightMapMix
      );
      frame(gpu, (currentFrame) =>
        render(currentFrame, currentScene, currentTargets, output)
      );
      time += dt;
    }
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    await Promise.allSettled([
      Promise.resolve().then(() => gpu.gpu.queue.onSubmittedWorkDone()),
      Promise.resolve().then(() => gpu.settled()),
    ]);
    let cleanupError: unknown;
    let cleanupFailed = false;
    for (const cleanup of [
      () => targets && destroyTargets(targets),
      () => scene && destroyScene(scene),
      () => maps && destroyMaps(maps),
      ...photos.map((photo) => () => photo.gpu.destroy()),
    ]) {
      try {
        cleanup();
      } catch (error) {
        if (!cleanupFailed) cleanupError = error;
        cleanupFailed = true;
      }
    }
    if (!failed && cleanupFailed) throw cleanupError;
  }
}
