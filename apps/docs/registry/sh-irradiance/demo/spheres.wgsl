// The picture of `sh-irradiance`'s page and card, in linear radiance (the present pass encodes it): the
// studio environment behind a row of five spheres seen by a slightly elevated camera, from left to right
//   1: a mirror ball, the environment itself (what the projection reads)
//   2: shRadiance, the environment as its nine coefficients see it
//   3-5: diffuse balls (white, terracotta, sage) lit only by shIrradiance: albedo E(n) / pi
// and a floor that catches the same irradiance. Tone mapped with 1 - exp(-x).
import { ShL2, shEquirectUv, shIrradiance, shRadiance } from "../sh-irradiance.wgsl";

struct Spheres {
  size: vec2f,
  time: f32,
  _pad: f32,
}

@group(0) @binding(0) var<uniform> spheres: Spheres;
@group(0) @binding(1) var environment: texture_2d<f32>;
@group(0) @binding(2) var linearSampler: sampler;
@group(0) @binding(3) var<storage, read> sh: ShL2;

const COUNT: i32 = 5;
const RADIUS: f32 = 0.42;

fn environmentRadiance(d: vec3f) -> vec3f {
  return textureSampleLevel(environment, linearSampler, shEquirectUv(d), 0.0).rgb;
}

fn sphereHit(origin: vec3f, ray: vec3f, centre: vec3f) -> f32 {
  let oc = origin - centre;
  let b = dot(oc, ray);
  let c = dot(oc, oc) - RADIUS * RADIUS;
  let h = b * b - c;
  return select(-1.0, -b - sqrt(max(h, 0.0)), h > 0.0);
}

fn shadeSphere(index: i32, n: vec3f, ray: vec3f) -> vec3f {
  switch index {
    case 0: { return environmentRadiance(reflect(ray, n)) * 0.9; }
    case 1: { return max(shRadiance(sh, n), vec3f(0.0)); }
    case 2: { return vec3f(0.8) * max(shIrradiance(sh, n), vec3f(0.0)) / 3.141592653589793; }
    case 3: { return vec3f(0.72, 0.3, 0.17) * max(shIrradiance(sh, n), vec3f(0.0)) / 3.141592653589793; }
    default: { return vec3f(0.36, 0.5, 0.36) * max(shIrradiance(sh, n), vec3f(0.0)) / 3.141592653589793; }
  }
}

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let aspect = spheres.size.x / spheres.size.y;
  let p = (frag.xy / spheres.size - 0.5) * vec2f(2.0 * aspect, -2.0);
  // Camera at (0, 0.62, 5.3) looking slightly down at the row.
  let origin = vec3f(0.0, 0.62, 5.3);
  let forward = normalize(vec3f(0.0, -0.1, -1.0));
  let right = normalize(cross(forward, vec3f(0.0, 1.0, 0.0)));
  let up = cross(right, forward);
  let ray = normalize(forward * 3.4 + right * p.x + up * p.y);

  var color = environmentRadiance(ray) * 0.85;
  var nearest = 1e9;
  // The floor at y = -RADIUS, lit by the irradiance of an upward normal, darkened under each sphere.
  if (ray.y < 0.0) {
    let t = (-RADIUS - origin.y) / ray.y;
    let hit = origin + ray * t;
    var occlusion = 1.0;
    for (var i = 0; i < COUNT; i++) {
      let centre = vec2f((f32(i) - 2.0) * 1.05, 0.0);
      let distance = length(hit.xz - centre);
      occlusion *= 1.0 - 0.85 * exp(-distance * distance * 7.0);
    }
    let fade = exp(-0.01 * t * t);
    let floorColor = vec3f(0.1, 0.095, 0.09) * max(shIrradiance(sh, vec3f(0.0, 1.0, 0.0)), vec3f(0.0)) / 3.141592653589793 * occlusion;
    color = mix(color, floorColor, fade);
    nearest = t;
  }
  for (var i = 0; i < COUNT; i++) {
    let centre = vec3f((f32(i) - 2.0) * 1.05, 0.0, 0.0);
    let t = sphereHit(origin, ray, centre);
    if (t > 0.0 && t < nearest) {
      nearest = t;
      let n = normalize(origin + ray * t - centre);
      color = shadeSphere(i, n, ray);
    }
  }
  return vec4f(1.0 - exp(-color * 1.4), 1.0);
}
