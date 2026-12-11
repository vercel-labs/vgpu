import type { Effect, Frame, Gpu, Target } from "vgpu";
import { effect, sampler, target } from "vgpu";

import blurWgsl from "./blur.wgsl";
import downsampleWgsl from "./downsample.wgsl";
import fieldWgsl from "./field.wgsl";
import jumpFloodWgsl from "./jump-flood.wgsl";
import marchWgsl from "./march.wgsl";
import maskWgsl from "./mask.wgsl";
import rimWgsl from "./rim.wgsl";
import seedWgsl from "./seed.wgsl";
import studioWgsl from "./studio.wgsl";

const FIELD_SIZE = 1024;
const ENV_SIZE: readonly [number, number] = [1024, 512];
const ENV_LEVELS = 7;

/** Per-second rate of the exponential ease toward the pointer. */
const TILT_EASE = 4;
/** Vertical tilt as a fraction of horizontal; the burst is wider than it is deep. */
const TILT_LEAN = 0.7;
/** Idle sway as a fraction of the full tilt, so touch screens still see motion. */
const TILT_SWAY = 0.15;

/** Shape and studio constants of the burst. */
const LOOK = {
  scale: 0.9,
  depth: 0.09,
  thickness: 0.04,
  bevel: 0.4,
  envTilt: -0.22,
  blur: { fine: 4, body: 16 },
  studio: {
    horizon: 0.05,
    horizonDark: 0.85,
    floorLevel: 0.43,
    strip: 1.6,
    stripWidth: 0.1,
    accentStrip: 1,
    sky: [0.3, 0.34, 0.42],
    accent: [0.56, 0.68, 1],
  },
} as const;

export interface ChromeControls {
  /** 0 is still polished chrome; 1 ripples the faces and adds coloured lights. */
  liquid: number;
  /** Max turn toward the pointer, in radians. */
  tilt: number;
  exposure: number;
  contrast: number;
  /** Extra reflection blur, in environment mip levels. */
  blur: number;
  /** Per-channel normal split for the chromatic fringe on highlights. */
  dispersion: number;
}

export const DEFAULT_CONTROLS: ChromeControls = {
  liquid: 0,
  tilt: 0.35,
  exposure: 0.9,
  contrast: 1.1,
  blur: 0.6,
  dispersion: 0.04,
};

export interface Motion {
  yaw: number;
  lean: number;
  pointerX: number;
  pointerY: number;
}

export function createMotion(): Motion {
  return { yaw: 0, lean: 0, pointerX: 0, pointerY: 0 };
}

/**
 * Eases the pose toward `target` (pointer in -1..1, y down) by `dt` seconds.
 * `sway` adds a slow idle drift at `time` seconds.
 */
export function stepMotion(
  motion: Motion,
  target: readonly [number, number],
  controls: ChromeControls,
  dt: number,
  time: number,
  sway: boolean
): void {
  const ease = 1 - Math.exp(-(TILT_EASE + controls.liquid * 2) * dt);
  const swayX = sway ? Math.sin(time * 0.35) * TILT_SWAY : 0;
  const swayY = sway ? Math.sin(time * 0.27 + 1.3) * TILT_SWAY : 0;
  const horizontalTilt = controls.tilt * (1 - controls.liquid * 0.4);
  motion.yaw += ((target[0] + swayX) * horizontalTilt - motion.yaw) * ease;
  motion.lean += ((target[1] + swayY) * controls.tilt * TILT_LEAN - motion.lean) * ease;
  const reflectionTravel = 0.4 - controls.liquid * 0.1;
  motion.pointerX += (target[0] * reflectionTravel - motion.pointerX) * ease;
  motion.pointerY += (target[1] * reflectionTravel - motion.pointerY) * ease;
}

export interface ChromeBurst {
  readonly march: Effect;
}

/**
 * Builds every resource the burst reads: the mask, its distance/height field
 * and rim directions, and the pre-blurred studio chain. All of it is drawn
 * once here; each frame afterwards is one fullscreen march.
 */
