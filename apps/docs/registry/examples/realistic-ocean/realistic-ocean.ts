/**
 * Realistic ocean: the five water items of the registry composed into one picture of open sea.
 *
 * One `encode(frame, { time, deltaSeconds, camera }, output)` adds, in order:
 *
 *   fft-ocean               3 compute passes + 3 bakes        the three wave cascades at `time`
 *   jacobian-foam              one pass                          whitecaps of the swell, faded by `deltaSeconds`
 *   sky-view-lut            0 to 3 passes                     only when the sun or the camera height changed
 *   raymarched-cloud-layer  one pass (4 more the first time)  cumulus marched at half resolution
 *   HDR pass                sky triangle + water disc         rgba16float + depth32float, reversed z; the
 *                                                             raymarched clouds over the sky (sun disc dimmed
 *                                                             behind them), high thin clouds in the reflection
 *   pyramid-bloom           downsample and upsample chains (`encodeBloom`)
 *   tone map                one pass into `output`            bloom mix, grade (saturation, white balance,
 *                                                             vignette), Hill's ACES fit
 *
 * The caller owns the frame: this module never calls `frame()` or `frameLoop()`, never reads the
 * clock and never submits. `time` is in seconds; the foam is the one part with history (see
 * `reset`).
 */
import { draw, effect, sampler, target } from 'vgpu';
import type { Draw, Effect, Frame, Gpu, Surface, Target } from 'vgpu';

import { createFftOceanCascades, fftOceanCascadesSlopeVariance, fftOceanCascadesUniform } from '../../fft-ocean/fft-ocean';
import type { FftOceanCascades } from '../../fft-ocean/fft-ocean';
import { createJacobianFoam, jacobianFoamLaceUniform } from '../../jacobian-foam/jacobian-foam';
import type { JacobianFoam } from '../../jacobian-foam/jacobian-foam';
import { microfacetWaterUniform } from '../../microfacet-water/microfacet-water';
import { createPyramidBloom } from '../../pyramid-bloom/pyramid-bloom';
import type { PyramidBloom } from '../../pyramid-bloom/pyramid-bloom';
import { createSkyViewLut, skyViewLutUniform } from '../../sky-view-lut/sky-view-lut';
import type { SkyViewLut } from '../../sky-view-lut/sky-view-lut';
import { createRaymarchedCloudLayer } from '../../raymarched-cloud-layer/raymarched-cloud-layer';
import type { RaymarchedCloudLayer } from '../../raymarched-cloud-layer/raymarched-cloud-layer';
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
  /** Exposure at an illuminance of 1; the picture is exposed for the light of the sun and sky. Default 3. */
  exposure?: number;
  /** Wind speed in m/s (fft-ocean). Default 12. */
  windSpeed?: number;
  /** Direction the waves travel towards, [x, z] (fft-ocean). Default [cos 18deg, sin 18deg]. */
  windDirection?: readonly [number, number];
  /** Jacobian of the swell below which foam starts (jacobian-foam `threshold`). Default 0.96. */
  foamThreshold?: number;
  /** Mix of the bloom into the picture (pyramid-bloom `intensity`). Default 0.025. */
  bloomIntensity?: number;
  /** How much of the sky is volumetric cloud, 0 to 1 (raymarched-cloud-layer `coverage`). Default 0.5. */
  cloudCoverage?: number;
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
  exposure: 3.0,
  windSpeed: 12,
  foamThreshold: 0.96,
  bloomIntensity: 0.025,
  cloudCoverage: 0.5,
};
/** raymarched-cloud-layer: which patch of its weather sits in the hero view. */
const CLOUD_SEED = 3;
/**
 * fft-ocean cascades: a 1000 m swell (the default 265 m repeats visibly towards the horizon), waves
 * from 154 m down to 18 m in a 120 m field and ripples from 2.3 m down to about 0.2 m in a 15 m one
 * (ratios 8.3 and 8, inside the primitive's 2..9). Patch sizes do not divide each other.
 */
const PATCH_SIZES: [number, number, number] = [1000, 120, 15];
/**
 * Waves shorter than about six times this fade out: 0.02 m keeps ripples down to about 0.12 m (two
 * texels of the 15 m field) instead of the default 15 / 400 = 0.0375 m (0.22 m).
 */
