type Pair = readonly [number, number];
type Vector = readonly [number, number, number];

export interface DepthPointObscuranceOptions {
  /** Distance in metres within which a surface counts. */
  radius: number;
  /** Darkening scale; zero turns it off. */
  strength: number;
  /** Fraction of the camera distance ignored above the tangent plane. */
  bias: number;
  /** Depth difference in metres at which the filter stops. */
  edge: number;
  /** Vertical field of view in radians; set this or `focal`. */
  fovY: number;
  /** Focal length in pixels; set this or `fovY`. */
  focal?: number;
  /** Exponent applied to the visibility. */
  contrast: number;
  /** Points read per pixel, 1 to 64. More is smoother and costs in proportion. */
  taps: number;
}

/** Validated settings for a depth image of `size`, with the focal length in pixels. */
export function depthPointObscuranceUniform(size: Pair, input: Partial<DepthPointObscuranceOptions> = {}) {
  if (size.length !== 2 || size.some((x) => !Number.isSafeInteger(x) || x < 1))
    throw new RangeError('size must be two positive integers');
  const settings = { contrast: 1, radius: 0.5, strength: 1, bias: 0.001, edge: 0.1, fovY: Math.PI / 3, taps: 12, ...input };
  const positive = new Set(['contrast', 'edge', 'radius', 'fovY']);
  for (const key of ['radius', 'strength', 'bias', 'edge', 'fovY', 'contrast'] as const) {
    const value = settings[key];
    const single = Math.fround(value);
    if (!Number.isFinite(single) || value < 0 || (positive.has(key) && single === 0) || (key === 'fovY' && value >= Math.PI))
      throw new RangeError(`invalid ${key}`);
  }
  if (!Number.isInteger(settings.taps) || settings.taps < 1 || settings.taps > 64) throw new RangeError('invalid taps');
  if (input.focal !== undefined && input.fovY !== undefined) throw new RangeError('supply focal or fovY, not both');
  const focal = input.focal ?? size[1] / (2 * Math.tan(settings.fovY / 2));
  if (!(Math.fround(focal) > 0) || !Number.isFinite(Math.fround(focal))) throw new RangeError('invalid focal');
  const { radius, strength, bias, edge, contrast, taps } = settings;
  return { radius, strength, bias, edge, focal, contrast, taps };
}

export function depthPointObscurancePositionCpu([x, y]: Pair, [w, h]: Pair, d: number, focal: number): Vector {
  return [((2 * x + 1 - w) * d) / (2 * focal), ((h - 2 * y - 1) * d) / (2 * focal), -d];
}

const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vector, b: Vector): Vector => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

export function depthPointObscuranceTermCpu(v: Vector, n: Vector, d: number, radius: number, bias: number) {
  const length = Math.hypot(...v);
  const t = length / radius;
  if (length === 0 || t >= 1) return 0;
  return (Math.max(0, dot(v, n) - bias * d) / length) * 1.875 * (1 - t * t) ** 2;
}

const ORDERED = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export function depthPointObscurancePhaseCpu([x, y]: Pair): Pair {
  const index = ORDERED[(y & 3) * 4 + (x & 3)]!;
  return [(index + 0.5) / 16, (((7 * index + 3) % 16) + 0.5) / 16];
}

export function depthPointObscuranceTapCpu(i: number, taps: number, phase: Pair): Pair {
  const angle = 2 * Math.PI * phase[0] + Math.PI * (3 - Math.sqrt(5)) * i;
  const r = (i + phase[1]) / taps;
  return [r * Math.cos(angle), r * Math.sin(angle)];
}

export function depthPointObscuranceWeightCpu(delta: number, edge: number) {
  return Math.max(0, 1 - Math.abs(delta) / edge);
}

