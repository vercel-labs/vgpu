/**
 * Polygonal area lights with linearly transformed cosines (Heitz, Dupuy, Hill, Neubelt, SIGGRAPH 2016):
 * the CPU twins of `ltc-area-lights.wgsl`, written from the contract, and the upload of the authors'
 * fitted tables (`ltc-tables.ts`, which carries their notice). Doubles.
 *
 *   frame       T1 = normalize(V - N (V.N)), T2 = N x T1, local = (T1.x, T2.x, N.x), x = p_i - P
 *   transform   L_i = Minv local_i; Minv columns (t1.x, 0, t1.y), (0, 1, 0), (t1.z, 0, t1.w)
 *   clip        against z = 0
 *   integral    E = -(1 / 2 pi) sum acos(l_i . l_j) ((l_i x l_j) / |l_i x l_j|).z, lit side positive
 *   specular    (f0 t2.x + (1 - f0) t2.y) E
 *
 * `createLtcTables(gpu)` uploads both 64 x 64 tables as rgba16float textures (the half floats are stored
 * as such, no conversion).
 */
import { sampler, texture, type Gpu, type Texture } from 'vgpu';

import { LTC_AMPLITUDE_TABLE, LTC_MATRIX_TABLE, LTC_TABLE_SIZE } from './ltc-tables';

export type Vec3 = [number, number, number];
export type Vec4 = [number, number, number, number];
/** Columns of a 3 x 3 matrix. */
export type Mat3 = [Vec3, Vec3, Vec3];

export { LTC_TABLE_SIZE };

/** The most vertices a light may have (LTC_MAX_VERTICES). */
export const LTC_MAX_VERTICES = 8;

export const LTC_IDENTITY: Mat3 = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const normalize = (a: Vec3): Vec3 => scale(a, 1 / Math.hypot(...a));
const apply = (m: Mat3, v: Vec3): Vec3 => [0, 1, 2].map((r) => m[0][r]! * v[0] + m[1][r]! * v[1] + m[2][r]! * v[2]) as Vec3;

function fail(fn: string, message: string): never {
  throw new RangeError(`${fn}: ${message}`);
}

function vector(fn: string, name: string, value: unknown): Vec3 {
  if (!Array.isArray(value) || value.length !== 3 || !value.every((x) => typeof x === 'number' && Number.isFinite(x))) {
    fail(fn, `${name} must be three finite numbers, got ${JSON.stringify(value)}.`);
  }
  return value as Vec3;
}

/** The half floats of a table, decoded: 64 x 64 x 4 numbers, row-major from sqrt(1 - cos) = 0. */
export function ltcDecodeTable(base64: string): Float32Array {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const halves = new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
  return Float32Array.from(halves, (h) => {
    const sign = h & 0x8000 ? -1 : 1;
    const exponent = (h >> 10) & 0x1f;
    const mantissa = h & 0x3ff;
    if (exponent === 0) return sign * 2 ** -14 * (mantissa / 1024);
    if (exponent === 31) return mantissa ? Number.NaN : sign * Number.POSITIVE_INFINITY;
    return sign * 2 ** (exponent - 15) * (1 + mantissa / 1024);
  });
}

/** (roughness, sqrt(1 - nv)) on the texel centres: x (63 / 64) + 0.5 / 64. */
export function ltcTableUvCpu(roughness: number, nv: number): [number, number] {
  const clamp = (x: number) => Math.min(Math.max(x, 0), 1);
  const s = (LTC_TABLE_SIZE - 1) / LTC_TABLE_SIZE;
  const b = 0.5 / LTC_TABLE_SIZE;
  return [clamp(roughness) * s + b, Math.sqrt(1 - clamp(nv)) * s + b];
}

/** A bilinear sample of a decoded table at uv, clamped to the edge texels (what a linear sampler returns). */
export function ltcTableSampleCpu(table: Float32Array, uv: [number, number]): Vec4 {
  const n = LTC_TABLE_SIZE;
  const x = Math.min(Math.max(uv[0] * n - 0.5, 0), n - 1);
  const y = Math.min(Math.max(uv[1] * n - 0.5, 0), n - 1);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(x0 + 1, n - 1);
  const y1 = Math.min(y0 + 1, n - 1);
  const fx = x - x0;
  const fy = y - y0;
  const at = (i: number, j: number, k: number) => table[(j * n + i) * 4 + k]!;
  return [0, 1, 2, 3].map((k) => (at(x0, y0, k) * (1 - fx) + at(x1, y0, k) * fx) * (1 - fy) + (at(x0, y1, k) * (1 - fx) + at(x1, y1, k) * fx) * fy) as Vec4;
}

/** The inverse transform of a matrix-table texel: columns (x, 0, y), (0, 1, 0), (z, 0, w). */
export function ltcInverseMatrixCpu(t1: Vec4): Mat3 {
  return [
    [t1[0], 0, t1[1]],
    [0, 1, 0],
    [t1[2], 0, t1[3]],
  ];
}

