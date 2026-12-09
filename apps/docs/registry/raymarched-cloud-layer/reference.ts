/**
 * CPU reference of the `raymarched-cloud-layer` registry item, written from sections 2, 3 and 5 of its
 * contract and not from the WGSL. Everything is float64 unless a line says f32 (`Math.fround`), in
 * kilometres, planet centre at the origin, y up.
 *
 * It generates the four noise textures texel by texel (`shapeTexel`, `detailTexel`, `weatherTexel`,
 * `curlTexel`, contract 3.2), filters read-back textures the way the sampler does (`sampleVolume`,
 * `sampleImage`: linear, repeating), and answers the functions the shader exports: density (3.3),
 * range (3.4), phase and multiple scattering (3.5), light optical depth (3.6), march noise (3.7),
 * the integration of one ray (3.8) and the aerial perspective (3.9). The two lookups of
 * `sky-view-lut` go through `../sky-view-lut/reference.ts`, fed with the tables read back from
 * the GPU (`skyFromTables`).
 */
import { sampleTable, skyLuminance, skyTransmittance, DEFAULT_MEDIUM, type ReferenceSky, type Table } from '../sky-view-lut/reference';

export type Vec3 = [number, number, number];
export type Vec4 = [number, number, number, number];

// --- scalar and vector helpers ---

const PI = 3.14159265358979;
export const saturate = (x: number): number => Math.min(1, Math.max(0, x));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const fract = (x: number): number => x - Math.floor(x);
export const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = saturate((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};
export const remap = (value: number, low: number, high: number, newLow: number, newHigh: number): number =>
  newLow + ((value - low) / (high - low)) * (newHigh - newLow);
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec3, b: Vec3): Vec3 => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const length = (a: Vec3): number => Math.sqrt(dot(a, a));
export const normalize = (a: Vec3): Vec3 => scale(a, 1 / length(a));
const rad = (degrees: number): number => (degrees * Math.PI) / 180;

/** Unit vector at `elevation` degrees above the horizon and `azimuth` degrees from +x towards +z. */
export function unit(elevation: number, azimuth: number): Vec3 {
  const e = rad(elevation);
  const a = rad(azimuth);
  return [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)];
}

// --- constants (contract 3.1) ---

export const BOTTOM = 1.6;
export const TOP = 4.2;
export const SHAPE_SCALE = 7.0;
export const DETAIL_SCALE = 1.1;
export const WEATHER_SCALE = 80;
export const CURL_STRENGTH_0 = 0.25;
export const DETAIL_LOD_DISTANCE = 32;
export const WIND_SPEED = 0.03;
export const MARCH_STEPS = 160;
export const MIN_MARCH_STEPS = 80;
export const MAX_MARCH_STEPS = 320;
export const EDGE_DENSITY = 0.12;
export const LIGHT_STEPS = 6;
export const MAX_MARCH_DISTANCE = 70;
export const EXTINCTION = 32;
export const ALBEDO = 0.97;
export const FORWARD_G = 0.75;
export const BACK_G = -0.3;
export const MS_OCTAVES = 6;
export const MS_SCATTER = 0.5;
export const MS_EXTINCTION = 0.5;
export const MS_PHASE = 0.5;
export const HALF_MAX = 65504;

export const SHAPE_SIZE = 128;
export const DETAIL_SIZE = 32;
export const WEATHER_SIZE = 1024;
export const CURL_SIZE = 128;

/** The `RaymarchedCloudLayerLayer` uniform, in km. */
export interface Layer {
  bottom: number;
  top: number;
  coverage: number;
  density: number;
  shapeScale: number;
  detailScale: number;
  weatherScale: number;
  wind: number;
  detailStrength: number;
  groundRadius: number;
  curlStrength: number;
  detailLodDistance: number;
  typeBias: number;
  seed: number;
  offsetX: number;
  offsetZ: number;
}

export interface LayerOptions {
  coverage?: number;
  detail?: number;
  type?: number;
  seed?: number;
  /** Seconds. */
  time?: number;
  /** Camera position, metres (only x and z matter). */
  x?: number;
  z?: number;
  groundRadius?: number;
}

