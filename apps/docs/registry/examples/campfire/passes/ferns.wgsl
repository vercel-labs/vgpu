// Ferns at the edge of the clearing. One instance per frond, ten fronds to a plant.
import { Camera, MOON, MOON_DIRECTION, SKY_LIGHT, project, axialDepth, shadeUv, haze, groundHeight } from "../campfire.wgsl";
import { VolumeLamp, volumeLampIrradiance } from "../../../volume-lighting/volume-lighting.wgsl";
import { pcgHash4d } from "../../../pcg-hash/pcg-hash.wgsl";
import { simplexNoise2 } from "../../../simplex-noise/simplex-noise.wgsl";
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var shade: texture_2d<f32>;
@group(0) @binding(3) var around: sampler;
@group(0) @binding(2) var<storage, read> lamp: VolumeLamp;
struct Vertex {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
  @location(3) @interpolate(flat, either) tint: vec3f,
}
fn random(a: u32, b: u32) -> vec4f { return vec4f(pcgHash4d(vec4u(a, b, 17u, 0u)) >> vec4u(8u)) / 16777216.0; }
@vertex fn vs_main(@builtin(vertex_index) index: u32, @builtin(instance_index) instance: u32) -> Vertex {
  let plant = instance / 10u;
  let a = random(plant, 1u);
  let b = random(plant, 2u);
  let f = random(instance, 3u);
  // Clumps, thicker away from the fire; the camera's side keeps only a few low ones.
  let w = a.x * 6.2831853;
  let behind = 1.0 - smoothstep(-0.35, 0.55, sin(w));
  let r = mix(2.6, 1.55, behind) + 7.0 * pow(a.y, 1.7);
  let clump = 0.5 * vec2f(simplexNoise2(vec2f(w * 2.0, r), 81u), simplexNoise2(vec2f(w * 2.0, r), 82u));
  let foot = r * vec2f(cos(w), sin(w)) + clump;
  let reach = mix(0.22, 0.58, b.x) * mix(0.55, 1.0, behind) * mix(0.75, 1.15, f.x);
  let turn = f32(instance % 10u) * 0.6283185 + 2.0 * b.y + 0.5 * f.y;
  let d = vec3f(cos(turn), 0, sin(turn));
  let s = vec3f(-d.z, 0, d.x);
  let c = index % 6u;
  let u = (f32(index / 6u) + f32(c == 1u || c == 3u || c == 4u)) / 6.0;
  let v = select(-1.0, 1.0, c == 2u || c == 4u || c == 5u);
  let sway = 0.018 * sin(1.3 * camera.time + 5.0 * a.z + 1.7 * f.z) * u * u;
  let rise = mix(0.75, 1.15, f.w);
  let world = vec3f(foot.x, groundHeight(foot) - 0.01, foot.y) + d * reach * (u * 0.95 + sway)
    + vec3f(0, reach * rise * (1.25 * u - 1.02 * u * u), 0) + s * v * 0.17 * reach + vec3f(0, -0.03 * reach, 0);
  let slope = rise * (1.25 - 2.04 * u);
  var out: Vertex;
  out.world = world;
  out.normal = normalize(vec3f(0, 1, 0) - d * slope);
  out.uv = vec2f(u, v);
  out.tint = mix(vec3f(0.050, 0.088, 0.026), vec3f(0.115, 0.125, 0.036), b.z) * mix(0.75, 1.2, f.z);
  out.tint = mix(out.tint, vec3f(0.16, 0.085, 0.030), f32(b.w > 0.80) * 0.8);
  out.clip = project(camera, world);
  return out;
}
@fragment fn fs_main(in: Vertex, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let u = in.uv.x;
  let v = abs(in.uv.y);
  // Leaflets sweep towards the tip and shorten along the frond.
  let sweep = u - 0.10 * v;
  let leaflet = abs(fract(sweep * 17.0) - 0.5) * 2.0;
  let outline = (1.0 - pow(u, 1.8)) * smoothstep(0.06, 0.34, u);
  if ((v > outline || leaflet > 1.02 - 0.62 * v / max(outline, 0.05)) && v > 0.035) { discard; }
  var n = normalize(in.normal);
  if (dot(n, camera.eye - in.world) < 0.0) { n = -n; }
  let distance = length(camera.eye - in.world);
  var c = vec3f(0.0);
  let seen = textureSampleLevel(shade, around, shadeUv(in.world.xz), 0.0).r;
  // Thin leaves glow when lit from behind.
  c += in.tint / 3.14159265 * seen * (volumeLampIrradiance(lamp, in.world, n) + vec3f(0.75, 0.95, 0.35) * 0.65 * volumeLampIrradiance(lamp, in.world, -n));
  c += in.tint * (SKY_LIGHT * (0.6 + 0.5 * n.y) + MOON / 3.14159265 * abs(dot(n, MOON_DIRECTION))) * smoothstep(-0.1, 0.5, u);
  return vec4f(haze(c, distance), axialDepth(camera, in.world));
}