/** The rows (T1, T2, N) of the shading frame, as a matrix that maps world vectors to local ones. */
export function ltcFrameCpu(normal: Vec3, view: Vec3): Mat3 {
  const n = vector('ltcFrameCpu', 'normal', normal);
  const v = vector('ltcFrameCpu', 'view', view);
  let t1 = sub(v, scale(n, dot(v, n)));
  if (dot(t1, t1) < 1e-12) {
    const fallback: Vec3 = Math.abs(n[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0];
    t1 = sub(fallback, scale(n, dot(fallback, n)));
  }
  t1 = normalize(t1);
  const t2 = cross(n, t1);
  // Columns of the transpose of [t1 t2 n].
  return [
    [t1[0], t2[0], n[0]],
    [t1[1], t2[1], n[1]],
    [t1[2], t2[2], n[2]],
  ];
}

/** acos(a.b) (a x b) / |a x b| for unit vectors (the vector integral of one edge). */
export function ltcEdgeIntegralCpu(a: Vec3, b: Vec3): Vec3 {
  const c = cross(a, b);
  const s = Math.hypot(...c);
  const theta = Math.acos(Math.min(Math.max(dot(a, b), -1), 1));
  return s < 1e-15 ? [0, 0, 0] : scale(c, theta / s);
}

/** The local polygon clipped against z = 0 and integrated, lit side positive. */
export function ltcClippedIntegralCpu(vertices: Vec3[], twoSided: boolean): number {
  const clipped: Vec3[] = [];
  vertices.forEach((a, i) => {
    const b = vertices[(i + 1) % vertices.length]!;
    if (a[2] >= 0) clipped.push(a);
    if (a[2] >= 0 !== b[2] >= 0) {
      const t = a[2] / (a[2] - b[2]);
      clipped.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  });
  if (clipped.length < 3) return 0;
  let sum = 0;
  clipped.forEach((a, i) => {
    sum += ltcEdgeIntegralCpu(normalize(a), normalize(clipped[(i + 1) % clipped.length]!))[2];
  });
  const e = -sum / (2 * Math.PI);
  return twoSided ? Math.abs(e) : Math.max(e, 0);
}

/** The integral of D_o over a convex world-space polygon of 3 to 8 vertices. */
export function ltcPolygonLightCpu(normal: Vec3, view: Vec3, position: Vec3, inverseMatrix: Mat3, vertices: Vec3[], twoSided: boolean): number {
  const fn = 'ltcPolygonLightCpu';
  const p = vector(fn, 'position', position);
  if (!Array.isArray(vertices) || vertices.length < 3 || vertices.length > LTC_MAX_VERTICES) {
    fail(fn, `vertices must hold 3 to ${LTC_MAX_VERTICES} points, got ${Array.isArray(vertices) ? vertices.length : String(vertices)}.`);
  }
  const frame = ltcFrameCpu(normal, view);
  return ltcClippedIntegralCpu(
    vertices.map((x, i) => apply(inverseMatrix, apply(frame, sub(vector(fn, `vertices[${i}]`, x), p)))),
    twoSided,
  );
}

/** A rectangle from its centre and perpendicular half-extent vectors; it emits towards halfX x halfY. */
export function ltcRectLightCpu(normal: Vec3, view: Vec3, position: Vec3, inverseMatrix: Mat3, centre: Vec3, halfX: Vec3, halfY: Vec3, twoSided: boolean): number {
  const c = vector('ltcRectLightCpu', 'centre', centre);
  const x = vector('ltcRectLightCpu', 'halfX', halfX);
  const y = vector('ltcRectLightCpu', 'halfY', halfY);
  const corner = (sx: number, sy: number): Vec3 => [c[0] + sx * x[0] + sy * y[0], c[1] + sx * x[1] + sy * y[1], c[2] + sx * x[2] + sy * y[2]];
  return ltcPolygonLightCpu(normal, view, position, inverseMatrix, [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], twoSided);
}

/** f0 t2.x + (1 - f0) t2.y. */
export function ltcSpecularScaleCpu(t2: Vec4, f0: Vec3): Vec3 {
  return f0.map((f) => f * t2[0] + (1 - f) * t2[1]) as Vec3;
}

export interface LtcTables {
  /** 64 x 64 rgba16float: the inverse-matrix terms at ltcTableUv(roughness, nv). */
  readonly matrix: Texture;
  /** 64 x 64 rgba16float: (magnitude, Fresnel term, 0, sphere form factor). */
  readonly amplitude: Texture;
  /** Linear filtering, clamp to edge. */
  readonly sampler: GPUSampler;
  /** Destroys both textures. Calling it again does nothing. */
  dispose(): void;
}

/** Uploads the authors' tables (their half floats as they are). */
export function createLtcTables(gpu: Gpu, options: { readonly label?: string } = {}): LtcTables {
  if (!options || typeof options !== 'object') fail('createLtcTables', `options must be an object, got ${String(options)}.`);
  const label = options.label ?? 'ltc-area-lights';
  const upload = (base64: string, name: string) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const t = texture(gpu, { kind: '2d', size: [LTC_TABLE_SIZE, LTC_TABLE_SIZE], format: 'rgba16float', usage: ['texture_binding', 'copy_dst', 'copy_src'], label: `${label}-${name}` });
    gpu.gpu.queue.writeTexture({ texture: t.gpu }, bytes, { bytesPerRow: LTC_TABLE_SIZE * 8 }, [LTC_TABLE_SIZE, LTC_TABLE_SIZE, 1]);
    return t;
  };
  const matrix = upload(LTC_MATRIX_TABLE, 'matrix');
  let amplitude: Texture;
  try {
    amplitude = upload(LTC_AMPLITUDE_TABLE, 'amplitude');
  } catch (error) {
    matrix.destroy();
    throw error;
  }
  let disposed = false;
  return {
    matrix,
    amplitude,
    sampler: sampler(gpu, { minFilter: 'linear', magFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' }),
    dispose() {
      if (disposed) return;
      disposed = true;
      matrix.destroy();
      amplitude.destroy();
    },
  };
}
