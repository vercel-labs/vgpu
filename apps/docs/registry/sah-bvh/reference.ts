import { rayTriangleCpu, type Ray, type Vec3 } from '../ray-primitive-intersections/ray-primitive-intersections';

// No tree, permutation or GPU layout: test every input triangle in double precision.
export function exhaustive(ray: Ray, positions: Float32Array, indices: Uint32Array) {
  const point = (i: number): Vec3 => {
    const start = 3 * indices[i]!;
    return [positions[start]!, positions[start + 1]!, positions[start + 2]!];
  };
  let best = { id: -1, t: Infinity, u: 0, v: 0 };
  for (let i = 0; i < indices.length; i += 3) {
    const h = rayTriangleCpu(ray, point(i), point(i + 1), point(i + 2));
    if (h.hit && h.t < best.t) best = { id: i / 3, t: h.t, u: h.u, v: h.v };
  }
  return best;
}
