/**
 * What the FFT ocean demo draws, shared by `render.ts` (the PNGs and the timings) and by
 * `../render-thumbnail.ts` (the preview): the lit sea of the wave cascades, a square grid displaced by
 * the three fields and shaded by `cascades-surface.wgsl`, seen from a few metres up or from 60 m.
 *
 * `render.ts` bundles this file (Node cannot load the `.wgsl` import) and imports the result; the
 * item itself (`createFftOcean` and the rest) is re-exported so that the demo loads one copy of it.
 */
import { draw, target, type Gpu, type Target } from 'vgpu';

import cascadesShader from './cascades-surface.wgsl';

export * from '../fft-ocean';

export const FOAM_THRESHOLD = 1.05;
export const CASCADES_TIME = 1.5;
export const HEIGHT_SCALE = 34;
export const EYE: Vec3 = [0, 22, 120];
// Linear colour of the empty background (the demo has no sky); the sRGB target encodes it on write.
export const BACKGROUND: [number, number, number, number] = [0.02, 0.03, 0.05, 1];

export type Vec3 = [number, number, number];

/** Column-major view-projection for `eye` looking at `centre` (default: eye (0, 22, 120) looking at the origin), 45 degree vertical fov. */
export function viewProjection(aspect: number, eye: Vec3 = EYE, centre: Vec3 = [0, 0, 0]): Float32Array {
  const up: Vec3 = [0, 1, 0];
  const near = 0.5;
  const far = 1000;

  const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a: Vec3, b: Vec3): Vec3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const normalize = (a: Vec3): Vec3 => {
    const length = Math.hypot(...a);
    return [a[0] / length, a[1] / length, a[2] / length];
  };

  const zAxis = normalize(sub(eye, centre));
  const xAxis = normalize(cross(up, zAxis));
  const yAxis = cross(zAxis, xAxis);
  // prettier-ignore
  const view = [
    xAxis[0], yAxis[0], zAxis[0], 0,
    xAxis[1], yAxis[1], zAxis[1], 0,
    xAxis[2], yAxis[2], zAxis[2], 0,
    -dot(xAxis, eye), -dot(yAxis, eye), -dot(zAxis, eye), 1,
  ];

  const f = 1 / Math.tan((45 * Math.PI) / 180 / 2);
  // WebGPU clip space: z in [0, 1], right-handed view space looking down -z.
  // prettier-ignore
  const projection = [
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, far / (near - far), -1,
    0, 0, (near * far) / (near - far), 0,
  ];

  const result = new Float32Array(16);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += projection[k * 4 + row]! * view[column * 4 + k]!;
      result[column * 4 + row] = sum;
    }
  }
  return result;
}

/** An `rgba8unorm-srgb` target with a depth buffer: it stores the shader's linear output as sRGB; reading it gives encoded bytes. */
export function createSeaTarget(gpu: Gpu, size: readonly [number, number], label: string): Target {
  return target(gpu, { size, format: 'rgba8unorm-srgb', depth: true, clearColor: BACKGROUND, label });
}

export interface CascadesView {
  file: string;
  eye: Vec3;
  centre: Vec3;
  /** Side of the square grid of the view, metres, and its centre in the xz plane. */
  extent: number;
  gridCentre: [number, number];
  cells: number;
}

// The grid reaches the horizon: 1.56 m cells at most, so a cell is not much larger than a texel of the
// 265 m field (1.04 m); `cascades-surface.wgsl` fades the two small fields out of the vertices by the cell size.
export const CASCADES_VIEWS: CascadesView[] = [
  { file: 'ocean-cascades-3m.png', eye: [0, 3, 0], centre: [0, 1.5, -100], extent: 800, gridCentre: [0, -350], cells: 1024 },
  { file: 'ocean-cascades-60m.png', eye: [0, 60, 0], centre: [0, 58, -300], extent: 2400, gridCentre: [0, -1100], cells: 1536 },
];

export interface CascadesInputs {
  /** The `sea` uniform: `fftOceanCascadesUniform(...)`, or the single-field values of the demo. */
  readonly sea: unknown;
  readonly fields: readonly [Target, Target, Target];
  readonly sampler: GPUSampler;
  /** (1, 1, 1) with `fade: 1` for the three cascades; (1, 0, 0) with `fade: 0` for one field. */
  readonly shadeWeights: [number, number, number];
  readonly fade: 0 | 1;
}

/** The draw of one `view` of the cascades shader, for pictures of aspect ratio `aspect`. */
export function createCascadesDraw(gpu: Gpu, view: CascadesView, aspect: number, label: string, inputs: CascadesInputs) {
  return draw(gpu, {
    shader: cascadesShader,
    vertices: 6 * view.cells * view.cells,
    cull: 'none',
    label,
    set: {
      sea: inputs.sea,
      field0: inputs.fields[0],
      field1: inputs.fields[1],
      field2: inputs.fields[2],
      fieldSampler: inputs.sampler,
      scene: {
        viewProjection: viewProjection(aspect, view.eye, view.centre),
        cameraPosition: view.eye,
        foamThreshold: FOAM_THRESHOLD,
        gridExtent: view.extent,
        gridCentre: view.gridCentre,
        gridCells: view.cells,
        shadeWeights: inputs.shadeWeights,
        fade: inputs.fade,
      },
    },
  });
}