/** The layer uniform for the options, as the mapping of contract 3.1 gives it (stored as f32). */
export function layerFor(options: LayerOptions = {}): Layer {
  const f = Math.fround;
  return {
    bottom: f(BOTTOM),
    top: f(TOP),
    coverage: f(options.coverage ?? 0.45),
    density: 1,
    shapeScale: f(SHAPE_SCALE),
    detailScale: f(DETAIL_SCALE),
    weatherScale: f(WEATHER_SCALE),
    wind: f(WIND_SPEED * (options.time ?? 0)),
    detailStrength: f(1.0 * (options.detail ?? 1)),
    groundRadius: f(options.groundRadius ?? 6360),
    curlStrength: f(CURL_STRENGTH_0 * (options.detail ?? 1)),
    detailLodDistance: f(DETAIL_LOD_DISTANCE),
    typeBias: f(0.5 * (options.type ?? 0)),
    seed: f(options.seed ?? 0),
    offsetX: f((options.x ?? 0) / 1000),
    offsetZ: f((options.z ?? 0) / 1000),
  };
}

// --- hashes and noise (contract 3.2) ---

const u32 = (x: number): number => x >>> 0;
const MUL = 1664525;
const INC = 1013904223;

export function pcg3d(input: [number, number, number]): [number, number, number] {
  let x = u32(Math.imul(input[0], MUL) + INC);
  let y = u32(Math.imul(input[1], MUL) + INC);
  let z = u32(Math.imul(input[2], MUL) + INC);
  x = u32(x + Math.imul(y, z));
  y = u32(y + Math.imul(z, x));
  z = u32(z + Math.imul(x, y));
  x = u32(x ^ (x >>> 16));
  y = u32(y ^ (y >>> 16));
  z = u32(z ^ (z >>> 16));
  x = u32(x + Math.imul(y, z));
  y = u32(y + Math.imul(z, x));
  z = u32(z + Math.imul(x, y));
  return [x, y, z];
}

/** `period` is an integer. `%` truncates, as in WGSL; the double modulo makes the cell non-negative. */
export function hashCell(cell: [number, number, number], period: number): Vec3 {
  const wrapped = cell.map((c) => u32(((c % period) + period) % period)) as [number, number, number];
  const h = pcg3d(wrapped);
  return h.map((v) => ((v >>> 8) & 0xffffff) / 16777215) as Vec3;
}

export function perlin3(p: Vec3, period: number): number {
  const cell: [number, number, number] = [Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2])];
  const f: Vec3 = [p[0] - cell[0], p[1] - cell[1], p[2] - cell[2]];
  const w = f.map((x) => x * x * x * (x * (6 * x - 15) + 10)) as Vec3;
  const c: number[] = [];
  for (let i = 0; i < 8; i++) {
    const o = [i & 1, (i >> 1) & 1, (i >> 2) & 1];
    const h = hashCell([cell[0] + o[0]!, cell[1] + o[1]!, cell[2] + o[2]!], period);
    const g = normalize([h[0] * 2 - 1, h[1] * 2 - 1, h[2] * 2 - 1]);
    c.push(dot(g, [f[0] - o[0]!, f[1] - o[1]!, f[2] - o[2]!]));
  }
  const x = [mix(c[0]!, c[1]!, w[0]), mix(c[2]!, c[3]!, w[0]), mix(c[4]!, c[5]!, w[0]), mix(c[6]!, c[7]!, w[0])];
  const y = [mix(x[0]!, x[1]!, w[1]), mix(x[2]!, x[3]!, w[1])];
  return mix(y[0]!, y[1]!, w[2]) * 1.4;
}

export function worley3(p: Vec3, period: number): number {
  const cell: [number, number, number] = [Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2])];
  const f: Vec3 = [p[0] - cell[0], p[1] - cell[1], p[2] - cell[2]];
  let best = Infinity;
  for (let k = -1; k <= 1; k++) {
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const h = hashCell([cell[0] + i, cell[1] + j, cell[2] + k], period);
        const d: Vec3 = [h[0] + i - f[0], h[1] + j - f[1], h[2] + k - f[2]];
        best = Math.min(best, dot(d, d));
      }
    }
  }
  return Math.sqrt(best);
}

export function perlinFbm(p: Vec3, frequency: number, octaves: number): number {
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const f = frequency * 2 ** i;
    const a = 0.5 ** i;
    sum += perlin3([p[0] * f, p[1] * f, p[2] * f], f) * a;
    norm += a;
  }
  return sum / norm;
}

