/**
 * What the microfacet-water demo draws, shared by `render.ts` (the PNGs and the frame time) and by
 * `../render-thumbnail.ts` (the preview): a Gerstner sea under a two-colour gradient sky and a sun
 * 10 degrees above the horizon, the camera looking towards the sun from 8 m, shaded with
 * `microfacetWaterColor` in linear radiance at the scale `sunLight ~ 1` (so the glitter is far above 1).
 *
 * `render.ts` bundles this file (Node cannot load the `.wgsl` import) and imports the result.
 */
import { draw, frame, target, type Frame, type Gpu, type Target } from 'vgpu';

import { DEFAULT_WAVES, gerstnerUniform } from '../../gerstner-waves/gerstner';
import { microfacetWaterUniform } from '../microfacet-water';
import surfaceShader from './surface.wgsl';

export const TIME = 0;
export const SEA_VERTICES = 6 * 256 * 512;
export const EYE: Vec3 = [0, 8, 0];
export const LOOK_AT: Vec3 = [0, -5, -100];
export const FOV_DEGREES = 45;
export const NEAR = 0.5;
export const FAR = 10000;
// The highest wave of the default Gerstner set is 1.13 m (contract section 8).
export const CREST_HEIGHT = 1.0;

export type Vec3 = [number, number, number];

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const normalize = (a: Vec3): Vec3 => {
  const length = Math.hypot(...a);
  return [a[0] / length, a[1] / length, a[2] / length];
};

/** Column-major 4 x 4 product `a * b`. */
export function multiply(a: number[], b: number[]): number[] {
  const result = new Array<number>(16).fill(0);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row]! * b[column * 4 + k]!;
      result[column * 4 + row] = sum;
    }
  }
  return result;
}

/** Inverse of a column-major 4 x 4 matrix by Gauss-Jordan elimination with partial pivoting. */
export function invert(matrix: number[]): number[] {
  const m = Array.from({ length: 4 }, (_, row) => [
    ...Array.from({ length: 4 }, (_, column) => matrix[column * 4 + row]!),
    ...Array.from({ length: 4 }, (_, column) => (column === row ? 1 : 0)),
  ]);
  for (let column = 0; column < 4; column++) {
    let pivot = column;
    for (let row = column + 1; row < 4; row++) {
      if (Math.abs(m[row]![column]!) > Math.abs(m[pivot]![column]!)) pivot = row;
    }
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
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) result[column * 4 + row] = m[row]![4 + column]!;
  }
  return result;
}

/** Column-major projection * view for `EYE` looking at `LOOK_AT`, WebGPU clip space (z in [0, 1]). */
export function viewProjection(aspect: number): number[] {
  const zAxis = normalize(sub(EYE, LOOK_AT));
  const xAxis = normalize(cross([0, 1, 0], zAxis));
  const yAxis = cross(zAxis, xAxis);
  // prettier-ignore
  const view = [
    xAxis[0], yAxis[0], zAxis[0], 0,
    xAxis[1], yAxis[1], zAxis[1], 0,
    xAxis[2], yAxis[2], zAxis[2], 0,
    -dot(xAxis, EYE), -dot(yAxis, EYE), -dot(zAxis, EYE), 1,
  ];
  const f = 1 / Math.tan((FOV_DEGREES * Math.PI) / 180 / 2);
  // prettier-ignore
  const projection = [
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, FAR / (NEAR - FAR), -1,
    0, 0, (NEAR * FAR) / (NEAR - FAR), 0,
  ];
  return multiply(projection, view);
}

/** An HDR target: the specular is far above 1, and `readFloats` decodes the half floats. */
export function createShadingTarget(gpu: Gpu, size: readonly [number, number]): Target {
  return target(gpu, { size, format: 'rgba16float', clearColor: [0, 0, 0, 1] });
}

export interface ShadingPicture {
  /** Draws the sky (when `withSky`) and the sea with `foam` everywhere into `output`, in one frame. */
  draws(output: Target, foam: number, withSky: boolean): void;
  /**
   * Adds the same passes to `frame`, with the waves at `time` seconds and the camera for pictures of
   * aspect ratio `aspect` (default: the one given at creation). The page draws through this.
   */
  encode(frame: Frame, output: Target, foam: number, withSky: boolean, time?: number, aspect?: number): void;
  dispose(): void;
}

export function createShadingPicture(gpu: Gpu, aspect: number): ShadingPicture {
  const sky = draw(gpu, { shader: surfaceShader, vertices: 3, entry: { vertex: 'vs_sky', fragment: 'fs_sky' }, label: 'microfacet-water-sky' });
  const sea = draw(gpu, { shader: surfaceShader, vertices: SEA_VERTICES, entry: { vertex: 'vs_main', fragment: 'fs_main' }, label: 'microfacet-water-sea' });

  const scene = (foam: number, time: number, sceneAspect: number) => {
    const matrix = viewProjection(sceneAspect);
    return {
      viewProjection: Float32Array.from(matrix),
      inverseViewProjection: Float32Array.from(invert(matrix)),
      cameraPosition: EYE,
      time,
      foam,
    };
  };
  sea.set({
    waves: gerstnerUniform({ waves: DEFAULT_WAVES }),
    shading: microfacetWaterUniform({ crestHeight: CREST_HEIGHT }),
  });

  const encode: ShadingPicture['encode'] = (current, output, foam, withSky, time = TIME, sceneAspect = aspect) => {
    const values = scene(foam, time, sceneAspect);
    sky.set({ scene: values });
    sea.set({ scene: values });
    if (withSky) {
      current.pass(output, sky);
      current.pass({ target: output, clear: false }, sea);
    } else {
      current.pass(output, sea);
    }
  };

  return {
    draws(output, foam, withSky) {
      frame(gpu, (current) => encode(current, output, foam, withSky));
    },
    encode,
    dispose() {
      sea.dispose();
      sky.dispose();
    },
  };
}
