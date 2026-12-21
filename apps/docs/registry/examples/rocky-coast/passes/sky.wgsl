import { simplexNoise2 } from "../../../simplex-noise/simplex-noise.wgsl";
import { CoastCamera } from "../rocky-coast.wgsl";
import { SkyViewLut, skyViewLutLuminance } from "../../../sky-view-lut/sky-view-lut.wgsl";
import { raymarchedCloudLayerOver, raymarchedCloudLayerSample } from "../../../raymarched-cloud-layer/raymarched-cloud-layer.wgsl";
@group(0) @binding(0) var<uniform> camera: CoastCamera;
@group(0) @binding(1) var<uniform> sky: SkyViewLut;
@group(0) @binding(2) var skyMap: texture_2d<f32>;
@group(0) @binding(3) var linear: sampler;
@group(0) @binding(4) var cloudMap: texture_2d<f32>;

struct Vertex { @builtin(position) clip: vec4f, @location(0) ndc: vec2f }
@vertex fn vs_main(@builtin(vertex_index) i: u32) -> Vertex {
  let p = vec2f(f32(i & 1u), f32(i >> 1u)) * 4.0 - 1.0;
  return Vertex(vec4f(p, 0, 1), p);
}
@fragment fn fs_main(v: Vertex) -> @location(0) vec4f {
  let ray = normalize(camera.forward + camera.tanY * (camera.right * v.ndc.x * camera.aspect + camera.up * v.ndc.y));
  let atmosphere = skyViewLutLuminance(sky, skyMap, linear, ray);
  let cloud = raymarchedCloudLayerSample(cloudMap, linear, v.ndc * vec2f(0.5, -0.5) + 0.5);
  let raw = raymarchedCloudLayerOver(cloud, atmosphere);
  let grey = dot(raw, vec3f(0.21,0.72,0.07));
  let storm = mix(vec3f(grey), raw, 0.34) * vec3f(5.6, 6.1, 6.6);
  let horizon = vec3f(0.49, 0.575, 0.62);
  let light = pow(saturate(dot(ray, normalize(sky.sunDirection))), 95.0);
  // A ragged lower deck, advected over the headland. Fade the projected sheet at the horizon.
  let deck = ray.xz / max(ray.y, 0.022) * vec2f(0.59, 0.8) + camera.time * vec2f(0.007, -0.012);
  var q = deck;
  var detail = 0.0;
  var weight = 0.52;
  for (var i = 0u; i < 6u; i++) {
    detail += weight * simplexNoise2(q, 23u + i);
    q = vec2f(1.75 * q.x - 1.1 * q.y, 1.1 * q.x + 1.75 * q.y);
    weight *= 0.54;
  }
  let density = smoothstep(-0.34,0.44,detail + 0.24 * (1.0 - light)) * smoothstep(0.01,0.10,ray.y);
  let low = mix(vec3f(0.28,0.335,0.38),vec3f(0.062,0.084,0.108),saturate(detail + 0.44));
  let overcast = mix(storm, low, density * 0.81);
  let glow = vec3f(1,0.74,0.49) * light * (0.24 + cloud.a) * (1.0 - 0.74 * density);
  let rgb = mix(horizon, overcast, smoothstep(-0.014, 0.125, ray.y)) + glow;
  return vec4f(rgb, 1);
}
