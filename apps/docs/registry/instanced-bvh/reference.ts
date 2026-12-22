import { rayTriangleCpu, type Ray, type Vec3 } from '../ray-primitive-intersections/ray-primitive-intersections';

export interface InstancedBvhReferenceHit {
  t: number;
  u: number;
  v: number;
  instanceId: number;
  meshId: number;
  triangleId: number;
}

interface ReferenceMesh {
  readonly meshId: number;
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
}

interface ReferenceInstance {
  readonly instanceId: number;
  readonly meshId: number;
  readonly world?: ArrayLike<number>;
}

const NONE = 0xffffffff;

// Written from the contract, not from the packer or the shader: no tree, inverse, leaf order or
// stepper. Every original triangle is moved to world space with the f32 object-to-world matrix and
// tested in double precision. An affine map keeps barycentric weights, so u and v carry over.
export function instancedBvhReference(
  ray: Ray,
  meshes: readonly ReferenceMesh[],
  instances: readonly ReferenceInstance[],
): InstancedBvhReferenceHit {
  let best: InstancedBvhReferenceHit = { t: ray.tMax, u: 0, v: 0, instanceId: NONE, meshId: NONE, triangleId: NONE };
  for (const instance of instances) {
    const mesh = meshes.find((m) => m.meshId === instance.meshId)!;
    const m = Array.from({ length: 16 }, (_, i) => Math.fround(instance.world?.[i] ?? Number(i % 5 === 0)));
    const vertex = (k: number): Vec3 => {
      const [x, y, z] = [0, 1, 2].map((a) => mesh.positions[3 * mesh.indices[k]! + a]!);
      return [0, 1, 2].map((r) => m[r]! * x! + m[4 + r]! * y! + m[8 + r]! * z! + m[12 + r]!) as Vec3;
    };
    for (let k = 0; k < mesh.indices.length; k += 3) {
      const h = rayTriangleCpu(ray, vertex(k), vertex(k + 1), vertex(k + 2));
      const triangleId = k / 3;
      const lower =
        instance.instanceId < best.instanceId ||
        (instance.instanceId === best.instanceId && triangleId < best.triangleId);
      if (h.hit && (h.t < best.t || (h.t === best.t && lower))) {
        best = { t: h.t, u: h.u, v: h.v, instanceId: instance.instanceId, meshId: mesh.meshId, triangleId };
      }
    }
  }
  return best;
}

/**
 * Whether f32 traversal may legitimately classify the ray differently from the double-precision
 * reference: it passes within `eps` of a triangle edge or a range end, or two candidates lie within
 * `eps` of each other in t. Callers check such rays for plausibility only.
 */
export function instancedBvhReferenceAmbiguous(
  ray: Ray,
  meshes: readonly ReferenceMesh[],
  instances: readonly ReferenceInstance[],
  eps = 2e-4,
): boolean {
  const candidates: number[] = [];
  const open: Ray = { ...ray, tMin: -1e30, tMax: 1e30 };
  for (const instance of instances) {
    const mesh = meshes.find((m) => m.meshId === instance.meshId)!;
    const m = Array.from({ length: 16 }, (_, i) => Math.fround(instance.world?.[i] ?? Number(i % 5 === 0)));
    const vertex = (k: number): Vec3 => {
      const [x, y, z] = [0, 1, 2].map((a) => mesh.positions[3 * mesh.indices[k]! + a]!);
      return [0, 1, 2].map((r) => m[r]! * x! + m[4 + r]! * y! + m[8 + r]! * z! + m[12 + r]!) as Vec3;
    };
    for (let k = 0; k < mesh.indices.length; k += 3) {
      const a = vertex(k);
      const b = vertex(k + 1);
      const c = vertex(k + 2);
      // Barycentrics of the ray's crossing with the triangle's plane, without range checks.
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const d = open.direction;
      const p = [d[1] * e2[2]! - d[2] * e2[1]!, d[2] * e2[0]! - d[0] * e2[2]!, d[0] * e2[1]! - d[1] * e2[0]!];
      const det = e1[0]! * p[0]! + e1[1]! * p[1]! + e1[2]! * p[2]!;
      if (Math.abs(det) < 1e-12) continue;
      const s = [open.origin[0] - a[0], open.origin[1] - a[1], open.origin[2] - a[2]];
      const u = (s[0]! * p[0]! + s[1]! * p[1]! + s[2]! * p[2]!) / det;
      const q = [s[1]! * e1[2]! - s[2]! * e1[1]!, s[2]! * e1[0]! - s[0]! * e1[2]!, s[0]! * e1[1]! - s[1]! * e1[0]!];
      const v = (d[0] * q[0]! + d[1] * q[1]! + d[2] * q[2]!) / det;
      const t = (e2[0]! * q[0]! + e2[1]! * q[1]! + e2[2]! * q[2]!) / det;
      const edge = Math.min(Math.abs(u), Math.abs(v), Math.abs(1 - u - v));
      const inside = u >= -eps && v >= -eps && u + v <= 1 + eps;
      const scale = eps * Math.max(1, Math.abs(t));
      if (inside && t >= ray.tMin - scale && t <= ray.tMax + scale) {
        if (edge < eps || Math.abs(t - ray.tMin) < scale || Math.abs(t - ray.tMax) < scale) return true;
        candidates.push(t);
      }
    }
  }
  candidates.sort((x, y) => x - y);
  return candidates.some((t, i) => i > 0 && t - candidates[i - 1]! < eps * Math.max(1, Math.abs(t)));
}
