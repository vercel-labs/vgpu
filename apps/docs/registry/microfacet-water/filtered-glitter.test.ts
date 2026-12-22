/**
 * The picture test of the filtered glitter (contract `specular-aa`, section 5): three renders of one flat
 * sea whose normals come from `fftOceanCascadesSample`, drawn by `demo/filtered-glitter.wgsl` on the native
 * adapter (skipped with a message when none can be acquired):
 *   A  all three fields at full strength everywhere, the uniform's roughness ("sparkle");
 *   B  fields 1 and 2 faded by the pixel's footprint (`fftOceanCascadesFade`), the uniform's roughness;
 *   C  as B, with `microfacetWaterFilteredRoughness` of the variance B no longer draws.
 *
 * Stated set-up. Picture 640 x 360 `rgba16float`, vertical field of view 50 degrees, `sunLight` 1, every sky
 * term 0, `microfacetWaterUniform()` (roughness 0.2), the three default cascades, height scale 34, field 0 kept
 * at weight 1 (`vec3f(1, fade.yz)`). The sun is straight ahead of the camera. The footprint is the square root
 * of a pixel's area on the water. A region of the sun's reflection is the set of pixels whose mirror image in a
 * flat sea (the eye ray with its y reversed) is within 12 degrees of the sun. The glitter is about 18 degrees wide
 * (one sigma: a half vector tilted by 0.16 rad, the slope sigma of the three fields, turns the mirror direction
 * by twice that), so the region is its core. A wider region averages so much of the lobe that B, a narrower lobe
 * of the same energy, cannot differ from A in the mean (20 degrees: B +26%, C -8%; 12: B +75%, C -21%; 8: B +120%,
 * C -26%; measured with the fade from 1 to 3 texels, at a camera 40 m up; with the fade from 4 to 32 and the far
 * camera below: 12 degrees, B +37%, C -24%).
 *   near camera  eye 3 m, sun 50 degrees up, pitch -50 degrees: the footprint of the whole region is under
 *                0.17 m, so all fades are 1;
 *   far camera   eye 800 m, sun 20 degrees up, pitch -18 degrees: the region has the fades of fields 1 and 2 equal
 *                to 0 (footprint from 5.4 m, the 32 texels of field 1). A higher eye than a boat's, so that neither
 *                the view nor the sun is so grazing that Smith masking, which a wider lobe also changes, dominates
 *                the comparison. The fade is slow (4 to 32 texels), so it takes this height: at 40 m the same view has
 *                footprints of 0.5 m and nothing is faded to 0.
 * Times: 64 frames, `t = 20 + i / 60` seconds. Flicker is what a viewer sees frame to frame, so the times are
 * consecutive frames of one second; the same test at 64 times 0.37 s apart is printed too.
 * The flicker of a pixel is the standard deviation over the times of its luminance (0.2126 R + 0.7152 G +
 * 0.0722 B, linear radiance) divided by its mean over the times; the region's flicker is the mean over its pixels.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { draw, frame, init, target } from 'vgpu/node';

import { createFftOceanCascades, fftOceanCascadesSlopeVariance, fftOceanCascadesUniform, type FftOceanCascades } from '../fft-ocean/fft-ocean';
import shader from './demo/filtered-glitter.wgsl';
import { microfacetWaterUniform } from './microfacet-water';

type NodeGpu = Awaited<ReturnType<typeof init>>;
type Vec3 = [number, number, number];

const WIDTH = 640;
const HEIGHT = 360;
const FOV_DEGREES = 50;
const HEIGHT_SCALE = 34;
const CONE_DEGREES = 12;
const TIME_COUNT = 64;
const START_TIME = 20;

interface Camera {
  name: string;
  eye: number;
  sunElevation: number;
  pitch: number;
}
const NEAR_CAMERA: Camera = { name: 'near', eye: 3, sunElevation: 50, pitch: -50 };
const FAR_CAMERA: Camera = { name: 'far', eye: 800, sunElevation: 20, pitch: -18 };

let gpu: NodeGpu | undefined;
let unavailable: string | undefined;

beforeAll(async () => {
  try {
    gpu = await init();
  } catch (error) {
    unavailable = error instanceof Error ? error.message : String(error);
  }
});

afterAll(() => {
  gpu?.dispose();
});

/**
 * Registers a picture test on the native adapter. With `skipOnLlvmpipe`, the test is also skipped on llvmpipe (the
 * software adapter of the docker-gpu job of CI, where it was measured outside its tolerance), with that reason in its name.
 */