const SMALL_WAVE_CUTOFF = 0.02;
const HEIGHT_SCALE = 34;
const CHOPPY_SCALE = 16;
/** jacobian-foam on the swell field: map of 1024 texels (1 m), foam on the steepest few per cent, 5 s trail. */
const FOAM_SIZE = 1024;
const FOAM_SOFTNESS = 0.06;
const FOAM_LIFETIME = 5;
/** Half of the water's light is haze at this distance (metres). */
const HAZE_DISTANCE = 2500;
/** Base glitter roughness for the ripples below the smallest cascade's cutoff (alpha = 0.048). */
const ROUGHNESS = 0.22;
/** microfacet-water: deep blue-green water body; the crest glow is drawn by the glue instead. */
const SCATTER_COLOR: [number, number, number] = [0.0028, 0.0145, 0.019];
const FOAM_COLOR: [number, number, number] = [0.9, 0.92, 0.93];
/** Subsurface glow through backlit crests: turquoise, per unit sunlight. */
const GLOW: [number, number, number, number] = [0.06, 0.42, 0.36, 0.5];
/** Bubbles around foam (added to the scatter colour). */
const BUBBLES: [number, number, number, number] = [0.02, 0.07, 0.065, 0];
/**
 * High thin clouds: cover, brightness, and 1 to draw them in the visible sky too (behind the
 * volumetric layer), 0 to keep them only in the reflection.
 */
const EXTRA: [number, number, number, number] = [0.42, 1, 1, 0];
/**
 * Weight of each cascade in the shading normal: the ripples drawn 1.5 times as steep, because the
 * simulated sea stops at waves of about 0.2 m and real ripples below that roughen the near water.
 */
const GAIN: [number, number, number, number] = [1, 1, 1.5, 1];
/**
 * The micro octave: the 15 m field again at 0.19 of its size (2.85 m, waves down to about 2 cm),
 * turned by 51 degrees, at gain 1. Not a divisor of any patch, so it does not line up with them.
 */
const MICRO_SCALE = 0.19;
const MICRO_ANGLE = (51 * Math.PI) / 180;
const MICRO_GAIN = 1;
/** Grade: saturation, white balance, vignette. */
const SATURATION = 1.25;
const BALANCE: [number, number, number] = [1.02, 1, 0.98];
const VIGNETTE = 0.35;
/**
 * sky-view-lut: half the Earth default's Mie (haze) scattering and absorption, a clear maritime
 * air, so the sky deepens to blue above the warm horizon instead of staying grey.
 */
const MIE_SCATTERING: [number, number, number] = [0.001998, 0.001998, 0.001998];
const MIE_ABSORPTION: [number, number, number] = [0.0022, 0.0022, 0.0022];
/** How far the exposure follows the illuminance (see `realisticOceanExposure`). */
const ADAPTATION = 1 / 3;
/** fft-ocean's default wind heading, 18 degrees from +x towards +z, for the foam's streaks. */
const DEFAULT_WIND_DIRECTION: readonly [number, number] = [Math.cos(Math.PI / 10), Math.sin(Math.PI / 10)];
const NEAR = 0.1;
const RINGS = 384;
const SEGMENTS = 512;