/** Texel `(i, j, k)` of the 128^3 shape texture, floats in [0, 1] before the 8-bit quantisation. */
export function shapeTexel(i: number, j: number, k: number): Vec4 {
  const p: Vec3 = [(i + 0.5) / SHAPE_SIZE, (j + 0.5) / SHAPE_SIZE, (k + 0.5) / SHAPE_SIZE];
  const perlin = saturate(perlinFbm(p, 3, 6) * 0.5 + 0.5);
  const w = [5, 10, 20].map((n) => 1 - worley3([p[0] * n, p[1] * n, p[2] * n], n));
  return [saturate(remap(perlin, 0, 1, w[0]! * 0.6, 1)), w[0]!, w[1]!, w[2]!];
}

/** Texel `(i, j, k)` of the 32^3 detail texture. */
export function detailTexel(i: number, j: number, k: number): Vec4 {
  const p: Vec3 = [(i + 0.5) / DETAIL_SIZE, (j + 0.5) / DETAIL_SIZE, (k + 0.5) / DETAIL_SIZE];
  const w = [2, 4, 8].map((n) => 1 - worley3([p[0] * n, p[1] * n, p[2] * n], n));
  return [w[0]!, w[1]!, w[2]!, 1];
}

/** Texel `(i, j)` of the 1024^2 weather texture. */
export function weatherTexel(i: number, j: number): Vec4 {
  const p = [(i + 0.5) / WEATHER_SIZE, (j + 0.5) / WEATHER_SIZE];
  const fronts = perlinFbm([p[0]!, p[1]!, 0.37], 2, 3) * 0.5 + 0.5;
  const cells = perlinFbm([p[0]! + 0.5, p[1]! + 0.25, 0.91], 6, 4) * 0.5 + 0.5;
  return [
    saturate(remap(mix(fronts, cells, 0.65), 0.38, 0.74, 0, 1)),
    saturate(remap(perlinFbm([p[0]!, p[1]!, 0.71], 2, 3) * 0.5 + 0.5, 0.35, 0.7, 0, 1)),
    saturate(perlinFbm([p[0]!, p[1]!, 0.13], 8, 3) * 0.5 + 0.5),
    1,
  ];
}

/** Texel `(i, j)` of the 128^2 curl texture. */
export function curlTexel(i: number, j: number): Vec4 {
  const e = 1 / CURL_SIZE;
  const x = (i + 0.5) / CURL_SIZE;
  const y = (j + 0.5) / CURL_SIZE;
  const P = (a: number, b: number) => perlinFbm([a, b, 0.61], 4, 4);
  const cx = (P(x, y + e) - P(x, y - e)) / (2 * e);
  const cy = -(P(x + e, y) - P(x - e, y)) / (2 * e);
  return [clamp(cx * 0.02, -1, 1) * 0.5 + 0.5, clamp(cy * 0.02, -1, 1) * 0.5 + 0.5, 0, 1];
}

/** What the hardware stores: `round(x * 255)`. */
export const quantise = (x: number): number => Math.round(clamp(x, 0, 1) * 255);

// --- filtering of read-back textures: linear, repeat ---

/** The four noise textures as read back from the GPU: rgba8, row-major, slice by slice. */
export interface NoiseTextures {
  shape: Uint8Array;
  detail: Uint8Array;
  weather: Uint8Array;
  curl: Uint8Array;
}

const wrap = (i: number, n: number): number => ((i % n) + n) % n;

/** Trilinear lookup at normalised `(u, v, w)`: texel coordinate `u n - 0.5`, indices wrapped. */
export function sampleVolume(data: Uint8Array, n: number, u: number, v: number, w: number): Vec4 {
  const x = u * n - 0.5;
  const y = v * n - 0.5;
  const z = w * n - 0.5;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const z0 = Math.floor(z);
  const fx = x - x0;
  const fy = y - y0;
  const fz = z - z0;
  const out: Vec4 = [0, 0, 0, 0];
  for (let dz = 0; dz < 2; dz++) {
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const weight = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy) * (dz ? fz : 1 - fz);
        const base = ((wrap(z0 + dz, n) * n + wrap(y0 + dy, n)) * n + wrap(x0 + dx, n)) * 4;
        for (let c = 0; c < 4; c++) out[c] += (data[base + c]! / 255) * weight;
      }
    }
  }
  return out;
}

