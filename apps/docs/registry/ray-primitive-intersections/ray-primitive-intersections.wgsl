// Ray against triangle, axis-aligned box, sphere and plane (Möller and Trumbore, "Fast, Minimum Storage
// Ray/Triangle Intersection", 1997; the slab method of Kay and Kajiya, "Ray Tracing Complex Scenes",
// 1986, made robust to zero direction components as discussed by Williams, Barrus, Morley and Shirley,
// "An Efficient and Robust Ray-Box Intersection Algorithm", 2005, without their sign-indexed form). Pure primitive module: structs and functions only, no
// uniforms, no bindings, no entry points.
//
// A ray is origin + t direction for t in [tMin, tMax]; `direction` need not be unit length (t is then
// in units of its length). Every test is two-sided and inclusive: a hit exactly on an edge or at tMin
// or tMax counts. No test uses an epsilon: a degenerate triangle or a ray parallel to a plane misses
// exactly, and anything nearly parallel gives a large t that the range rejects.
//
//   triangle (Möller-Trumbore): e1 = b - a, e2 = c - a, p = d x e2, det = e1.p (0: parallel, miss)
//            s = o - a, u = s.p / det, q = s x e1, v = d.q / det, t = e2.q / det
//            hit when u >= 0, v >= 0, u + v <= 1, tMin <= t <= tMax; point = (1 - u - v) a + u b + v c
//   box (slabs, Kay and Kajiya): inv = 1 / d (a zero component replaced by 1e-30: WGSL does not
//            promise infinities), t0 = (boxMin - o) inv, t1 = (boxMax - o) inv,
//            near = max(tMin, min(t0, t1)), far = min(tMax, max(t0, t1)); hit when near <= far
//   sphere:  f = o - c, a = d.d, b = f.d, g = f - (b / a) d, disc = a (r^2 - g.g); miss when disc < 0
//            k = -b - sign(b) sqrt(disc), roots (f.f - r^2) / k and k / a; the nearest root in range
//            (k avoids subtracting b from sqrt(disc); in f32 the gain is small, since f.f - r^2 itself
//            cancels near the surface)
//   plane:   points p with n.p = offset; denom = n.d (0: parallel, miss); t = (offset - n.o) / denom

export struct Ray {
  origin: vec3f,
  // Nearest distance that counts; 0 from a camera, a small offset for a shadow or bounce ray.
  tMin: f32,
  direction: vec3f,
  // Farthest distance that counts; the distance to the light for a shadow ray.
  tMax: f32,
}

// Not host-shareable (it holds a bool): repack it to write hits to a storage buffer.
export struct RayHit {
  // Distance along the ray, in units of the direction's length. Meaningless when `hit` is false.
  t: f32,
  // Barycentric weights of b and c for a triangle (the weight of a is 1 - u - v); 0 for the others.
  u: f32,
  v: f32,
  hit: bool,
}

// The point at distance t along the ray.
export fn rayAt(ray: Ray, t: f32) -> vec3f {
  return ray.origin + t * ray.direction;
}

// Möller-Trumbore, two-sided. Not watertight: a ray through a shared edge can miss both triangles in
// rare f32 cases.
export fn rayTriangle(ray: Ray, a: vec3f, b: vec3f, c: vec3f) -> RayHit {
  let e1 = b - a;
  let e2 = c - a;
  let p = cross(ray.direction, e2);
  let det = dot(e1, p);
  let inverse = 1.0 / select(det, 1.0, det == 0.0);
  let s = ray.origin - a;
  let u = dot(s, p) * inverse;
  let q = cross(s, e1);
  let v = dot(ray.direction, q) * inverse;
  let t = dot(e2, q) * inverse;
  let hit = det != 0.0 && u >= 0.0 && v >= 0.0 && u + v <= 1.0 && t >= ray.tMin && t <= ray.tMax;
  return RayHit(select(0.0, t, hit), select(0.0, u, hit), select(0.0, v, hit), hit);
}

// 1 / direction per component, a zero component (+0 or -0) replaced by 1e-30, so the slabs stay finite
// (the min and max of the slab test do not care about its sign). Compute it once per ray when testing
// many boxes (`rayAabbSlabs`).
export fn rayInverseDirection(direction: vec3f) -> vec3f {
  return 1.0 / select(direction, vec3f(1e-30), direction == vec3f(0.0));
}

// The slab test with a precomputed inverse direction: (near, far) inside `range`; a hit when near <= far.
export fn rayAabbSlabs(origin: vec3f, inverseDirection: vec3f, range: vec2f, boxMin: vec3f, boxMax: vec3f) -> vec2f {
  let t0 = (boxMin - origin) * inverseDirection;
  let t1 = (boxMax - origin) * inverseDirection;
  let lo = min(t0, t1);
  let hi = max(t0, t1);
  return vec2f(max(range.x, max(lo.x, max(lo.y, lo.z))), min(range.y, min(hi.x, min(hi.y, hi.z))));
}

// The ray against the box [boxMin, boxMax]: (near, far) inside [tMin, tMax]; a hit when near <= far.
// With the origin inside the box, near is tMin.
export fn rayAabb(ray: Ray, boxMin: vec3f, boxMax: vec3f) -> vec2f {
  return rayAabbSlabs(ray.origin, rayInverseDirection(ray.direction), vec2f(ray.tMin, ray.tMax), boxMin, boxMax);
}

// The nearest intersection with the sphere in [tMin, tMax]: the far side when the origin is inside.
export fn raySphere(ray: Ray, center: vec3f, radius: f32) -> RayHit {
  let f = ray.origin - center;
  let d = ray.direction;
  let a = dot(d, d);
  let b = dot(f, d);
  let g = f - (b / a) * d;
  let disc = a * (radius * radius - dot(g, g));
  let k = -b - select(-1.0, 1.0, b >= 0.0) * sqrt(max(disc, 0.0));
  let c = dot(f, f) - radius * radius;
  let t0 = select(c / k, 0.0, k == 0.0);
  let t1 = k / a;
  let near = min(t0, t1);
  let far = max(t0, t1);
  let nearIn = near >= ray.tMin && near <= ray.tMax;
  let farIn = far >= ray.tMin && far <= ray.tMax;
  let hit = disc >= 0.0 && (nearIn || farIn);
  return RayHit(select(0.0, select(far, near, nearIn), hit), 0.0, 0.0, hit);
}

// The plane of points p with dot(normal, p) = offset; `normal` need not be unit length. Two-sided.
export fn rayPlane(ray: Ray, normal: vec3f, offset: f32) -> RayHit {
  let denom = dot(normal, ray.direction);
  let t = (offset - dot(normal, ray.origin)) / select(denom, 1.0, denom == 0.0);
  let hit = denom != 0.0 && t >= ray.tMin && t <= ray.tMax;
  return RayHit(select(0.0, t, hit), 0.0, 0.0, hit);
}
