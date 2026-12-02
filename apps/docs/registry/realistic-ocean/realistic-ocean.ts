/**
 * Realistic ocean: the five water items of the registry composed into one picture of open sea.
 *
 * One `encode(frame, { time, deltaSeconds, camera }, output)` adds, in order:
 *
 *   fft-ocean        compute pass + bake           the wave field at `time`
 *   ocean-foam       one pass                      whitecaps, faded by `deltaSeconds`
 *   sky-atmosphere   0 to 3 passes                 only when the sun or the camera height changed
 *   HDR pass         sky triangle + water disc     rgba16float + depth32float, reversed z
 *   pyramid-bloom    downsample and upsample chains (`encodeBloom`)
 *   tone map         one pass into `output`        bloom mix, exposure already applied, ACES curve
 *
 * The caller owns the frame: this module never calls `frame()` or `frameLoop()`, never reads the
 * clock and never submits. `time` is in seconds; the foam is the one part with history (see
 * `reset`).
 */
import { draw, effect, sampler, target } from 'vgpu';
import type { Draw, Effect, Frame, Gpu, Surface, Target } from 'vgpu';

import { createFftOcean, fftOceanSurfaceUniform } from '../fft-ocean/fft-ocean';
import type { FftOcean } from '../fft-ocean/fft-ocean';
import { createOceanFoam } from '../ocean-foam/ocean-foam';
import type { OceanFoam } from '../ocean-foam/ocean-foam';
import { oceanShadingUniform } from '../ocean-shading/ocean-shading';
import { createPyramidBloom } from '../pyramid-bloom/pyramid-bloom';
import type { PyramidBloom } from '../pyramid-bloom/pyramid-bloom';
import { createSkyAtmosphere, skyAtmosphereUniform } from '../sky-atmosphere/sky-atmosphere';
import type { SkyAtmosphere } from '../sky-atmosphere/sky-atmosphere';
import skyShader from './passes/sky.wgsl';
import toneMapShader from './passes/tonemap.wgsl';
import waterShader from './passes/water.wgsl';

type Vec3 = readonly [number, number, number];

export interface RealisticOceanCamera {
  /** Eye position, metres, y up; the sea's rest level is y = 0. Keep it above the waves (2 m or more). */
  position: Vec3;
  /** A point the camera looks at. */
  target: Vec3;
  /** Vertical field of view in degrees. Default 40. */
  fov?: number;
}

export interface RealisticOceanOptions {
  /** Size of the output in pixels. */
  size: readonly [number, number];
  /** From the eye towards the sun, y up; normalised for you. */
  sunDirection: Vec3;
  /** Exposure at an illuminance of 1; the picture is exposed for the light of the sun and sky. Default 2.8. */
  exposure?: number;
  /** Wind speed in m/s (fft-ocean). Default 13. */
  windSpeed?: number;
  /** Direction the waves travel towards, [x, z] (fft-ocean). Default [cos 18deg, sin 18deg]. */
  windDirection?: readonly [number, number];
  /** Jacobian below which foam starts (ocean-foam `threshold`). Default 0.87. */
  foamThreshold?: number;
  /** Mix of the bloom into the picture (pyramid-bloom `intensity`). Default 0.03. */
  bloomIntensity?: number;
}

export type RealisticOceanValues = Partial<Omit<RealisticOceanOptions, 'size'>>;

export interface RealisticOceanFrame {
  /** Seconds; the sea for a given time does not depend on earlier calls. */
  time: number;
  /** Seconds since the previous `encode`, for the foam's fade; 0 on the first frame. */
  deltaSeconds: number;
  camera: RealisticOceanCamera;
}

export interface RealisticOcean {
  /** Adds every pass of the picture to `frame`, the last one writing `output`. Once per frame. */
  encode(frame: Frame, values: RealisticOceanFrame, output: Target | Surface): void;
  /** Takes effect at the next `encode`. A new wind clears the foam. */
  set(values: RealisticOceanValues): void;
  /** For a new output size; the next `encode` must get an output of that size. */
  resize(size: readonly [number, number]): void;
  /** Forgets the foam; call it after a jump in `time`. */
  reset(): void;
  /** Frees everything this created. Call it after the last frame that used it was submitted. */
  dispose(): void;
  /** The HDR picture before bloom and tone mapping (rgba16float, exposure applied). */
  readonly hdr: Target;
}

// Parameters chosen for the picture; each differs from an item's default for the reason given.
const DEFAULTS = {
  exposure: 2.8,
  windSpeed: 13,
  foamThreshold: 0.87,
  bloomIntensity: 0.02,
};
/** fft-ocean height and sideways push for the chosen wind. */
const HEIGHT_SCALE = 34;
const CHOPPY_SCALE = 18;
/**
 * ocean-foam: with wind 13 and choppy 18 the Jacobian is below 0.868 on 3 % of the sea and below
 * 0.839 on 1 % (measured at t = 6 s), so foam starts on the steepest 3 % and is full on about 0.7 %.
 */
