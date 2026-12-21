import { studioHit, studioBasis } from "../studio.wgsl";
import { Ray, rayAt, rayPlane } from "../../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { pcgHash, pcgHash4d, pcgHashToUnit } from "../../../pcg-hash/pcg-hash.wgsl";
import { sobolOwenGroup } from "../../../owen-scrambled-sobol/owen-scrambled-sobol.wgsl";
import { ggxAlphaFromRoughness, ggxAnisotropicSpecular, ggxBurleyDiffuse } from "../../../ggx-microfacet-brdf/ggx-microfacet-brdf.wgsl";
import { ggxSampleReflection, ggxReflectionPdf } from "../../../ggx-vndf-sampling/ggx-vndf-sampling.wgsl";

struct View { index: u32, random: u32, yaw: f32, zoom: f32 }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var history: texture_2d<f32>;

fn samples(pixel: u32, group: u32) -> vec4f {
  if (view.random == 0u) { return sobolOwenGroup(view.index, group, pixel); }
  let seed = select(pcgHash(pixel + group), pixel, group == 0u);
  let h = pcgHash4d(vec4u(seed, view.index, 83u, 31u));
  return vec4f(pcgHashToUnit(h.x), pcgHashToUnit(h.y), pcgHashToUnit(h.z), pcgHashToUnit(h.w));
}

const PI = 3.14159265;
const FAR = 1000.0;
const KEY = vec3f(-2.35, 4.6, 1.65);
const WIDTH = vec2f(3.1, 2.3);
const POWER = vec3f(16.0, 14.4, 12.7);

fn trace(primary: Ray, seed: u32) -> vec3f {
  var ray = primary;
  var radiance = vec3f(0.0);
  var weight = vec3f(1.0);
  var specular = true;
  for (var bounce = 0u; bounce < 4u; bounce++) {
    let hit = studioHit(ray);
    if (hit.distance == FAR) {
      let card = rayPlane(ray, vec3f(0, 1, 0), KEY.y);
      if (card.hit && all(abs(rayAt(ray, card.t).xz - KEY.xz) < WIDTH * 0.5)) {
        // Diffuse paths already sampled this rectangle explicitly at the previous hit.
        if (specular) { radiance += weight * POWER; }
      } else {
        let d = ray.direction;
        let strip = smoothstep(0.975, 0.99, dot(normalize(d.xz + vec2f(1e-6)), vec2f(0.8, -0.6)));
        let rim = strip * smoothstep(0.02, 0.12, d.y) * (1.0 - smoothstep(0.65, 0.8, d.y));
        radiance += weight * vec3f(0.48, 0.69, 1.0) * (0.025 + 0.15 * max(0.0, d.y) + 3.5 * rim);
      }
      break;
    }
    let p = rayAt(ray, hit.distance) + hit.normal * 0.0002;
    let basis = studioBasis(hit.normal);
    let v = -ray.direction * basis;
    if (v.z <= 0.0) { break; }
    let u = samples(seed, 2u * bounce + 1u);
    let r = samples(seed, 2u * bounce + 2u);
    let diffuse = 0.96 * hit.color;
    if (!hit.metal) {
      let xz = KEY.xz + WIDTH * (u.xy - 0.5);
      let toLight = vec3f(xz.x, KEY.y, xz.y) - p;
      let distance = length(toLight);
      let l = toLight / distance;
      let nl = dot(hit.normal, l);
      if (nl > 0.0 && studioHit(Ray(p, 0.0, l, distance)).distance == distance) {
        let solidAngle = WIDTH.x * WIDTH.y * l.y / (distance * distance);
        let brdf = ggxBurleyDiffuse(v.z, nl, dot(l, normalize(l - ray.direction)), hit.roughness);
        radiance += weight * diffuse * POWER * (brdf * nl * solidAngle);
      }
    }
    // Sample one lobe. Divide by both the conditional density and the lobe probability.
    let chance = select(0.16, 1.0, hit.metal);
    specular = u.z < chance;
    var l: vec3f;
    if (specular) {
      let alpha = vec2f(ggxAlphaFromRoughness(hit.roughness));
      l = ggxSampleReflection(v, alpha, r.xy);
      if (l.z <= 0.0) { break; }
      let pdf = ggxReflectionPdf(v, l, alpha);
      if (pdf <= 0.0) { break; }
      let f0 = select(vec3f(0.04), hit.color, hit.metal);
      weight *= ggxAnisotropicSpecular(v, l, alpha, f0) * l.z / (pdf * chance);
    } else {
      let phi = 2.0 * PI * r.x;
      l = vec3f(sqrt(r.y) * vec2f(cos(phi), sin(phi)), sqrt(1.0 - r.y));
      let brdf = ggxBurleyDiffuse(v.z, l.z, dot(l, normalize(v + l)), hit.roughness);
      weight *= diffuse * (PI * brdf / (1.0 - chance));
    }
    ray = Ray(p, 0.0, normalize(basis * l), FAR);
  }
  return radiance;
}

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let size = textureDimensions(history);
  let seed = pcgHash(u32(pos.y) * size.x + u32(pos.x));
  let jitter = samples(seed, 0u).xy;
  let delta = floor(pos.xy) + jitter - 0.5 * vec2f(size);
  // In portrait, look down the plinth rather than exposing the rig above it.
  let portrait = smoothstep(1.05, 1.8, f32(size.y) / f32(size.x));
  let span = mix(1.42, 1.21, portrait);
  let uv = delta * vec2f(1, -1) / min(f32(size.y), f32(size.x) / span);
  let yaw = view.yaw + 1.05 * portrait;
  let radius = mix(6.7, 4.9, portrait);
  let eye = vec3f(sin(yaw) * radius, 2.8 + 3.2 * portrait, cos(yaw) * radius);
  let forward = normalize(vec3f(0, 1.0, 0) - eye);
  let right = normalize(cross(forward, vec3f(0, 1, 0)));
  let dir = normalize(forward + (right * uv.x + cross(right, forward) * uv.y) * 0.48 / view.zoom);
  let sampleColor = min(trace(Ray(eye, 0.0, dir, FAR), seed), vec3f(24.0));
  if (view.index == 0u) { return vec4f(sampleColor, 1.0); }
  let old = textureLoad(history, vec2i(pos.xy), 0).rgb;
  return vec4f(old + (sampleColor - old) / f32(view.index + 1u), 1.0);
}
