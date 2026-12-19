import { Ray, rayAt, rayPlane, raySphere, rayAabb } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";

export struct SurfaceHit { distance: f32, normal: vec3f, color: vec3f, roughness: f32, metal: bool }

// Metres, y up. The first two objects sit on a low basalt plinth.
const BALLS = array(
  vec4f(-0.66, 1.25, -0.38, 0.99),
  vec4f(1.13, 0.95, -0.46, 0.69),
  vec4f(0.29, 0.5, 1.04, 0.5),
  vec4f(-1.04, 0.255, 1.04, 0.255),
);
const FINISH = array(
  vec4f(0.64, 0.115, 0.043, 0.55),
  vec4f(0.96, 0.54, 0.24, 0.24),
  vec4f(0.85, 0.89, 0.93, 0.058),
  vec4f(0.81, 0.72, 0.59, 0.79),
);

export fn studioHit(inputRay: Ray) -> SurfaceHit {
  var ray = inputRay;
  var hit = SurfaceHit(ray.tMax, vec3f(0), vec3f(0), 0.0, false);
  let up = vec3f(0, 1, 0);
  let floorHit = rayPlane(ray, up, 0.0);
  if (floorHit.hit) {
    ray.tMax = floorHit.t;
    hit = SurfaceHit(floorHit.t, up, vec3f(0.205, 0.185, 0.17), 0.68, false);
  }
  let lo = vec3f(-1.94, 0, -1.45);
  let hi = vec3f(1.9, 0.26, 0.48);
  let span = rayAabb(ray, lo, hi);
  if (span.x <= span.y) {
    ray.tMax = span.x;
    let p = (2.0 * rayAt(ray, span.x) - lo - hi) / (hi - lo);
    let a = abs(p);
    var n = vec3f(0, 0, sign(p.z));
    if (a.y >= max(a.x, a.z)) { n = vec3f(0, sign(p.y), 0); }
    else if (a.x >= a.z) { n = vec3f(sign(p.x), 0, 0); }
    hit = SurfaceHit(span.x, n, vec3f(0.028, 0.044, 0.055), 0.39, false);
  }
  for (var i = 0; i < 4; i++) {
    let ball = BALLS[i];
    let s = raySphere(ray, ball.xyz, ball.w);
    if (s.hit) {
      ray.tMax = s.t;
      let normal = normalize(rayAt(ray, s.t) - ball.xyz);
      hit = SurfaceHit(s.t, normal, FINISH[i].rgb, FINISH[i].w, i == 1 || i == 2);
    }
  }
  return hit;
}

export fn studioBasis(n: vec3f) -> mat3x3f {
  let axis = select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(n.y) > 0.9);
  let tangent = normalize(cross(axis, n));
  return mat3x3f(tangent, cross(n, tangent), n);
}