export async function createRealisticOcean(gpu: Gpu, options: RealisticOceanOptions): Promise<RealisticOcean> {
  let size: readonly [number, number] = [options.size[0], options.size[1]];
  let exposure = options.exposure ?? DEFAULTS.exposure;
  let bloomIntensity = options.bloomIntensity ?? DEFAULTS.bloomIntensity;
  let altitude = -1;
  // The foam's lace (jacobian-foam's `jacobianFoamLace`) at its defaults (0.8 m cells, 1.8 times longer
  // along the wind, softness 0.09), stretched along the waves' wind.
  let lace = jacobianFoamLaceUniform({ windDirection: options.windDirection ?? DEFAULT_WIND_DIRECTION });

  const ocean: FftOceanCascades = await createFftOceanCascades(gpu, {
    patchSizes: PATCH_SIZES,
    smallWaveCutoff: SMALL_WAVE_CUTOFF,
    windSpeed: options.windSpeed ?? DEFAULTS.windSpeed,
    ...(options.windDirection ? { windDirection: options.windDirection } : {}),
  });
  // Per-axis slope variance of each cascade from the spectrum, for the sea's current options (at the
  // default wind 0.004315, 0.006575, 0.008201); computed again whenever `set` changes the sea.
  let slopeVariance = fftOceanCascadesSlopeVariance(ocean, { height: HEIGHT_SCALE });
  const seaValue = () => fftOceanCascadesUniform(ocean, { height: HEIGHT_SCALE, choppy: CHOPPY_SCALE, weights: [1, 1, 0] });
  const foam: JacobianFoam = await createJacobianFoam(gpu, {
    displacement: ocean.cascades[0].texture,
    patchSize: ocean.patchSizes[0],
    scale: [-CHOPPY_SCALE, HEIGHT_SCALE, -CHOPPY_SCALE],
    size: FOAM_SIZE,
    threshold: options.foamThreshold ?? DEFAULTS.foamThreshold,
    softness: FOAM_SOFTNESS,
    lifetime: FOAM_LIFETIME,
  });
  const sky: SkyViewLut = await createSkyViewLut(gpu, {
    sunDirection: options.sunDirection,
    altitude: 4,
    medium: { mieScattering: MIE_SCATTERING, mieAbsorption: MIE_ABSORPTION },
  });
  const clouds: RaymarchedCloudLayer = await createRaymarchedCloudLayer(gpu, {
    sky,
    size,
    coverage: options.cloudCoverage ?? DEFAULTS.cloudCoverage,
    seed: CLOUD_SEED,
  });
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
    set: {
      transmittance: sky.transmittance,
      skyView: sky.skyView,
      skySampler: sky.sampler,
      cloudView: clouds.view,
      cloudSampler: clouds.sampler,
    },
  });
  const water: Draw = draw(gpu, {
    shader: waterShader,
    vertices: 6 * RINGS * SEGMENTS,
    cull: 'none',
    depth: { compare: 'greater' },
    label: 'realistic-ocean-water',
    set: {
      sea: seaValue(),
      field0: ocean.cascades[0].texture,
      field1: ocean.cascades[1].texture,
      field2: ocean.cascades[2].texture,
      fieldSampler: ocean.sampler,
      foamSampler: foam.sampler,
      shading: microfacetWaterUniform({ roughness: ROUGHNESS, scatterColor: SCATTER_COLOR, foamColor: FOAM_COLOR, crestStrength: 0 }),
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
      const skyValue = skyViewLutUniform(sky);
      const scene = sceneUniform(camera, size, exposure, slopeVariance, values.time);

      ocean.encode(frame, values.time);
      foam.encode(frame, values.deltaSeconds);
      sky.encode(frame);
      clouds.encode(frame, {
        time: values.time,
        camera: { position: camera.position, rayForward: scene.rayForward, rayRight: scene.rayRight, rayUp: scene.rayUp },
      });

      skyDraw.set({ scene, sky: skyValue });
      water.set({ scene, sky: skyValue, foamMap: foam.texture, lace });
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
          saturation: SATURATION,
          balance: BALANCE,
          vignette: VIGNETTE,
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
      if (next.cloudCoverage !== undefined) clouds.set({ coverage: next.cloudCoverage });
      if (next.windSpeed !== undefined || next.windDirection !== undefined) {
        ocean.set({
          ...(next.windSpeed !== undefined ? { windSpeed: next.windSpeed } : {}),
          ...(next.windDirection ? { windDirection: next.windDirection } : {}),
        });
        if (next.windDirection) lace = jacobianFoamLaceUniform({ windDirection: next.windDirection });
        slopeVariance = fftOceanCascadesSlopeVariance(ocean, { height: HEIGHT_SCALE });
        foam.reset();
      }
    },
    resize(next) {
      live('resize');
      if (next[0] === size[0] && next[1] === size[1]) return;
      size = [next[0], next[1]];
      hdr.resize(size);
      bloom.resize(size);
      clouds.resize(size);
      skyDraw.set({ cloudView: clouds.view });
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
      clouds.dispose();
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

/**
 * The `RealisticOceanScene` uniform for one camera (see `realistic-ocean.wgsl`); `slopeVariance` is
 * `fftOceanCascadesSlopeVariance` of the sea.
 */
export function sceneUniform(
  camera: RealisticOceanCamera,
  size: readonly [number, number],
  exposure: number,
  slopeVariance: readonly [number, number, number],
  time = 0,
) {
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
    time,
    rayRight: scale(right, tanY * aspect),
    hazeDistance: HAZE_DISTANCE,
    rayUp: scale(up, tanY),
    roughness: ROUGHNESS,
    rayForward: forward,
    exposure,
    slopeVariance: [slopeVariance[0], slopeVariance[1], slopeVariance[2]],
    adaptation: ADAPTATION,
    glow: GLOW,
    bubbles: BUBBLES,
    extra: EXTRA,
    gain: GAIN,
    micro: [Math.cos(MICRO_ANGLE), Math.sin(MICRO_ANGLE), MICRO_SCALE, MICRO_GAIN],
  };
}