/** Bilinear lookup at normalised `(u, v)`, repeating. */
export function sampleImage(data: Uint8Array, n: number, u: number, v: number): Vec4 {
  const x = u * n - 0.5;
  const y = v * n - 0.5;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const out: Vec4 = [0, 0, 0, 0];
  for (let dy = 0; dy < 2; dy++) {
    for (let dx = 0; dx < 2; dx++) {
      const weight = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy);
      const base = (wrap(y0 + dy, n) * n + wrap(x0 + dx, n)) * 4;
      for (let c = 0; c < 4; c++) out[c] += (data[base + c]! / 255) * weight;
    }
  }
  return out;
}

// --- weather and density (contract 3.3) ---

export const heightFraction = (layer: Layer, altitude: number): number => saturate((altitude - layer.bottom) / (layer.top - layer.bottom));

export function heightGradient(hf: number, type: number): number {
  const stratus = smoothstep(0, 0.08, hf) * (1 - smoothstep(0.2, 0.42, hf));
  const cumulus = smoothstep(0, 0.1, hf) * (1 - smoothstep(0.45, 1, hf));
  return mix(stratus, cumulus, type);
}

/** `fract(0.173 seed)` and `fract(0.377 seed)` of the seed offset. */
export function seedOffset(seed: number): [number, number] {
  return [0.31 + fract(0.173 * seed), 0.62 + fract(0.377 * seed)];
}

/** The weather texel filtered at the tangent-plane coordinate `xz` (km, offset already added). */
export function weatherAt(layer: Layer, noise: NoiseTextures, xz: [number, number]): Vec4 {
  const [sx, sz] = seedOffset(layer.seed);
  return sampleImage(
    noise.weather,
    WEATHER_SIZE,
    xz[0] / layer.weatherScale + sx + 0.004 * layer.wind,
    xz[1] / layer.weatherScale + sz + 0.001 * layer.wind,
  );
}

/** `raymarchedCloudLayerDensity`: in [0, density]. `position` in km, planet-centric. */
export function density(layer: Layer, noise: NoiseTextures, position: Vec3, altitude: number, viewDistance: number, cheap: boolean): number {
  const rawHf = heightFraction(layer, altitude);
  if (rawHf <= 0 || rawHf >= 1) return 0;
  const xz: [number, number] = [position[0] + layer.offsetX, position[2] + layer.offsetZ];
  const w = weatherAt(layer, noise, xz);
  const cov = saturate(remap(w[0], 0.3, 0.75, 0, 1) * layer.coverage * 1.2);
  if (cov <= 0) return 0;
  const unwarped: Vec3 = [xz[0] + 53 + 0.02 * layer.wind, altitude, xz[1] + 29];
  const shape = (x: Vec3): Vec4 => sampleVolume(noise.shape, SHAPE_SIZE, x[0], x[1], x[2]);
  const warpSample = shape([
    unwarped[0] / (layer.shapeScale * 2.7) + 0.5,
    unwarped[1] / (layer.shapeScale * 2.7) + 0.2,
    unwarped[2] / (layer.shapeScale * 2.7) + 0.8,
  ]);
  const warp: Vec3 = [warpSample[1] - 0.5, warpSample[2] - 0.5, warpSample[3] - 0.5];
  const p = add(unwarped, scale(warp, layer.shapeScale * 0.22));
  const s = shape(scale(p, 1 / layer.shapeScale));
  const relief = mix(0.7, 1.1, 0.5 * s[0] + 0.3 * s[1] + 0.2 * s[2]);
  const hf = rawHf / (mix(0.7, 1.0, w[2]) * relief);
  if (hf >= 1) return 0;
  const gradient = heightGradient(hf, saturate(w[1] + layer.typeBias));
  if (gradient <= 0) return 0;
  const lowFbm = 0.625 * s[1] + 0.25 * s[2] + 0.125 * s[3];
  let base = saturate(remap(s[0], lowFbm - 1, 1, 0, 1)) * gradient;
  base = saturate(remap(base, 1 - cov, 1, 0, 1));
  base = saturate((base - 0.06) / 0.94);
  if (base <= 0) return 0;
  const interior = mix(0.35, 1, lowFbm) * layer.density;
  if (cheap) return saturate(2.2 * base) * interior;
  const strength = (1 - smoothstep(0.3, 0.6, base)) * layer.detailStrength;
  if (strength <= 0) return saturate(2.2 * base) * interior;
  const L = layer.detailLodDistance;
  const coarseLod = 1 - smoothstep(3 * L, 4 * L, viewDistance);
  let detailFbm = 0.5;
  if (coarseLod > 0) {
    const curlLod = 1 - smoothstep(1.5 * L, 2 * L, viewDistance);
    const fineLod = 1 - smoothstep(0.6 * L, L, viewDistance);
    let q = p;
    if (curlLod > 0) {
      const c = sampleImage(noise.curl, CURL_SIZE, p[0] / (layer.detailScale * 5), p[2] / (layer.detailScale * 5));
      const flow = [c[0] * 2 - 1, c[1] * 2 - 1];
      q = add(p, scale([flow[0]!, 0, flow[1]!], layer.curlStrength * curlLod * (0.3 + 0.7 * hf)));
    }
    const detail = (x: Vec3): Vec4 => sampleVolume(noise.detail, DETAIL_SIZE, x[0], x[1], x[2]);
    const c = detail(scale(q, 1 / layer.detailScale));
    let sampled = 0.625 * c[0] + 0.25 * c[1] + 0.125 * c[2];
    if (fineLod > 0) {
      const k = layer.detailScale * 0.27;
      const f = detail([q[0] / k + 0.5, q[1] / k + 0.5, q[2] / k + 0.5]);
      sampled = mix(sampled, 0.625 * f[0] + 0.25 * f[1] + 0.125 * f[2], 0.3 * fineLod);
    }
    detailFbm = mix(0.5, sampled, coarseLod);
  }
  const modifier = mix(detailFbm, 1 - detailFbm, saturate(8 * hf)) * 0.45 * strength;
  return saturate(saturate(remap(base, modifier, 1, 0, 1)) * 2.2) * interior;
}