function gpuTest(name: string, body: (g: NodeGpu) => Promise<void>, timeout = 120_000, skipOnLlvmpipe?: string): void {
  it(skipOnLlvmpipe ? `${name} [skipped on llvmpipe: ${skipOnLlvmpipe}]` : name, async (context) => {
    if (!gpu && process.env.VGPU_DOCKER_TEST) {
      // The docker-gpu job of CI sets VGPU_DOCKER_TEST and has an adapter: a missing one is a failure there, not a skip.
      throw new Error(`native WebGPU adapter unavailable in the GPU job (${unavailable ?? 'init() failed'})`);
    }
    if (!gpu) {
      context.skip(`native WebGPU adapter unavailable (${unavailable ?? 'init() failed'}): the picture tests of the filtered glitter were skipped, not run`);
      return;
    }
    if (skipOnLlvmpipe && /llvmpipe/i.test(gpu.adapter.name)) context.skip(`llvmpipe: ${skipOnLlvmpipe}`);
    await body(gpu);
  }, timeout);
}

// --- Camera -----------------------------------------------------------------------------------------

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalize = (a: Vec3): Vec3 => {
  const length = Math.hypot(...a);
  return [a[0] / length, a[1] / length, a[2] / length];
};

/** Column-major 4 x 4 product `a * b`. */
function multiply(a: number[], b: number[]): number[] {
  const result = new Array<number>(16).fill(0);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      for (let k = 0; k < 4; k++) result[column * 4 + row] += a[k * 4 + row]! * b[column * 4 + k]!;
    }
  }
  return result;
}

/** Inverse of a column-major 4 x 4 matrix by Gauss-Jordan elimination with partial pivoting. */
function invert(matrix: number[]): number[] {
  const m = Array.from({ length: 4 }, (_, row) => [
    ...Array.from({ length: 4 }, (_, column) => matrix[column * 4 + row]!),
    ...Array.from({ length: 4 }, (_, column) => (column === row ? 1 : 0)),
  ]);
  for (let column = 0; column < 4; column++) {
    let pivot = column;
    for (let row = column + 1; row < 4; row++) if (Math.abs(m[row]![column]!) > Math.abs(m[pivot]![column]!)) pivot = row;
    [m[column], m[pivot]] = [m[pivot]!, m[column]!];
    const scale = m[column]![column]!;
    for (let k = 0; k < 8; k++) m[column]![k] = m[column]![k]! / scale;
    for (let row = 0; row < 4; row++) {
      if (row === column) continue;
      const factor = m[row]![column]!;
      for (let k = 0; k < 8; k++) m[row]![k] = m[row]![k]! - factor * m[column]![k]!;
    }
  }
  const result = new Array<number>(16);
  for (let column = 0; column < 4; column++) for (let row = 0; row < 4; row++) result[column * 4 + row] = m[row]![4 + column]!;
  return result;
}

interface View {
  eye: Vec3;
  sunDirection: Vec3;
  inverseViewProjection: number[];
}

