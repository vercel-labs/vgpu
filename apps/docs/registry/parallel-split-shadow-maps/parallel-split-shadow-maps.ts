export { parallelSplitShadowSelectCpu } from './reference';
type V = readonly [number, number, number];
function dot(a: V, b: V) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function cross(a: V, b: V): V {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function unit(v: V, field: string): V {
  const l = v?.length === 3 ? Math.hypot(...v) : NaN;
  if (!Number.isFinite(l) || l <= 0) throw new RangeError(field);
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** Equal-resolution directional maps, column major. Direction follows incoming rays. */
export function parallelSplitShadowSplits(
  camera: { position: V; forward: V; up: V; near: number; far: number; aspect: number; fovY: number },
  light: { direction: V; resolution?: number; casterPadding?: number },
  count: number
) {
  const { position, near, far, aspect, fovY } = camera;
  const { resolution = 1024, casterPadding = far } = light;
  if (!Number.isInteger(count) || count < 1 || count > 4) throw new RangeError('count');
  if (position?.length !== 3 || !position.every(Number.isFinite)) throw new RangeError('position');
  if (!Number.isFinite(near) || near <= 0) throw new RangeError('near');
  if (!Number.isFinite(far) || far <= near) throw new RangeError('far');
  if (!Number.isFinite(aspect) || aspect <= 0) throw new RangeError('aspect');
  if (!(fovY > 0 && fovY < Math.PI)) throw new RangeError('fovY');
  if (!Number.isInteger(resolution) || resolution < 2 || resolution > 16384) throw new RangeError('resolution');
  if (!Number.isFinite(casterPadding) || casterPadding < 0) throw new RangeError('casterPadding');
  const f = unit(camera.forward, 'forward');
  unit(cross(f, unit(camera.up, 'up')), 'up');
  const z = unit(light.direction, 'direction');
  const x = unit(cross(z, Math.abs(z[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0]), 'direction');
  const y = cross(x, z);
  const ends: number[] = [],
    matrices: Float32Array[] = [],
    texelSizes: number[] = [];
  for (let i = 0; i < count; i++) {
    const t = (i + 1) / count;
    const end = i === count - 1 ? far : (near * (far / near) ** t + near + (far - near) * t) / 2;
    const start = ends[i - 1] ?? near;
    const lo = i ? start - 0.1 * (start - (ends[i - 2] ?? near)) : near;
    const mid = (lo + end) / 2;
    const centre = (axis: V) => dot(axis, position) + mid * dot(axis, f);
    // Sphere radius is invariant under camera rotation and translation. Leave
    // half a texel on each side to absorb the largest possible snap.
    const radius = Math.hypot((end - lo) / 2, end * Math.tan(fovY / 2) * Math.hypot(1, aspect));
    const texel = (2 * radius) / (resolution - 1);
    const scale = 2 / (texel * resolution);
    const offset = (axis: V) => (-Math.round(centre(axis) / texel) * 2) / resolution || 0;
    const range = 2 * radius + casterPadding;
    const matrix = new Float32Array([
      x[0] * scale,
      y[0] * scale,
      z[0] / range,
      0,
      x[1] * scale,
      y[1] * scale,
      z[1] / range,
      0,
      x[2] * scale,
      y[2] * scale,
      z[2] / range,
      0,
      offset(x),
      offset(y),
      (radius + casterPadding - centre(z)) / range,
      1,
    ]);
    if (!matrix.every(Number.isFinite) || !(end > start) || !Number.isFinite(texel))
      throw new RangeError('camera or light exceeds matrix range');
    matrices.push(matrix);
    ends.push(end);
    texelSizes.push(texel);
  }
  return { ends, matrices, texelSizes };
}
