/**
 * Ray against triangle, axis-aligned box, sphere and plane on the CPU: the TypeScript twins of
 * `ray-primitive-intersections.wgsl`, written from the contract (Möller and Trumbore 1997; Williams,
 * Barrus, Morley and Shirley 2005), not from the shader. Doubles.
 *
 * A ray is origin + t direction for t in [tMin, tMax]; `direction` need not be unit length (t is then in
 * units of its length). Every test is two-sided and inclusive: a hit exactly on an edge or at tMin or
 * tMax counts.
 *
 *   triangle (Möller-Trumbore): e1 = b - a, e2 = c - a, p = d x e2, det = e1.p (0: parallel, miss)
 *            s = o - a, u = s.p / det, q = s x e1, v = d.q / det, t = e2.q / det
 *            hit when u >= 0, v >= 0, u + v <= 1, tMin <= t <= tMax; point = (1 - u - v) a + u b + v c
 *   box (slabs, Williams et al.): inv = 1 / d (a zero component, +0 or -0, replaced by 1e-30)
 *            t0 = (boxMin - o) inv, t1 = (boxMax - o) inv; near = max(min(t0, t1)), far = min(max(t0, t1))
 *            clipped to [tMin, tMax]; hit when near <= far
 *   sphere:  f = o - c, a = d.d, b = f.d, g = f - (b / a) d, disc = a (r^2 - g.g) (Hearn and Baker's form,
 *            which keeps its digits far from the sphere); miss when disc < 0
 *            k = -b - sign(b) sqrt(disc), roots c' / k and k / a with c' = f.f - r^2; the nearest root in range
 *   plane:   points p with n.p = offset; denom = n.d (0: parallel, miss); t = (offset - n.o) / denom
 *
 * The functions throw a RangeError naming the argument when a vector is not three finite numbers, a
 * number is not finite, or tMin > tMax, before computing anything.
 */

export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

/** A ray: origin + t direction, t in [tMin, tMax]. The TypeScript form of the WGSL `Ray`. */
export interface Ray {
  origin: Vec3;
  direction: Vec3;
  tMin: number;
  tMax: number;
}

/** What a test returns: `hit`, the distance `t`, and the barycentric weights of b and c (triangles only). */
export interface RayHit {
  hit: boolean;
  t: number;
  u: number;
  v: number;
}

const MISS: RayHit = Object.freeze({ hit: false, t: 0, u: 0, v: 0 }) as RayHit;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function vector(fn: string, name: string, value: unknown): Vec3 {
  if (!Array.isArray(value) || value.length !== 3 || !value.every((x) => typeof x === 'number' && Number.isFinite(x))) {
    throw new RangeError(`${fn}: ${name} must be three finite numbers, got ${JSON.stringify(value)}.`);
  }
  return value as Vec3;
}

function number(fn: string, name: string, value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new RangeError(`${fn}: ${name} must be a finite number, got ${String(value)}.`);
  return value;
}

function checkRay(fn: string, ray: Ray): Ray {
  if (!ray || typeof ray !== 'object') throw new RangeError(`${fn}: ray must be an object, got ${String(ray)}.`);
  vector(fn, 'ray.origin', ray.origin);
  vector(fn, 'ray.direction', ray.direction);
  const tMin = number(fn, 'ray.tMin', ray.tMin);
  const tMax = number(fn, 'ray.tMax', ray.tMax);
  if (tMin > tMax) throw new RangeError(`${fn}: ray.tMin (${tMin}) must not be above ray.tMax (${tMax}).`);
  return ray;
}

/** A ray from `origin` along `direction`, t in [tMin, tMax] (defaults 0 and 1e30). */
export function rayCreate(origin: Vec3, direction: Vec3, tMin = 0, tMax = 1e30): Ray {
  return checkRay('rayCreate', { origin: [...origin] as Vec3, direction: [...direction] as Vec3, tMin, tMax });
}

/** The point at distance t along the ray. */
export function rayAtCpu(ray: Ray, t: number): Vec3 {
  const r = checkRay('rayAtCpu', ray);
  const s = number('rayAtCpu', 't', t);
  return [r.origin[0] + s * r.direction[0], r.origin[1] + s * r.direction[1], r.origin[2] + s * r.direction[2]];
}