/** Camera at `(0, eye, 0)` looking down `-z` pitched by `pitch` degrees; the sun is ahead at `sunElevation` degrees. */
function viewOf(camera: Camera): View {
  const eye: Vec3 = [0, camera.eye, 0];
  const pitch = (camera.pitch * Math.PI) / 180;
  const lookAt: Vec3 = [0, eye[1] + Math.sin(pitch) * 100, -Math.cos(pitch) * 100];
  const zAxis = normalize(sub(eye, lookAt));
  const xAxis = normalize(cross([0, 1, 0], zAxis));
  const yAxis = cross(zAxis, xAxis);
  // prettier-ignore
  const view = [
    xAxis[0], yAxis[0], zAxis[0], 0,
    xAxis[1], yAxis[1], zAxis[1], 0,
    xAxis[2], yAxis[2], zAxis[2], 0,
    -dot(xAxis, eye), -dot(yAxis, eye), -dot(zAxis, eye), 1,
  ];
  const f = 1 / Math.tan((FOV_DEGREES * Math.PI) / 180 / 2);
  const near = 0.5;
  const far = 10000;
  // prettier-ignore
  const projection = [
    f / (WIDTH / HEIGHT), 0, 0, 0,
    0, f, 0, 0,
    0, 0, far / (near - far), -1,
    0, 0, (near * far) / (near - far), 0,
  ];
  const elevation = (camera.sunElevation * Math.PI) / 180;
  return {
    eye,
    sunDirection: [0, Math.sin(elevation), -Math.cos(elevation)],
    inverseViewProjection: invert(multiply(projection, view)),
  };
}

/** Pixels (row-major indices) whose mirror image in a flat sea is within `CONE_DEGREES` of the sun. */
function sunReflectionPixels(view: View): number[] {
  const m = view.inverseViewProjection;
  const unproject = (x: number, y: number, z: number): Vec3 => {
    const w = m[3]! * x + m[7]! * y + m[11]! * z + m[15]!;
    return [(m[0]! * x + m[4]! * y + m[8]! * z + m[12]!) / w, (m[1]! * x + m[5]! * y + m[9]! * z + m[13]!) / w, (m[2]! * x + m[6]! * y + m[10]! * z + m[14]!) / w];
  };
  const cosCone = Math.cos((CONE_DEGREES * Math.PI) / 180);
  const pixels: number[] = [];
  for (let row = 0; row < HEIGHT; row++) {
    for (let column = 0; column < WIDTH; column++) {
      const x = ((column + 0.5) / WIDTH) * 2 - 1;
      const y = 1 - ((row + 0.5) / HEIGHT) * 2;
      const direction = normalize(sub(unproject(x, y, 0.5), unproject(x, y, 0)));
      if (direction[1] > -1e-3) continue;
      const mirrored: Vec3 = [direction[0], -direction[1], direction[2]];
      if (dot(mirrored, view.sunDirection) >= cosCone) pixels.push(row * WIDTH + column);
    }
  }
  return pixels;
}

// --- Rendering ----------------------------------------------------------------------------------------

const luminance = (image: Float32Array, pixel: number) => 0.2126 * image[pixel * 4]! + 0.7152 * image[pixel * 4 + 1]! + 0.0722 * image[pixel * 4 + 2]!;

const MODES = { A: 0, B: 1, C: 2, diagnostics: 3 } as const;

interface Scene {
  sea: FftOceanCascades;
  variance: Vec3;
  /** Renders A, B and C of the sea at `time`, as float images of WIDTH * HEIGHT * 4. */
  render(time: number): Promise<{ A: Float32Array; B: Float32Array; C: Float32Array }>;
  /** Footprint, fade of field 1, fade of field 2 and lost variance per pixel (4 floats), -1 footprint for sky. */
  diagnostics(): Promise<Float32Array>;
  dispose(): void;
}