// --- range along a ray (contract 3.4) ---

/** `(near, far)` of the ray with the sphere, `(-1, -1)` when it misses. Written as the contract writes it, in f64. */
export function raySphereBoth(o: Vec3, d: Vec3, r: number): [number, number] {
  const b = 2 * dot(d, o);
  const c = dot(o, o) - r * r;
  const delta = b * b - 4 * c;
  if (delta < 0) return [-1, -1];
  const root = Math.sqrt(delta);
  return [(-b - root) / 2, (-b + root) / 2];
}

/** Nearest non-negative intersection of the ray with a sphere at the origin; -1 when there is none (`skyViewLutRaySphere`). */
export function rayHit(o: Vec3, d: Vec3, r: number): number {
  const b = dot(o, d);
  const c = dot(o, o) - r * r;
  const discriminant = b * b - c;
  if (discriminant < 0) return -1;
  const root = Math.sqrt(discriminant);
  const near = -b - root;
  if (near >= 0) return near;
  const far = -b + root;
  return far >= 0 ? far : -1;
}

export interface Range {
  start: number;
  end: number;
  /** False when the ray misses the layer or hits the planet (start = end = 0 then). `end <= start` and `coverage <= 0` are not folded in: the march tests them. */
  valid: boolean;
}

/** The range of the march: 3.4 with the ground test and the 70 km cap (the interface of the shader developer: `end <= start` and `coverage` are the march's business). */
export function range(layer: Layer, o: Vec3, d: Vec3): Range {
  const h = length(o);
  const rB = layer.groundRadius + layer.bottom;
  const rT = layer.groundRadius + layer.top;
  const B = raySphereBoth(o, d, rB);
  const T = raySphereBoth(o, d, rT);
  let start = 0;
  let end = 0;
  let valid: boolean;
  if (h < rB) {
    start = Math.max(B[1], 0);
    end = T[1];
    valid = T[1] > 0;
  } else if (h > rT) {
    if (T[0] < 0) return { start: 0, end: 0, valid: false };
    start = T[0];
    end = B[0] > 0 ? B[0] : T[1];
    valid = true;
  } else {
    start = 0;
    end = B[0] > 0 ? B[0] : T[1];
    valid = true;
  }
  end = Math.min(end, start + MAX_MARCH_DISTANCE);
  if (rayHit(o, d, layer.groundRadius) >= 0) valid = false;
  return valid ? { start, end, valid } : { start: 0, end: 0, valid: false };
}

// --- phase and multiple scattering (contract 3.5) ---

export const henyeyGreenstein = (c: number, g: number): number => (1 - g * g) / (4 * PI * Math.pow(1 + g * g - 2 * g * c, 1.5));
export const dualLobe = (c: number, k: number): number => mix(henyeyGreenstein(c, FORWARD_G * k), henyeyGreenstein(c, BACK_G * k), 0.3);