const FOAM_SOFTNESS = 0.06;
/** The detail copy: 0.1537 times the patch, turned by 61.7 degrees, 0.3 of its foam added. */
const DETAIL_SCALE = 0.1537;
const DETAIL_ANGLE = (61.7 * Math.PI) / 180;
const DETAIL_FOAM = 0.3;
/** Displacement fades out between these distances (metres) from the camera. */
const FADE_START = 250;
const FADE_END = 2500;
/** Half of the water's light is haze at this distance (metres). */
const HAZE_DISTANCE = 12000;
/** Slope variance per copy of the field, for the distant roughness (measured on the default sea). */
const SLOPE_VARIANCE = 0.03;
/** ocean-shading: base roughness, and the crest glow its developer proposes (6 to 8). */
const ROUGHNESS = 0.18;
const CREST_STRENGTH = 7;
const CREST_HEIGHT = 2.5;
/** How far the exposure follows the illuminance (see `realisticOceanExposure`). */
const ADAPTATION = 1 / 3;
const NEAR = 0.1;
const RINGS = 384;
const SEGMENTS = 512;

export async function createRealisticOcean(gpu: Gpu, options: RealisticOceanOptions): Promise<RealisticOcean> {
  let size: readonly [number, number] = [options.size[0], options.size[1]];
  let exposure = options.exposure ?? DEFAULTS.exposure;
  let bloomIntensity = options.bloomIntensity ?? DEFAULTS.bloomIntensity;
  let altitude = -1;

  const ocean: FftOcean = await createFftOcean(gpu, {
    windSpeed: options.windSpeed ?? DEFAULTS.windSpeed,
    ...(options.windDirection ? { windDirection: options.windDirection } : {}),
  });
  const surface = () => fftOceanSurfaceUniform(ocean, { height: HEIGHT_SCALE, choppy: CHOPPY_SCALE });
  const detailSurface = () => ({
    patchSize: ocean.patchSize * DETAIL_SCALE,
    heightScale: HEIGHT_SCALE * DETAIL_SCALE,
    choppyScale: CHOPPY_SCALE * DETAIL_SCALE,
    _pad: 0,
  });
  const foam: OceanFoam = await createOceanFoam(gpu, {
    displacement: ocean.texture,
    patchSize: ocean.patchSize,
    scale: [-CHOPPY_SCALE, HEIGHT_SCALE, -CHOPPY_SCALE],
    threshold: options.foamThreshold ?? DEFAULTS.foamThreshold,
    softness: FOAM_SOFTNESS,
  });
  const sky: SkyAtmosphere = await createSkyAtmosphere(gpu, { sunDirection: options.sunDirection, altitude: 4 });
  const bloom: PyramidBloom = createPyramidBloom(gpu, { size, intensity: bloomIntensity, fireflySuppression: false });
  const hdr = target(gpu, { size, format: 'rgba16float', depth: 'depth32float', label: 'realistic-ocean-hdr' });
  const linear = sampler(gpu, {
    minFilter: 'linear',
    magFilter: 'linear',
    addressModeU: 'clamp-to-edge',
    addressModeV: 'clamp-to-edge',
  });

  const skyDraw: Draw = draw(gpu, {
    shader: skyShader,
    vertices: 3,
    depth: false,
    label: 'realistic-ocean-sky',
    set: { transmittance: sky.transmittance, skyView: sky.skyView, skySampler: sky.sampler },
  });
  const water: Draw = draw(gpu, {
    shader: waterShader,
    vertices: 6 * RINGS * SEGMENTS,
    cull: 'none',
    depth: { compare: 'greater' },
    label: 'realistic-ocean-water',
    set: {
      primary: surface(),
      detail: detailSurface(),
      field: ocean.texture,
      fieldSampler: ocean.sampler,
      foamSampler: foam.sampler,
      shading: oceanShadingUniform({ roughness: ROUGHNESS, crestStrength: CREST_STRENGTH, crestHeight: CREST_HEIGHT }),
      transmittance: sky.transmittance,
      skyView: sky.skyView,
      skySampler: sky.sampler,
    },
  });
  const toneMap: Effect = effect(gpu, toneMapShader, {
    label: 'realistic-ocean-tone-map',
    set: { hdr, bloom: bloom.texture, linearSampler: linear },
  });

  let disposed = false;
  const live = (where: string) => {
    if (disposed) throw new Error(`realisticOcean.${where}: the ocean was disposed.`);
  };

  return {
    hdr,
    encode(frame, values, output) {
      live('encode');
      if (output.size[0] !== size[0] || output.size[1] !== size[1]) {
        throw new RangeError(
          `realisticOcean.encode: output is ${output.size[0]} x ${output.size[1]}, the ocean was made for ${size[0]} x ${size[1]}; call resize first.`,
        );
      }
      const camera = values.camera;
      const height = Math.max(1, Math.round(camera.position[1] * 2) / 2);
      if (height !== altitude) {
        altitude = height;
        sky.set({ altitude });
      }
      const skyValue = skyAtmosphereUniform(sky);
      const scene = sceneUniform(camera, size, exposure);

      ocean.encode(frame, values.time);
      foam.encode(frame, values.deltaSeconds);
      sky.encode(frame);

      skyDraw.set({ scene, sky: skyValue });
      water.set({ scene, sky: skyValue, foamMap: foam.texture });
      frame.pass({ target: hdr, clearDepth: 0 }, (pass) => {
        pass.draw(skyDraw);
        pass.draw(water);
      });

      bloom.encodeBloom(frame, hdr);
      toneMap.set({
        tone: {
          bloomIntensity,
          bloomScale: bloom.scale,
          encodeSrgb: output.format.endsWith('-srgb') ? 0 : 1,
          _pad: 0,
        },
      });
      frame.pass(output, toneMap);
    },
    set(next) {
      live('set');
      if (next.sunDirection) sky.set({ sunDirection: next.sunDirection });
      if (next.exposure !== undefined) exposure = next.exposure;
      if (next.bloomIntensity !== undefined) bloomIntensity = next.bloomIntensity;
      if (next.foamThreshold !== undefined) foam.set({ threshold: next.foamThreshold });
      if (next.windSpeed !== undefined || next.windDirection !== undefined) {
        ocean.set({
          ...(next.windSpeed !== undefined ? { windSpeed: next.windSpeed } : {}),
          ...(next.windDirection ? { windDirection: next.windDirection } : {}),
        });
        foam.reset();
      }
    },
    resize(next) {
      live('resize');
      if (next[0] === size[0] && next[1] === size[1]) return;
      size = [next[0], next[1]];
      hdr.resize(size);
      bloom.resize(size);
      toneMap.set({ hdr, bloom: bloom.texture });
    },
    reset() {
      live('reset');
      foam.reset();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      skyDraw.dispose();
      water.dispose();
      toneMap.dispose();
      bloom.dispose();
      sky.dispose();
      foam.dispose();
      ocean.dispose();
      // The public `Target` type has no destroy; offscreen targets implement it.
      const destroyable = hdr as Target & { destroy?: () => void };
      if (destroyable.destroy) destroyable.destroy();
      else for (const texture of hdr.colors) texture.destroy();
    },
  };
}