/** The unfiltered visibility of every pixel, in doubles. Units are metres; zero depth is sky. */
export function depthPointObscuranceRawCpu(depth: ArrayLike<number>, size: Pair, input: Partial<DepthPointObscuranceOptions> = {}) {
  const { radius, strength, bias, focal, contrast, taps } = depthPointObscuranceUniform(size, input);
  const [w, h] = size;
  if (depth.length !== w * h || Array.from(depth).some((z) => !Number.isFinite(z) || z < 0)) throw new RangeError('invalid depth');
  const at = (x: number, y: number) => depth[y * w + x]!;
  const position = (x: number, y: number, z: number) => depthPointObscurancePositionCpu([x, y], size, z, focal);
  return Float64Array.from(depth, (d, index) => {
    if (d === 0) return 1;
    const x = index % w;
    const y = Math.floor(index / w);
    const centre = position(x, y, d);
    // The difference along one image axis, towards whichever existing neighbour is nearer in depth.
    function tangent(dx: number, dy: number): Vector {
      const hasBefore = x - dx >= 0 && y - dy >= 0;
      const hasAfter = x + dx < w && y + dy < h;
      if (!hasBefore && !hasAfter) return [0, 0, 0];
      const before = hasBefore ? at(x - dx, y - dy) : Infinity;
      const after = hasAfter ? at(x + dx, y + dy) : Infinity;
      return !hasAfter || (hasBefore && Math.abs(before - d) < Math.abs(after - d))
        ? sub(centre, position(x - dx, y - dy, before))
        : sub(position(x + dx, y + dy, after), centre);
    }
    const [a, b, c] = tangent(0, 1);
    const [e, f, g] = tangent(1, 0);
    const cross: Vector = [b * g - c * f, c * e - a * g, a * f - b * e];
    const length = Math.hypot(...cross);
    const n: Vector = length === 0 ? [0, 0, 1] : [cross[0] / length, cross[1] / length, cross[2] / length];
    const reach = (radius * focal) / d;
    const phase = depthPointObscurancePhaseCpu([x, y]);
    let sum = 0;
    for (let i = 0; i < taps; i++) {
      const tap = depthPointObscuranceTapCpu(i, taps, phase);
      const u = Math.floor(x + 0.5 + reach * tap[0]);
      const v = Math.floor(y + 0.5 + reach * tap[1]);
      if (u < 0 || u >= w || v < 0 || v >= h) continue;
      const z = at(u, v);
      if (z > 0) sum += depthPointObscuranceTermCpu(sub(position(u, v, z), centre), n, d, radius, bias);
    }
    return Math.max(0, 1 - (strength * sum) / taps) ** contrast;
  });
}

/** One pass of the depth-aware 1 2 2 2 1 filter along (dx, dy), in doubles. */
export function depthPointObscuranceFilterCpu(source: ArrayLike<number>, depth: ArrayLike<number>, [w, h]: Pair, edge: number, dx: number, dy: number) {
  return Float64Array.from(source, (_, index) => {
    const d = depth[index]!;
    if (d === 0) return 1;
    let sum = 0;
    let total = 0;
    for (let k = -2; k <= 2; k++) {
      const x = Math.min(w - 1, Math.max(0, (index % w) + k * dx));
      const y = Math.min(h - 1, Math.max(0, Math.floor(index / w) + k * dy));
      const z = depth[y * w + x]!;
      if (z === 0) continue;
      const weight = (Math.abs(k) === 2 ? 1 : 2) * depthPointObscuranceWeightCpu(z - d, edge);
      sum += weight * source[y * w + x]!;
      total += weight;
    }
    return sum / total;
  });
}

/** The filtered visibility the passes produce, in doubles. */
export function depthPointObscuranceCpu(depth: ArrayLike<number>, size: Pair, input: Partial<DepthPointObscuranceOptions> = {}) {
  const { edge } = depthPointObscuranceUniform(size, input);
  const raw = depthPointObscuranceRawCpu(depth, size, input);
  return depthPointObscuranceFilterCpu(depthPointObscuranceFilterCpu(raw, depth, size, edge, 1, 0), depth, size, edge, 0, 1);
}