export function octavePhases(c: number): number[] {
  return Array.from({ length: MS_OCTAVES }, (_, i) => 0.5 ** i * dualLobe(c, 0.5 ** i));
}

/** The closed form of the contract: `sum phases[i] exp(-od 0.5^i)`. */
export function multiScatter(od: number, phases: number[]): number {
  let sum = 0;
  for (let i = 0; i < MS_OCTAVES; i++) sum += phases[i]! * Math.exp(-od * 0.5 ** i);
  return sum;
}

// --- light optical depth (contract 3.6) ---

/** `raymarchedCloudLayerLightOpticalDepth`, already times 32. `noise` is the march noise of the ray. */
export function lightOpticalDepth(layer: Layer, noise: NoiseTextures, position: Vec3, sun: Vec3, viewDistance: number, marchNoise: number): number {
  let t = 0;
  let sum = 0;
  for (let i = 0; i < LIGHT_STEPS; i++) {
    const s = 0.02 * 2 ** i;
    const distance = t + s * (i < 3 ? mix(0.25, 0.75, marchNoise) : 0.5);
    const p = add(position, scale(sun, distance));
    const near = i < 3;
    const rho = density(layer, noise, p, length(p) - layer.groundRadius, viewDistance, !near);
    sum += (near ? s : 0.75 * s) * rho;
    t += s;
  }
  return EXTINCTION * sum;
}

/** The distances of the six light samples, km. */
export function lightSampleDistances(marchNoise: number): number[] {
  const out: number[] = [];
  let t = 0;
  for (let i = 0; i < LIGHT_STEPS; i++) {
    const s = 0.02 * 2 ** i;
    out.push(t + s * (i < 3 ? mix(0.25, 0.75, marchNoise) : 0.5));
    t += s;
  }
  return out;
}

// --- march noise (contract 3.7) ---

export function pcg2d(input: [number, number]): [number, number] {
  let x = u32(Math.imul(input[0], MUL) + INC);
  let y = u32(Math.imul(input[1], MUL) + INC);
  x = u32(x + Math.imul(y, MUL));
  y = u32(y + Math.imul(x, MUL));
  x = u32(x ^ (x >>> 16));
  y = u32(y ^ (y >>> 16));
  x = u32(x + Math.imul(y, MUL));
  y = u32(y + Math.imul(x, MUL));
  x = u32(x ^ (x >>> 16));
  y = u32(y ^ (y >>> 16));
  return [x, y];
}

/** `noise(texel)` evaluated in f32. */
export function marchNoise(texel: [number, number]): number {
  const x = pcg2d([u32(texel[0]), u32(texel[1])])[0];
  const q = Math.fround(Math.fround(x) / 4294967296);
  return q - Math.floor(q);
}

// --- the sky lookups ---

/**
 * A `ReferenceSky` of `sky-view-lut`'s reference whose transmittance and sky-view tables are the ones
 * read back from the GPU (`rgba16float` read as floats). `uniform` is `skyViewLutUniform(sky)`.
 */
export function skyFromTables(
  uniform: { sunDirection: number[]; sunIlluminance: number[]; observerHeight: number; sunAngularRadius: number },
  transmittance: Table,
  skyView: Table,
): ReferenceSky {
  return {
    medium: DEFAULT_MEDIUM,
    // The uniform is stored as f32 on the GPU.
    observerHeight: Math.fround(uniform.observerHeight),
    sunDirection: [Math.fround(uniform.sunDirection[0]!), Math.fround(uniform.sunDirection[1]!), Math.fround(uniform.sunDirection[2]!)],
    sunIlluminance: [Math.fround(uniform.sunIlluminance[0]!), Math.fround(uniform.sunIlluminance[1]!), Math.fround(uniform.sunIlluminance[2]!)],
    sunAngularRadius: Math.fround(uniform.sunAngularRadius),
    transmittance,
    multiScatter: { width: 0, height: 0, data: new Float64Array(0) },
    skyView,
  };
}

/** A table of rgba texels from the floats of a read-back `rgba16float` target. */
export function tableFromFloats(width: number, height: number, floats: ArrayLike<number>): Table {
  return { width, height, data: Float64Array.from(floats as ArrayLike<number> as number[]) };
}

export { sampleTable };

// --- integration (contract 3.8 and 3.9) ---