const sub = (a: Vec3, b: Vec3): [number, number, number] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): [number, number, number] => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const normalize = (a: Vec3): [number, number, number] => {
  const length = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / length, a[1] / length, a[2] / length];
};
const scale = (a: Vec3, s: number): [number, number, number] => [a[0] * s, a[1] * s, a[2] * s];

/** The `RealisticOceanScene` uniform for one camera (see `realistic-ocean.wgsl`). */
export function sceneUniform(camera: RealisticOceanCamera, size: readonly [number, number], exposure: number) {
  const eye = camera.position;
  const forward = normalize(sub(camera.target, eye));
  const right = normalize(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const aspect = size[0] / size[1];
  const tanY = Math.tan(((camera.fov ?? 40) * Math.PI) / 360);
  const f = 1 / tanY;
  // View: rows right, up, -forward (looking down -z), then the translation.
  // prettier-ignore
  const view = [
    right[0], up[0], -forward[0], 0,
    right[1], up[1], -forward[1], 0,
    right[2], up[2], -forward[2], 0,
    -dot(right, eye), -dot(up, eye), dot(forward, eye), 1,
  ];
  // Reversed z with an infinitely far plane: depth = NEAR / distance along the view axis.
  // prettier-ignore
  const projection = [
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, 0, -1,
    0, 0, NEAR, 0,
  ];
  const viewProjection = new Float32Array(16);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += projection[k * 4 + row]! * view[column * 4 + k]!;
      viewProjection[column * 4 + row] = sum;
    }
  }
  return {
    viewProjection,
    cameraPosition: [eye[0], eye[1], eye[2]],
    fadeStart: FADE_START,
    rayRight: scale(right, tanY * aspect),
    fadeEnd: FADE_END,
    rayUp: scale(up, tanY),
    hazeDistance: HAZE_DISTANCE,
    rayForward: forward,
    slopeVariance: SLOPE_VARIANCE,
    detail: [Math.cos(DETAIL_ANGLE), Math.sin(DETAIL_ANGLE), DETAIL_SCALE, DETAIL_FOAM],
    look: [ROUGHNESS, exposure, ADAPTATION, 0],
  };
}