export function createChromeBurst(gpu: Gpu): ChromeBurst {
  const linear = sampler(gpu, {
    minFilter: "linear",
    magFilter: "linear",
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge",
  });
  const wrap = sampler(gpu, {
    minFilter: "linear",
    magFilter: "linear",
    addressModeU: "repeat",
    addressModeV: "clamp-to-edge",
  });

  const field = buildField(gpu);
  const environment = buildEnvironment(gpu, wrap);
  const envBindings: Record<string, Target> = {};
  environment.forEach((level, i) => {
    envBindings[`env${i}`] = level;
  });

  const march = effect(gpu, marchWgsl, { label: "chrome-burst-march" });
  march.set({
    field: field.field,
    rimDir: field.rimDir,
    samp: linear,
    envSamp: wrap,
    ...envBindings,
  });
  return { march };
}

export function renderChromeBurst(
  currentFrame: Frame,
  burst: ChromeBurst,
  output: Target,
  controls: ChromeControls,
  motion: Motion,
  time: number
): void {
  const [width, height] = output.size;
  burst.march.set({
    params: {
      liquid: controls.liquid,
      time,
      aspect: width / Math.max(1, height),
      pixel: 1 / Math.max(1, Math.min(width, height)),
      scale: LOOK.scale,
      yaw: motion.yaw,
      lean: motion.lean,
      depth: LOOK.depth,
      thickness: LOOK.thickness,
      envAngle: controls.liquid * Math.sin(time * 0.18) * 0.18,
      envTilt: LOOK.envTilt,
      pointer: [motion.pointerX * 0.9, motion.pointerY * 0.6],
      exposure: controls.exposure,
      dispersion: controls.dispersion,
      blur: controls.blur,
      contrast: controls.contrast,
    },
  });
  currentFrame.pass(output, (pass) => pass.draw(burst.march));
}

function buildField(gpu: Gpu) {
  const make = (format: GPUTextureFormat) =>
    target(gpu, { size: [FIELD_SIZE, FIELD_SIZE], format });

  const mask = make("rgba8unorm");
  effect(gpu, maskWgsl).draw(mask);

  const blur = (src: Target, sigma: number) => {
    const horizontal = make("r32float");
    const vertical = make("r32float");
    effect(gpu, blurWgsl, { set: { params: { dir: [1, 0], sigma }, src } }).draw(horizontal);
    effect(gpu, blurWgsl, { set: { params: { dir: [0, 1], sigma }, src: horizontal } }).draw(vertical);
    return vertical;
  };
  // A slight edge blur rounds the mask's pixel stair-steps before the field
  // takes its sub-texel isoline from it.
  const edge = blur(mask, 1.8);
  const fine = blur(edge, LOOK.blur.fine);
  const body = blur(edge, LOOK.blur.body);

  // Jump flood: halve the step from FIELD_SIZE / 2 down to 1, then one more
  // pass at 1 to clean up the last few errors.
  const seeds = [make("rg32float"), make("rg32float")];
  effect(gpu, seedWgsl, { set: { edge } }).draw(seeds[0]);
  const steps: number[] = [];
  for (let step = FIELD_SIZE / 2; step >= 1; step /= 2) steps.push(step);
  steps.push(1);
  steps.forEach((step, i) => {
    effect(gpu, jumpFloodWgsl, {
      set: { params: { step }, src: seeds[i % 2] },
    }).draw(seeds[(i + 1) % 2]);
  });

  const field = target(gpu, {
    size: [FIELD_SIZE, FIELD_SIZE],
    format: "rgba16float",
    label: "chrome-burst-field",
  });
  effect(gpu, fieldWgsl, {
    set: {
      params: { bevel: LOOK.bevel },
      seeds: seeds[steps.length % 2],
      edge,
      fine,
      body,
      soft: blur(mask, 3.5),
    },
  }).draw(field);

  const rimDir = target(gpu, {
    size: [FIELD_SIZE, FIELD_SIZE],
    format: "rg16float",
    label: "chrome-burst-rim",
  });
  effect(gpu, rimWgsl, { set: { src: fine } }).draw(rimDir);
  return { field, rimDir };
}

function buildEnvironment(gpu: Gpu, wrap: GPUSampler): Target[] {
  const chain: Target[] = [];
  for (let i = 0; i < ENV_LEVELS; i++) {
    const level = target(gpu, {
      size: [ENV_SIZE[0] >> i, ENV_SIZE[1] >> i],
      format: "rgba16float",
      label: `chrome-burst-env-${i}`,
    });
    if (i === 0) {
      effect(gpu, studioWgsl, { set: { params: LOOK.studio } }).draw(level);
    } else {
      effect(gpu, downsampleWgsl, { set: { src: chain[i - 1], samp: wrap } }).draw(level);
    }
    chain.push(level);
  }
  return chain;
}