/** Sky ambient `A`: one lookup of the sky-view table at zenith cosine 0.5, 90 degrees from the sun's azimuth. */
export function skyAmbientTerm(sky: ReferenceSky): Vec3 {
  const L = sky.sunDirection;
  const k = Math.sqrt(0.75);
  let a: Vec3 = [k, 0.5, 0];
  if (L[0] * L[0] + L[2] * L[2] >= 1e-12) {
    const h = Math.hypot(L[0], L[2]);
    const hx = L[0] / h;
    const hz = L[2] / h;
    a = [-k * hz, 0.5, k * hx];
  }
  return skyLuminance(sky, a);
}

/** Ground bounce `G`. */
export function groundBounceTerm(sky: ReferenceSky, groundRadius: number): Vec3 {
  const L = sky.sunDirection;
  const t = skyTransmittance(sky, groundRadius, L[1]);
  return scale(mul(sky.sunIlluminance, t), (0.15 * Math.max(L[1], 0)) / PI);
}

/** The aerial perspective of contract 3.9; `d` is the mean depth in km. */
export function aerial(sky: ReferenceSky, lum: Vec3, opacity: number, o: Vec3, dir: Vec3, d: number): Vec3 {
  const r0 = length(o);
  const mu0 = dot(o, dir) / r0;
  const rd = Math.sqrt(d * d + 2 * r0 * mu0 * d + r0 * r0);
  const mud = (r0 * mu0 + d) / rd;
  const total = skyTransmittance(sky, r0, mu0);
  const atCloud = skyTransmittance(sky, rd, mud);
  const air: Vec3 = [0, 1, 2].map((c) => clamp(total[c]! / Math.max(atCloud[c]!, 1e-6), 0, 1)) as Vec3;
  const haze: Vec3 = [0, 1, 2].map((c) => clamp((1 - air[c]!) / Math.max(1 - total[c]!, 1e-4), 0, 1)) as Vec3;
  const clamped: Vec3 = [dir[0], Math.max(dir[1], 0), dir[2]];
  const skyDir = normalize(clamped);
  const radiance = skyLuminance(sky, skyDir);
  return [0, 1, 2].map((c) => lum[c]! * air[c]! + radiance[c]! * haze[c]! * opacity) as Vec3;
}

export interface MarchResult {
  /** Premultiplied rgb then transmittance. */
  value: Vec4;
  /** Primary samples taken (iterations that evaluated the density), for diagnostics. */
  iterations: number;
}

/** The empty texel. */
export const EMPTY: Vec4 = [0, 0, 0, 1];

/** `raymarchedCloudLayerMarch` for one ray; `noise` is the march noise of its texel. */
export function march(layer: Layer, noise: NoiseTextures, sky: ReferenceSky, o: Vec3, dir: Vec3, marchNoiseValue: number): MarchResult {
  const E = sky.sunIlluminance;
  const L = sky.sunDirection;
  const r = range(layer, o, dir);
  if (!r.valid || r.end <= r.start || layer.coverage <= 0) return { value: [...EMPTY], iterations: 0 };
  const { start, end } = r;
  const budget = mix(MARCH_STEPS, MIN_MARCH_STEPS, Math.abs(dir[1]));
  const fine = Math.max(0.02, (end - start) / budget);
  const coarse = 2 * fine;
  const A = skyAmbientTerm(sky);
  const G = groundBounceTerm(sky, layer.groundRadius);
  const octave = octavePhases(dot(dir, L));
  let t = start + fine * marchNoiseValue;
  let T = 1;
  let lum: Vec3 = [0, 0, 0];
  let depthSum = 0;
  let emptyCount = 0;
  let isCoarse = false;
  let iterations = 0;
  for (let i = 0; i < MAX_MARCH_STEPS; i++) {
    if (t >= end || T < 0.01 || i >= budget) break;
    const pos = add(o, scale(dir, t));
    const alt = length(pos) - layer.groundRadius;
    const rho = density(layer, noise, pos, alt, t, false);
    if (rho <= 0) {
      emptyCount += 1;
      isCoarse = emptyCount > 3;
      t += isCoarse ? coarse : fine;
      continue;
    }
    if (isCoarse) {
      isCoarse = false;
      emptyCount = 0;
      t -= coarse - fine;
      continue;
    }
    iterations++;
    emptyCount = 0;
    const step = rho < EDGE_DENSITY ? fine / 2 : fine;
    const hf = heightFraction(layer, alt);
    const up = scale(pos, 1 / length(pos));
    const muS = dot(up, L);
    const shadowed = L[1] < 0.06 && rayHit(add(pos, scale(up, 0.01)), L, layer.groundRadius) >= 0;
    const tSun = scale(skyTransmittance(sky, layer.groundRadius + alt, muS), shadowed ? 0 : 1);
    const od = lightOpticalDepth(layer, noise, pos, L, t, marchNoiseValue);
    const ambientScale = mix(0.12, 0.75, hf) * Math.exp(-0.3 * od * saturate(1.5 * L[1]));
    const ms = multiScatter(od, octave);
    const sigma = EXTINCTION * rho;
    const Ts = Math.exp(-sigma * step);
    const S: Vec3 = [0, 1, 2].map((c) => ALBEDO * sigma * (E[c]! * tSun[c]! * ms + A[c]! * ambientScale + G[c]! * (1 - hf) * 0.1)) as Vec3;
    lum = add(lum, scale(S, (T * (1 - Ts)) / sigma));
    depthSum += t * T * (1 - Ts);
    T *= Ts;
    t += step;
  }
  const opacity = 1 - T;
  if (opacity <= 0) return { value: [...EMPTY], iterations };
  const depth = depthSum / opacity;
  const colour = aerial(sky, lum, opacity, o, dir, depth).map((v) => Math.min(v, HALF_MAX)) as Vec3;
  return { value: [colour[0], colour[1], colour[2], T], iterations };
}