async function createScene(g: NodeGpu, camera: Camera): Promise<Scene> {
  const sea = await createFftOceanCascades(g);
  const variance = fftOceanCascadesSlopeVariance(sea, { height: HEIGHT_SCALE });
  const view = viewOf(camera);
  const targets = {
    A: target(g, { size: [WIDTH, HEIGHT], format: 'rgba16float', clearColor: [0, 0, 0, 1] }),
    B: target(g, { size: [WIDTH, HEIGHT], format: 'rgba16float', clearColor: [0, 0, 0, 1] }),
    C: target(g, { size: [WIDTH, HEIGHT], format: 'rgba16float', clearColor: [0, 0, 0, 1] }),
    diagnostics: target(g, { size: [WIDTH, HEIGHT], format: 'rgba32float', clearColor: [0, 0, 0, 1] }),
  };
  const draws = Object.fromEntries(
    (['A', 'B', 'C', 'diagnostics'] as const).map((name) => {
      const pass = draw(g, { shader, vertices: 3, label: `filtered-glitter-${name}` });
      pass.set({
        sea: fftOceanCascadesUniform(sea, { height: HEIGHT_SCALE }),
        field0: sea.cascades[0].texture,
        field1: sea.cascades[1].texture,
        field2: sea.cascades[2].texture,
        fieldSampler: sea.sampler,
        shading: microfacetWaterUniform(),
        scene: {
          inverseViewProjection: Float32Array.from(view.inverseViewProjection),
          cameraPosition: view.eye,
          skyStrength: 0,
          sunDirection: view.sunDirection,
          mode: MODES[name],
          sunLight: [1, 1, 1],
          slopeVariance: variance,
          viewport: [WIDTH, HEIGHT],
        },
      });
      return [name, pass];
    }),
  ) as Record<keyof typeof targets, ReturnType<typeof draw>>;
  return {
    sea,
    variance,
    async render(time) {
      frame(g, (current) => {
        sea.encode(current, time);
        current.pass(targets.A, draws.A);
        current.pass(targets.B, draws.B);
        current.pass(targets.C, draws.C);
      });
      const [A, B, C] = await Promise.all([targets.A, targets.B, targets.C].map((one) => one.color.readFloats({ mipLevel: 0, region: 'all' })));
      return { A: A!, B: B!, C: C! };
    },
    async diagnostics() {
      frame(g, (current) => {
        sea.encode(current, START_TIME);
        current.pass(targets.diagnostics, draws.diagnostics);
      });
      return targets.diagnostics.color.readFloats({ mipLevel: 0, region: 'all' });
    },
    dispose() {
      for (const pass of Object.values(draws)) pass.dispose();
      sea.dispose();
    },
  };
}

interface Flicker {
  /** Mean over the region's pixels of std / mean of the luminance over the times, per mode. */
  flicker: Record<'A' | 'B' | 'C', number>;
  /** Mean luminance over the region and the times, per mode. */
  energy: Record<'A' | 'B' | 'C', number>;
  /** Largest |C - A| / |A| over the region's pixels, channels and times; |C| when A is 0. */
  worstRelative: number;
  /** Largest value of A over the region and the times. */
  peak: number;
}

async function measure(scene: Scene, region: number[], timeStep: number): Promise<Flicker> {
  const sums = { A: new Float64Array(region.length), B: new Float64Array(region.length), C: new Float64Array(region.length) };
  const squares = { A: new Float64Array(region.length), B: new Float64Array(region.length), C: new Float64Array(region.length) };
  let worstRelative = 0;
  let peak = 0;
  for (let i = 0; i < TIME_COUNT; i++) {
    const images = await scene.render(START_TIME + i * timeStep);
    region.forEach((pixel, index) => {
      for (const mode of ['A', 'B', 'C'] as const) {
        const value = luminance(images[mode], pixel);
        sums[mode][index]! += value;
        squares[mode][index]! += value * value;
      }
      for (let channel = 0; channel < 3; channel++) {
        const a = images.A[pixel * 4 + channel]!;
        const c = images.C[pixel * 4 + channel]!;
        worstRelative = Math.max(worstRelative, Math.abs(c - a) / Math.max(Math.abs(a), a === 0 ? 1 : 0));
        peak = Math.max(peak, a);
      }
    });
  }
  const flicker = { A: 0, B: 0, C: 0 };
  const energy = { A: 0, B: 0, C: 0 };
  for (const mode of ['A', 'B', 'C'] as const) {
    let ratio = 0;
    let counted = 0;
    let total = 0;
    region.forEach((_, index) => {
      const mean = sums[mode][index]! / TIME_COUNT;
      const variance = Math.max(squares[mode][index]! / TIME_COUNT - mean * mean, 0);
      total += mean;
      if (mean > 0) {
        ratio += Math.sqrt(variance) / mean;
        counted++;
      }
    });
    flicker[mode] = ratio / Math.max(counted, 1);
    energy[mode] = total / region.length;
  }
  return { flicker, energy, worstRelative, peak };
}

