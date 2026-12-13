type Pair = readonly [number, number];
type Vector = readonly [number, number, number];
export interface ScalableAmbientOptions {
  radius: number;
  strength: number;
  bias: number;
  edge: number;
  fovY: number;
  focal?: number;
  contrast: number;
}
export function scalableAmbientUniform(size: Pair, input: Partial<ScalableAmbientOptions> = {}) {
  if (size.length !== 2 || size.some((x) => !Number.isSafeInteger(x) || x < 1))
    throw new RangeError('size must be two positive integers');
  const settings = {
    contrast: 1,
    radius: 0.5,
    strength: 0.15,
    bias: 0.001,
    edge: 0.1,
    fovY: Math.PI / 3,
    ...input,
  };
  for (const key of ['radius', 'strength', 'bias', 'edge', 'fovY', 'contrast'] as const) {
    const value = settings[key];
    if (
      !Number.isFinite(value) ||
      !Number.isFinite(Math.fround(value)) ||
      value < 0 ||
      ((key === 'contrast' || key === 'edge' || key === 'radius' || key === 'fovY') && Math.fround(value) === 0) ||
      (key === 'fovY' && value >= Math.PI)
    )
      throw new RangeError(`invalid ${key}`);
  }
  const { fovY, radius, strength, bias, edge } = settings;
  if (input.focal !== undefined && input.fovY !== undefined)
    throw new RangeError('supply focal or fovY, not both');
  const focal = input.focal ?? size[1] / (2 * Math.tan(fovY / 2));
  if (!(Math.fround(focal) > 0) || !Number.isFinite(focal)) throw new RangeError('invalid focal');
  if (!Number.isFinite(Math.fround(focal))) throw new RangeError('invalid focal or fovY');
  return { radius, strength, bias, edge, focal, contrast: settings.contrast };
}
export function scalableAmbientPositionCpu([x, y]: Pair, [w, h]: Pair, d: number, focal: number): Vector {
  return [((2 * x + 1 - w) * d) / (2 * focal), ((h - 2 * y - 1) * d) / (2 * focal), -d];
}
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vector, b: Vector): Vector => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export function scalableAmbientContributionCpu(v: Vector, n: Vector, d: number, radius: number, bias: number) {
  const r2 = dot(v, v);
  return r2 > radius * radius ? 0 : Math.max(0, dot(n, v) - d * bias) / (r2 + 0.0001);
}
export function scalableAmbientWeightCpu(offset: number, delta: number, edge: number) {
  return Math.exp(-0.5 * (offset / 1.5) ** 2) * Math.max(0, 1 - Math.abs(delta) / edge);
}

// Independent double reference: walk from a selected coarse texel back to its
// original pixel instead of constructing three images. Units are metres.
export function scalableAmbientCpu(
  depth: ArrayLike<number>,
  size: Pair,
  input: Partial<ScalableAmbientOptions> = {},
) {
  const { radius, strength, bias, edge, focal, contrast } = scalableAmbientUniform(size, input);
  const [w, h] = size;
  if (depth.length !== w * h || Array.from(depth).some((z) => !Number.isFinite(z) || z < 0))
    throw new RangeError('invalid depth');
  const at = (x: number, y: number) =>
    depth[Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))]!;
  function coarse(x: number, y: number, level: number) {
    let i = x >> level,
      j = y >> level;
    while (level > 0) {
      level--;
      const a = i,
        b = j;
      i = Math.min(2 * a + 1 - (b % 2), Math.ceil(w / 2 ** level) - 1);
      j = Math.min(2 * b + 1 - (a % 2), Math.ceil(h / 2 ** level) - 1);
    }
    return at(i, j);
  }
  const raw = Float64Array.from(depth, (d, index) => {
    if (d === 0) return 1;
    const x = index % w,
      y = Math.floor(index / w);
    const pos = (u: number, v: number, z: number) => scalableAmbientPositionCpu([u, v], size, z, focal);
    const p = pos(x, y, d);
    function tangent(dx: number, dy: number) {
      const l = at(x - dx, y - dy),
        r = at(x + dx, y + dy);
      return Math.abs(l - d) < Math.abs(r - d) ? sub(p, pos(x - dx, y - dy, l)) : sub(pos(x + dx, y + dy, r), p);
    }
    const [a, b, c] = tangent(0, 1),
      [e, f, g] = tangent(1, 0);
    const cross: Vector = [b * g - c * f, c * e - a * g, a * f - b * e];
    const len = Math.hypot(...cross);
    const n: Vector = len === 0 ? [0, 0, 1] : [cross[0] / len, cross[1] / len, cross[2] / len];
    const phi = (((30 * x) ^ y) + 10 * x * y) & 65535;
    let sum = 0;
    for (let i = 0; i < 9; i++) {
      const alpha = (i + 0.5) / 9,
        r = (alpha * radius * focal) / d,
        t = 14 * Math.PI * alpha + phi;
      const u = Math.round(x + r * Math.cos(t)),
        v = Math.round(y + r * Math.sin(t));
      if (u < 0 || u >= w || v < 0 || v >= h) continue;
      const z = coarse(u, v, Math.min(3, Math.max(0, Math.floor(Math.log2(r / 8)))));
      if (z > 0) sum += scalableAmbientContributionCpu(sub(pos(u, v, z), p), n, d, radius, bias);
    }
    return Math.max(0, 1 - (2 * strength * sum) / 9) ** contrast;
  });
  // The four pixels in a fragment quad share samples only across shallow depth changes.
  const prefiltered = raw.map((_, index) => {
    const d = depth[index]!;
    if (!d) return 1;
    const x0 = (index % w) & ~1,
      y0 = Math.floor(index / w) & ~1;
    let sum = 0,
      total = 0;
    for (let y = y0; y < Math.min(h, y0 + 2); y++)
      for (let x = x0; x < Math.min(w, x0 + 2); x++) {
        const z = at(x, y);
        if (!z) continue;
        const weight = Math.max(0, 1 - Math.abs(z - d) / edge);
        sum += raw[y * w + x]! * weight;
        total += weight;
      }
    return sum / total;
  });
  function blur(src: Float64Array, dx: number, dy: number) {
    return src.map((_, index) => {
      const d = depth[index]!;
      if (!d) return 1;
      let sum = 0,
        total = 0;
      for (let k = -3; k <= 3; k++) {
        const x = Math.min(w - 1, Math.max(0, (index % w) + k * dx)),
          y = Math.min(h - 1, Math.max(0, Math.floor(index / w) + k * dy));
        const weight = at(x, y) > 0 ? scalableAmbientWeightCpu(k, d - at(x, y), edge) : 0;
        sum += weight * src[y * w + x]!;
        total += weight;
      }
      return sum / total;
    });
  }
  return blur(blur(prefiltered, 3, 0), 0, 3);
}