// --- the caller's camera (contract 2 and 3.10) ---

export interface Camera {
  position: Vec3;
  rayForward: Vec3;
  rayRight: Vec3;
  rayUp: Vec3;
}

/** A camera at `position` metres looking at `elevation` / `azimuth` degrees with a vertical field of view in degrees. */
export function cameraLooking(position: Vec3, elevation: number, azimuth: number, fovDegrees: number, aspect: number): Camera {
  const forward = unit(elevation, azimuth);
  const worldUp: Vec3 = [0, 1, 0];
  const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const right = normalize(cross(forward, worldUp));
  const up = cross(right, forward);
  const tanHalf = Math.tan(rad(fovDegrees) / 2);
  return { position, rayForward: forward, rayRight: scale(right, tanHalf * aspect), rayUp: scale(up, tanHalf) };
}

/** The ray of view texel `(i, j)` of a `size` target: the texel centre, row 0 on top (contract 2). */
export function texelRay(camera: Camera, size: readonly [number, number], texel: readonly [number, number]): Vec3 {
  const u = (texel[0] + 0.5) / size[0];
  const v = (texel[1] + 0.5) / size[1];
  const ndcX = 2 * u - 1;
  const ndcY = 1 - 2 * v;
  return normalize(add(add(camera.rayForward, scale(camera.rayRight, ndcX)), scale(camera.rayUp, ndcY)));
}

/** The ray origin: km, planet-centric, `y` raised to at least 1 m (contract 2). */
export function rayOrigin(position: Vec3, groundRadius = 6360): Vec3 {
  return [0, groundRadius + Math.max(position[1], 1) / 1000, 0];
}

/** View target size for an output size (contract 3.10). */
export function viewSize(output: readonly [number, number], renderScale: number): [number, number] {
  return [Math.max(1, Math.round(output[0] / renderScale)), Math.max(1, Math.round(output[1] / renderScale))];
}

/** The cloud of one view texel (the whole shader of `passes/march.wgsl`), for a view target of `size`. */
export function marchTexel(layer: Layer, noise: NoiseTextures, sky: ReferenceSky, camera: Camera, size: readonly [number, number], texel: [number, number]): MarchResult {
  const dir = texelRay(camera, size, texel);
  return march(layer, noise, sky, rayOrigin(camera.position, layer.groundRadius), dir, marchNoise(texel));
}

/** Element `k` of a fixed integer sequence in `[0, total)` (the murmur3 finalizer of `k`), used to choose test points: spread, repeatable, no random numbers. */
export function sequence(k: number, total: number): number {
  let h = u32(k + 0x9e3779b9);
  h = u32(h ^ (h >>> 16));
  h = u32(Math.imul(h, 0x85ebca6b));
  h = u32(h ^ (h >>> 13));
  h = u32(Math.imul(h, 0xc2b2ae35));
  h = u32(h ^ (h >>> 16));
  return h % total;
}