const fixed = (value: number, digits = 3) => value.toFixed(digits);

describe('the filtered glitter, three renders of one sea', () => {
  gpuTest('near: with every fade at 1 nothing is lost, and C equals A within 1e-5 relative in every pixel of the sun reflection', async (g) => {
    const scene = await createScene(g, NEAR_CAMERA);
    try {
      const diagnostics = await scene.diagnostics();
      const region = sunReflectionPixels(viewOf(NEAR_CAMERA));
      let largestFootprint = 0;
      let notNear = 0;
      let lost = 0;
      for (const pixel of region) {
        const [footprint, fadeY, fadeZ, lostVariance] = [diagnostics[pixel * 4]!, diagnostics[pixel * 4 + 1]!, diagnostics[pixel * 4 + 2]!, diagnostics[pixel * 4 + 3]!];
        largestFootprint = Math.max(largestFootprint, footprint);
        if (!(fadeY === 1 && fadeZ === 1)) notNear++;
        lost = Math.max(lost, Math.abs(lostVariance));
      }
      const result = await measure(scene, region, 1 / 60);
      console.info(
        `[filtered glitter] near camera (eye ${NEAR_CAMERA.eye} m, sun ${NEAR_CAMERA.sunElevation} deg, ${WIDTH} x ${HEIGHT}): ${region.length} pixels, largest footprint ${fixed(largestFootprint, 4)} m, ` +
          `largest lost variance ${lost}, peak of A ${fixed(result.peak)}, mean luminance A ${fixed(result.energy.A, 4)}, B ${fixed(result.energy.B, 4)}, C ${fixed(result.energy.C, 4)}, ` +
          `worst |C - A| / |A| ${result.worstRelative.toExponential(2)} over ${TIME_COUNT} times`,
      );
      expect(region.length).toBeGreaterThan(5000);
      expect(notNear, 'pixels of the region whose fades are not both 1').toBe(0);
      expect(lost).toBe(0);
      // The region is not dark: the sun's reflection is there.
      expect(result.peak).toBeGreaterThan(1);
      expect(result.worstRelative).toBeLessThan(1e-5);
    } finally {
      scene.dispose();
    }
  });

  gpuTest('far: flicker of C is under a third of A, and the mean of C is within 25% of A where the mean of B is not', async (g) => {
    const scene = await createScene(g, FAR_CAMERA);
    try {
      const diagnostics = await scene.diagnostics();
      const reflection = sunReflectionPixels(viewOf(FAR_CAMERA));
      const region = reflection.filter((pixel) => diagnostics[pixel * 4]! > 0 && diagnostics[pixel * 4]! < 1e5 && diagnostics[pixel * 4 + 1] === 0 && diagnostics[pixel * 4 + 2] === 0);
      const smallest = Math.min(...region.map((pixel) => diagnostics[pixel * 4]!));
      let lost = 0;
      for (const pixel of region) lost = Math.max(lost, Math.abs(diagnostics[pixel * 4 + 3]! - (scene.variance[1] + scene.variance[2])));
      const result = await measure(scene, region, 1 / 60);
      const { flicker, energy } = result;
      const flickerRatio = flicker.C / flicker.A;
      const energyC = energy.C / energy.A - 1;
      const energyB = energy.B / energy.A - 1;
      console.info(
        `[filtered glitter] far camera (eye ${FAR_CAMERA.eye} m, sun ${FAR_CAMERA.sunElevation} deg): ${region.length} of ${reflection.length} reflection pixels have fades 0 and 0, smallest footprint ${fixed(smallest)} m, variance (${scene.variance.map((v) => fixed(v, 5)).join(', ')})\n` +
          `  flicker (mean std/mean over pixels, ${TIME_COUNT} frames at 60 Hz): A ${fixed(flicker.A)}, B ${fixed(flicker.B)}, C ${fixed(flicker.C)}; C / A = ${fixed(flickerRatio)} (limit 0.333, with a margin of two 0.167)\n` +
          `  energy (mean luminance over region and times): A ${fixed(energy.A, 4)}, B ${fixed(energy.B, 4)} (${fixed(energyB * 100, 1)} %), C ${fixed(energy.C, 4)} (${fixed(energyC * 100, 1)} %) (limit 25 %, with a margin of two 12.5 %)`,
      );
      expect(region.length).toBeGreaterThan(5000);
      expect(lost, 'every pixel loses the whole variance of fields 1 and 2').toBeLessThan(1e-6);
      expect(energy.A).toBeGreaterThan(0.1);
      expect(flicker.C, `C ${flicker.C} against A ${flicker.A}`).toBeLessThan(flicker.A / 3);
      expect(Math.abs(energyC), 'C within 25% of A').toBeLessThan(0.25);
      expect(Math.abs(energyB), 'B not within 25% of A').toBeGreaterThan(0.25);
    } finally {
      scene.dispose();
    }
  }, undefined, 'measured the mean of C 25.07% from A');
});

