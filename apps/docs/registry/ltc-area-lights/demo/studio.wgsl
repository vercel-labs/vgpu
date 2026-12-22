// The picture of `ltc-area-lights`'s page and card, in linear radiance (the present pass encodes it): a
// row of five polished-silver spheres, roughness 0.1 to 0.9 from left to right, on a glossy dark floor,
// lit only by three rectangle lights: a warm softbox behind on the left and a tall cool strip behind on
// the right, both drawn in the picture and swinging slowly with time, and a soft key light above the
// camera. Each surface point adds,
// per light, its colour times the diffuse integral (identity matrix) and the specular integral (the
// table's matrix and amplitude). No shadows: the technique has none. Tone mapped with 1 - exp(-x).
import { orbitEye } from "../../page-support/orbit.wgsl";
import { ltcInverseMatrix, ltcRectLight, ltcSpecularScale, ltcTableUv } from "../ltc-area-lights.wgsl";

struct Studio {
  size: vec2f,
  time: f32,
  _pad: f32,
  orbit: vec3f,
}

@group(0) @binding(0) var<uniform> studio: Studio;
@group(0) @binding(1) var matrixTable: texture_2d<f32>;
@group(0) @binding(2) var amplitudeTable: texture_2d<f32>;
@group(0) @binding(3) var tableSampler: sampler;

const RADIUS: f32 = 0.42;
const IDENTITY: mat3x3f = mat3x3f(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), vec3f(0.0, 0.0, 1.0));

struct Light { centre: vec3f, halfX: vec3f, halfY: vec3f, color: vec3f }

fn facing(c: vec3f, aim: vec3f, halfWidth: f32, halfHeight: f32, color: vec3f) -> Light {
  // halfX x halfY = toward: the light faces `aim`.
  let toward = normalize(aim - c);
  let side = normalize(cross(vec3f(0.0, 1.0, 0.0), toward));
  let up = cross(toward, side);
  return Light(c, side * halfWidth, up * halfHeight, color);
}

fn light(index: u32) -> Light {
  let swing = 0.4 * sin(studio.time * 0.4);
  switch index {
    case 0u: { return facing(vec3f(-4.0 + swing, 1.9, -2.6), vec3f(0.0, 0.4, 0.0), 0.8, 0.55, vec3f(1.0, 0.78, 0.55) * 8.0); }
    case 1u: { return facing(vec3f(4.1, 1.5, -2.2 - swing), vec3f(0.0, 0.5, 0.0), 0.14, 1.1, vec3f(0.55, 0.75, 1.0) * 13.0); }
    default: { return facing(vec3f(0.8, 3.4, 3.6), vec3f(0.0, 0.4, 0.0), 1.2, 0.8, vec3f(1.0, 0.97, 0.92) * 3.5); }
  }
}

fn shade(p: vec3f, n: vec3f, v: vec3f, roughness: f32, albedo: vec3f, f0: vec3f) -> vec3f {
  let nv = saturate(dot(n, v));
  let uv = ltcTableUv(roughness, nv);
  let minv = ltcInverseMatrix(textureSampleLevel(matrixTable, tableSampler, uv, 0.0));
  let scale = ltcSpecularScale(textureSampleLevel(amplitudeTable, tableSampler, uv, 0.0), f0);
  var color = vec3f(0.0);
  for (var i = 0u; i < 3u; i++) {
    let l = light(i);
    let specular = ltcRectLight(n, v, p, minv, l.centre, l.halfX, l.halfY, false) * scale;
    let diffuse = ltcRectLight(n, v, p, IDENTITY, l.centre, l.halfX, l.halfY, false) * albedo;
    color += l.color * (specular + diffuse);
  }
  return color;
}

// The distance to a light's rectangle along the ray, or -1.
fn hitLight(origin: vec3f, ray: vec3f, l: Light) -> f32 {
  let normal = normalize(cross(l.halfX, l.halfY));
  let denom = dot(ray, normal);
  if (abs(denom) < 1e-5) {
    return -1.0;
  }
  let t = dot(l.centre - origin, normal) / denom;
  let q = origin + ray * t - l.centre;
  let inside = abs(dot(q, l.halfX)) <= dot(l.halfX, l.halfX) && abs(dot(q, l.halfY)) <= dot(l.halfY, l.halfY);
  return select(-1.0, t, t > 0.0 && inside);
}

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let aspect = studio.size.x / studio.size.y;
  let p2 = (frag.xy / studio.size - 0.5) * vec2f(2.0 * aspect, -2.0);
  let origin = orbitEye(vec3f(0.0, 1.25, 5.2), vec3f(0.0, 0.35, 0.0), studio.orbit);
  let forward = normalize(vec3f(0.0, 0.35, 0.0) - origin);
  let right = normalize(cross(forward, vec3f(0.0, 1.0, 0.0)));
  let up = cross(right, forward);
  let ray = normalize(forward * 2.4 + right * p2.x + up * p2.y);
  let v = -ray;

  var color = vec3f(0.004, 0.004, 0.005);
  var nearest = 1e9;
  if (ray.y < 0.0) {
    let t = -origin.y / ray.y;
    let p = origin + ray * t;
    let grid = abs(fract(p.xz * 1.0) - 0.5);
    let line = 1.0 - smoothstep(0.0, 0.02, min(grid.x, grid.y));
    let albedo = vec3f(0.035) + vec3f(0.02) * line;
    color = shade(p, vec3f(0.0, 1.0, 0.0), v, 0.32, albedo, vec3f(0.04)) * exp(-0.012 * t * t);
    nearest = t;
  }
  for (var i = 0; i < 5; i++) {
    let centre = vec3f(f32(i - 2) * 1.0, RADIUS, 0.0);
    let oc = origin - centre;
    let b = dot(oc, ray);
    let h = b * b - (dot(oc, oc) - RADIUS * RADIUS);
    if (h > 0.0) {
      let t = -b - sqrt(h);
      if (t > 0.0 && t < nearest) {
        nearest = t;
        let p = origin + ray * t;
        let roughness = mix(0.1, 0.9, f32(i) / 4.0);
        color = shade(p, normalize(p - centre), v, roughness, vec3f(0.0), vec3f(0.95, 0.94, 0.9));
      }
    }
  }
  for (var i = 0u; i < 2u; i++) {
    let l = light(i);
    let t = hitLight(origin, ray, l);
    if (t > 0.0 && t < nearest) {
      nearest = t;
      color = l.color * 0.35;
    }
  }
  return vec4f(1.0 - exp(-color * 1.2), 1.0);
}
