// GPU resources and the per-frame chain shared by the browser renderer and the
// thumbnail. Three passes in one frame:
//   field     → rgba16float, one texel per canvas CSS px: height + material
//   occlusion → rg16float, same size: soft lamp shadow + ambient occlusion
//   shade     → the output at device resolution: normals, lamp, sky, glow
// The surfaces live in a storage buffer the field pass loops over; everything
// that changes per frame for the whole canvas is a uniform. DOM-free.

import { effect, sampler, storage, target, type Frame, type Gpu, type StorageBuffer, type Surface, type Target } from 'vgpu';

import { MAX_SURFACES, SURFACE_BYTES } from './surfaces';
import fieldWgsl from './field.wgsl';
import occlusionWgsl from './occlusion.wgsl';
import shadeWgsl from './shade.wgsl';

type Output = Surface | Target;
type Size = readonly [number, number];
type Vec2 = readonly [number, number];
type Vec3 = readonly [number, number, number];

const CLEAR = [0, 0, 0, 0] as const;
/** Radius of the lamp in CSS px: it is a soft box, so its shadows have wide penumbras. */
const LAMP_RADIUS = 70;

export interface SceneInput {
  /** Packed records from `packSurfaces`. */
  readonly surfaces: Float32Array<ArrayBuffer>;
  readonly count: number;
  /** Lamp position in canvas CSS px; z is its height above the tabletop. */
  readonly lamp: Vec3;
  /** Linear lamp colour, brightest channel 1. */
  readonly color: Vec3;
  readonly power: number;
  /** Scene exposure before tone mapping. */
  readonly exposure: number;
  /** Extrusion multiplier for every surface. */
  readonly depth: number;
  readonly shadows: boolean;
  readonly occlusion: boolean;
  readonly gloss: boolean;
  /** Content-space position of the canvas's top-left corner in CSS px. */
  readonly origin: Vec2;
}

export interface Pipeline {
  /** `size` is the output in device px; the field and occlusion passes run at `size / dpr`. */
  resize(size: Size, dpr: number): void;
  update(input: SceneInput): void;
  encode(currentFrame: Frame, output: Output): void;
  prewarm(output: Output): Promise<void>;
}

export function cssSize(size: Size, dpr: number): [number, number] {
  const ratio = Math.max(dpr, 1e-3);
  return [Math.max(1, Math.round(size[0] / ratio)), Math.max(1, Math.round(size[1] / ratio))];
}

export function createPipeline(gpu: Gpu, size: Size, dpr: number): Pipeline {
  let ratio = dpr;
  let css = cssSize(size, dpr);

  const surfaces: StorageBuffer = storage(gpu, MAX_SURFACES * SURFACE_BYTES, 'read');
  const field = target(gpu, { size: css, format: 'rgba16float', label: 'physical-ui-field' });
  const lighting = target(gpu, { size: css, format: 'rg16float', label: 'physical-ui-occlusion' });
  const samp = sampler(gpu, {
    minFilter: 'linear',
    magFilter: 'linear',
    addressModeU: 'clamp-to-edge',
    addressModeV: 'clamp-to-edge',
  });

  const effects = {
    field: effect(gpu, fieldWgsl, {
      label: 'physical-ui-field',
      set: { surfaces, scene: { size: css, count: 0, depth: 1 } },
    }),
    occlusion: effect(gpu, occlusionWgsl, {
      label: 'physical-ui-occlusion',
      set: {
        field,
        samp,
        light: { position: [css[0] / 2, 0, 400], radius: LAMP_RADIUS, size: css, origin: [0, 0], shadows: 1, occlusion: 1 },
      },
    }),
    shade: effect(gpu, shadeWgsl, {
      label: 'physical-ui-shade',
      set: {
        field,
        lighting,
        samp,
        shade: {
          lamp: [css[0] / 2, 0, 400],
          power: 1,
          color: [1, 1, 1],
          gloss: 1,
          size: css,
          origin: [0, 0],
          dpr,
          exposure: 1,
        },
      },
    }),
  };

  return {
    resize(nextSize, nextDpr) {
      ratio = nextDpr;
      css = cssSize(nextSize, nextDpr);
      // The effects bind the Target objects, so resized attachments follow.
      field.resize(css);
      lighting.resize(css);
    },
    update(input) {
      surfaces.write(input.surfaces);
      effects.field.set({ scene: { size: css, count: input.count, depth: input.depth } });
      effects.occlusion.set({
        light: {
          position: input.lamp,
          // Higher lamps cast shorter, softer-looking shadows; keep the penumbra steady.
          radius: LAMP_RADIUS,
          size: css,
          origin: input.origin,
          shadows: input.shadows ? 1 : 0,
          occlusion: input.occlusion ? 1 : 0,
        },
      });
      effects.shade.set({
        shade: {
          lamp: input.lamp,
          power: input.power,
          color: input.color,
          gloss: input.gloss ? 1 : 0,
          size: css,
          origin: input.origin,
          dpr: ratio,
          exposure: input.exposure,
        },
      });
    },
    encode(currentFrame, output) {
      currentFrame.pass({ target: field, clear: CLEAR }, effects.field);
      currentFrame.pass({ target: lighting, clear: CLEAR }, effects.occlusion);
      currentFrame.pass({ target: output, clear: [0, 0, 0, 1] }, effects.shade);
    },
    async prewarm(output) {
      await Promise.all([
        effects.field.compile(field),
        effects.occlusion.compile(lighting),
        effects.shade.compile({ colors: [output.format] }),
      ]);
    },
  };
}
