import type { Effect, Frame, Gpu, Target } from "vgpu";
import { effect, sampler, target } from "vgpu";

import blurWgsl from "./blur.wgsl";
import decodeRgbeWgsl from "./decode-rgbe.wgsl";
import downsampleWgsl from "./downsample.wgsl";
import fieldWgsl from "./field.wgsl";
import jumpFloodWgsl from "./jump-flood.wgsl";
import marchWgsl from "./march.wgsl";
import maskWgsl from "./mask.wgsl";
import rimWgsl from "./rim.wgsl";
import seedWgsl from "./seed.wgsl";

/** The studio HDRI: Radiance RGBE packed into an RGBA PNG, alpha = shared exponent. */
export const STUDIO_HDRI_URL = "/examples/chrome-logo/studio-small-08.rgbe.png";

const FIELD_SIZE = 1024;
const ENV_SIZE: readonly [number, number] = [1024, 512];
const ENV_LEVELS = 7;

/** The flat logo turns to chrome over this many seconds after load. */
export const REVEAL_SECONDS = 1.4;
/** Per-second rate of the exponential ease toward the pointer (plus 2 in liquid mode). */
const TILT_EASE = 4;
/** Vertical tilt as a fraction of horizontal; the logo is wider than it is deep. */
const TILT_LEAN = 0.7;
/** Idle sway as a fraction of the full tilt, so touch screens still see motion. */
const TILT_SWAY = 0.15;
/** The short side of the canvas spans this many logo widths. */
const FRAME = 1.6;

/** Shape constants of the slab. */
const LOOK = {
  depth: 0.09,
  thickness: 0.04,
  bevel: 0.4,
  envTilt: -0.22,
  blur: { fine: 4, body: 16 },
} as const;

export interface ChromeControls {
  /** Max turn toward the pointer, in radians. */
  tilt: number;
  exposure: number;
  contrast: number;
  /** Extra reflection blur, in environment mip levels. */
  blur: number;
  /** Per-channel normal split for the chromatic fringe on highlights. */
  dispersion: number;
  /** Dark page: black backdrop and light flat ink before the reveal. */
  dark: boolean;
}

/** The hero settings of the logo on vercel.com/x. */
export const DEFAULT_CONTROLS: ChromeControls = {
  tilt: 0.11,
  exposure: 1.15,
  contrast: 1,
  blur: 0.35,
  dispersion: 0.045,
  dark: false,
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
  // The logo runs in liquid mode, which eases a little faster and turns 60%
  // as far horizontally as it leans.
  const ease = 1 - Math.exp(-(TILT_EASE + 2) * dt);
  const swayX = sway ? Math.sin(time * 0.35) * TILT_SWAY : 0;
  const swayY = sway ? Math.sin(time * 0.27 + 1.3) * TILT_SWAY : 0;
  motion.yaw += ((target[0] + swayX) * controls.tilt * 0.6 - motion.yaw) * ease;
  motion.lean += ((target[1] + swayY) * controls.tilt * TILT_LEAN - motion.lean) * ease;
  const reflectionTravel = 0.3;
  motion.pointerX += (target[0] * reflectionTravel - motion.pointerX) * ease;
  motion.pointerY += (target[1] * reflectionTravel - motion.pointerY) * ease;
}

/** Smoothstep progress of the reveal `elapsed` seconds after it starts. */
export function revealProgress(elapsed: number): number {
  const t = Math.min(1, Math.max(0, elapsed / REVEAL_SECONDS));
  return t * t * (3 - 2 * t);
}

/** Raw RGBA bytes of the packed HDRI, as decoded from its PNG. */
export interface HdriPixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array | Uint8ClampedArray;
}

// COPY_DST | TEXTURE_BINDING | RENDER_ATTACHMENT (copyExternalImageToTexture needs all three).
const UPLOAD_USAGE = 0x02 | 0x04 | 0x10;

/** Creates the texture the packed HDRI is uploaded into, byte for byte. */
export function createHdriTexture(gpu: Gpu, width: number, height: number): GPUTexture {
  return gpu.gpu.createTexture({
    label: "chrome-logo-hdri",
    size: [width, height],
    format: "rgba8unorm",
    usage: UPLOAD_USAGE,
  });
}