/** Möller-Trumbore, two-sided. u and v are the weights of b and c. */
export function rayTriangleCpu(ray: Ray, a: Vec3, b: Vec3, c: Vec3): RayHit {
  const fn = 'rayTriangleCpu';
  const r = checkRay(fn, ray);
  vector(fn, 'a', a);
  vector(fn, 'b', b);
  vector(fn, 'c', c);
  const e1 = sub(b, a);
  const e2 = sub(c, a);
  const p = cross(r.direction, e2);
  const det = dot(e1, p);
  if (det === 0) return { ...MISS };
  const s = sub(r.origin, a);
  const u = dot(s, p) / det;
  const q = cross(s, e1);
  const v = dot(r.direction, q) / det;
  const t = dot(e2, q) / det;
  const hit = u >= 0 && v >= 0 && u + v <= 1 && t >= r.tMin && t <= r.tMax;
  return hit ? { hit, t, u, v } : { ...MISS };
}

/** 1 / direction per component, a zero component (+0 or -0) replaced by 1e-30, so it stays finite. */
export function rayInverseDirectionCpu(direction: Vec3): Vec3 {
  const d = vector('rayInverseDirectionCpu', 'direction', direction);
  return d.map((x) => 1 / (x === 0 ? 1e-30 : x)) as Vec3;
}

/** The slab test: (near, far) of the box along the ray, inside [tMin, tMax]; a hit when near <= far. */
export function rayAabbCpu(ray: Ray, boxMin: Vec3, boxMax: Vec3): Vec2 {
  const fn = 'rayAabbCpu';
  const r = checkRay(fn, ray);
  vector(fn, 'boxMin', boxMin);
  vector(fn, 'boxMax', boxMax);
  const inv = rayInverseDirectionCpu(r.direction);
  let near = r.tMin;
  let far = r.tMax;
  for (let i = 0; i < 3; i++) {
    const t0 = (boxMin[i]! - r.origin[i]!) * inv[i]!;
    const t1 = (boxMax[i]! - r.origin[i]!) * inv[i]!;
    near = Math.max(near, Math.min(t0, t1));
    far = Math.min(far, Math.max(t0, t1));
  }
  return [near, far];
}

/** The nearest intersection with the sphere in [tMin, tMax] (the far side when the origin is inside). */
export function raySphereCpu(ray: Ray, center: Vec3, radius: number): RayHit {
  const fn = 'raySphereCpu';
  const r = checkRay(fn, ray);
  vector(fn, 'center', center);
  const rad = number(fn, 'radius', radius);
  const f = sub(r.origin, center);
  const d = r.direction;
  const a = dot(d, d);
  const b = dot(f, d);
  const g: Vec3 = [f[0] - (b / a) * d[0], f[1] - (b / a) * d[1], f[2] - (b / a) * d[2]];
  const disc = a * (rad * rad - dot(g, g));
  if (disc < 0 || a === 0) return { ...MISS };
  const k = -b - (b >= 0 ? 1 : -1) * Math.sqrt(disc);
  const c = dot(f, f) - rad * rad;
  const t0 = k === 0 ? 0 : c / k;
  const t1 = k / a;
  const near = Math.min(t0, t1);
  const far = Math.max(t0, t1);
  if (near >= r.tMin && near <= r.tMax) return { hit: true, t: near, u: 0, v: 0 };
  if (far >= r.tMin && far <= r.tMax) return { hit: true, t: far, u: 0, v: 0 };
  return { ...MISS };
}

/** The plane of points p with dot(normal, p) = offset; `normal` need not be unit length. Two-sided. */
export function rayPlaneCpu(ray: Ray, normal: Vec3, offset: number): RayHit {
  const fn = 'rayPlaneCpu';
  const r = checkRay(fn, ray);
  const n = vector(fn, 'normal', normal);
  const o = number(fn, 'offset', offset);
  const denom = dot(n, r.direction);
  if (denom === 0) return { ...MISS };
  const t = (o - dot(n, r.origin)) / denom;
  return t >= r.tMin && t <= r.tMax ? { hit: true, t, u: 0, v: 0 } : { ...MISS };
}