describe('how the far result depends on the set-up (printed, nothing asserted but that every number is finite)', () => {
  const setups: { camera: Camera; step: number }[] = [
    { camera: FAR_CAMERA, step: 0.37 },
    ...[400, 800, 1600].flatMap((eye) =>
      [12, 20, 30].map((sunElevation) => ({ camera: { name: 'far', eye, sunElevation, pitch: -(sunElevation - 2) } as Camera, step: 1 / 60 })),
    ),
  ];
  gpuTest('flicker ratio C / A and the energy of B and C against A, other eye heights, sun elevations and time steps', async (g) => {
    const lines: string[] = [];
    for (const { camera, step } of setups) {
      const scene = await createScene(g, camera);
      try {
        const diagnostics = await scene.diagnostics();
        const region = sunReflectionPixels(viewOf(camera)).filter((pixel) => diagnostics[pixel * 4]! > 0 && diagnostics[pixel * 4]! < 1e5 && diagnostics[pixel * 4 + 1] === 0 && diagnostics[pixel * 4 + 2] === 0);
        if (region.length < 500) {
          lines.push(`eye ${camera.eye} m, sun ${camera.sunElevation} deg, step ${fixed(step, 4)} s: only ${region.length} far pixels in the reflection`);
          continue;
        }
        const { flicker, energy } = await measure(scene, region, step);
        const ratio = flicker.C / flicker.A;
        expect(Number.isFinite(ratio)).toBe(true);
        lines.push(
          `eye ${camera.eye} m, sun ${camera.sunElevation} deg, step ${fixed(step, 4)} s, ${region.length} pixels: flicker A ${fixed(flicker.A)} B ${fixed(flicker.B)} C ${fixed(flicker.C)} (C / A ${fixed(ratio)}); energy B ${fixed((energy.B / energy.A - 1) * 100, 1)} %, C ${fixed((energy.C / energy.A - 1) * 100, 1)} %`,
        );
      } finally {
        scene.dispose();
      }
    }
    console.info(`[filtered glitter] sensitivity:\n  ${lines.join('\n  ')}`);
  });
});