/** Uploads decoded HDRI bytes (Node thumbnail path; the browser copies an ImageBitmap). */
export function uploadHdriPixels(gpu: Gpu, pixels: HdriPixels): GPUTexture {
  const texture = createHdriTexture(gpu, pixels.width, pixels.height);
  gpu.gpu.queue.writeTexture(
    { texture },
    // A fresh copy, so the upload never sees a shared or offset buffer.
    new Uint8Array(pixels.data),
    { bytesPerRow: pixels.width * 4, rowsPerImage: pixels.height },
    [pixels.width, pixels.height]
  );
  return texture;
}

export interface ChromeLogo {
  readonly march: Effect;
}

/**
 * Builds every resource the logo reads: the mask, its distance/height field
 * and rim directions, and the pre-blurred studio chain decoded from `hdri`.
 * All of it is drawn once here; each frame afterwards is one fullscreen march.
 * The packed HDRI is only read by these one-time passes, so the caller may
 * destroy it once the GPU has settled.
 */
export function createChromeLogo(gpu: Gpu, hdri: GPUTexture): ChromeLogo {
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
  const environment = buildEnvironment(gpu, wrap, hdri);
  const envBindings: Record<string, Target> = {};
  environment.forEach((level, i) => {
    envBindings[`env${i}`] = level;
  });

  const march = effect(gpu, marchWgsl, { label: "chrome-logo-march" });
  march.set({
    field: field.field,
    rimDir: field.rimDir,
    samp: linear,
    envSamp: wrap,
    ...envBindings,
  });
  return { march };
}

export interface ChromeFrame {
  readonly controls: ChromeControls;
  readonly motion: Motion;
  /** Seconds since the logo appeared; drives the liquid ripples and studio drift. */
  readonly time: number;
  /** 0 = flat ink logo, 1 = all chrome. */
  readonly reveal: number;
}

export function renderChromeLogo(
  currentFrame: Frame,
  logo: ChromeLogo,
  output: Target,
  { controls, motion, time, reveal }: ChromeFrame
): void {
  const [width, height] = output.size;
  logo.march.set({
    params: {
      liquid: 1,
      time,
      reveal,
      flatInk: controls.dark ? 0.93 : 0,
      frame: FRAME,
      aspect: width / Math.max(1, height),
      pixel: FRAME / Math.max(1, Math.min(width, height)),
      scale: 1,
      yaw: motion.yaw,
      lean: motion.lean,
      // The slab grows out of the page as the reveal front passes.
      depth: 0.005 + LOOK.depth * reveal,
      thickness: 0.002 + LOOK.thickness * reveal,
      envAngle: Math.sin(time * 0.18) * 0.18,
      envTilt: LOOK.envTilt,
      pointer: [motion.pointerX * 0.9, motion.pointerY * 0.6],
      exposure: controls.exposure,
      dispersion: controls.dispersion,
      blur: controls.blur,
      contrast: controls.contrast,
      backdrop: controls.dark ? [0, 0, 0] : [1, 1, 1],
    },
  });
  currentFrame.pass(output, (pass) => pass.draw(logo.march));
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
    label: "chrome-logo-field",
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
    label: "chrome-logo-rim",
  });
  effect(gpu, rimWgsl, { set: { src: fine } }).draw(rimDir);
  return { field, rimDir };
}

function buildEnvironment(gpu: Gpu, wrap: GPUSampler, hdri: GPUTexture): Target[] {
  const chain: Target[] = [];
  for (let i = 0; i < ENV_LEVELS; i++) {
    const level = target(gpu, {
      size: [ENV_SIZE[0] >> i, ENV_SIZE[1] >> i],
      format: "rgba16float",
      label: `chrome-logo-env-${i}`,
    });
    if (i === 0) {
      effect(gpu, decodeRgbeWgsl, { set: { src: hdri } }).draw(level);
    } else {
      effect(gpu, downsampleWgsl, { set: { src: chain[i - 1], samp: wrap } }).draw(level);
    }
    chain.push(level);
  }
  return chain;
}
